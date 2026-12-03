const { chromium, devices } = require('playwright');
const SHOTS = process.env.SHOTS_DIR || require('node:path').join(__dirname, 'shots');
require('node:fs').mkdirSync(SHOTS, { recursive: true });
const URL = process.env.E2E_URL || 'http://localhost:3001';
const log = (...a) => console.log('[e2e]', ...a);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (opts, name) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
    return page;
  };
  const host = await mk({ viewport: { width: 1280, height: 800 } }, 'host');
  const p2 = await mk({ ...devices['iPhone 13'] }, 'iphone');
  const p3 = await mk({ ...devices['Pixel 5'] }, 'pixel');
  const all = [host, p2, p3];

  await host.goto(URL);
  await host.waitForTimeout(900);
  await host.screenshot({ path: `${SHOTS}/01-menu-desktop.png` });
  await p2.goto(URL);
  await p2.waitForTimeout(900);
  await p2.screenshot({ path: `${SHOTS}/01-menu-mobile.png` });

  await host.getByRole('button', { name: 'Создать комнату' }).click();
  await host.getByPlaceholder('Например, Ваня').fill('Артём');
  await host.screenshot({ path: `${SHOTS}/02-create.png` });
  await host.locator('form').getByRole('button', { name: 'Создать комнату' }).click();
  await host.waitForSelector('.invite__code');
  const code = (await host.locator('.invite__code').innerText()).replace(/\s/g, '');
  log('code', code);

  for (const [p, name] of [[p2, 'Маша'], [p3, 'Олег']]) {
    await p.goto(`${URL}/join/${code}`);
    await p.getByPlaceholder('Например, Ваня').fill(name);
    await p.waitForSelector('.field__hint--ok');
    if (p === p2) await p.screenshot({ path: `${SHOTS}/03-join-mobile.png` });
    await p.getByRole('button', { name: 'Войти в комнату' }).click();
    await p.waitForSelector('.invite__code');
  }
  await host.waitForFunction(() => document.querySelectorAll('.slot:not(.slot--empty)').length === 3);
  for (const p of all) await p.getByRole('button', { name: 'ГОТОВ' }).click();
  await host.waitForFunction(() => document.querySelectorAll('.slot--ready').length === 3);
  await host.waitForTimeout(500);
  await host.screenshot({ path: `${SHOTS}/04-lobby-desktop.png` });
  await p2.screenshot({ path: `${SHOTS}/04-lobby-mobile.png`, fullPage: true });
  await host.getByRole('button', { name: 'НАЧАТЬ ИГРУ' }).click();
  for (const p of all) await p.waitForSelector('.hand__card');
  await host.waitForTimeout(1200);
  await host.screenshot({ path: `${SHOTS}/05-game-desktop.png` });
  await p2.screenshot({ path: `${SHOTS}/05-game-mobile.png` });

  // горизонтальный скролл
  for (const [p, n] of [[p2, 'iphone'], [p3, 'pixel'], [host, 'desktop']]) {
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
    log('overflow', n, o, o.sw > o.w ? 'FAIL' : 'ok');
  }

  const whoseTurn = async () => {
    for (const p of all) if (await p.locator('.me-bar__turn').count()) return p;
    return null;
  };
  const waitIdle = async () => {
    for (const p of all) await p.waitForSelector('.reveal', { state: 'detached', timeout: 8000 }).catch(() => {});
  };

  let turns = 0;
  let challenged = 0;
  let shotReveal = false;
  let reloaded = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (await host.locator('.result').count()) break;
    const p = await whoseTurn();
    if (!p) { await host.waitForTimeout(150); continue; }
    turns++;
    if (await p.locator('.actionbar--respond').count()) {
      // первые несколько раз проверяем блеф, потом верим, чтобы партия закончилась
      if (challenged < 3) {
        challenged++;
        await p.getByRole('button', { name: 'НЕ ВЕРЮ' }).click();
        if (!shotReveal) {
          await p.waitForTimeout(1500);
          await p.screenshot({ path: `${SHOTS}/06-reveal-${p === host ? 'desktop' : 'mobile'}.png` });
          await host.screenshot({ path: `${SHOTS}/06-reveal-desktop-observer.png` });
          shotReveal = true;
        }
        await waitIdle();
      } else {
        await p.getByRole('button', { name: 'ВЕРЮ', exact: true }).click();
      }
    } else if (await p.locator('.actionbar--lead').count()) {
      const cards = p.locator('.hand__card');
      const n = Math.min(4, await cards.count());
      for (let i = 0; i < n; i++) await cards.nth(i).click({ position: { x: 8, y: 14 } });
      if (!globalThis['shot_'+(p===host)]) { globalThis['shot_'+(p===host)]=1; await p.screenshot({ path: `${SHOTS}/07-selecting-${p === host ? 'desktop' : 'mobile'}.png` }); }
      // если ранг не выбран автоматически — выбираем первый
      const play = p.locator('.actionbar__play');
      if (await play.isDisabled()) await p.locator('.rank-chip').first().click();
      await play.click();
    }
    await p.waitForTimeout(350);
    if (!reloaded && turns === 4) {
      reloaded = true;
      const before = await p2.locator('.hand__card').count();
      await p2.reload();
      await p2.waitForSelector('.hand__card');
      await p2.waitForTimeout(800);
      const after = await p2.locator('.hand__card').count();
      log('reload: cards before', before, 'after', after, before === after ? 'ok' : 'MISMATCH?');
      await p2.screenshot({ path: `${SHOTS}/08-after-reload-mobile.png` });
    }
  }
  log('turns', turns, 'challenges', challenged);
  await host.waitForSelector('.result', { timeout: 15000 });
  await host.waitForTimeout(1200);
  await host.screenshot({ path: `${SHOTS}/09-result-desktop.png` });
  await p2.waitForSelector('.result');
  await p2.screenshot({ path: `${SHOTS}/09-result-mobile.png` });
  await p3.screenshot({ path: `${SHOTS}/09-result-pixel.png` });
  const titles = await Promise.all(all.map((p) => p.locator('.result__title').innerText()));
  log('result titles', titles);

  // Новая партия → лобби
  await host.getByRole('button', { name: 'Новая партия' }).click();
  for (const p of all) await p.waitForSelector('.invite__code');
  log('restart → lobby ok');

  // Правила и настройки
  await p2.getByLabel('Правила').click();
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: `${SHOTS}/10-rules-mobile.png` });
  await p2.keyboard.press('Escape');
  await p2.getByLabel('Настройки').click();
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: `${SHOTS}/11-settings-mobile.png` });

  log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
