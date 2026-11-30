import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const RELEASE_MANIFEST = 'release-manifest.json';
const ORIGIN = 'https://apex-release.invalid';
const portable = (value) => value.split(path.sep).join('/');
const hash = (value) => createHash('sha256').update(value).digest('hex');

export function releaseFiles(directory, relative = '') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw Error(`Release must not contain symbolic links: ${portable(name)}`);
    if (entry.isDirectory()) files.push(...releaseFiles(directory, name));
    else if (entry.isFile()) files.push(portable(name));
  }
  return files.sort();
}

// Preserve opening script tags: their src attributes are boot dependencies.
// Only bodies are omitted, because template strings inside them are not markup.
export function htmlResourceReferences(html) {
  const markup = html.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1</script>')
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style\s*>/gi, '$1</style>');
  const refs = [];
  for (const tag of markup.matchAll(/<(script|link|img|iframe|audio|video|source|track|embed|object|base)\b[^>]*>/gi)) {
    for (const attr of tag[0].matchAll(/\b(src|href|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      const name = attr[1].toLowerCase();
      const kind = tag[1].toLowerCase();
      if (name === 'href' && kind !== 'link' && kind !== 'base') continue;
      if (name === 'data' && kind !== 'object') continue;
      refs.push({ value: attr[2] ?? attr[3] ?? attr[4], base: kind === 'base' });
    }
  }
  return refs;
}

export function localResourcePath(raw, documentPath, base = null, { nested = false } = {}) {
  const value = String(raw).trim();
  if (!value || value.startsWith('#') || value.includes('${') || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) return null;
  const mount = nested ? '/html/apex-release/' : '/';
  const documentUrl = new URL(documentPath, ORIGIN + mount);
  const resolved = new URL(value.replaceAll('&amp;', '&'), base ? new URL(base, documentUrl) : documentUrl);
  if (resolved.origin !== ORIGIN) return null;
  if (!resolved.pathname.startsWith(mount)) throw Error(`Resource escapes nested hosting path: ${documentPath} -> ${raw}`);
  return decodeURIComponent(resolved.pathname.slice(mount.length));
}

export function auditReleaseResources(directory, expectedPaths = [], { nested = false } = {}) {
  const files = releaseFiles(directory);
  const available = new Set(files);
  const missing = [];
  const check = (file, raw, base) => {
    if (nested && /^\/(?!\/)/.test(String(raw).trim())) {
      missing.push(`${file} -> ${raw} (escapes nested hosting path)`);
      return;
    }
    const target = localResourcePath(raw, file, base, { nested });
    if (target !== null && !available.has(target)) missing.push(`${file} -> ${raw}`);
  };
  for (const required of expectedPaths) {
    const target = required.replace(/^\/+/, '').split(/[?#]/, 1)[0];
    if (!available.has(target)) missing.push(`required runtime -> ${required}`);
  }
  for (const file of files) {
    if (/\.html$/i.test(file)) {
      const refs = htmlResourceReferences(fs.readFileSync(path.join(directory, file), 'utf8'));
      const base = refs.find((ref) => ref.base)?.value;
      for (const ref of refs) if (!ref.base) check(file, ref.value, base);
    } else if (/\.css$/i.test(file)) {
      const css = fs.readFileSync(path.join(directory, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const ref of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) {
        check(file, ref[1] ?? ref[2] ?? ref[3]);
      }
    }
  }
  if (missing.length) throw Error(`Release contains missing resources:\n  ${[...new Set(missing)].join('\n  ')}`);
  return files;
}

export function sourceState(root) {
  const git = (args, encoding = 'utf8') => execFileSync('git', args, { cwd: root, encoding, maxBuffer: 128 * 1024 * 1024 });
  const revision = git(['rev-parse', 'HEAD']).trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid Git source revision');
  const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  const digest = createHash('sha256').update(git(['diff', '--binary', 'HEAD', '--'], null));
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean).sort();
  for (const file of untracked) {
    const target = path.join(root, file);
    if (fs.statSync(target).isFile()) digest.update(file).update('\0').update(hash(fs.readFileSync(target)));
  }
  return { revision, dirty: Boolean(status), workingTreeSha256: digest.digest('hex') };
}

export function writeReleaseManifest(directory, { source, kind = 'web', expectedPaths = [] } = {}) {
  const files = auditReleaseResources(directory, expectedPaths, { nested: kind === 'itch-html5' }).filter((file) => file !== RELEASE_MANIFEST);
  const entries = files.map((file) => {
    const bytes = fs.readFileSync(path.join(directory, file));
    return { path: file, bytes: bytes.length, sha256: hash(bytes) };
  });
  const manifest = {
    schemaVersion: 1,
    kind,
    generatedAt: new Date().toISOString(),
    source,
    totalFiles: entries.length,
    totalBytes: entries.reduce((sum, file) => sum + file.bytes, 0),
    files: entries,
  };
  fs.writeFileSync(path.join(directory, RELEASE_MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export function verifyReleaseManifest(directory, expectedPaths = []) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, RELEASE_MANIFEST), 'utf8'));
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.files)) throw Error('Unsupported release manifest');
  const actual = auditReleaseResources(directory, expectedPaths, { nested: manifest.kind === 'itch-html5' }).filter((file) => file !== RELEASE_MANIFEST);
  const listed = manifest.files.map((entry) => entry.path);
  if (new Set(listed).size !== listed.length || JSON.stringify([...listed].sort()) !== JSON.stringify(actual)) {
    throw Error('Release inventory differs: files were added, removed, or duplicated after validation');
  }
  for (const entry of manifest.files) {
    const bytes = fs.readFileSync(path.join(directory, entry.path));
    if (bytes.length !== entry.bytes || hash(bytes) !== entry.sha256) throw Error(`Release integrity mismatch: ${entry.path}`);
  }
  if (manifest.totalFiles !== actual.length || manifest.totalBytes !== manifest.files.reduce((sum, entry) => sum + entry.bytes, 0)) {
    throw Error('Release manifest totals are inconsistent');
  }
  return manifest;
}
