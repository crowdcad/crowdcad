import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';
import { NAV_TIMEOUT } from '../timeouts';
import { uniqueSuffix } from '../helpers/unique';

const { Given, When, Then } = createBdd(test);

Given('I have a venue ready for event creation', async ({ page, scenarioState }) => {
  scenarioState.eventVenueName = `EC-Venue-${uniqueSuffix()}`;
  await page.goto('/venues/management', { timeout: NAV_TIMEOUT });
  await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(scenarioState.eventVenueName);
  // Add equipment so downstream event-creation scenarios can reach the
  // Equipment step, which now only appears when the venue actually has some.
  await page.getByRole('button', { name: /^Equipment:/ }).click();
  await page.getByPlaceholder('e.g., Gurney 1').fill('Gurney 1');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });
});

Given('I have started a new draft event from that venue', async ({ page, scenarioState }) => {
  const venueLink = page.getByRole('region', { name: 'Venue list' }).getByText(scenarioState.eventVenueName, { exact: true });
  await expect(venueLink).toBeVisible();
  await venueLink.click();
  await page.getByRole('button', { name: 'Start now' }).click();
  await page.waitForURL(/\/events\/.*\/create/, { timeout: 10_000 });
  await page.getByPlaceholder('Enter event name').waitFor({ state: 'visible', timeout: 10_000 });
});

When('I fill the event name with {string}', async ({ page }, name: string) => {
  await page.getByPlaceholder('Enter event name').fill(name);
});

Then('the event name input should show {string}', async ({ page }, name: string) => {
  await expect(page.getByPlaceholder('Enter event name')).toHaveValue(name);
});

// ── Wizard step navigation ──────────────────────────────────────────────────────
// Each step's progress dot carries an accessible name of "<label>: <state>"
// (see StepProgress) — a completed or current step's dot is clickable and
// jumps straight there without losing data already entered on other steps.

When('I go to the {string} step', async ({ page }, label: string) => {
  await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
});

When('I fill the surge limit with {string}', async ({ page }, value: string) => {
  await page.getByTestId('surge-limit-input').fill(value);
});

Then('the surge limit input should show {string}', async ({ page }, value: string) => {
  await expect(page.getByTestId('surge-limit-input')).toHaveValue(value);
});

When('I click the add team button', async ({ page }) => {
  await page.getByTestId('add-team-button').click();
});

// Typed key by key, like a person, so the name box's own Enter handling runs.
When('I type {string} in member name {int} and press Enter', async ({ page }, name: string, n: number) => {
  const box = page.getByRole('dialog').getByLabel('Member name').nth(n - 1);
  await box.click();
  await box.pressSequentially(name);
  await box.press('Enter');
});

Then('member name {int} should be {string}', async ({ page }, n: number, name: string) => {
  await expect(page.getByRole('dialog').getByLabel('Member name').nth(n - 1)).toHaveValue(name);
});

Then('member name {int} should be focused', async ({ page }, n: number) => {
  await expect(page.getByRole('dialog').getByLabel('Member name').nth(n - 1)).toBeFocused();
});

When('I select {string} from the {string} dropdown', async ({ page }, option: string, label: string) => {
  await page.getByRole('dialog').locator(`[aria-label="${label}"]`).click();
  // Wait for the HeroUI listbox portal to appear before clicking the option
  await page.locator('[role="listbox"]').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('[role="option"]', { hasText: option }).first().click();
});

// Supervisor management on the event creation page

When('I click the add event supervisor button', async ({ page }) => {
  // The icon-only Plus button has aria-label="Add Supervisor" in the Supervisors tab panel
  await page.getByLabel('Add Supervisor').click();
  await expect(page.getByRole('dialog', { name: 'Add New Supervisor' })).toBeVisible();
});

When('I fill the supervisor call sign with {string}', async ({ page }, callSign: string) => {
  await page.getByRole('dialog', { name: 'Add New Supervisor' }).getByLabel('Supervisor Call Sign').fill(callSign);
});

When('I select event supervisor certification {string}', async ({ page }, cert: string) => {
  await page.getByRole('dialog', { name: 'Add New Supervisor' }).locator('[aria-label="Certification"]').click();
  await page.locator('[role="listbox"]').getByText(cert, { exact: true }).click();
});
