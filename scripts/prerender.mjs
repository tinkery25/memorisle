/**
 * Turns the built single-page shell into real, crawlable HTML.
 *
 * `vite build` writes dist/index.html with the asset links and the SEO
 * markers below. This script renders the public pages through the SSR entry,
 * writes one HTML file per public route, keeps the empty app shell for
 * /login and /app, and generates the sitemap. The Worker (worker/index.js)
 * decides which file a request receives.
 *
 * Everything is driven by src/public/site.ts, so a title, canonical URL or
 * JSON-LD graph only has to be written once.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = path.resolve('dist');
const ssrEntry = path.resolve('dist-ssr', 'ssr-entry.js');

const {
  renderPublicPage,
  publicMetaFor,
  publicSitemapEntries,
  OG_IMAGE,
  SITE_LAST_UPDATED,
  SITE_NAME,
} = await import(pathToFileURL(ssrEntry).href);

const template = await readFile(path.join(dist, 'index.html'), 'utf8');
const SEO_BLOCK = /[ \t]*<!--seo-start-->[\s\S]*?<!--seo-end-->/;
const scriptHashes = new Set();

if (!SEO_BLOCK.test(template)) {
  throw new Error('dist/index.html is missing the <!--seo-start--> / <!--seo-end--> markers.');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}

function jsonLdScript(jsonLd) {
  const json = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  const hash = createHash('sha256').update(json, 'utf8').digest('base64');
  scriptHashes.add(`'sha256-${hash}'`);
  return `<script type="application/ld+json" id="page-jsonld">${json}</script>`;
}

function indent(text, spaces = 4) {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line ? `${pad}${line}` : line))
    .join('\n');
}

function publicHead(meta) {
  const image = OG_IMAGE;

  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="robots" content="${meta.robots}" />`,
    `<link rel="canonical" href="${escapeAttr(meta.canonical)}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:site_name" content="${escapeAttr(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escapeAttr(meta.canonical)}" />`,
    `<meta property="og:image" content="${escapeAttr(image.url)}" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    `<meta property="og:image:type" content="${image.type}" />`,
    `<meta property="og:image:alt" content="${escapeAttr(image.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(image.url)}" />`,
    `<meta name="twitter:image:alt" content="${escapeAttr(image.alt)}" />`,
    jsonLdScript(meta.jsonLd),
  ].join('\n');
}

const APP_SHELL_HEAD = [
  '<title>Memorisle — Your study map</title>',
  '<meta name="description" content="Sign in to your Memorisle study map, islands, quizzes and reviews." />',
  '<meta name="robots" content="noindex, nofollow" />',
].join('\n');

function documentWith({ head, body }) {
  const withHead = template.replace(
    SEO_BLOCK,
    `    <!--seo-start-->\n${indent(head)}\n    <!--seo-end-->`,
  );
  return withHead.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}

function fileForPath(publicPath) {
  return publicPath === '/' ? 'index.html' : `${publicPath.slice(1)}.html`;
}

const written = [];

for (const entry of publicSitemapEntries()) {
  const publicPath = entry.path;
  const meta = publicMetaFor(publicPath);
  const body = renderPublicPage(publicPath);
  const html = documentWith({ head: publicHead(meta), body });
  const file = fileForPath(publicPath);
  await writeFile(path.join(dist, file), html);
  written.push(file);
}

await writeFile(
  path.join(dist, 'app-shell.html'),
  documentWith({ head: APP_SHELL_HEAD, body: '' }),
);
written.push('app-shell.html');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${publicSitemapEntries()
  .map(
    (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${SITE_LAST_UPDATED}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
await writeFile(path.join(dist, 'sitemap.xml'), sitemap);
written.push('sitemap.xml');

// JSON-LD is an inline script. The CSP in public/_headers only allows 'self',
// so allow the exact prerendered graphs by hash instead of opening up
// script-src with 'unsafe-inline'.
const headersPath = path.join(dist, '_headers');
const headers = await readFile(headersPath, 'utf8');
const hashes = [...scriptHashes].join(' ');
const withHashes = headers.replace(/script-src 'self'/, `script-src 'self' ${hashes}`);
if (withHashes === headers) {
  throw new Error('Could not add JSON-LD hashes to the Content-Security-Policy in dist/_headers.');
}
await writeFile(headersPath, withHashes);

console.log(`Prerendered ${written.join(', ')}`);

export {};
