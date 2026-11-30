import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../public/game/product/productAssetRuntime.js', import.meta.url), 'utf8');
const flush = () => new Promise(setImmediate);

function createAssets({ deferredDecode = false } = {}) {
  const transfers = [];
  const images = [];
  const win = { location: { href: 'https://game.test/' } };
  class FakeImage {
    constructor() { images.push(this); }
    set src(value) {
      this.url = value;
      if (value) queueMicrotask(() => this.onload?.());
    }
    decode() {
      if (!deferredDecode) return Promise.resolve();
      return new Promise((resolve, reject) => {
        this.finishDecode = resolve;
        this.failDecode = reject;
      });
    }
  }
  const context = vm.createContext({
    window: win, performance, URL, AbortController, DOMException, Image: FakeImage, console,
    fetch(url, { signal }) {
      return new Promise((resolve, reject) => {
        const transfer = {
          url, signal, settled: false,
          complete() {
            if (this.settled) return;
            this.settled = true;
            resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
          },
        };
        transfers.push(transfer);
        const abort = () => {
          transfer.settled = true;
          reject(new DOMException('Aborted', 'AbortError'));
        };
        if (signal.aborted) abort();
        else signal.addEventListener('abort', abort, { once: true });
      });
    },
  });
  vm.runInContext(source, context);
  return { api: win.apexProductAssets, transfers, images };
}

test('Replacing a preparation cancels the old subscriber and completes the new one', async () => {
  const { api, transfers } = createAssets();
  const first = api.prepare('mode', { decode: false }).catch(error => error.name);
  await flush();
  const second = api.prepare('mode', { decode: false });
  await flush();
  for (const transfer of transfers) transfer.complete();
  assert.equal(await first, 'AbortError');
  assert.equal((await second).ready, true);
  assert.equal(api.state().inflight.length, 0);
  assert.equal(api.state().records.every(record => record.state === 'FETCHED'), true);
});

test('Cancelling one surface does not abort another subscriber to the same assets', async () => {
  const { api, transfers, images } = createAssets();
  const first = api.prepare('mode', { scope: 'first' }).catch(error => error.name);
  const second = api.prepare('mode', { scope: 'second' });
  await flush();
  api.cancel('first');
  assert.equal(transfers.length, 2);
  assert.equal(transfers.some(transfer => transfer.signal.aborted), false);
  for (const transfer of transfers) transfer.complete();
  assert.equal(await first, 'AbortError');
  assert.equal((await second).ready, true);
  assert.equal(images.length, 2);
  assert.equal(api.state().records.every(record => record.state === 'READY'), true);
});

test('Cancelling the final consumer aborts transfers and permits an immediate retry', async () => {
  const { api, transfers } = createAssets();
  const first = api.prepare('mode', { scope: 'screen', decode: false }).catch(error => error.name);
  await flush();
  api.cancel('screen');
  assert.equal(transfers.every(transfer => transfer.signal.aborted), true);
  const retry = api.prepare('mode', { scope: 'screen', decode: false });
  await flush();
  for (const transfer of transfers) transfer.complete();
  assert.equal(await first, 'AbortError');
  assert.equal((await retry).ready, true);
  assert.equal(api.state().records.every(record => record.state === 'FETCHED'), true);
});

test('A superseded preparation before network start does not poison its replacement', async () => {
  const { api, transfers } = createAssets();
  const first = api.prepare('mode', { decode: false }).catch(error => error.name);
  const second = api.prepare('mode', { decode: false });
  await flush();
  for (const transfer of transfers) transfer.complete();
  assert.equal(await first, 'AbortError');
  assert.equal((await second).ready, true);
  assert.equal(transfers.length, 2);
});

test('One cancelled image subscriber leaves the shared decode usable by the other', async () => {
  const { api, transfers, images } = createAssets({ deferredDecode: true });
  const first = api.prepare('mode', { scope: 'first' }).catch(error => error.name);
  const second = api.prepare('mode', { scope: 'second' });
  await flush();
  for (const transfer of transfers) transfer.complete();
  await flush();
  assert.equal(images.length, 2);
  assert.equal(api.state().records.every(record => record.state === 'DECODING'), true);
  api.cancel('first');
  assert.equal(images.every(image => image.url !== ''), true);
  for (const image of images) image.finishDecode();
  assert.equal(await first, 'AbortError');
  assert.equal((await second).ready, true);
  assert.equal(api.state().inflight.length, 0);
});

test('Cancelled image decodes cannot overwrite or remove an immediate retry', async () => {
  const { api, transfers, images } = createAssets({ deferredDecode: true });
  const first = api.prepare('mode').catch(error => error.name);
  await flush();
  for (const transfer of transfers) transfer.complete();
  await flush();
  const abandonedImages = images.slice();
  const retry = api.prepare('mode');
  assert.equal(abandonedImages.every(image => image.url === ''), true);
  await flush();
  for (const transfer of transfers) transfer.complete();
  await flush();
  const retryImages = images.slice(abandonedImages.length);
  assert.equal(retryImages.length, 2);
  assert.equal(api.state().records.every(record => record.state === 'DECODING'), true);
  assert.equal(api.state().inflight.length, 2);
  // Browser decoders can settle after cancellation. A stale completion must
  // never certify the replacement or clear its in-flight lease.
  for (const image of abandonedImages) image.finishDecode();
  await flush();
  assert.equal(api.state().records.every(record => record.state === 'DECODING'), true);
  assert.equal(api.state().inflight.length, 2);
  for (const image of retryImages) image.finishDecode();
  assert.equal(await first, 'AbortError');
  assert.equal((await retry).ready, true);
  assert.equal(api.state().records.every(record => record.state === 'READY'), true);
});

test('A failed image decode remains an error and a later attempt can recover', async () => {
  const { api, transfers, images } = createAssets({ deferredDecode: true });
  const first = api.prepare('mode').catch(error => error.message);
  await flush();
  for (const transfer of transfers) transfer.complete();
  await flush();
  images[0].failDecode(new Error('corrupt image'));
  images[1].finishDecode();
  assert.match(await first, /image decode failed/);
  const retry = api.prepare('mode');
  await flush();
  for (const transfer of transfers) transfer.complete();
  await flush();
  images.at(-1).finishDecode();
  assert.equal((await retry).ready, true);
});
