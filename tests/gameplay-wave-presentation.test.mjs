import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';

const source = fs.readFileSync(new URL('../public/game/bot-wave/botWavePresentationV2.js', import.meta.url), 'utf8');
const standalone = fs.readFileSync(new URL('../public/bot-wave/game.html', import.meta.url), 'utf8');
const nativeHud = /hud\.innerHTML=`([^`]+)`/.exec(standalone)?.[1];
const nativeModal = /modal\.innerHTML=`([^`]+)`/.exec(standalone)?.[1];
assert.ok(nativeHud && nativeModal, 'use the actual shipping BOT WAVE HUD markup');

function createWave(t, { quality = 'ultra', raf = true, hp = 200 } = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>
    <canvas id="arena"></canvas><div id="wave-hud">${nativeHud}</div>
    <div id="wave-modal" hidden>${nativeModal}</div>
    <div id="arena-experience-hud"><div id="r2-boss-panel"></div></div>
  </body></html>`, {
    url: 'https://game.test/html/apex/bot-wave/game.html',
    runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const win = dom.window;
  t.after(() => { win.dispatchEvent(new win.Event('pagehide')); dom.window.close(); });
  const frames = new Map(), intervals = new Map(), timers = new Map(), backing = new WeakMap();
  let nextId = 0, timestamp = 0;
  const nativeCanvasFor = element => {
    let canvas = backing.get(element);
    if (!canvas) { canvas = createCanvas(element.width || 1, element.height || 1); backing.set(element, canvas); }
    if (canvas.width !== element.width) canvas.width = element.width;
    if (canvas.height !== element.height) canvas.height = element.height;
    return canvas;
  };
  win.HTMLCanvasElement.prototype.getContext = function (kind) {
    if (kind !== '2d') return null;
    const context = nativeCanvasFor(this).getContext('2d');
    return new Proxy(context, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        if (typeof value !== 'function') return value;
        return (...args) => {
          if (key === 'drawImage' && args[0] instanceof win.HTMLCanvasElement) args[0] = nativeCanvasFor(args[0]);
          return Reflect.apply(value, target, args);
        };
      },
      set: (target, key, value) => Reflect.set(target, key, value, target),
    });
  };
  Object.defineProperties(win.HTMLCanvasElement.prototype, {
    clientWidth: { get() { return this.id === 'bw-minimap-canvas' ? 200 : 160; } },
    clientHeight: { get() { return this.id === 'bw-minimap-canvas' ? 200 : 36; } },
  });
  win.setTimeout = (callback) => { const id = ++nextId; timers.set(id, callback); return id; };
  win.clearTimeout = id => timers.delete(id);
  win.setInterval = callback => { const id = ++nextId; intervals.set(id, callback); return id; };
  win.clearInterval = id => intervals.delete(id);
  win.requestAnimationFrame = raf ? callback => { const id = ++nextId; frames.set(id, callback); return id; } : undefined;
  win.cancelAnimationFrame = id => frames.delete(id);
  Object.defineProperty(win.performance, 'now', { value: () => timestamp });
  win.APEX_GFX_QUALITY = { getEffective: () => quality };
  win.handLab = {
    w: 960, h: 540, time: 10, camZoom: 1, paused: false,
    canvas: win.document.getElementById('arena'),
    player: { x: 0, y: 0, hp, maxHp: 1000 },
    enemies: [{ x: 1200, y: 400, hp: 400, maxHp: 1000, waveGunId: 'PISTOL', waveFamily: 'SEMI', wavePressure: 30 }],
  };
  win.BOXE_WAVE_PILOT = {
    state: { phase: 'combat', wave: 1, level: 1, xp: 0, queue: [], passiveProgress: 100, pressureBudget: 300 },
    planWave: () => ({ plan: { composition: [] } }),
  };
  return {
    win, backing,
    install() { win.eval(source); },
    frame() {
      timestamp += 40;
      for (const [id, callback] of [...frames]) { frames.delete(id); callback(timestamp); }
    },
    refresh() { for (const callback of intervals.values()) callback(); },
    peripheral: () => win.document.querySelector('.bw-peripheral'),
  };
}

for (const quality of ['ultra', 'off']) {
  test(`BOT WAVE ${quality} installs and paints low-HP spatial indicators`, (t) => {
    const env = createWave(t, { quality });
    const before = JSON.stringify({ state: env.win.BOXE_WAVE_PILOT.state, player: env.win.handLab.player });
    assert.doesNotThrow(() => env.install());
    assert.equal(env.win.APEX_BOT_WAVE_INTERFACE_V2?.installed, true);
    assert.equal(env.win.document.documentElement.dataset.botWavePresentation, 'gold-v2');
    assert.ok(Number(env.peripheral().style.opacity) > 0.6);
    const marker = env.win.document.querySelector('.bw-spatial-marker.is-visible');
    assert.ok(marker, 'offscreen hostiles remain visible in spatial HUD');
    assert.ok(!/NaN|Infinity/.test(marker.style.transform));
    env.frame();
    env.refresh();
    assert.equal(JSON.stringify({ state: env.win.BOXE_WAVE_PILOT.state, player: env.win.handLab.player }), before,
      'the presentation must not change health, combat or progression');
    const minimap = env.win.document.getElementById('bw-minimap-canvas');
    assert.ok(env.backing.get(minimap).getContext('2d').getImageData(0, 0, 200, 200).data.some(value => value > 0));
  });
}

test('BOT WAVE spatial HP warning follows recovery, death, and missing-player states', (t) => {
  const env = createWave(t, { hp: 1000 });
  env.install();
  assert.equal(Number(env.peripheral().style.opacity), 0);
  env.win.handLab.player.hp = 200;
  env.frame();
  assert.ok(Number(env.peripheral().style.opacity) > 0.6);
  env.win.handLab.player.hp = 800;
  env.frame();
  assert.equal(Number(env.peripheral().style.opacity), 0);
  env.win.handLab.player.hp = 0;
  env.frame();
  assert.equal(Number(env.peripheral().style.opacity), 0);
  env.win.handLab.player = null;
  env.frame();
  assert.equal(Number(env.peripheral().style.opacity), 0);
  assert.doesNotThrow(() => env.install());
  assert.equal(env.win.document.querySelectorAll('#bw-interface-v2').length, 1);
});

test('BOT WAVE fallback timer can paint spatial warning without RAF', (t) => {
  const env = createWave(t, { quality: 'off', raf: false });
  assert.doesNotThrow(() => env.install());
  assert.equal(env.win.APEX_BOT_WAVE_INTERFACE_V2?.installed, true);
  assert.ok(Number(env.peripheral().style.opacity) > 0.6);
  env.win.handLab.player.hp = 900;
  env.refresh();
  assert.equal(Number(env.peripheral().style.opacity), 0);
});
