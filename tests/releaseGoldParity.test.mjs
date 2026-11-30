import test from 'node:test';
import assert from 'node:assert/strict';
import { goldSourceSha256 } from '../tools/goldSourceIntegrity.mjs';

test('Gold owner text hash accepts LF and Windows CRLF checkouts', () => {
  const lf = Buffer.from('export const label = "NHIỆM VỤ";\nexport const size = 12;\n');
  const crlf = Buffer.from(lf.toString('utf8').replace(/\n/g, '\r\n'));
  assert.equal(goldSourceSha256('ui.tsx', lf), goldSourceSha256('ui.tsx', crlf));
  assert.equal(goldSourceSha256('index.css', lf), goldSourceSha256('index.css', crlf));
});

test('Gold owner text hash still rejects design changes and whitespace edits', () => {
  const original = Buffer.from('const size = 12;\n');
  assert.notEqual(goldSourceSha256('ui.tsx', original), goldSourceSha256('ui.tsx', Buffer.from('const size = 13;\n')));
  assert.notEqual(goldSourceSha256('ui.tsx', original), goldSourceSha256('ui.tsx', Buffer.from('const size = 12; \n')));
});

test('Gold binary image receipts preserve every byte including CRLF sequences', () => {
  const original = Buffer.from([0xff, 0xd8, 0x0d, 0x0a, 0x00]);
  const changed = Buffer.from([0xff, 0xd8, 0x0a, 0x00]);
  assert.notEqual(goldSourceSha256('assets/arena.jpg', original), goldSourceSha256('assets/arena.jpg', changed));
});
