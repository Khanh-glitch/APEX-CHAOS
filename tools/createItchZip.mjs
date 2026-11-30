// Classic ZIP writer/validator for the verified HTML5 release. No OS archiver
// or extra dependency is required. ZIP64 is intentionally rejected, not emitted.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RELEASE_MANIFEST, verifyReleaseManifest } from './releaseIntegrity.mjs';

const MAX32 = 0xffffffff;
const FLAGS = 0x0800; // UTF-8 names, no encryption or data descriptors.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
export function crc32(bytes) {
  let crc = MAX32;
  for (const value of bytes) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8);
  return (crc ^ MAX32) >>> 0;
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
function safeName(name) {
  if (!name || name.includes('\\') || name.includes(':') || name.includes('\0') || name.startsWith('/')
    || name.split('/').some((part) => !part || part === '.' || part === '..')) throw Error(`Unsafe ZIP entry path: ${name}`);
  return name;
}
function dosTimestamp(epoch) {
  const value = epoch === undefined ? Date.UTC(1980, 0, 1) : Number(epoch) * 1000;
  if (!Number.isFinite(value)) throw Error('SOURCE_DATE_EPOCH must be a finite Unix timestamp');
  const date = new Date(Math.max(Date.UTC(1980, 0, 1), value));
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 2107) throw Error('ZIP timestamp exceeds the classic DOS date range');
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2),
    date: ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}
function classicSize(value) {
  if (value >= MAX32) throw Error('Release exceeds classic ZIP limits; ZIP64 is not supported');
  return value;
}

export function createItchZip(directory, output, { epoch = process.env.SOURCE_DATE_EPOCH } = {}) {
  directory = path.resolve(directory);
  output = path.resolve(output);
  const inside = path.relative(directory, output);
  if (!inside || (!inside.startsWith('..' + path.sep) && inside !== '..' && !path.isAbsolute(inside))) {
    throw Error('ZIP output must be outside the verified release directory');
  }
  const manifest = verifyReleaseManifest(directory, ['index.html']);
  if (manifest.kind !== 'itch-html5') throw Error('ZIP input must be the verified itch-html5 package');
  const manifestBytes = fs.readFileSync(path.join(directory, RELEASE_MANIFEST));
  const records = new Map(manifest.files.map((entry) => [entry.path, entry]));
  records.set(RELEASE_MANIFEST, { bytes: manifestBytes.length, sha256: sha256(manifestBytes) });
  const names = [...records.keys()].sort();
  if (names.length >= 0xffff) throw Error('Release exceeds classic ZIP entry-count limit');
  const timestamp = dosTimestamp(epoch);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const temporary = output + '.' + randomUUID() + '.tmp';
  let fd;
  try {
    fd = fs.openSync(temporary, 'wx');
    const central = [];
    let offset = 0;
    const write = (bytes) => { fs.writeFileSync(fd, bytes); offset += bytes.length; classicSize(offset); };
    for (const name of names) {
      safeName(name);
      const nameBytes = Buffer.from(name, 'utf8');
      if (nameBytes.length > 0xffff) throw Error(`ZIP entry name too long: ${name}`);
      const bytes = name === RELEASE_MANIFEST ? manifestBytes : fs.readFileSync(path.join(directory, name));
      const record = records.get(name);
      if (bytes.length !== record.bytes || sha256(bytes) !== record.sha256) throw Error(`Release changed while creating ZIP: ${name}`);
      const compressed = deflateRawSync(bytes, { level: 9 });
      classicSize(bytes.length);
      classicSize(compressed.length);
      const crc = crc32(bytes);
      const localOffset = offset;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(FLAGS, 6);
      local.writeUInt16LE(8, 8);
      local.writeUInt16LE(timestamp.time, 10);
      local.writeUInt16LE(timestamp.date, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(compressed.length, 18);
      local.writeUInt32LE(bytes.length, 22);
      local.writeUInt16LE(nameBytes.length, 26);
      write(local); write(nameBytes); write(compressed);
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(20, 6);
      header.writeUInt16LE(FLAGS, 8);
      header.writeUInt16LE(8, 10);
      header.writeUInt16LE(timestamp.time, 12);
      header.writeUInt16LE(timestamp.date, 14);
      header.writeUInt32LE(crc, 16);
      header.writeUInt32LE(compressed.length, 20);
      header.writeUInt32LE(bytes.length, 24);
      header.writeUInt16LE(nameBytes.length, 28);
      header.writeUInt32LE(localOffset, 42);
      central.push(header, nameBytes);
    }
    const centralOffset = offset;
    for (const bytes of central) write(bytes);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(names.length, 8);
    end.writeUInt16LE(names.length, 10);
    end.writeUInt32LE(offset - centralOffset, 12);
    end.writeUInt32LE(centralOffset, 16);
    write(end);
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    const receipt = verifyItchZip(temporary);
    fs.renameSync(temporary, output);
    return { ...receipt, output };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    if (fs.existsSync(temporary)) fs.rmSync(temporary);
  }
}

export function verifyItchZip(archive) {
  const zip = fs.readFileSync(archive);
  const end = zip.length - 22;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50 || zip.readUInt16LE(end + 20) !== 0) throw Error('Invalid or truncated ZIP end record');
  if (zip.readUInt16LE(end + 4) || zip.readUInt16LE(end + 6)) throw Error('Multi-disk ZIP is unsupported');
  const count = zip.readUInt16LE(end + 10);
  let cursor = zip.readUInt32LE(end + 16);
  if (count !== zip.readUInt16LE(end + 8) || cursor + zip.readUInt32LE(end + 12) !== end) throw Error('Invalid ZIP central directory');
  const centralStart = cursor;
  const entries = new Map();
  let expectedLocalOffset = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || zip.readUInt32LE(cursor) !== 0x02014b50) throw Error('Invalid ZIP central entry');
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > end) throw Error('Truncated ZIP central entry');
    const nameBytes = zip.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = safeName(nameBytes.toString('utf8'));
    if (!Buffer.from(name, 'utf8').equals(nameBytes)) throw Error('Invalid ZIP UTF-8 entry name');
    if (entries.has(name)) throw Error(`Duplicate ZIP entry: ${name}`);
    if (zip.readUInt16LE(cursor + 8) !== FLAGS || zip.readUInt16LE(cursor + 10) !== 8 || zip.readUInt16LE(cursor + 34) !== 0) throw Error(`Unsupported ZIP entry: ${name}`);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const size = zip.readUInt32LE(cursor + 24);
    const local = zip.readUInt32LE(cursor + 42);
    if (local !== expectedLocalOffset || local + 30 > centralStart || zip.readUInt32LE(local) !== 0x04034b50) throw Error(`Invalid ZIP local entry: ${name}`);
    const localNameLength = zip.readUInt16LE(local + 26);
    const dataStart = local + 30 + localNameLength + zip.readUInt16LE(local + 28);
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralStart || !zip.subarray(local + 30, local + 30 + localNameLength).equals(nameBytes)
      || zip.readUInt16LE(local + 6) !== FLAGS || zip.readUInt16LE(local + 8) !== 8
      || zip.readUInt32LE(local + 14) !== crc || zip.readUInt32LE(local + 18) !== compressedSize || zip.readUInt32LE(local + 22) !== size) {
      throw Error(`ZIP local/central mismatch: ${name}`);
    }
    const bytes = inflateRawSync(zip.subarray(dataStart, dataEnd), { maxOutputLength: Math.max(1, size) });
    if (bytes.length !== size || crc32(bytes) !== crc) throw Error(`ZIP CRC/size mismatch: ${name}`);
    entries.set(name, { bytes: size, sha256: sha256(bytes), ...(name === RELEASE_MANIFEST ? { contents: bytes } : {}) });
    expectedLocalOffset = dataEnd;
    cursor = next;
  }
  if (cursor !== end || expectedLocalOffset !== centralStart) throw Error('Unexpected ZIP directory or trailing data');
  if (!entries.has('index.html') || !entries.has(RELEASE_MANIFEST)) throw Error('ZIP must contain index.html and release-manifest.json at its root');
  const manifest = JSON.parse(entries.get(RELEASE_MANIFEST).contents.toString('utf8'));
  if (manifest.schemaVersion !== 1 || manifest.kind !== 'itch-html5' || !Array.isArray(manifest.files)) throw Error('ZIP contains an invalid itch release manifest');
  const wanted = [...manifest.files.map((file) => file.path), RELEASE_MANIFEST].sort();
  if (new Set(wanted).size !== wanted.length || JSON.stringify(wanted) !== JSON.stringify([...entries.keys()].sort())) throw Error('ZIP inventory differs from release manifest');
  for (const file of manifest.files) {
    const actual = entries.get(file.path);
    if (actual.bytes !== file.bytes || actual.sha256 !== file.sha256) throw Error(`ZIP manifest integrity mismatch: ${file.path}`);
  }
  const totalBytes = manifest.files.reduce((sum, file) => sum + file.bytes, 0);
  if (manifest.totalFiles !== manifest.files.length || manifest.totalBytes !== totalBytes) throw Error('ZIP manifest totals are inconsistent');
  return { files: count, uncompressedBytes: totalBytes + entries.get(RELEASE_MANIFEST).bytes, archiveBytes: zip.length, sha256: sha256(zip), source: manifest.source, entries: [...entries.keys()] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const values = args.filter((arg) => arg !== '--verify');
  const result = args.includes('--verify')
    ? verifyItchZip(path.resolve(root, values[0] || 'APEX-CHAOS-itch-html5.zip'))
    : createItchZip(path.resolve(root, values[0] || 'dist-itch-html5'), path.resolve(root, values[1] || 'APEX-CHAOS-itch-html5.zip'));
  console.log(`ITCH ZIP VERIFIED: ${result.files} root-relative files, ${result.archiveBytes} bytes, SHA256 ${result.sha256}${result.output ? '\n' + result.output : ''}`);
}
