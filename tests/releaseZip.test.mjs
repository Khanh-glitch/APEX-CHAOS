import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeReleaseManifest } from '../tools/releaseIntegrity.mjs';
import { crc32, createItchZip, verifyItchZip } from '../tools/createItchZip.mjs';

function fixture(t, kind = 'itch-html5') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-zip-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'release');
  fs.mkdirSync(path.join(directory, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'index.html'), '<script src="./assets/game.js"></script>');
  fs.writeFileSync(path.join(directory, 'assets/game.js'), 'console.log("APEX CHAOS");');
  fs.writeFileSync(path.join(directory, 'assets/vũ khí.bin'), Buffer.from([0, 1, 2, 13, 10, 255]));
  writeReleaseManifest(directory, { kind });
  return { root, directory, archive: path.join(root, 'apex.zip') };
}

test('CRC32 matches the standard known-answer vector', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(crc32(Buffer.alloc(0)), 0);
});

test('ZIP is deterministic, sorted, UTF-8-safe and contains root index plus exact manifest bytes', (t) => {
  const { root, directory, archive } = fixture(t);
  const first = createItchZip(directory, archive, { epoch: 0 });
  const second = createItchZip(directory, path.join(root, 'second.zip'), { epoch: 0 });
  assert.equal(first.sha256, second.sha256);
  assert.equal(first.files, 4);
  assert.deepEqual(first.entries, [...first.entries].sort());
  assert.ok(first.entries.includes('index.html'));
  assert.ok(first.entries.includes('assets/vũ khí.bin'));
  assert.equal(verifyItchZip(archive).sha256, first.sha256);
});

test('ZIP creation rejects stale inputs, wrong package kind and output inside the package', (t) => {
  const { directory, archive } = fixture(t);
  assert.throws(() => createItchZip(directory, path.join(directory, 'bad.zip')), /outside/);
  fs.appendFileSync(path.join(directory, 'assets/game.js'), 'changed');
  assert.throws(() => createItchZip(directory, archive), /integrity mismatch/);
  writeReleaseManifest(directory, { kind: 'web' });
  assert.throws(() => createItchZip(directory, archive), /itch-html5/);
});

test('ZIP verifier rejects compressed payload damage and truncation', (t) => {
  const { directory, archive } = fixture(t);
  createItchZip(directory, archive);
  const bytes = fs.readFileSync(archive);
  const dataStart = 30 + bytes.readUInt16LE(26) + bytes.readUInt16LE(28);
  bytes[dataStart + 2] ^= 0x40;
  fs.writeFileSync(archive, bytes);
  assert.throws(() => verifyItchZip(archive));
  fs.writeFileSync(archive, bytes.subarray(0, bytes.length - 5));
  assert.throws(() => verifyItchZip(archive), /truncated ZIP end/);
});

test('ZIP verifier rejects zip-slip names before reading compressed contents', (t) => {
  const { directory, archive } = fixture(t);
  createItchZip(directory, archive);
  const bytes = fs.readFileSync(archive);
  const central = bytes.readUInt32LE(bytes.length - 22 + 16);
  // Replace the beginning of the first central name with an equal-size ../.
  Buffer.from('../').copy(bytes, central + 46);
  fs.writeFileSync(archive, bytes);
  assert.throws(() => verifyItchZip(archive), /Unsafe ZIP entry path/);
});
