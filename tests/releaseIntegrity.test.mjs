import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditReleaseResources, sourceState, writeReleaseManifest, verifyReleaseManifest } from '../tools/releaseIntegrity.mjs';

function fixture(t, files) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-release-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), contents);
  }
  return directory;
}

test('rejects missing external-script dependencies while ignoring inline JS templates', (t) => {
  const directory = fixture(t, { 'index.html': `<script src='game/boot.js'></script><script>const markup='<img src="not-a-resource.png">';</script>` });
  assert.throws(() => auditReleaseResources(directory), /index.html -> game\/boot.js/);
  fs.mkdirSync(path.join(directory, 'game'));
  fs.writeFileSync(path.join(directory, 'game/boot.js'), '');
  assert.doesNotThrow(() => auditReleaseResources(directory));
});

test('checks nested HTML, CSS and encoded asset paths using browser URL resolution', (t) => {
  const directory = fixture(t, {
    'index.html': '<iframe src="gold/shell.html?rev=1"></iframe>',
    'gold/shell.html': '<base href="../"><link href="css/app.css"><img src="art/arena%20one.webp#view">',
    'css/app.css': 'a { background:url(../art/arena%20one.webp); }',
    'art/arena one.webp': 'image',
  });
  assert.doesNotThrow(() => auditReleaseResources(directory));
  fs.unlinkSync(path.join(directory, 'art/arena one.webp'));
  assert.throws(() => auditReleaseResources(directory), /arena%20one/);
});

test('verifies post-build bytes and rejects subsequent corruption, additions and removals', (t) => {
  const directory = fixture(t, { 'index.html': '<script src="game.js"></script>', 'game.js': 'one' });
  const source = { revision: 'a'.repeat(40), dirty: true, workingTreeSha256: 'b'.repeat(64) };
  const manifest = writeReleaseManifest(directory, { source });
  assert.equal(manifest.totalFiles, 2);
  assert.equal(verifyReleaseManifest(directory).source.dirty, true);
  fs.writeFileSync(path.join(directory, 'game.js'), 'two');
  assert.throws(() => verifyReleaseManifest(directory), /integrity mismatch: game.js/);
  fs.writeFileSync(path.join(directory, 'game.js'), 'one');
  fs.writeFileSync(path.join(directory, 'unexpected.txt'), 'extra');
  assert.throws(() => verifyReleaseManifest(directory), /inventory differs/);
  fs.unlinkSync(path.join(directory, 'unexpected.txt'));
  fs.unlinkSync(path.join(directory, 'game.js'));
  assert.throws(() => verifyReleaseManifest(directory), /missing resources/);
});

test('requires dynamically loaded runtime graph files', (t) => {
  const directory = fixture(t, { 'index.html': '<h1>APEX</h1>' });
  assert.throws(() => auditReleaseResources(directory, ['/game/deferred.js?v=release']), /required runtime/);
});

test('portable releases reject origin-root resources that escape the itch mount', (t) => {
  const directory = fixture(t, { 'index.html': '<script src="/game.js"></script>', 'game.js': 'boot' });
  assert.doesNotThrow(() => writeReleaseManifest(directory));
  assert.throws(() => writeReleaseManifest(directory, { kind: 'itch-html5' }), /escapes nested hosting path/);
  fs.writeFileSync(path.join(directory, 'index.html'), '<script src="../game.js"></script>');
  assert.throws(() => writeReleaseManifest(directory, { kind: 'itch-html5' }), /escapes nested hosting path/);
  fs.writeFileSync(path.join(directory, 'index.html'), '<script src="./game.js"></script>');
  assert.doesNotThrow(() => writeReleaseManifest(directory, { kind: 'itch-html5' }));
});

test('source receipt distinguishes clean HEAD, modified content, and untracked content', (t) => {
  const directory = fixture(t, { 'source.js': 'original' });
  const git = (...args) => execFileSync('git', args, { cwd: directory, stdio: 'pipe' });
  git('init');
  git('add', '.');
  git('-c', 'user.name=Release Test', '-c', 'user.email=release-test@example.invalid', 'commit', '-m', 'fixture');
  const clean = sourceState(directory);
  assert.equal(clean.dirty, false);
  fs.writeFileSync(path.join(directory, 'source.js'), 'modified');
  const modified = sourceState(directory);
  assert.equal(modified.dirty, true);
  assert.equal(modified.revision, clean.revision);
  assert.notEqual(modified.workingTreeSha256, clean.workingTreeSha256);
  fs.writeFileSync(path.join(directory, 'new.js'), 'new source');
  const withUntracked = sourceState(directory);
  assert.notEqual(withUntracked.workingTreeSha256, modified.workingTreeSha256);
});
