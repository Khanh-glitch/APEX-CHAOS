import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

let fixtureId = 0;
async function createLoader(t) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://game.test/play/index.html',
  });
  const win = dom.window;
  const timers = new Map();
  const errorListeners = new Set();
  let timerId = 0;
  win.setTimeout = (callback, delay) => {
    const id = ++timerId;
    timers.set(id, { callback, delay });
    return id;
  };
  win.clearTimeout = (id) => timers.delete(id);
  const originalAdd = win.addEventListener.bind(win);
  const originalRemove = win.removeEventListener.bind(win);
  win.addEventListener = (type, callback, ...args) => {
    if (type === 'error') errorListeners.add(callback);
    return originalAdd(type, callback, ...args);
  };
  win.removeEventListener = (type, callback, ...args) => {
    if (type === 'error') errorListeners.delete(callback);
    return originalRemove(type, callback, ...args);
  };
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = win;
  globalThis.document = win.document;
  t.after(() => {
    dom.window.close();
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  });
  const loader = await import(`../src/game/runtimeLoader.js?test=${++fixtureId}`);
  return {
    win, document: win.document, loader, timers, errorListeners,
    script: () => win.document.querySelector('script[src]'),
    expire() {
      for (const [id, timer] of [...timers]) {
        timers.delete(id);
        timer.callback();
      }
    },
    assertClean() {
      assert.equal(timers.size, 0, 'the runtime deadline must be cleared');
      assert.equal(errorListeners.size, 0, 'evaluation error listener must be removed');
    },
  };
}

test('equivalent runtime URLs share one load and survive a Gold base retarget', async (t) => {
  const env = await createLoader(t);
  const first = env.loader.loadClassicRuntime('/game/shared.js?v=1', 'fixture');
  const base = env.document.createElement('base');
  base.href = '/gold/';
  env.document.head.append(base);
  const second = env.loader.loadClassicRuntime('https://game.test/play/game/shared.js?v=1', 'fixture');
  assert.equal(first, second);
  assert.equal(env.document.querySelectorAll('script[src]').length, 1);
  assert.equal(env.timers.size, 1);
  assert.equal(env.script().src, 'https://game.test/play/game/shared.js?v=1');
  env.script().dispatchEvent(new env.win.Event('load'));
  await first;
  env.assertClean();
  await env.loader.loadClassicRuntime('/game/shared.js?v=1', 'fixture');
  env.assertClean();
  assert.equal(env.document.querySelectorAll('script[src]').length, 1);
});

test('a runtime timeout stays terminal after a late load and cannot be re-evaluated', async (t) => {
  const env = await createLoader(t);
  const loading = env.loader.loadClassicRuntime('/game/stalled.js', 'fixture');
  const rejected = assert.rejects(loading, /script load timed out/);
  assert.equal([...env.timers.values()][0].delay, 30000);
  env.expire();
  await rejected;
  assert.equal(env.script().dataset.apexFailed, 'true');
  env.script().dispatchEvent(new env.win.Event('load'));
  assert.notEqual(env.script().dataset.apexLoaded, 'true');
  await assert.rejects(env.loader.loadClassicRuntime('/game/stalled.js', 'fixture'), /reload the page/);
  assert.equal(env.document.querySelectorAll('script[src]').length, 1);
  env.assertClean();
});

test('network failures clear their deadline and evaluation observer', async (t) => {
  const env = await createLoader(t);
  const loading = env.loader.loadClassicRuntime('/game/missing.js', 'fixture');
  const rejected = assert.rejects(loading, /script network\/load error/);
  env.script().dispatchEvent(new env.win.Event('error'));
  await rejected;
  assert.equal(env.script().dataset.apexFailed, 'true');
  env.assertClean();
});

test('a matching evaluation error rejects even if the browser reports script load', async (t) => {
  const env = await createLoader(t);
  const loading = env.loader.loadClassicRuntime('/game/broken.js', 'fixture');
  const rejected = assert.rejects(loading, /broken initialization/);
  env.win.dispatchEvent(new env.win.ErrorEvent('error', {
    filename: env.script().src, message: 'broken initialization',
  }));
  env.script().dispatchEvent(new env.win.Event('load'));
  await rejected;
  env.assertClean();
});

test('unrelated evaluation errors do not poison a healthy runtime', async (t) => {
  const env = await createLoader(t);
  const loading = env.loader.loadClassicRuntime('/game/healthy.js', 'fixture');
  env.win.dispatchEvent(new env.win.ErrorEvent('error', {
    filename: 'https://unrelated.test/widget.js', message: 'unrelated failure',
  }));
  env.script().dispatchEvent(new env.win.Event('load'));
  await loading;
  assert.equal(env.script().dataset.apexLoaded, 'true');
  env.assertClean();
});

test('essential authorities require a ready marker after evaluation and cached load', async (t) => {
  const env = await createLoader(t);
  const missing = env.loader.loadClassicRuntime('/game/no-marker.js', 'apexArsenalConfig');
  const rejected = assert.rejects(missing, /missing apexArsenalConfig=ready after evaluation/);
  env.script().dispatchEvent(new env.win.Event('load'));
  await rejected;
  const healthy = env.loader.loadClassicRuntime('/game/with-marker.js', 'apexArsenalConfig');
  env.win.apexArsenalConfig = 'ready';
  env.document.querySelector('script[src*="with-marker"]').dispatchEvent(new env.win.Event('load'));
  await healthy;
  delete env.win.apexArsenalConfig;
  await assert.rejects(env.loader.loadClassicRuntime('/game/with-marker.js', 'apexArsenalConfig'),
    /missing apexArsenalConfig=ready after cached load/);
  env.assertClean();
});

test('a required queued timeout rejects downstream groups without starting their scripts', async (t) => {
  const env = await createLoader(t);
  const first = env.loader.loadDeferredGameRuntimes('arsenalHub');
  const rejected = assert.rejects(first, /script load timed out/);
  assert.equal(env.document.querySelectorAll('script[src]').length, 1);
  env.expire();
  await rejected;
  await assert.rejects(env.loader.loadDeferredGameRuntimes('select'), /script load timed out/);
  assert.equal(env.document.querySelectorAll('script[src]').length, 1);
  assert.notEqual(env.win.__apexDeferredRuntimesReady_arsenalHub, true);
  assert.notEqual(env.win.__apexDeferredRuntimesReady_select, true);
  env.assertClean();
});
