import path from 'node:path';
import { createBdd } from 'playwright-bdd';
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { openEventAt } from '../helpers/create-event';
import { uniqueSuffix } from '../helpers/unique';
import { NAV_TIMEOUT } from '../timeouts';

const { Given, When, Then } = createBdd(test);

const MAPS = 'https://tiles.openfreemap.org/';
/** Labels and lines from one vector source, as the real styles have. */
const STYLE = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: `${MAPS}planet` } },
  glyphs: `${MAPS}fonts/{fontstack}/{range}.pbf`,
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#446688' } },
    { id: 'roads', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
    { id: 'names', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name}', 'text-font': ['Noto Sans Regular'] } },
  ],
};

async function mapService(page: Page, up: boolean) {
  await page.context().unroute(`${MAPS}**`);
  await page.context().route(`${MAPS}**`, (route) => {
    if (!up) return route.abort('internetdisconnected');
    const { pathname } = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (pathname.startsWith('/styles/')) return route.fulfill({ json: STYLE, headers });
    // The real index names the build in its addresses.
    if (pathname === '/planet') return route.fulfill({ json: { tilejson: '3.0.0', tiles: [`${MAPS}planet/20261220_080001_pt/{z}/{x}/{y}.pbf`], maxzoom: 14 }, headers });
    // An empty square (or set of letters) is a valid one.
    return route.fulfill({ body: '', headers });
  });
}

async function startVenue(page: Page): Promise<string> {
  const name = `Offline-Venue-${uniqueSuffix()}`;
  await page.goto('/venues/management', { timeout: NAV_TIMEOUT });
  await page.getByPlaceholder('e.g., Convention Center Hall A').fill(name);
  await page.getByRole('button', { name: /^Map:/ }).click();
  return name;
}

async function createVenue(page: Page) {
  await page.getByRole('button', { name: 'Create Venue' }).click();
  await page.waitForURL('/venues/selection', { timeout: NAV_TIMEOUT });
}

Given('the map service answers', async ({ page }) => mapService(page, true));
When('the map service stops answering', async ({ page }) => mapService(page, false));

When('I set up a venue drawn on the real map with offline maps on', async ({ page, scenarioState }) => {
  scenarioState.venueName = await startVenue(page);
  const search = page.getByLabel('Find a place or coordinates (press Enter)');
  await search.fill('37.7694, -122.4862');
  // The square the venue is in: asked for once the map has got there. Then it settles.
  const arrived = page.context().waitForEvent('request', { predicate: (r) => /\/14\/2617\/\d+\.pbf/.test(r.url()), timeout: 30_000 });
  await search.press('Enter');
  await arrived;
  await page.waitForTimeout(1500);
  const box = (await page.locator('.maplibregl-canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  for (const [dx, dy] of [[-80, -60], [80, -60], [0, 70]]) {
    await page.mouse.click(x + dx!, y + dy!);
    // Two quick clicks would zoom the map.
    await page.waitForTimeout(400);
  }
  await page.getByRole('button', { name: 'Complete the area' }).click();
  await expect(page.getByText('Area complete with 3 points.')).toBeVisible();
  await page.getByRole('button', { name: /^Review:/ }).click();
  const row = page.getByTestId('offline-maps');
  await expect(row).toContainText('Recommended');
  await row.getByRole('switch').click();
  await expect(row).toContainText('Saved on this computer', { timeout: 30_000 });
  await createVenue(page);
});

When('I set up a venue with the map image {string}', async ({ page, scenarioState }, file: string) => {
  scenarioState.venueName = await startVenue(page);
  await page.getByTestId('map-file-input').setInputFiles(path.join(__dirname, '..', file));
  await expect(page.getByAltText('Venue map')).toBeVisible();
  await page.getByRole('button', { name: /^Review:/ }).click();
  await createVenue(page);
});

When('I open an event there', async ({ page, scenarioState }) => {
  await openEventAt(page, scenarioState.venueName!);
});

Then('the board status should list {string}', async ({ page }, text: string) => {
  await page.getByTestId('board-status').click();
  await expect(page.getByTestId('board-status-panel')).toContainText(text, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('board-status-panel')).toBeHidden();
});

When("I open the board's map", async ({ page }) => {
  await page.getByTestId('map-tab-button').click();
  await expect(page.getByTestId('venue-map-tab')).toBeVisible();
});

Then('the street map should load', async ({ page }) => {
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  // The saved style's colour, read off the screen: the map drew, rather than only not failing.
  await expect
    .poll(async () => {
      const shot = (await page.locator('.maplibregl-canvas').first().screenshot()).toString('base64');
      return page.evaluate(async (png) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const canvas = new OffscreenCanvas(1, 1).getContext('2d')!;
        canvas.drawImage(bitmap, -20, -20);
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).join();
      }, shot);
    }, { timeout: 15_000 })
    .toBe('68,102,136');
  await expect(page.getByText('Basemap unavailable')).toBeHidden();
});

Then('the street map should be unavailable', async ({ page }) => {
  await expect(page.getByText('Basemap unavailable')).toBeVisible({ timeout: 15_000 });
});

When('this computer has no saved maps', async ({ page }) => {
  // Leaving the board lets go of the storage, which can't be deleted while in use.
  const url = page.url();
  await page.goto('/crowdcad-loader.svg');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('ccad-maps');
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      }),
  );
  await page.goto(url);
  await expect(page.getByTestId('add-call-button')).toBeVisible({ timeout: 15_000 });
});

When('I save the street maps from the board status', async ({ page }) => {
  await page.getByTestId('board-status').click();
  const panel = page.getByTestId('board-status-panel');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel).toContainText('Street maps saved', { timeout: 30_000 });
  await page.keyboard.press('Escape');
});

Then("the offline maps switch should be off and explain what's missing", async ({ page }) => {
  const row = page.getByTestId('offline-maps');
  await expect(row.getByRole('switch')).toBeDisabled();
  await expect(row).toContainText('draw your venue’s area');
});

Then("the venue's map image should show", async ({ page }) => {
  const image = page.getByTestId('venue-map-tab').locator('img').first();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
});
