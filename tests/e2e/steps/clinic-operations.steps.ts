import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';

const { When, Then } = createBdd(test);

/**
 * Sets the clinic outcome for the most recent call in the clinic tracking table.
 * The clinic table shows a status dropdown button (default text "In Clinic") for
 * each unresolved call. This step clicks the first such button and selects the
 * requested outcome from the dropdown menu.
 */
When('I set the clinic outcome for the latest call to {string}', async ({ page }, outcome: string) => {
  // The clinic tracking table (desktop) renders a Button whose only text content is
  // "In Clinic" (no aria-label), so exact: true matches it without also matching the
  // team-card status button (which renders "Status\nIn Cl…" via two nested divs).
  const statusButton = page.getByRole('button', { name: 'In Clinic', exact: true }).first();
  await statusButton.click();
  // Select the outcome from the dropdown
  await page.getByRole('menuitem', { name: outcome }).click();
  // After setting an outcome the call moves to the resolved section (hidden by default).
  // Toggle "Show Resolved Clinic Calls" so the outcome text becomes visible.
  await page.getByTestId('clinic-resolved-toggle').first().click();
});

/** The outcome shows on the patient's row, so other text on the board can't match it. */
Then('the latest clinic patient should show {string}', async ({ page }, outcome: string) => {
  await expect(page.locator('[data-testid^="clinic-row-"]').first().getByText(outcome, { exact: true })).toBeVisible();
});
