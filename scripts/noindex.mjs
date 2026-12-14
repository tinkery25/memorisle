/**
 * Marks a build as non-indexable when NOINDEX=1.
 *
 * The dev deployment (memorisle.win) shares this repository with production,
 * so the flag lives in the Cloudflare project's build variables rather than in
 * the source. Three signals are written, because each covers a different
 * crawler path:
 *
 *   - X-Robots-Tag on every response (headers, non-HTML assets)
 *   - <meta name="robots"> in index.html (in case the header is stripped)
 *   - robots.txt (politely asks crawlers not to start)
 *
 * Production never sets NOINDEX, so this script exits without touching dist.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

if (process.env.NOINDEX !== '1') {
  process.exit(0);
}

const dist = path.resolve('dist');
const read = (file) => readFile(path.join(dist, file), 'utf8');
const write = (file, value) => writeFile(path.join(dist, file), value);

const robots = 'User-agent: *\nDisallow: /\n';
await write('robots.txt', robots);

const headersPath = path.join(dist, '_headers');
const headers = await read('_headers');
const withNoindex = headers.replace(/^\/\*\r?\n/m, '/*\n  X-Robots-Tag: noindex, nofollow\n');
await write('_headers', withNoindex === headers ? `/*\n  X-Robots-Tag: noindex, nofollow\n\n${headers}` : withNoindex);

const html = await read('index.html');
const marked = html.replace(
  /<meta name="robots" content="[^"]*"\s*\/?>/,
  '<meta name="robots" content="noindex, nofollow" />',
);
await write('index.html', marked === html ? html.replace('</head>', '    <meta name="robots" content="noindex, nofollow" />\n  </head>') : marked);

console.log('NOINDEX=1: robots.txt, X-Robots-Tag and meta robots set for this build.');
