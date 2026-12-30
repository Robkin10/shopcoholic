// Run against a disposable Docker image. No host database, ports or credentials are reused.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const docker = (args, extra = {}) =>
  execFileSync('docker', args, { encoding: 'utf8', windowsHide: true, ...extra }).trim();
const name = 'shop-test-' + randomUUID();
const password = randomUUID();
const env = { ...process.env, SESSION_SECRET: randomBytes(42).toString('hex') };
const image = process.env.TEST_IMAGE || 'shopcoholic-check:local';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
const errors = [];
let started = false,
  page;
try {
  const mount = process.env.TEST_DIST ? ['-v', join(process.cwd(), 'dist') + ':/app/client/dist:ro'] : [];
  docker(
    [
      'run',
      '-d',
      '--rm',
      '--name',
      name,
      ...mount,
      '-p',
      '127.0.0.1::3000',
      '-e',
      'SESSION_SECRET',
      '-e',
      'DB_PATH=/tmp/test.db',
      image
    ],
    { env }
  );
  started = true;
  const base = 'http://' + docker(['port', name, '3000/tcp']);
  for (let n = 0; n < 60; n++) {
    if (
      await fetch(base + '/api/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  docker(
    [
      'exec',
      '-i',
      name,
      'node',
      '--input-type=module',
      '-e',
      `
    import {openDatabase} from './server/src/db/database.js';
    import {createFirstAdmin} from './server/src/auth/users.js';
    import {readFileSync} from 'node:fs';
    const db=openDatabase(process.env.DB_PATH);
    await createFirstAdmin(db,{username:'operator',name:'Test Owner',password:readFileSync(0,'utf8')});
    db.close();`
    ],
    { input: password }
  );
  page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(8000);
  page.on('dialog', (dialog) => dialog.accept());
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('401')) errors.push(msg.text());
  });
  const button = (name, scope = page) =>
    scope.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
  const click = async (name, scope) => button(name, scope).click();
  const visible = async (str) =>
    page.getByText(str, { exact: true }).filter({ visible: true }).first().waitFor({ state: 'visible' });
  const screenshot = async (name) =>
    page.screenshot({ path: join(tmpdir(), 'shop-' + name + '.png'), fullPage: true });
  async function fit(name) {
    await page.waitForTimeout(250);
    const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (width)
      console.log(
        await page.evaluate(() =>
          [...document.querySelectorAll('*')]
            .filter((el) => el.getBoundingClientRect().right > innerWidth && el.offsetWidth)
            .slice(0, 10)
            .map((el) => [el.tagName, el.className, el.getBoundingClientRect().right])
        )
      );
    assert.equal(width, 0, name + ' page overflow');
    console.log(name, 'OK');
  }
  await page.goto(base);
  await visible('Welcome Back');
  await fit('Login');
  await screenshot('login');
  await page.getByLabel('Username').fill('operator');
  await page.locator('[autocomplete=current-password]').fill(password);
  await page.keyboard.press('Enter');
  await visible('Business overview');
  await click('Register customer');
  await page.getByLabel('Full name').fill('May Thazin');
  await page.getByLabel('Phone number').fill('+95 9 123 456 789');
  await click('Create customer');
  await visible('Potential discount');
  await click('New transaction');
  await page.getByLabel('Gross purchase amount').fill('172000');
  await page.getByLabel('Redeem points').selectOption('10');
  await visible('169,000 MMK');
  await fit('Desktop preview');
  await screenshot('checkout');
  await click('Confirm transaction');
  await click('Save transaction');
  await visible('Start another transaction');
  await visible('7 pts');
  await click('Dashboard');
  await visible('Business overview');
  await fit('Desktop dashboard');
  await screenshot('dashboard');
  await click('Toggle sidebar');
  await click('Toggle sidebar');
  await click('Reports');
  await page.getByRole('heading', { name: 'Daily purchases' }).waitFor();
  await button('Excel').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), click('Excel')]);
  assert.equal(
    readFileSync(await download.path())
      .subarray(0, 2)
      .toString(),
    'PK'
  );
  await click('Customer insights');
  await visible('May Thazin');
  await fit('Excel and insights');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('Dashboard');
  await visible('Business overview');
  await fit('Mobile dashboard');
  await screenshot('mobile');
  await click('New Transaction');
  const lookup = page.getByPlaceholder('Phone, customer ID or name').filter({ visible: true }).first();
  await lookup.fill('May');
  await page.getByText('May Thazin', { exact: true }).first().click();
  await page.getByLabel('Gross purchase amount').fill('68000');
  await page.getByLabel('Redeem points').selectOption('10');
  await visible('65,000 MMK');
  await fit('Mobile checkout');
  await screenshot('mobile-checkout');
  await click('Confirm transaction');
  await click('Save transaction');
  await visible('Start another transaction');
  await visible('3 pts');
  await click('Transaction History');
  await visible('65,000 MMK');
  await fit('Mobile history');
  await screenshot('history');
  await click('#2');
  await visible('Reverse transaction');
  await click('Close');
  await click('Customers');
  await visible('May Thazin');
  await fit('Mobile customers');
  await page.getByText('May Thazin', { exact: true }).first().click();
  await visible('Potential discount');
  await fit('Mobile profile');
  await click('Edit customer');
  await page.getByLabel('Address').fill('Yangon');
  await click('Save changes');
  await visible('Yangon');
  await click('Adjust points');
  await page.getByRole('dialog').getByRole('textbox', { name: 'Points', exact: true }).fill('12');
  await page.getByLabel('Reason').fill('Test adjustment');
  await click('Confirm adjustment');
  await visible('15 pts');
  await click('Adjustments');
  await visible('Test adjustment');
  await click('Purchases');
  await click('#2');
  await click('Reverse transaction');
  await page.getByLabel('Reversal reason').fill('Test return');
  await click('Confirm reversal');
  await visible('Reversed');
  await visible('19 pts');
  await fit('Mobile corrections');
  for (const [link, text] of [
    ['Reports', 'Excel'],
    ['Settings', 'Save settings'],
    ['User Management', 'Create user'],
    ['Audit Logs', 'Details']
  ]) {
    await click('Menu');
    await click(link, page.getByRole('dialog'));
    await button(text).waitFor();
    await fit('Mobile ' + link);
  }
  await page.setViewportSize({ width: 768, height: 1024 });
  await click('Dashboard');
  await visible('Business overview');
  await fit('Tablet dashboard');
  await click('Transaction History');
  await visible('Reversed');
  await fit('Tablet history');
  await click('Menu');
  await click('Settings', page.getByRole('dialog'));
  await page.getByLabel('Earning threshold').fill('15000');
  await click('Save settings');
  await visible('Settings updated.');
  await click('Menu');
  await click('User Management', page.getByRole('dialog'));
  await click('Create user');
  const staffPassword = randomUUID();
  await page.getByLabel('Full name').fill('Test Cashier');
  await page.getByLabel('Username').fill('cashier');
  await page.locator('input[name=password]').fill(staffPassword);
  await page.locator('input[name=repeat]').fill(staffPassword);
  await click('Save account');
  await visible('Test Cashier');
  await page.reload();
  await visible('Business overview');
  await page.getByLabel('Profile', { exact: true }).click();
  await click('Logout');
  await visible('Welcome Back');
  await page.getByLabel('Username').fill('cashier');
  await page.locator('[autocomplete=current-password]').fill(staffPassword);
  await click('Sign In');
  await visible('My activity');
  await click('Menu');
  assert.equal(await page.getByRole('dialog').getByText('Reports').count(), 0);
  await click('Transaction History', page.getByRole('dialog'));
  await visible('No matching records');
  await fit('Staff permissions');
  assert.deepEqual(errors, []);
  console.log('Browser workflow passed');
} catch (error) {
  if (page) await page.screenshot({ path: join(tmpdir(), 'shop-error.png') }).catch(() => {});
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  if (started) docker(['stop', '-t', '2', name]);
}
