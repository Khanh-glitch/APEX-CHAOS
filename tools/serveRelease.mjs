import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyReleaseManifest, RELEASE_MANIFEST } from './releaseIntegrity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist-itch-html5');
const mount = '/html/apex/';
const port = Number(process.env.APEX_RELEASE_PORT || 4187);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid APEX_RELEASE_PORT');
const manifest = verifyReleaseManifest(root);
if (manifest.kind !== 'itch-html5') throw Error('Browser smoke requires the verified itch HTML5 package');
const allowed = new Set(manifest.files.map((entry) => entry.path).concat(RELEASE_MANIFEST));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const sendError = (status) => { res.writeHead(status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end(http.STATUS_CODES[status]); };
  if (req.method !== 'GET' && req.method !== 'HEAD') { sendError(405); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch { sendError(400); return; }
  if (pathname === mount.slice(0, -1)) { res.writeHead(302, { Location: mount }); res.end(); return; }
  if (!pathname.startsWith(mount)) { sendError(404); return; }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some((part) => part === '..' || part === '.')) {
    sendError(400); return;
  }
  const relative = pathname.slice(mount.length) || 'index.html';
  const target = path.resolve(root, relative);
  const contained = path.relative(root, target);
  if (!contained || contained.startsWith('..') || path.isAbsolute(contained) || !allowed.has(relative)) {
    sendError(404); return;
  }
  let stats;
  try { stats = fs.statSync(target); }
  catch { sendError(404); return; }
  if (!stats.isFile()) { sendError(404); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'Content-Length': stats.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(target);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
});
server.listen(port, '127.0.0.1', () => console.log(`Verified release: http://127.0.0.1:${port}${mount}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
