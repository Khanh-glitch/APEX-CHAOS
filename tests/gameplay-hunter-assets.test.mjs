import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';

const source = fs.readFileSync(new URL('../public/game/hero-rework/hunterGoldV10.js', import.meta.url), 'utf8');
const flush = () => new Promise(setImmediate);

function createHunterLoader() {
  const pendingImages = [];
  class PendingImage {
    set src(value) { this.url = value; pendingImages.push(this); }
  }
  const win = {};
  vm.runInContext(source, vm.createContext({ window: win, Image: PendingImage,
    document: { createElement: () => createCanvas(1, 1) } }));
  return { loader: win.APEX_HUNTER_GOLD, pendingImages };
}

for (const family of ['body', 'trap']) {
  test(`Hunter ${family} asset failure rejects preprocessing without an uncaught callback`, async () => {
    const { loader, pendingImages } = createHunterLoader();
    let outcome = null;
    const loading = loader.load().then(
      value => { outcome = { value }; },
      error => { outcome = { error }; },
    );
    const image = pendingImages.find(image => family === 'body'
      ? image.url.endsWith('/part-0.png') : image.url.includes('/clean/'));
    assert.ok(image, `the actual ${family} image loader must run`);
    assert.doesNotThrow(() => image.onerror(new Error('HTTP 503')));
    await flush();
    assert.ok(outcome?.error, 'the shared readiness promise must reject instead of remaining pending');
    assert.match(outcome.error.message, /Hunter V10 .*art failed:/);
    assert.ok(outcome.error.message.includes(image.url), 'the failure identifies the missing asset');
    await loading;
  });
}

test('Hunter trap preprocessing exceptions reject the shared readiness promise', async () => {
  const { loader, pendingImages } = createHunterLoader();
  let outcome = null;
  const loading = loader.load().then(
    value => { outcome = { value }; },
    error => { outcome = { error }; },
  );
  const trap = pendingImages.find(image => image.url.includes('/clean/'));
  // A decoded-looking source that cannot be rasterized models a derivation
  // failure inside the actual rtDeriveLayers onload callback.
  trap.width = trap.height = 2;
  assert.doesNotThrow(() => trap.onload());
  await flush();
  assert.ok(outcome?.error, 'onload derivation failure must reach the caller');
  await loading;
});
