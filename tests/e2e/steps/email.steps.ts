import net from 'node:net';
import { createBdd } from 'playwright-bdd';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures';
import { PASSWORD } from './two-step.steps';

const { Given, When, Then } = createBdd(test);

/** A mail server that takes the key "right-key" only, and keeps what it's sent. */
const mail = { port: 0, got: [] as string[], server: null as net.Server | null };

Given('a mail server is running', async () => {
  mail.got = [];
  mail.server = net.createServer((socket) => {
    let text: string | null = null;
    socket.on('error', () => {});
    socket.write('220 test ESMTP\r\n');
    socket.on('data', (chunk) => {
      for (const line of chunk.toString().split('\r\n')) {
        if (text !== null) {
          if (line === '.') {
            mail.got.push(text);
            text = null;
            socket.write('250 ok\r\n');
          } else text += `${line}\n`;
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-test\r\n250 AUTH PLAIN\r\n');
        else if (/^AUTH/i.test(line)) {
          const key = Buffer.from(line.split(' ')[2] ?? '', 'base64').toString().split('\0')[2];
          socket.write(key === 'right-key' ? '235 ok\r\n' : '535 Username and password not accepted\r\n');
        } else if (/^DATA/i.test(line)) {
          text = '';
          socket.write('354 go\r\n');
        } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
        else if (line) socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((done) => mail.server!.listen(0, '127.0.0.1', done));
  mail.port = (mail.server.address() as net.AddressInfo).port;
  mail.server.unref();
});

const section = (page: Page) => page.getByTestId('admin-email-section');

When('I set up email with the key {string}', async ({ page }, key: string) => {
  const form = page.getByTestId('email-form');
  if (!(await form.isVisible())) {
    await page.goto('/settings');
    await section(page).getByRole('button', { name: 'Turn on' }).click();
    await form.getByRole('button', { name: /Mail service/ }).click();
    await page.getByRole('option', { name: 'Another mail server' }).click();
    await form.getByRole('textbox', { name: /^Mail server/ }).fill('127.0.0.1');
    await form.getByRole('textbox', { name: /^Port/ }).fill(String(mail.port));
    await form.getByRole('textbox', { name: /^Sender address/ }).fill('cad@crowdcad.test');
    await form.getByRole('textbox', { name: 'Username' }).fill('cad');
  }
  await form.getByRole('textbox', { name: /^Password/ }).fill(key);
  await form.getByLabel('Your CrowdCAD password').fill(PASSWORD);
  await form.getByRole('button', { name: 'Send test and save' }).click();
});

Then("the mail server's refusal is shown and email stays off", async ({ page }) => {
  await expect(page.getByTestId('email-form').getByRole('alert')).toContainText('Username and password not accepted');
  await expect(section(page).getByText("This server doesn't send email.")).toBeVisible();
});

Then('email is on and the test message arrived', async ({ page }) => {
  await expect(section(page).getByRole('status')).toContainText('Email is on. A test message went to');
  await expect(section(page).getByText('From cad@crowdcad.test through 127.0.0.1')).toBeVisible();
  expect(mail.got).toHaveLength(1);
});

When('I turn email off again', async ({ page }) => {
  await section(page).getByRole('button', { name: 'Turn off' }).click();
  await page.getByTestId('email-form').getByLabel('Your CrowdCAD password').fill(PASSWORD);
  await page.getByTestId('email-form').getByRole('button', { name: 'Turn off' }).click();
});

Then('email is off', async ({ page }) => {
  await expect(section(page).getByRole('status')).toHaveText('Email is off.');
  mail.server?.close();
});

When('I open the member in Settings', async ({ page, scenarioState }) => {
  await page.goto('/settings');
  await page.getByLabel('Search by name or email').fill(scenarioState.member);
});

Then('their address is not confirmed, and I can approve it', async ({ page, scenarioState }) => {
  await expect(page.getByText("Address not confirmed. Can't open what's shared with it.")).toBeVisible();
  await page.getByRole('button', { name: `Approve ${scenarioState.member}` }).click();
  await expect(page.getByText('Address approved by an admin')).toBeVisible();
  await page.reload();
  await page.getByLabel('Search by name or email').fill(scenarioState.member);
  await expect(page.getByText('Address approved by an admin')).toBeVisible();
});

When('I sign out everywhere from my profile', async ({ page, scenarioState }) => {
  scenarioState.secret = await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth') ?? '{}').token as string);
  await page.goto('/profile');
  await expect(page.getByTestId('email-row')).toContainText('Waiting for an administrator to approve it');
  await page.getByRole('button', { name: 'Sign Out Everywhere' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('pocketbase_auth'))).toBeNull();
});

Then('my old session no longer works', async ({ request, scenarioState }) => {
  const res = await request.post(`http://127.0.0.1:${process.env.E2E_PB_PORT || '8090'}/api/collections/users/auth-refresh`, { headers: { Authorization: scenarioState.secret } });
  expect(res.status()).toBe(401);
});
