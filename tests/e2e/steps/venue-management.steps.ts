import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';
import { NAV_TIMEOUT } from '../timeouts';
import { uniqueSuffix } from '../helpers/unique';

const { When, Then } = createBdd(test);

// ── Wizard step navigation ──────────────────────────────────────────────────────
// Each step's progress dot carries an accessible name of "<label>: <state>"
// (see StepProgress) — a completed or current step's dot is clickable and
// jumps straight there without losing data already entered on other steps.

When('I go to the {string} venue step', async ({ page }, label: string) => {
  await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
});

// ── Form field assertions ──────────────────────────────────────────────────────

Then('I should see the venue name input', async ({ page }) => {
  await expect(page.getByPlaceholder('e.g., Convention Center Hall A')).toBeVisible();
});

Then('the venue name input should show {string}', async ({ page }, name: string) => {
  await expect(page.getByPlaceholder('e.g., Convention Center Hall A')).toHaveValue(name);
});

Then('I should see the location name input', async ({ page }) => {
  await expect(page.getByPlaceholder('e.g., Main Entrance')).toBeVisible();
});

Then('I should see the equipment name input', async ({ page }) => {
  await expect(page.getByPlaceholder('e.g., Gurney 1')).toBeVisible();
});

Then('I should see the layer name input', async ({ page }) => {
  await expect(page.getByPlaceholder('Layer name')).toBeVisible();
});

// ── Venue name field interaction ───────────────────────────────────────────────

When('I fill the venue name with {string}', async ({ page }, name: string) => {
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(name);
});

When('I clear the venue name', async ({ page }) => {
  await page.getByPlaceholder('e.g., Convention Center Hall A').clear();
});

// ── Venue creation with unique name ───────────────────────────────────────────

When('I create a venue with a unique name', async ({ page, scenarioState }) => {
  scenarioState.createdVenueName = `Playwright-Venue-${uniqueSuffix()}`;
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(scenarioState.createdVenueName);
  // Best-effort: gives the auth token validation a moment to settle before
  // submitting, but doesn't hard-fail — a backend with an open real-time
  // channel (e.g. Firestore's Listen/Write long-poll) never reaches true idle.
  await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });
});

Then('the newly created venue should be visible', async ({ page, scenarioState }) => {
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueName, { exact: true })).toBeVisible();
});

// ── Two-venue search filter scenario ──────────────────────────────────────────

When('I create two venues with unique names', async ({ page, scenarioState }) => {
  const suffix = uniqueSuffix();
  scenarioState.createdVenueNameA = `Alpha-${suffix}`;
  scenarioState.createdVenueNameB = `Beta-${suffix}`;

  for (const name of [scenarioState.createdVenueNameA, scenarioState.createdVenueNameB]) {
    await page.goto('/venues/management', { timeout: 15_000 });
    await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
    await page.getByPlaceholder('e.g., Convention Center Hall A').fill(name);
    await page.getByRole('button', { name: /^Review:/ }).click();
    await page.getByRole('button', { name: 'Create Venue' }).click();
    await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });
  }
});

Then('both created venues should be visible', async ({ page, scenarioState }) => {
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameA, { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameB, { exact: true })).toBeVisible();
});

When('I search for the first venue', async ({ page, scenarioState }) => {
  await page.getByPlaceholder('Search venues...').fill(scenarioState.createdVenueNameA);
});

Then('only the first venue should be visible', async ({ page, scenarioState }) => {
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameA, { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameB, { exact: true })).not.toBeVisible();
});

When('I clear the search', async ({ page }) => {
  await page.getByPlaceholder('Search venues...').fill('');
});

When('I search for {string}', async ({ page }, term: string) => {
  await page.getByPlaceholder('Search venues...').fill(term);
});

Then('neither created venue should be visible', async ({ page, scenarioState }) => {
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameA, { exact: true })).not.toBeVisible();
  await expect(page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.createdVenueNameB, { exact: true })).not.toBeVisible();
});

// ── Location and equipment item addition ───────────────────────────────────────

When('I add a location named {string}', async ({ page }, name: string) => {
  await page.getByPlaceholder('e.g., Main Entrance').fill(name);
  await page.keyboard.press('Enter');
});

When('I add equipment named {string}', async ({ page }, name: string) => {
  await page.getByPlaceholder('e.g., Gurney 1').fill(name);
  await page.keyboard.press('Enter');
});

// Location and equipment deletion — icon-only Trash2 buttons have no aria-label,
// so we locate the row containing the item text (by its stable data-testid,
// not layout classes that are free to change) and click its last button.

When('I delete the location {string}', async ({ page }, name: string) => {
  const row = page.getByTestId('location-row').filter({ hasText: name }).first();
  await row.locator('button').last().click();
});

When('I delete the equipment {string}', async ({ page }, name: string) => {
  const row = page.getByTestId('equipment-row').filter({ hasText: name }).first();
  await row.locator('button').last().click();
});

// ── Editing a saved venue ─────────────────────────────────────────────────────

When('I fill the venue name with a unique name', async ({ page, scenarioState }) => {
  scenarioState.createdVenueName = `Edit-Venue-${uniqueSuffix()}`;
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(scenarioState.createdVenueName);
});

When('I create the venue and edit it', async ({ page, scenarioState }) => {
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });
  const actions = page
    .getByRole('heading', { name: scenarioState.createdVenueName, level: 3 })
    .locator('xpath=ancestor::div[.//button[@aria-label="Venue actions"]][1]//button[@aria-label="Venue actions"]');
  // The list may still be settling after the save, which can close the menu.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await actions.click({ timeout: 2_000 });
    await page.getByRole('menuitem', { name: 'Edit' }).click({ timeout: 2_000 });
    await page.waitForURL(/venues\/management\?venueId=/, { timeout: 5_000 });
  }).toPass({ timeout: NAV_TIMEOUT });
  await expect(page.getByPlaceholder('e.g., Convention Center Hall A')).toHaveValue(scenarioState.createdVenueName, { timeout: NAV_TIMEOUT });
});

Then('the {string} venue step should be done', async ({ page }, label: string) => {
  await expect(page.getByRole('button', { name: `${label}: completed` })).toBeVisible();
});

Then('the {string} venue step should not be looked at yet', async ({ page }, label: string) => {
  await expect(page.getByRole('button', { name: `${label}: not looked at yet` })).toBeVisible();
});
