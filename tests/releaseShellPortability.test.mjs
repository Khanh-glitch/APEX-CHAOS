import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertShellPortability, assertArenaMaterialPortability } from '../tools/itchPortability.mjs';

const shell = fs.readFileSync(new URL('../public/gold/shell.html', import.meta.url), 'utf8');
const arena = fs.readFileSync(new URL('../public/game/evolution/apexEvolutionArenas.js', import.meta.url), 'utf8');

test('Battle HUD and Lucky Draw preserve nested mount, Gold fallback and cache revision in every resolver branch', () => {
  assert.doesNotThrow(() => assertShellPortability(shell));
});

test('shell portability checks reject origin-root escape regressions', () => {
  const broken = shell.replace("return 'battle-hud.html'+rev;", "return '/gold/battle-hud.html'+rev;");
  assert.throws(() => assertShellPortability(broken), /resolveBattleHudUrl relative fallback failed/);
});

test('shell portability checks reject lost cache revisions and missing donor resolvers', () => {
  const broken = shell.replaceAll("'gold/lucky-draw.html'+rev", "'gold/lucky-draw.html'");
  assert.throws(() => assertShellPortability(broken), /buildLuckyDonorURL app URL authority failed/);
  assert.throws(() => assertShellPortability(''), /resolver not found/);
});

test('arena material URLs preserve the app mount before and after portable URL rewriting', () => {
  assert.doesNotThrow(() => assertArenaMaterialPortability(arena));
  // The portable package rewrites first-party origin-root asset literals.
  const portable = arena.replace(/(["'`])\/assets\//g, '$1../assets/');
  assert.doesNotThrow(() => assertArenaMaterialPortability(portable));
});

test('arena portability checks reject origin-root and parent-directory material escapes', () => {
  for (const badRoot of ['/assets/', '../assets/']) {
    const broken = arena.replace("'assets/evolution/materials/'", "'" + badRoot + "evolution/materials/'");
    assert.throws(() => assertArenaMaterialPortability(broken), /Arena material app URL authority failed/);
  }
});
