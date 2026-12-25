import { createBdd } from 'playwright-bdd';
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { patchEvent, setSetting } from '../helpers/settings';

const { Given, When, Then } = createBdd(test);

const status = (page: Page) => page.getByTestId('board-status');
/** The other dispatcher's page, by this one's. */
const others = new WeakMap<Page, Page>();
const secondTab = (page: Page) => page.context().pages().find((p) => p !== page)!;
const eventIdOf = (page: Page) => /\/events\/([^/]+)\//.exec(page.url())![1];

async function logCall(page: Page, location: string) {
  await page.getByTestId('add-call-button').click();
  const dialog = page.getByRole('dialog', { name: 'Add Call' });
  await dialog.getByRole('combobox', { name: 'Location' }).fill(location);
  await dialog.getByLabel('Chief Complaint').fill('Dizzy');
  await dialog.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText(location)).toBeVisible();
}

Given('a second tab is open on the same event', async ({ page }) => {
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(other.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

When('I log a call at {string} and the second tab logs one at {string}', async ({ page }, one: string, two: string) => {
  await logCall(page, one);
  await logCall(secondTab(page), two);
});

Then('both tabs should show 2 changes waiting', async ({ page }) => {
  for (const tab of [page, secondTab(page)]) await expect(status(tab)).toHaveAttribute('aria-label', 'Status: Offline, 2 waiting');
});

Then('after a reload I should see calls at {string} and {string}', async ({ page }, one: string, two: string) => {
  await page.reload();
  await expect(page.getByText(one)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(two)).toBeVisible();
});

// Firestore's live listener and its saves use different paths, so the whole host is matched.
const DATABASE = process.env.E2E_BACKEND === 'pocketbase' ? `http://127.0.0.1:${process.env.E2E_PB_PORT || '8090'}/api/**` : /^http:\/\/(127\.0\.0\.1|localhost):8080\//;

When('the database answers 503', async ({ page }) => {
  await page.route(DATABASE, (route) => route.fulfill({ status: 503, body: '', headers: { 'Access-Control-Allow-Origin': '*' } }));
});

When('the database answers again', async ({ page }) => {
  await page.unroute(DATABASE);
});

Given('the event has no room left', async ({ page }) => {
  // One old call with a very long log, as long as the server takes to within 200 bytes: less than a new call needs.
  const call = (length: number) => ({
    id: 'filler', order: 1, status: 'Resolved', location: 'Filler', assignedTeam: [], chiefComplaint: 'Filler',
    log: [{ timestamp: Date.now(), message: 'x'.repeat(length) }],
  });
  const id = eventIdOf(page);
  let length = 1_048_300;
  while (!(await patchEvent(id, { calls: [call(length)] }))) length -= 200;
  // The board has it.
  await page.reload();
  await expect(page.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

Given('an older version left a change to a call that was since deleted', async ({ page }) => {
  await page.evaluate((id) => {
    const change = { id: 'old-1', createdAt: Date.now(), ops: [{ op: 'fields', key: 'calls', id: 'deleted-call', fields: { notes: 'by the stairs' } }] };
    localStorage.setItem(`ccad-dispatch-outbox:${id}`, JSON.stringify([change]));
  }, eventIdOf(page));
});

When('I reload the board', async ({ page }) => {
  await page.reload();
  await expect(page.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

When('I open the unsent changes', async ({ page }) => {
  await status(page).click();
});

Then('the unsent changes should say {string}', async ({ page }, text: string) => {
  await expect(page.getByTestId('board-status-panel')).toContainText(text);
});

When('I discard the refused change', async ({ page }) => {
  const row = page.getByTestId('refused-change');
  await row.getByRole('button', { name: 'Discard' }).click();
  await row.getByRole('button', { name: 'Discard for good' }).click();
  await expect(row).toBeHidden();
});

When("this browser's storage is full", async ({ page }) => {
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('ccad-')) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
});

Given('the organization uses the idle lock', async ({ page }) => {
  // The longest time there is, so no other scenario's board locks; "nobody has touched" makes this one due.
  await setSetting('securitysetting', { key: 'security', value: { idleLockMinutes: 720, mfa: 'off' } });
  await page.waitForFunction(() => (localStorage.getItem('ccad-security-settings') ?? '').includes('720'));
});

Given('this browser has the offline PIN {string}', async ({ page }, pin: string) => {
  const url = page.url();
  await page.goto('/profile');
  const row = page.getByTestId('offline-pin-row');
  await row.getByRole('button', { name: 'Set up' }).click();
  await page.getByLabel('Your password').fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('New PIN (6 to 12 digits)').fill(pin);
  await page.getByLabel('New PIN again').fill(pin);
  await page.getByRole('button', { name: 'Save PIN' }).click();
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible();
  await page.goto(url);
  await expect(page.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

const leaveForADay = (page: Page) =>
  page.evaluate(() => localStorage.setItem('ccad-last-activity', String(Date.now() - 24 * 60 * 60_000)));

When('nobody has touched this browser for a day', async ({ page }) => {
  await leaveForADay(page);
});

Then("the board should say it won't lock until the connection is back", async ({ page }) => {
  // Longer than the lock's own check, so it had the chance to lock.
  await page.waitForTimeout(12_000);
  await expect(page.getByTestId('idle-lock')).toBeHidden();
  await status(page).click();
  await expect(page.getByTestId('idle-lock-waiting')).toBeVisible();
  await page.keyboard.press('Escape');
  // Looking was a touch, which rightly restarts the lock's clock.
  await leaveForADay(page);
});

Then('the board should be locked', async ({ page }) => {
  // Up to two of the lock's checks: Firestore takes a moment to notice the connection is back.
  await expect(page.getByTestId('idle-lock')).toBeVisible({ timeout: 25_000 });
});

When('I enter the offline PIN {string}', async ({ page }, pin: string) => {
  const lock = page.getByTestId('idle-lock');
  await lock.getByLabel('Offline PIN').fill(pin);
  await lock.getByRole('button', { name: 'Unlock' }).click();
});

Then('the lock should say {string}', async ({ page }, text: string) => {
  await expect(page.getByTestId('idle-lock')).toContainText(text);
});

Then('the board should be unlocked', async ({ page }) => {
  await expect(page.getByTestId('idle-lock')).toBeHidden();
});

Then('a notice should say {string}', async ({ page }, text: string) => {
  await expect(page.getByTestId('board-status-notice')).toContainText(text);
});

When('the board is ready for no connection', async ({ page }) => {
  await status(page).click();
  const panel = page.getByTestId('board-status-panel');
  await expect(panel).toContainText('opens and reloads offline', { timeout: 60_000 });
  await expect(panel).toContainText('Event saved on this computer');
  // Saves are a few seconds apart; the last change has to be in one.
  await page.waitForTimeout(4000);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  // The browser's own cache may still hold the app's files and hide one missing from the saved copy.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.clearBrowserCache');
  await cdp.detach();
});

When('I log another call at {string}', async ({ page }, location: string) => {
  await logCall(page, location);
});

Then('I should see calls at {string} and {string}', async ({ page }, one: string, two: string) => {
  await expect(page.getByText(one)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(two)).toBeVisible();
});

When('I go to {string}', async ({ page }, path: string) => {
  await page.goto(path);
});

Then('the no-connection page should list my event', async ({ page }) => {
  await expect(page.getByTestId('offline-page').getByRole('listitem')).toHaveCount(1);
});

When('I open the event from the no-connection page', async ({ page }) => {
  await page.getByTestId('offline-page').getByRole('listitem').getByRole('link').click();
  await expect(page.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

Given('another dispatcher has the same event open', async ({ page, browser }) => {
  const context = await browser.newContext({ storageState: await page.context().storageState(), baseURL: new URL(page.url()).origin });
  const other = await context.newPage();
  others.set(page, other);
  await other.goto(page.url());
  await expect(other.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

When('the other dispatcher logs a call at {string}', async ({ page }, location: string) => {
  const other = others.get(page)!;
  await logCall(other, location);
  await expect(status(other)).toHaveAttribute('aria-label', 'Status: Connected');
  // Saved, not only shown.
  await other.reload();
  await expect(other.getByText(location)).toBeVisible({ timeout: 15_000 });
  await other.context().close();
});

When('I sign out from the board', async ({ page }) => {
  await page.getByRole('button', { name: 'Open profile menu' }).click();
  await page.getByRole('menuitem', { name: 'Logout' }).click();
  await page.waitForURL((url) => url.pathname === '/');
});

Then('no event should be saved on this computer', async ({ page }) => {
  const saved = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const request = indexedDB.open('ccad-offline');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const all = request.result.transaction('events').objectStore('events').count();
            all.onsuccess = () => resolve(all.result);
          };
        }),
    );
  await expect.poll(saved).toBe(0);
  // Nothing puts it back later either.
  await page.waitForTimeout(4000);
  expect(await saved()).toBe(0);
});

Then('I should still be able to end the event', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'End Event' }).or(page.getByRole('link', { name: 'End Event' })).first()).toBeVisible();
});

When('this browser refuses to protect storage', async ({ page }) => {
  await page.evaluate(() => {
    navigator.storage.persist = async () => false;
  });
});

When('I ask to protect the saved event', async ({ page }) => {
  await page.getByTestId('board-status').click();
  await page.getByRole('button', { name: 'Protect' }).click();
});

Then('I should be pointed to the page on protecting events', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Details' })).toHaveAttribute('href', /crowdcad\.org\/docs\/protecting-events/);
});
