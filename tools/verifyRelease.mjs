// Run after ALL compilation/pruning steps, then verify again before uploading.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as runtimes from '../src/game/runtimeManifest.js';
import { sourceState, writeReleaseManifest, verifyReleaseManifest } from './releaseIntegrity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const directoryArg = args.find((arg) => !arg.startsWith('--')) || 'dist';
const directory = path.resolve(root, directoryArg);
const expectedPaths = [...new Set([
  'index.html', 'apexEngine.js', 'gold/shell.html', 'gold/battle-hud.html',
  'gold/mission-account.html', 'result-gold/index.html', 'bot-wave/game.html',
  ...Object.values(runtimes).filter(Array.isArray).flatMap((entries) => entries
    .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && entry[0].startsWith('/game/'))
    .map(([url]) => url)),
])];
const manifest = args.includes('--write')
  ? writeReleaseManifest(directory, { source: sourceState(root), kind: args.includes('--itch') ? 'itch-html5' : 'web', expectedPaths })
  : verifyReleaseManifest(directory, expectedPaths);
console.log(`RELEASE ${args.includes('--write') ? 'CREATED' : 'VERIFIED'}: ${manifest.totalFiles} files, ${manifest.totalBytes} bytes; source ${manifest.source?.revision}${manifest.source?.dirty ? ' (working tree changes included)' : ''}`);
