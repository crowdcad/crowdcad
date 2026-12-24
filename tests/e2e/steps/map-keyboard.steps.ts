import { createBdd } from 'playwright-bdd';
import { expect } from '@playwright/test';
import { test } from '../fixtures';

const { When, Then } = createBdd(test);

// No mouse in these steps: focus and keys only.

When('I start {string} from the keyboard', async ({ page }, name: string) => {
  await page.getByRole('button', { name }).focus();
  await page.keyboard.press('Enter');
  // Starting to place leads straight to the map.
  await expect(page.getByTestId('image-crosshair')).toBeFocused();
});

When('I press {string} {int} times and {string} on the image map', async ({ page }, key: string, times: number, then: string) => {
  await expect(page.getByTestId('image-crosshair')).toBeFocused();
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
  await page.keyboard.press(then);
});

When('I press {string} {int} times and {string} on the live map', async ({ page }, key: string, times: number, then: string) => {
  const map = page.getByRole('application', { name: /^Map\./ });
  await map.focus();
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
  await page.keyboard.press(then);
});

When('I type the marker name {string} and press Enter', async ({ page }, name: string) => {
  await expect(page.getByPlaceholder('Location name')).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
});

Then('the image map should have keyboard focus', async ({ page }) => {
  await expect(page.getByTestId('image-crosshair')).toBeFocused();
});

When('I move {string} with {string} pressed {int} times', async ({ page }, name: string, key: string, times: number) => {
  await page.getByRole('button', { name: `Move ${name} on the map` }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('image-crosshair')).toBeFocused();
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
  await page.keyboard.press('Enter');
});

Then('the marker {string} should be at {int}% across and {int}% down', async ({ page }, name: string, x: number, y: number) => {
  const marker = page.getByRole('img', { name, exact: true });
  const [m, map] = [await marker.boundingBox(), await page.getByAltText('Venue map').boundingBox()];
  if (!m || !map) throw new Error('No marker or map on screen');
  expect(Math.abs(((m.x + m.width / 2 - map.x) / map.width) * 100 - x)).toBeLessThan(1.5);
  expect(Math.abs(((m.y + m.height / 2 - map.y) / map.height) * 100 - y)).toBeLessThan(1.5);
});

Then('the {string} move button should have focus', async ({ page }, name: string) => {
  await expect(page.getByRole('button', { name: `Move ${name} on the map` })).toBeFocused();
});

When('I press the {string} key', async ({ page }, key: string) => {
  await page.keyboard.press(key);
});

When('I press the finish area button from the keyboard', async ({ page }) => {
  await page.getByTestId('finish-area').focus();
  await page.keyboard.press('Enter');
});

When('I open the Lite map step for {string}', async ({ page }, name: string) => {
  const next = page.getByRole('button', { name: /^Continue/ });
  // The page reloads its form once the new event has an id; anything typed before that is lost.
  await page.waitForURL(/eventId=/);
  await expect(async () => {
    await page.locator('main input[type=text]').first().fill(name);
    await expect(next).toBeEnabled({ timeout: 1_000 });
  }).toPass();
  await next.click();
  await expect(page.getByRole('application', { name: /^Map\./ })).toBeVisible();
});
