import path from 'node:path';
import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';
import { NAV_TIMEOUT, UPLOAD_TIMEOUT } from '../timeouts';
import { uniqueSuffix } from '../helpers/unique';

const { Given, When, Then } = createBdd(test);

Given('I have an event on the map image {string} with the places {string}', async ({ page }, filename: string, places: string) => {
  const venue = `Places-Venue-${uniqueSuffix()}`;
  await page.goto('/venues/management', { timeout: NAV_TIMEOUT });
  await expect(page).toHaveTitle('Venue setup | CrowdCAD');
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(venue);
  await page.getByRole('button', { name: /^Map:/ }).click();
  await page.getByTestId('map-file-input').setInputFiles(path.join(__dirname, '..', filename));
  const map = page.getByAltText('Venue map');
  await expect(map).toBeVisible();
  await page.getByRole('button', { name: 'Add Markers' }).click();
  for (const [i, name] of places.split(', ').entries()) {
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width * (0.2 + 0.25 * (i % 3)), box.y + box.height * (0.35 + 0.35 * Math.floor(i / 3)));
    await page.getByPlaceholder('Location name').fill(name);
    await page.getByRole('button', { name: 'Confirm' }).click();
  }
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: UPLOAD_TIMEOUT });
  await page.getByRole('region', { name: 'Venue list' }).getByText(venue, { exact: true }).click();
  await page.getByRole('button', { name: 'Start now' }).click();
  await page.waitForURL(/\/events\/.*\/create/, { timeout: NAV_TIMEOUT });
  await page.getByPlaceholder('Enter event name').fill(`Places Event ${uniqueSuffix()}`);
  await page.getByRole('button', { name: /^Review:/ }).click();
  await page.getByRole('button', { name: 'Create Event' }).click();
  await page.waitForURL(/\/events\/.*\/dispatch/, { timeout: NAV_TIMEOUT });
  await page.locator('[aria-label="Select section"]').waitFor({ state: 'visible', timeout: NAV_TIMEOUT });
});

When('I open the map tab', async ({ page }) => {
  await page.getByRole('button', { name: 'Map', exact: true }).first().click();
  await expect(page.getByTestId('venue-map-tab')).toBeVisible();
});

const place = (name: string) => `post-marker-${name}`;
Then('the map should show the place {string}', async ({ page }, name: string) => {
  await expect(page.getByTestId(place(name))).toBeVisible();
});
Then('the map should not show the place {string}', async ({ page }, name: string) => {
  await expect(page.getByTestId(place(name))).toHaveCount(0);
});

When("I hide {string} with the map's layers menu", async ({ page }, label: string) => {
  await page.getByTestId('map-layers-button').click();
  const menu = page.getByTestId('map-layers-menu');
  await menu.getByRole('checkbox', { name: label, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

When('I search the map for {string}', async ({ page }, name: string) => {
  await page.getByRole('combobox', { name: 'Search locations' }).fill(name);
  await page.getByRole('option', { name }).click();
});

Then('the event log should say {string}', async ({ page }, text: string) => {
  await expect(page.getByTestId('event-log').first()).toContainText(text);
});
