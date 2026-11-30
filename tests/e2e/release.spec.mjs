import { test, expect } from '@playwright/test';

function observeRelease(page, baseURL) {
  const faults = [];
  const mount = new URL(baseURL);
  page.on('pageerror', (error) => faults.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (new URL(response.url()).origin === mount.origin && response.status() >= 400) {
      faults.push(`HTTP ${response.status()}: ${response.url()}`);
    }
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === mount.origin && !url.pathname.startsWith(mount.pathname)) {
      faults.push(`request escaped nested mount: ${url.pathname}`);
    }
  });
  return faults;
}

async function startWithKeyboard(page) {
  const start = page.locator('#apex-boot-start');
  await expect(start).toBeVisible({ timeout: 30000 });
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(start).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.dataset.apexSceneTransition)).toBe('DONE');
}

async function waitForLiveBattle(page) {
  await page.waitForFunction(() => window.APEX_ARSENAL?.state?.active
    && !document.body.classList.contains('apex-scene-transition-active'));
  await expect(page.locator('#battleHudHost.is-open #arena')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const robot = window.APEX_ROBOT_PRESENTATION;
    const fighter = window.fighters?.[0];
    const state = robot?.getRobotState?.(fighter);
    return Boolean(state && state.T > 0 && [state.ax, state.ay, state.R?.lagX?.x, state.R?.lagY?.x].every(Number.isFinite));
  })).toBe(true);
}

test('nested release boots by keyboard, plays VS BOT and keeps portrait pause usable', async ({ page, baseURL }) => {
  const faults = observeRelease(page, baseURL);
  await page.goto('./');
  await startWithKeyboard(page);

  // Use the actual settings controls, then verify the preference reaches the
  // authored Gold controller rather than only changing a highlighted button.
  await page.locator('#apex-utility-toggle').click();
  await page.locator('[data-apex-motion-option="reduced"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-apex-motion', 'reduced');
  await expect(page.locator('#stage')).toHaveClass(/parallax-off/);
  await page.locator('[data-apex-utility-close]').click();

  await page.getByRole('button', { name: 'FREE BATTLE', exact: true }).click();
  await expect(page.locator('#stage')).toHaveClass(/screen-mode/);
  await page.locator('.apex-tutorial-ask-no').click(); // Hit testing must pass; no force click.
  await expect(page.locator('.apex-tutorial-ask')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('apex.alpha.tutorial.v1'))).toBe('off');
  await page.locator('.modeCard[data-mode="bot"]').click();
  await expect(page.getByRole('heading', { name: 'CHOOSE YOUR FIGHTER', exact: true })).toBeVisible();
  await page.locator('.rosterCard[data-hero="newbot"]').click();
  await page.getByRole('button', { name: 'LOCK IN', exact: true }).click();
  await page.locator('.rosterCard[data-hero="hunter"]').click();
  await page.getByRole('button', { name: 'LOCK BOT', exact: true }).click();
  await waitForLiveBattle(page);

  for (const key of ['j', 'k', 'Space']) await page.keyboard.press(key);
  const before = await page.evaluate(() => window.__apexRenderFrame);
  await expect.poll(() => page.evaluate(() => window.__apexRenderFrame)).toBeGreaterThan(before);
  await waitForLiveBattle(page);
  const pauseTrigger = page.locator('.apex-battle-pause-btn');
  await pauseTrigger.focus();
  await page.keyboard.press('p');
  const dialog = page.getByRole('dialog', { name: 'PAUSED', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /RESUME FIGHT/ })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.locator('button').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: /RESUME FIGHT/ })).toBeFocused();
  const pausedAt = await page.evaluate(() => window.APEX_ARSENAL.state.time);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => window.APEX_ARSENAL.state.time)).toBe(pausedAt);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(pauseTrigger).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => {
    const arena = document.querySelector('#battleHudHost.is-open #arena')?.getBoundingClientRect();
    return Boolean(arena && arena.width > 100 && arena.left >= -1 && arena.top >= -1
      && arena.right <= innerWidth + 1 && arena.bottom <= innerHeight + 1
      && document.documentElement.scrollWidth <= innerWidth + 1);
  })).toBe(true);
  await pauseTrigger.click();
  await expect(dialog).toBeVisible();
  const card = await dialog.locator('.apex-bp-card').boundingBox();
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.x + card.width).toBeLessThanOrEqual(391);
  expect(card.y + card.height).toBeLessThanOrEqual(845);
  await page.keyboard.press('Escape');
  await waitForLiveBattle(page);
  expect(faults, faults.join('\n')).toEqual([]);
});

test('engine failure shows Vietnamese recovery and reload preserves local data', async ({ page, request, baseURL }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('apex-chaos.ui-language.v1', 'vie');
    if (!localStorage.getItem('apex.e2e.save-sentinel')) localStorage.setItem('apex.e2e.save-sentinel', 'kept');
  });
  let rejectEngine = true;
  await page.route('**/apexEngine.js?*', (route) => rejectEngine
    ? route.fulfill({ status: 503, contentType: 'text/javascript', body: '// injected unavailable engine' })
    : route.continue());
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('Không thể tải trò chơi.');
  const reload = page.getByRole('button', { name: 'TẢI LẠI TRÒ CHƠI', exact: true });
  await expect(reload).toBeFocused();
  rejectEngine = false;
  await reload.click();
  await startWithKeyboard(page);
  expect(await page.evaluate(() => localStorage.getItem('apex.e2e.save-sentinel'))).toBe('kept');
  expect(await page.evaluate(() => window.APEX_I18N?.getLanguage())).toBe('vie');
  await expect(page.locator('.apex-boot-recovery')).toHaveCount(0);
  expect(pageErrors).toEqual([]);

  // The test host must expose only the verified release at its nested mount.
  const origin = new URL(baseURL).origin;
  expect((await request.get(`${origin}/assets/`)).status()).toBe(404);
  expect((await request.get(`${baseURL}%2e%2e%2fpackage.json`)).status()).toBe(400);
});

test('Lucky Draw returns home and BOT WAVE starts Wave 01 without runtime faults', async ({ page, baseURL }) => {
  const faults = observeRelease(page, baseURL);
  await page.goto('./');
  await startWithKeyboard(page);
  const credits = await page.evaluate(() => window.APEX_ARSENAL_META.getState().credits);
  await page.locator('#openLuckyDraw').click();
  await expect(page.locator('#luckyDonorHost')).toHaveClass(/is-open/);
  await expect(page.locator('#luckyDonorFrame')).toHaveAttribute('src', /\/html\/apex\/gold\/lucky-draw\.html(?:\?|$)/);
  const lucky = page.frameLocator('#luckyDonorFrame');
  await expect(lucky.locator('#backBtn')).toBeVisible();
  await lucky.locator('#backBtn').click();
  await expect(page.locator('#luckyDonorHost')).not.toHaveClass(/is-open/);
  await expect.poll(() => page.evaluate(() => document.body.dataset.apexSceneTransition)).toBe('DONE');
  await expect(page.locator('#openLuckyDraw')).toBeFocused();
  // Opening and leaving the bay must never purchase a spin or change the wallet.
  expect(await page.evaluate(() => window.APEX_ARSENAL_META.getState().credits)).toBe(credits);

  await page.locator('#botWaveEntry').click();
  const frame = page.locator('#apex-wave-host #wave');
  await expect(frame).toHaveAttribute('src', /\/html\/apex\/bot-wave\/game\.html(?:\?|$)/);
  const wave = page.frameLocator('#apex-wave-host #wave');
  await expect(wave.locator('html')).toHaveAttribute('data-bot-wave-presentation', 'gold-v2', { timeout: 30000 });
  await expect(wave.locator('#wave-hud')).toBeVisible();
  await expect(wave.locator('#w-go')).toBeVisible();
  await expect(wave.locator('#w-go')).toHaveText(/START WAVE 01/);
  await expect.poll(() => page.evaluate(() => {
    const host = document.getElementById('apex-wave-host');
    const runtime = host?.querySelector('iframe')?.contentWindow;
    return Boolean(host && getComputedStyle(host).opacity === '1'
      && runtime?.BOXE_WAVE_PILOT && runtime?.APEX_BOT_WAVE_INTERFACE_V2?.installed
      && !document.body.classList.contains('apex-scene-transition-active'));
  })).toBe(true);
  await wave.locator('#w-go').click();
  await expect.poll(() => page.evaluate(() => {
    const runtime = document.querySelector('#apex-wave-host iframe')?.contentWindow;
    const state = runtime?.BOXE_WAVE_PILOT?.state;
    return Boolean(state?.phase === 'combat' && state.wave === 1);
  })).toBe(true);
  const aliveBefore = await page.evaluate(() => document.querySelector('#apex-wave-host iframe').contentWindow.BOXE_WAVE_PILOT.state.aliveTime);
  // Clicking START focuses the native iframe. These are its real punch,
  // guard and dash mappings; no direct gameplay executor is invoked.
  await page.keyboard.press('j');
  await page.keyboard.down('k');
  await page.evaluate(() => new Promise((resolve) => {
    const runtime = document.querySelector('#apex-wave-host iframe').contentWindow;
    runtime.requestAnimationFrame(() => runtime.requestAnimationFrame(resolve));
  }));
  await page.keyboard.up('k');
  await page.keyboard.press('l');
  await expect.poll(() => page.evaluate(() => document.querySelector('#apex-wave-host iframe').contentWindow.BOXE_WAVE_PILOT.state.aliveTime))
    .toBeGreaterThan(aliveBefore + 0.3);
  await expect(wave.locator('#wave-modal')).toBeHidden();
  expect(faults, faults.join('\n')).toEqual([]);
});
