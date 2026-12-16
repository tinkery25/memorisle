/**
 * Marks a build as non-indexable when NOINDEX=1.
 *
 * The dev deployment (dev.memorisle.com / memorisle.win) shares this repository
 * with production, so the flag lives in the Cloudflare project's build
 * variables rather than in the source. Three signals are written, because each
 * covers a different crawler path:
 *
 *   - X-Robots-Tag on every response (headers, non-HTML assets)
 *   - <meta name="robots"> in every generated HTML file (in case the header is
 *     stripped, and for the prerendered public pages)
 *   - robots.txt (politely asks crawlers not to start)
 *
 * Production never sets NOINDEX, so this script exits without touching dist.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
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

const htmlFiles = (await readdir(dist)).filter((file) => file.endsWith('.html'));
const robotsMeta = /<meta name="robots" content="[^"]*"\s*\/?>/;
for (const file of htmlFiles) {
  const html = await read(file);
  // Compare the regex result, not the rewritten string: an HTML file that is
  // already "noindex, nofollow" would otherwise look unchanged and receive a
  // duplicate tag.
  const marked = robotsMeta.test(html)
    ? html.replace(robotsMeta, '<meta name="robots" content="noindex, nofollow" />')
    : html.replace('</head>', '    <meta name="robots" content="noindex, nofollow" />\n  </head>');
  await write(file, marked);
}

console.log(`NOINDEX=1: robots.txt, X-Robots-Tag and meta robots set for ${htmlFiles.length} HTML files.`);
