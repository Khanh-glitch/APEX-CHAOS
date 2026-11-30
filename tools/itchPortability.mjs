import { runInNewContext } from 'node:vm';

// Validate behavior, including the version query, rather than freezing the
// spelling of a fallback return statement that changes as the bridge evolves.
export function assertResultFramePortability(bridge) {
  const declaration = bridge.match(/function\s+resultGoldUrl\s*\(\s*\)\s*\{[\s\S]*?\n  \}/)?.[0];
  if (!declaration) throw Error('itch Result URL resolver not found');
  const entry = 'https://itch.example/html/apex-release/';
  const gold = entry + 'gold/';
  const revision = 'release + canary';
  const expected = entry + 'result-gold/index.html?v=' + encodeURIComponent(revision);
  const cases = [
    { name: 'entry-base authority', base: entry, URL },
    { name: 'Gold document-base fallback', base: undefined, URL },
    { name: 'relative fallback', base: undefined, URL: class { constructor() { throw Error('URL unavailable'); } } },
  ];
  for (const scenario of cases) {
    const value = runInNewContext(declaration + '; resultGoldUrl();', {
      window: { APEX_APP_ENTRY_BASE: scenario.base, APEX_ARSENAL_RUNTIME_REVISION: revision },
      document: { baseURI: gold },
      URL: scenario.URL,
      encodeURIComponent,
    }, { timeout: 1000 });
    const actual = new URL(value, gold).href;
    if (actual !== expected) throw Error(`itch Result URL ${scenario.name} failed: ${actual} !== ${expected}`);
  }
}
