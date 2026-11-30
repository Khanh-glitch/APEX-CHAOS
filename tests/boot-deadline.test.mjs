import test from 'node:test';
import assert from 'node:assert/strict';
import { withLoadDeadline } from '../src/game/loadDeadline.js';

test('a stalled load becomes an actionable failure', async () => {
  await assert.rejects(withLoadDeadline(new Promise(() => {}), 10, 'Engine'), /Engine timed out/);
});
test('successful and failed loads keep their actual outcome', async () => {
  assert.equal(await withLoadDeadline(Promise.resolve('ready'), 1000, 'Home'), 'ready');
  const failure = new Error('HTTP 503');
  await assert.rejects(withLoadDeadline(Promise.reject(failure), 1000, 'Home'), error => error === failure);
});
