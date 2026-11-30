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

// Battle HUD and Lucky Draw are runtime-loaded documents, so static HTML
// resource checks cannot see their URLs. Exercise the authored resolvers with
// the same entry authority and Gold base used by the mounted product shell.
export function assertShellPortability(shell) {
  const nested = 'https://itch.example/html/apex-release/';
  const revision = 'release + canary';
  const cases = [
    { name: 'app URL authority', entry: nested, helper: true, staleDocumentBase: true },
    { name: 'entry-base authority', entry: nested, entryBase: true },
    { name: 'throwing helper fallback', entry: nested, helperThrows: true, entryBase: true },
    { name: 'mounted Gold fallback', entry: nested },
    { name: 'invalid entry-base fallback', entry: nested, invalidEntryBase: true },
    { name: 'relative fallback', entry: nested, urlUnavailable: true },
    { name: 'standalone Gold document', entry: nested, standalone: true },
    { name: 'origin-root deployment', entry: 'https://game.example/', helper: true },
    { name: 'absent revision', entry: nested, helper: true, revision: undefined },
  ];
  for (const [name, file] of [['resolveBattleHudUrl', 'battle-hud.html'], ['buildLuckyDonorURL', 'lucky-draw.html']]) {
    const declaration = shell.match(new RegExp('function\\s+' + name + '\\s*\\(\\s*\\)\\s*\\{[\\s\\S]*?\\n  \\}'))?.[0];
    if (!declaration) throw Error(`Gold shell URL resolver not found: ${name}`);
    for (const scenario of cases) {
      const gold = scenario.entry + 'gold/';
      const rev = Object.hasOwn(scenario, 'revision') ? scenario.revision : revision;
      const globals = { APEX_ARSENAL_RUNTIME_REVISION: rev, __APEX_APP_ROOT__: '/' };
      if (scenario.helper) globals.APEX_APP_URL = (value) => new URL(value, scenario.entry).href;
      if (scenario.helperThrows) globals.APEX_APP_URL = () => { throw Error('authority unavailable'); };
      if (scenario.entryBase) globals.APEX_APP_ENTRY_BASE = scenario.entry;
      if (scenario.invalidEntryBase) globals.APEX_APP_ENTRY_BASE = 'invalid-base';
      const value = runInNewContext(declaration + '; ' + name + '();', {
        window: globals,
        document: { baseURI: scenario.staleDocumentBase ? 'https://wrong.example/gold/' : gold + (scenario.standalone ? 'shell.html' : '') },
        URL: scenario.urlUnavailable ? class { constructor() { throw Error('URL unavailable'); } } : URL,
        encodeURIComponent,
      }, { timeout: 1000 });
      const actual = new URL(value, gold).href;
      const expected = gold + file + (rev ? '?v=' + encodeURIComponent(rev) : '');
      if (actual !== expected) throw Error(`Gold shell ${name} ${scenario.name} failed: ${actual} !== ${expected}`);
    }
  }
}

export function assertArenaMaterialPortability(runtime) {
  const material = runtime.match(/const\s+MAT\s*=\s*['"][^'"]+['"]\s*;/)?.[0];
  const resolver = runtime.match(/function\s+materialUrl\s*\(\s*name\s*\)\s*\{[\s\S]*?\n  \}/)?.[0];
  if (!material || !resolver) throw Error('Arena material URL resolver not found');
  const nested = 'https://itch.example/html/apex-release/';
  const cases = [
    { name: 'app URL authority', entry: nested, helper: true },
    { name: 'entry-base authority', entry: nested, entryBase: true },
    { name: 'legacy absolute authority', entry: nested, legacy: true },
    { name: 'legacy authority without slash', entry: nested, legacyNoSlash: true },
    { name: 'entry-location fallback', entry: nested },
    { name: 'origin-root deployment', entry: 'https://game.example/', helper: true },
  ];
  for (const scenario of cases) {
    const globals = { location: { href: scenario.entry + 'index.html?preview=1' } };
    if (scenario.helper) {
      globals.APEX_APP_URL = (value) => new URL(value, scenario.entry).href;
      globals.__APEX_APP_ROOT__ = '/'; // A stale legacy alias cannot override the authority.
    }
    if (scenario.entryBase) globals.APEX_APP_ENTRY_BASE = scenario.entry;
    if (scenario.legacy) globals.__APEX_APP_ROOT__ = scenario.entry;
    if (scenario.legacyNoSlash) globals.__APEX_APP_ROOT__ = scenario.entry.slice(0, -1);
    for (const name of ['rust_steel.jpg', 'ice_surface.jpg', 'copper_circuit.jpg', 'hex_basalt.jpg', 'dark_weave.jpg']) {
      const actual = runInNewContext(material + '\n' + resolver + '; materialUrl(name);', { g: globals, URL, name }, { timeout: 1000 });
      const expected = scenario.entry + 'assets/evolution/materials/' + name;
      if (actual !== expected) throw Error(`Arena material ${scenario.name} failed: ${actual} !== ${expected}`);
    }
  }
}
