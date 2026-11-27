// End-to-end: a customer orders, the owner sees and confirms it, changes a price, the customer sees the new price.
//
//   node e2e/flow.mjs                      starts the built server (dist/, dist-server/) on a throwaway database
//   BASE_URL=https://… ADMIN_EMAIL=… ADMIN_PASSWORD=… node e2e/flow.mjs     runs against a deployed copy
//
// Local mode needs TEST_DATABASE_URL (default postgres://postgres:postgres@localhost:5432/postgres) and `npm run build`.
// The price change is reverted at the end, so a deployed copy keeps its prices.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const postgres = require('postgres');

const NBSP = ' ';
const money = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)}${NBSP}₸`;

let BASE = process.env.BASE_URL;
let EMAIL = process.env.ADMIN_EMAIL ?? 'owner@example.kz';
let PASSWORD = process.env.ADMIN_PASSWORD ?? 'e2e-password-123';
const cleanup = [];

function step(text) {
  console.log(`· ${text}`);
}

async function startLocal() {
  const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
  const name = `cleaning_e2e_${Date.now()}`;
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const port = 8800 + Math.floor(Math.random() * 100);
  const server = spawn(process.execPath, ['dist-server/node.js'], {
    env: { ...process.env, DATABASE_URL: base.replace(/\/[^/]*$/, `/${name}`), PORT: String(port), STATIC_DIR: 'dist', ADMIN_EMAIL: EMAIL, ADMIN_PASSWORD: PASSWORD },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(d));
  cleanup.push(async () => {
    server.kill('SIGTERM');
    await new Promise((r) => server.once('exit', r));
    const a = postgres(base, { max: 1, onnotice: () => {} });
    await a.unsafe(`drop database if exists ${name} with (force)`);
    await a.end();
  });
  BASE = `http://localhost:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

/** Waits up to 10 s for the locator's text to contain `text`. */
async function expectText(locator, text, what) {
  await locator.waitFor();
  let actual = '';
  for (let i = 0; i < 50; i++) {
    actual = (await locator.innerText()).trim();
    if (actual.includes(text)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${what}: expected "${text}", got "${actual}"`);
}

async function main() {
  if (!BASE) await startLocal();
  step(`against ${BASE}`);
  const browser = await chromium.launch();
  cleanup.unshift(() => browser.close());
  const pageErrors = [];

  // ---------------------------------------------------------------- customer
  const customer = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' })).newPage();
  customer.on('pageerror', (e) => pageErrors.push(`customer: ${e}`));
  await customer.goto(`${BASE}/`);
  await customer.evaluate(() => localStorage.clear());
  await customer.reload();
  step('customer chooses the city and a wool carpet 4 × 2,5 m, deep, with stains');
  await customer.locator('#city').selectOption('almaty');
  await customer.getByRole('button', { name: /^Ковры/ }).click();
  await customer.getByRole('radio', { name: 'Шерсть' }).click();
  await customer.locator('#len').fill('4');
  await customer.locator('#wid').fill('2,5');
  await customer.getByRole('radio', { name: /Глубокая/ }).click();
  await customer.getByText('Сложные пятна').click();
  // 10 m² × 1300 = 13000 + 1500
  await expectText(customer.locator('.foot-total .amount'), money(14500), 'carpet line');
  await customer.getByRole('button', { name: 'Добавить в заказ' }).click();

  step('adds a straight sofa, 3 seats, standard');
  await customer.getByRole('button', { name: /^Мягкая мебель/ }).click();
  await expectText(customer.locator('.foot-total .amount'), money(7500), 'sofa line');
  await customer.getByRole('button', { name: 'Добавить в заказ' }).click();
  await expectText(customer.locator('.bar .amount'), money(22000), 'order total');

  step('checks out with pick-up and delivery (+2 000 ₸)');
  await customer.locator('.bar').getByRole('button', { name: 'Оформить' }).click();
  await customer.locator('#f-name').fill('Тест Е2Е');
  await customer.locator('#f-phone').fill('8 701 000 00 01');
  await customer.locator('#f-address').fill('ул. Тестовая, 1');
  await customer.locator('.day').nth(1).click();
  await customer.locator('.slots .chip').first().click();
  await customer.getByText('Забрать и привезти ковры').click();
  await expectText(customer.locator('.bar .amount'), money(24000), 'total with pick-up');
  await customer.locator('#f-consent').check();
  await customer.getByRole('button', { name: 'Отправить заказ' }).click();
  const title = customer.getByRole('heading', { name: /Заказ №\d+ принят/ });
  await title.waitFor({ timeout: 15000 });
  const number = Number((await title.innerText()).match(/№(\d+)/)[1]);
  step(`order №${number} accepted`);

  // ---------------------------------------------------------------- owner
  const owner = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' })).newPage();
  owner.on('pageerror', (e) => pageErrors.push(`owner: ${e}`));
  await owner.goto(`${BASE}/admin/`);
  step('owner signs in and finds the order among the new ones');
  await owner.locator('#l-email').fill(EMAIL);
  await owner.locator('#l-pass').fill(PASSWORD);
  await owner.getByRole('button', { name: 'Войти' }).click();
  const row = owner.locator('.o-row', { hasText: `№${number}` });
  await row.waitFor({ timeout: 15000 });
  await expectText(row.locator('.sum'), money(24000), 'order in the list');
  await row.click();
  await expectText(owner.locator('.big-num'), money(24000), 'order card total');
  step('confirms it');
  await owner.getByRole('button', { name: 'Подтвердить' }).click();
  await expectText(owner.locator('.status').first(), 'Подтверждён', 'status after confirming');

  step('raises the deep price of wool carpets to 1 500 ₸/m²');
  await owner.goto(`${BASE}/admin/#/prices`);
  await owner.locator('.ed-card input').first().waitFor();
  const woolCard = async () => {
    await owner.evaluate(() => {
      for (const input of document.querySelectorAll('.ed-card input')) {
        if (input.value === 'Шерсть') input.closest('.ed-card')?.setAttribute('data-e2e', 'wool');
      }
    });
    return owner.locator('[data-e2e=wool] label', { hasText: 'Глубокая' }).locator('input');
  };
  const deep = await woolCard();
  const before = await deep.inputValue();
  await deep.fill('1500');
  await owner.getByRole('button', { name: 'Сохранить' }).click();
  await owner.getByText('Цены сохранены.').waitFor();

  step('the customer sees the new price right away');
  await customer.getByRole('button', { name: 'Новый заказ' }).click();
  await customer.reload();
  await customer.getByRole('button', { name: /^Ковры/ }).click();
  await customer.getByRole('radio', { name: 'Шерсть' }).click();
  await customer.locator('#len').fill('4');
  await customer.locator('#wid').fill('2,5');
  await customer.getByRole('radio', { name: /Глубокая/ }).click();
  await expectText(customer.locator('.foot-total .amount'), money(15000), 'carpet line after the price change');

  step(`puts the price back (${before})`);
  const deepAgain = await woolCard();
  await deepAgain.fill(before);
  await owner.getByRole('button', { name: 'Сохранить' }).click();
  await owner.getByText('Цены сохранены.').waitFor();

  if (pageErrors.length) throw new Error(`page errors:\n${pageErrors.join('\n')}`);
  console.log('E2E passed');
}

try {
  await main();
} catch (e) {
  console.error(`E2E FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  for (const fn of cleanup) await fn().catch(() => {});
}
