const { chromium, devices } = require('playwright');
const SHOTS = process.env.SHOTS_DIR || require('node:path').join(__dirname, 'shots');
require('node:fs').mkdirSync(SHOTS, { recursive: true });
const URL = process.env.E2E_URL || 'http://localhost:3001';
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (opts, name) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    return { ctx, page };
  };
  const H = await mk({ viewport: { width: 1440, height: 900 } }, 'host');
  const others = [await mk({ ...devices['iPhone SE'] }, 'se'), await mk({ ...devices['iPad Mini'] }, 'ipad'), await mk({ ...devices['Pixel 5'] }, 'pixel')];
  const host = H.page;
  await host.goto(URL);
  await host.getByRole('button', { name: 'Создать комнату' }).click();
  await host.getByPlaceholder('Например, Ваня').fill('Артём');
  await host.locator('form').getByRole('button', { name: 'Создать комнату' }).click();
  await host.waitForSelector('.invite__code');
  const code = (await host.locator('.invite__code').innerText()).replace(/\s/g, '');
  const names = ['Маша', 'Олег', 'Лиза'];
  for (let i = 0; i < 3; i++) {
    const p = others[i].page;
    await p.goto(`${URL}/join/${code}`);
    await p.getByPlaceholder('Например, Ваня').fill(names[i]);
    await p.waitForSelector('.field__hint--ok');
    await p.getByRole('button', { name: 'Войти в комнату' }).click();
    await p.waitForSelector('.invite__code');
  }
  // пятый — комната полна
  const fifth = (await mk({ viewport: { width: 400, height: 800 } }, 'fifth')).page;
  await fifth.goto(`${URL}/join/${code}`);
  await fifth.waitForSelector('.field__hint--bad');
  console.log('5th player hint:', await fifth.locator('.field__hint').innerText());
  for (const p of [host, ...others.map((o) => o.page)]) await p.getByRole('button', { name: 'ГОТОВ' }).click();
  await host.waitForFunction(() => document.querySelectorAll('.slot--ready').length === 4);
  await host.getByRole('button', { name: 'НАЧАТЬ ИГРУ' }).click();
  for (const p of [host, ...others.map((o) => o.page)]) await p.waitForSelector('.hand__card');
  await host.waitForTimeout(1200);
  await host.screenshot({ path: `${SHOTS}/20-4p-desktop.png` });
  await others[0].page.screenshot({ path: `${SHOTS}/20-4p-iphone-se.png` });
  await others[1].page.screenshot({ path: `${SHOTS}/20-4p-ipad.png` });
  for (const [i, o] of others.entries()) {
    const r = await o.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    console.log('overflow', i, r, r[0] > r[1] ? 'FAIL' : 'ok');
  }
  // отключаем того, чей ход
  let victim = null;
  for (const o of [H, ...others]) if (await o.page.locator('.me-bar__turn').count()) victim = o;
  const observer = victim === H ? others[0].page : host;
  await victim.ctx.setOffline(true);
  await observer.waitForSelector('.actionbar--warn', { timeout: 30000 });
  await observer.waitForTimeout(500);
  await observer.screenshot({ path: `${SHOTS}/21-paused.png` });
  console.log('pause text:', await observer.locator('.actionbar--warn').innerText());
  await victim.ctx.setOffline(false);
  await observer.waitForSelector('.actionbar--warn', { state: 'detached', timeout: 30000 });
  console.log('resumed after reconnect: ok');
  console.log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
