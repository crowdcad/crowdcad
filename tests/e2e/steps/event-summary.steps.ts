import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';
import { NAV_TIMEOUT } from '../timeouts';
import { uniqueSuffix } from '../helpers/unique';

const { Given, When, Then } = createBdd(test);

/**
 * Background step: creates a venue, starts an event, adds a team, logs a call
 * through the full lifecycle (En Route → Transporting → Delivered), then opens
 * the event summary modal and clicks "View Full Summary" to navigate to the
 * summary page.
 */
Given('I have ended an event and am on the summary page', async ({ page }) => {
  // 1. Create a venue
  const venueName = `Summary-Venue-${uniqueSuffix()}`;
  await page.goto('/venues/management', { timeout: NAV_TIMEOUT });
  await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(venueName);
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });

  // 2. Select venue and start event
  await page.getByRole('region', { name: 'Venue list' }).getByText(venueName, { exact: true }).click();
  await page.getByRole('button', { name: 'Start now' }).click();
  await page.waitForURL(/\/events\/.*\/create/, { timeout: 10_000 });

  // 3. Name and launch the event
  await page.getByPlaceholder('Enter event name').fill(`Summary Event ${uniqueSuffix()}`);
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Event' }).click();
  await page.waitForURL(/\/events\/.*\/dispatch/, { timeout: NAV_TIMEOUT });
  await page.locator('[aria-label="Select section"]').waitFor({ state: 'visible', timeout: 10_000 });

  // 4. Add a team
  await page.getByRole('button', { name: 'Add Team or Supervisor' }).first().click();
  await page.getByRole('menuitem', { name: 'Add Team' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Team' });
  await dialog.getByLabel('Team name').fill('SummaryTeam');
  await dialog.getByLabel('Member name').fill('Test User');
  await dialog.locator('[aria-label="Certification"]').click();
  await page.locator('[role="listbox"]').getByText('CPR', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Save & close' }).click();
  // Named locator avoids a strict-mode clash with the Certification Select's
  // own popover, which also carries role="dialog" and can briefly linger in
  // the DOM mid-unmount after the parent modal closes.
  await expect(page.getByRole('dialog', { name: 'Add New Team' })).not.toBeVisible();

  // 5. Log a call assigned to the team
  // Named locator avoids a strict-mode clash with the Location field's own
  // Autocomplete popover, which also carries role="dialog" and opens
  // immediately (it autofocuses on a fresh call) alongside the modal itself.
  await page.getByTestId('add-call-button').click();
  await expect(page.getByRole('dialog', { name: 'Add Call' })).toBeVisible();
  const callDialog = page.getByRole('dialog', { name: 'Add Call' });
  await callDialog.getByRole('combobox', { name: 'Location' }).fill('Main Stage');
  await callDialog.getByLabel('Chief Complaint').fill('Test Complaint');
  await callDialog.locator('[aria-label="Assign Team"]').click();
  await page.locator('[role="listbox"]').getByText('SummaryTeam').click();
  await callDialog.getByRole('button', { name: 'Submit' }).click();

  // 6. Progress through call lifecycle: En Route → Transporting → Delivered
  await page.getByTestId('team-chip-SummaryTeam').locator('button').first().click();
  await page.getByRole('menuitem', { name: 'Transporting to' }).click();
  await page.getByTestId('team-chip-SummaryTeam').locator('button').first().click();
  await page.getByRole('menuitem', { name: 'Delivered' }).click();

  // 7. Open the event summary modal and navigate to the full summary page
  await page.getByRole('button', { name: 'Event Summary' }).click();
  const summary = page.getByRole('dialog', { name: 'Event Summary' });
  await expect(summary).toBeVisible();
  await summary.getByRole('button', { name: 'View Full Summary' }).click();
  await page.waitForURL(/\/events\/.*\/summary/, { timeout: NAV_TIMEOUT });
});

// Staff Logs toggle
When('I click the staff logs show button', async ({ page }) => {
  // The charts above load late and push this button down: a press begun before then misses it.
  await expect(page.getByText('Loading charts...')).toHaveCount(0);
  // "Staff Logs" is in a <span> inside a <div>; go up two levels to reach the
  // flex container that also holds the Show button as a sibling div's child.
  const staffSection = page.locator('text=Staff Logs').locator('../..');
  await staffSection.getByRole('button', { name: 'Show' }).click();
});

Then('I should see staff log entries', async ({ page }) => {
  // After expanding, we should see team name "SummaryTeam" in the staff logs.
  // Use the heading (h4) to avoid a strict-mode violation with the nav span that
  // also contains the team name.
  await expect(page.getByRole('heading', { name: 'SummaryTeam' })).toBeVisible();
});

// Call Logs toggle
When('I click the call logs show button', async ({ page }) => {
  const callSection = page.locator('text=Call Logs').locator('../..');
  await callSection.getByRole('button', { name: 'Show' }).click();
});

Then('I should see call log entries', async ({ page }) => {
  // After expanding, we should see the complaint in the call header.
  // Use exact match on the heading div to avoid a strict-mode violation with the
  // log-entry line that also contains the complaint text.
  await expect(page.getByText('Call #1 — Test Complaint', { exact: true })).toBeVisible();
});

// CSV download — set up the listener before clicking to avoid a race condition
// The summary's Export panel (SummaryExport.tsx).
When('I open the summary\'s export on {string}', async ({ page }, tab: string) => {
  await page.getByTestId('summary-export').click();
  await page.getByTestId('summary-export-panel').getByRole('tab', { name: tab }).click();
});

When('I turn on Anonymize', async ({ page }) => {
  await page.getByTestId('summary-export-anonymize').click();
});

Then('downloading should give a file ending {string}', async ({ page }, ending: string) => {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), page.getByTestId('summary-export-download').click()]);
  expect(download.suggestedFilename().endsWith(ending)).toBe(true);
});

Then('downloading should give a file matching {string}', async ({ page }, part: string) => {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), page.getByTestId('summary-export-download').click()]);
  expect(download.suggestedFilename()).toContain(part);
});

// Attendance and chief complaint categories (src/lib/complaintCategories.ts).
When('I enter an attendance of {string}', async ({ page }, value: string) => {
  const input = page.getByTestId('attendance-input');
  await input.fill(value);
  await input.press('Enter');
});

Then('calls per 1,000 attendees should show {string}', async ({ page }, value: string) => {
  await expect(page.getByTestId('calls-per-thousand')).toHaveText(value);
});

Then('after a reload calls per 1,000 attendees should show {string}', async ({ page }, value: string) => {
  await page.reload();
  await expect(page.getByTestId('calls-per-thousand')).toHaveText(value, { timeout: 15_000 });
});

When('I open the chief complaint review', async ({ page }) => {
  await page.getByTestId('complaint-review-toggle').click();
  await expect(page.getByTestId('complaint-review')).toBeVisible();
});

When('I set the category of {string} to {string}', async ({ page }, complaint: string, category: string) => {
  await page.getByTestId(`complaint-review-category-${complaint}`).click();
  await page.getByRole('option', { name: category, exact: true }).click();
});

const expectSet = async (page: import('@playwright/test').Page, complaint: string, category: string) => {
  await expect(page.getByTestId(`complaint-review-category-${complaint}`)).toContainText(category, { timeout: 15_000 });
  await expect(page.getByTestId(`complaint-review-undo-${complaint}`)).toHaveText('Set');
};

Then('the review should show {string} as set to {string}', async ({ page }, complaint: string, category: string) => {
  await expectSet(page, complaint, category);
});

Then('after a reload the review should show {string} as set to {string}', async ({ page }, complaint: string, category: string) => {
  await page.reload();
  await page.getByTestId('complaint-review-toggle').click();
  await expectSet(page, complaint, category);
});
