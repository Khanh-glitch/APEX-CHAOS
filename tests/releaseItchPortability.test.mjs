import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertResultFramePortability } from '../tools/itchPortability.mjs';

const bridge = fs.readFileSync(new URL('../public/game/gold/goldProductBridge.js', import.meta.url), 'utf8');
const portable = bridge.replace("return '/result-gold/index.html'+rev;", "return '../result-gold/index.html'+rev;");

test('current Result bridge preserves nested mount and cache revision in all resolver branches', () => {
  assert.doesNotThrow(() => assertResultFramePortability(portable));
});

test('Result portability check rejects origin-root fallbacks and lost cache revisions', () => {
  assert.throws(() => assertResultFramePortability(bridge), /relative fallback failed/);
  assert.throws(() => assertResultFramePortability(portable.replaceAll("+rev", "")), /failed/);
  assert.throws(() => assertResultFramePortability(''), /resolver not found/);
});
