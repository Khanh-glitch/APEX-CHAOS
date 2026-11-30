import { createHash } from 'node:crypto';

// Gold text receipts describe canonical Git LF content. Windows autocrlf
// checkout conversion must not look like an owner design edit. Binary art is
// always hashed byte-for-byte; no whitespace or encoding changes are accepted.
export function goldSourceSha256(file, contents) {
  const bytes = /\.(?:tsx?|jsx?|css|html)$/i.test(file)
    ? Buffer.from(contents).toString('utf8').replace(/\r\n/g, '\n')
    : contents;
  return createHash('sha256').update(bytes).digest('hex');
}
