import { readFileSync } from 'node:fs';
import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures';
import { createPocketbaseRecord, deletePocketbaseRecord, pocketbaseRecordExists } from '../helpers/pocketbase-user';
import { PASSWORD } from './two-step.steps';

const { Given, When, Then } = createBdd(test);

async function deleteAccount(page: Page, password: string) {
  await page.getByRole('button', { name: 'Delete Account' }).first().click();
  await page.getByLabel('Your password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Delete Account' }).last().click();
}

When('I try to delete my account with the password {string}', async ({ page }, password: string) => {
  await page.goto('/profile');
  await deleteAccount(page, password);
});

Then('I am told the password is wrong and my account is still there', async ({ page, scenarioState }) => {
  await expect(page.getByText('Incorrect password')).toBeVisible();
  expect(await pocketbaseRecordExists('users', scenarioState.uid)).toBe(true);
});

When('I delete my account with my own password', async ({ page }) => deleteAccount(page, PASSWORD));

Then('my account is gone', async ({ scenarioState }) => {
  await expect.poll(() => pocketbaseRecordExists('users', scenarioState.uid)).toBe(false);
});

When('I change my password', async ({ page }) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Change Password' }).click();
  await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill('Changed1E2e123!');
  await page.getByLabel('Confirm new password', { exact: true }).fill('Changed1E2e123!');
  await page.getByRole('button', { name: 'Update Password' }).click();
  await expect(page.getByText('Password updated successfully.')).toBeVisible();
});

Then('I should still be signed in after a reload', async ({ page }) => {
  // The export reads from the server, which refuses a session the password change ended.
  await page.reload();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Data' }).click()]);
  const data = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(data.profile).not.toBeNull();
});

const event = (userId: string, extra: Record<string, unknown>) => ({ userId, date: '2026-12-20', staff: [], supervisor: [], calls: [], ...extra });

Given('I own an event and a venue', async ({ scenarioState }) => {
  const log = [{ timestamp: Date.now(), message: '1200 - Posted at Gate 4' }];
  await createPocketbaseRecord('events', event(scenarioState.uid, { name: 'My event', ended: false, staff: [{ team: 'Alpha', status: 'Available', location: 'Roaming', members: [], log }] }));
  await createPocketbaseRecord('venues', { userId: scenarioState.uid, name: 'My venue' });
});

When('I export my data', async ({ page, scenarioState }) => {
  await page.goto('/profile');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Data' }).click()]);
  scenarioState.file = readFileSync(await download.path(), 'utf8');
});

Then("the file has the event's full record and the venue", async ({ scenarioState }) => {
  const data = JSON.parse(scenarioState.file);
  expect(data.events).toHaveLength(1);
  expect(data.events[0]).toMatchObject({ format: 'crowdcad.event-record', event: { name: 'My event' } });
  expect(data.events[0].event.staff[0].log[0].message).toContain('Gate 4');
  expect(data.venues).toMatchObject([{ name: 'My venue' }]);
});

Given('I own an event that ended {int} days ago', async ({ scenarioState }, days: number) => {
  // Nobody has saved the setting yet. 10 years, so other tests' ended events are never due.
  await deletePocketbaseRecord('settings', 'recordretention');
  scenarioState.eventId = await createPocketbaseRecord('events', event(scenarioState.uid, { name: 'Long over', ended: true, endedAt: Date.now() - days * 86_400_000 }));
});

When('I delete ended events older than 3650 days', async ({ page }) => {
  await page.goto('/settings');
  const block = page.getByTestId('admin-records-section');
  // It used to stay hidden for 30 seconds until the setting had been saved once.
  await expect(block).toBeVisible({ timeout: 10_000 });
  await block.getByLabel('Delete ended events').click({ force: true });
  await block.getByTestId('retention-days').fill('3650');
  await block.getByTestId('retention-save').click();
  await block.getByTestId('retention-check').click();
  await expect(block.getByTestId('retention-report')).toContainText('Long over');
  await block.getByTestId('retention-purge').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete events' }).click();
  await expect(block.getByText(/Deleted \d+ event/)).toBeVisible();
});

Then('that event is gone', async ({ scenarioState }) => {
  expect(await pocketbaseRecordExists('events', scenarioState.eventId)).toBe(false);
});

When('I download all records', async ({ page, scenarioState }) => {
  await page.goto('/settings');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('records-download-all').click()]);
  expect(download.suggestedFilename()).toMatch(/^CrowdCAD_All_Records_/);
  scenarioState.file = readFileSync(await download.path(), 'utf8');
});

Then("the file has everyone's events, the venues and the accounts", async ({ scenarioState }) => {
  const data = JSON.parse(scenarioState.file);
  const mine = data.events.find((e: { event: { userId: string } }) => e.event.userId === scenarioState.uid);
  expect(mine).toMatchObject({ format: 'crowdcad.event-record', event: { name: 'My event' } });
  expect(data.venues.some((v: { userId: string }) => v.userId === scenarioState.uid)).toBe(true);
  expect(data.accounts.some((a: { email: string }) => a.email === scenarioState.member)).toBe(true);
  expect(data.auditLog.length).toBeGreaterThan(0);
  expect(scenarioState.file).not.toMatch(/"(password|tokenKey|passwordHash)"/);
});

// Other tests share this server, so it's never cleared here: src/lib/records/clearAll.integration.test.ts does that.
When('I start clearing all data with a wrong password', async ({ page }) => {
  await page.getByTestId('records-clear-all').click();
  const dialog = page.getByTestId('records-clear-dialog');
  await expect(dialog.getByText(/This permanently deletes \d/)).toBeVisible();
  await dialog.getByLabel('Your password').fill('not-my-password');
  await dialog.getByRole('button', { name: 'Clear all data' }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'not right' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

Then('nothing is cleared', async ({ scenarioState }) => {
  const mine = JSON.parse(scenarioState.file).events.find((e: { event: { userId: string } }) => e.event.userId === scenarioState.uid);
  expect(await pocketbaseRecordExists('events', mine.eventId)).toBe(true);
});

When('I ask the server to clear all data', async ({ page, scenarioState }) => {
  scenarioState.status = String(
    await page.evaluate(async () => {
      const { token } = JSON.parse(localStorage.getItem('pocketbase_auth')!) as { token: string };
      // A dry run: if the check were missing, this would still delete nothing.
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'clear', dryRun: true }),
      });
      return res.status;
    }),
  );
});

Then('the server refuses', async ({ scenarioState }) => {
  expect(scenarioState.status).toBe('403');
});
