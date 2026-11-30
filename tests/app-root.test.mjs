import test from 'node:test';
import assert from 'node:assert/strict';

test('legacy and modern consumers share the nested entry root after Gold changes base', async () => {
  const prior = globalThis.window;
  try {
    globalThis.window = { location: { href: 'https://game.test/html/apex/index.html?version=1' } };
    const mod = await import('../src/game/appRoot.js?fixture=nested');
    assert.equal(window.__APEX_APP_ROOT__, 'https://game.test/html/apex/');
    assert.equal(window.__APEX_APP_ROOT__, window.APEX_APP_ENTRY_BASE);
    window.document = { baseURI: 'https://game.test/html/apex/gold/' };
    assert.equal(mod.apexAppUrl('/gold/battle-hud.html?v=2'), 'https://game.test/html/apex/gold/battle-hud.html?v=2');
    assert.equal(window.__APEX_APP_ROOT__ + 'assets/evolution/test.webp', 'https://game.test/html/apex/assets/evolution/test.webp');
  } finally { globalThis.window = prior; }
});
