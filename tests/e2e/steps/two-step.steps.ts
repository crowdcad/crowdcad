import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures';
import { uniqueSuffix } from '../helpers/unique';
import { NAV_TIMEOUT } from '../timeouts';
import { createPocketbaseUser } from '../helpers/pocketbase-user';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { codeAt } = require('../../../pb_hooks/two-step/totp.js') as { codeAt: (secret: string, step: number) => string };

const { Given, When, Then } = createBdd(test);
export const PASSWORD = 'TwoStepE2e123!';

/** The code `ahead` steps from now: each works once, and the server takes one step either side. */
const code = (secret: string, ahead = 0) => codeAt(secret, Math.floor(Date.now() / 30_000) + ahead);

async function enterPassword(page: Page, email: string, password = PASSWORD) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign In' }).first().click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Email Address', { exact: true }).fill(email);
  await modal.getByLabel('Password', { exact: true }).fill(password);
  await modal.getByRole('button', { name: 'Login', exact: true }).click();
}

Given('I sign in as a new member', async ({ page, scenarioState }) => {
  scenarioState.email = `two-step-${uniqueSuffix()}@crowdcad.test`;
  scenarioState.uid = await createPocketbaseUser(scenarioState.email, PASSWORD);
  await enterPassword(page, scenarioState.email);
  await page.waitForURL(/venues\/selection/, { timeout: NAV_TIMEOUT });
});

Given('I sign in as a new admin', async ({ page, scenarioState }) => {
  scenarioState.member = `member-${uniqueSuffix()}@crowdcad.test`;
  await createPocketbaseUser(scenarioState.member, PASSWORD);
  const admin = `admin-${uniqueSuffix()}@crowdcad.test`;
  scenarioState.uid = await createPocketbaseUser(admin, PASSWORD, { isAdmin: true });
  await enterPassword(page, admin);
  await page.waitForURL(/venues\/selection/, { timeout: NAV_TIMEOUT });
});

When('I set up an authenticator app in my profile', async ({ page, scenarioState }) => {
  await page.goto('/profile');
  const card = page.getByTestId('two-step-card');
  await card.getByRole('button', { name: 'Set up' }).click();
  await card.getByLabel('Your password').fill(PASSWORD);
  await card.getByRole('button', { name: 'Continue' }).click();
  await expect(card.getByRole('img', { name: /QR code/ })).toBeVisible();
  scenarioState.secret = (await card.getByTestId('totp-secret').innerText()).trim();
  // The previous step's code, so the current one is still unused for signing in.
  await card.getByLabel('Code', { exact: true }).fill(code(scenarioState.secret, -1));
  await card.getByRole('button', { name: 'Turn on' }).click();
});

Then('I am given 10 recovery codes to save', async ({ page, scenarioState }) => {
  const codes = page.getByTestId('recovery-codes');
  await expect(codes.getByRole('listitem')).toHaveCount(10);
  scenarioState.recovery = await codes.getByRole('listitem').first().innerText();
  await codes.getByRole('button', { name: "I've saved them" }).click();
  await expect(page.getByTestId('two-step-card').getByText('10 recovery codes left')).toBeVisible();
});

When('I sign out and back in with my password', async ({ page, scenarioState }) => {
  await page.evaluate(() => localStorage.removeItem('pocketbase_auth'));
  await enterPassword(page, scenarioState.email);
});

Then('I am asked for a code', async ({ page }) => {
  await expect(page.getByRole('dialog').getByText('Enter the code from your authenticator app')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('pocketbase_auth'))).toBeNull();
});

const enter = async (page: Page, value: string) => {
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Code', { exact: true }).fill(value);
  await modal.getByRole('button', { name: 'Verify' }).click();
};

When('I enter the code from my authenticator app', async ({ page, scenarioState }) => enter(page, code(scenarioState.secret, 1)));
When('I enter one of my recovery codes', async ({ page, scenarioState }) => enter(page, scenarioState.recovery));

Then('I am signed in', async ({ page }) => {
  await page.waitForURL(/venues\/selection/, { timeout: NAV_TIMEOUT });
});

When('I make a password reset link for a member', async ({ page, scenarioState }) => {
  await page.goto('/settings');
  await page.getByLabel('Search by name or email').fill(scenarioState.member);
  await page.getByRole('button', { name: `Help ${scenarioState.member} sign in` }).click();
  const dialog = page.getByTestId('member-sign-in-help');
  await dialog.getByLabel('Your password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Make a link' }).click();
  scenarioState.link = (await dialog.getByTestId('reset-link').innerText()).trim();
});

Then('the member can choose a new password with it', async ({ browser, page, scenarioState }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL: new URL(page.url()).origin });
  const theirs = await context.newPage();
  await theirs.goto(scenarioState.link);
  await theirs.getByPlaceholder('Enter new password').fill('Changed1E2e123!');
  await theirs.getByPlaceholder('Confirm new password').fill('Changed1E2e123!');
  await theirs.getByRole('button', { name: 'Reset Password' }).click();
  await expect(theirs.getByText('Your password has been updated')).toBeVisible();
  await enterPassword(theirs, scenarioState.member, 'Changed1E2e123!');
  await theirs.waitForURL(/venues\/selection/, { timeout: NAV_TIMEOUT });
  await context.close();
});
