/**
 * Worker entry for both the production and dev deployments.
 *
 * Static assets are served first by Cloudflare (see `assets` in
 * wrangler.jsonc): `/`, `/about`, `/privacy`, `/terms`, the sitemap and all
 * hashed assets never reach this file. Requests that do match get a 200 from
 * the asset server without extra latency.
 *
 * This worker only sees:
 *   - app routes (/app, /app/*, /login), which are served the empty app shell
 *   - old bookmarked routes, which are redirected under /app
 *   - unknown paths, which are served the app shell with a real 404 status so
 *     the client renders the lost-panda page without a soft 404
 *
 * `not_found_handling` is "none" on purpose: the SPA fallback would otherwise
 * answer every unknown URL with the landing page and a 200.
 */

const APP_SHELL = '/app-shell.html';

const SHELL_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'X-Robots-Tag': 'noindex, nofollow',
};

const LEGACY_EXACT = new Map([
  ['/upload', '/app/upload'],
  ['/reviews', '/app/reviews'],
  ['/profile', '/app/profile'],
]);

const LEGACY_PREFIX = [
  ['/islands/', '/app/islands/'],
  ['/review/', '/app/review/'],
  ['/quiz/', '/app/quiz/'],
];

function legacyTarget(pathname) {
  // Old links were shared with and without a trailing slash; treat /reviews/
  // the same as /reviews so the redirect is not lost to the 404 shell.
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  const exact = LEGACY_EXACT.get(path);
  if (exact) return exact;

  for (const [from, to] of LEGACY_PREFIX) {
    if (path === from.slice(0, -1)) return to.slice(0, -1);
    if (path.startsWith(from)) return `${to}${path.slice(from.length)}`;
  }

  return null;
}

function isAppPath(pathname) {
  return pathname === '/app' || pathname === '/app/' || pathname.startsWith('/app/');
}

function isLoginPath(pathname) {
  return pathname === '/login' || pathname === '/login/';
}

function looksLikeAsset(pathname) {
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  return last.includes('.');
}

async function shellResponse(request, env, status) {
  const asset = await env.ASSETS.fetch(new URL(APP_SHELL, request.url).toString());
  if (!asset.ok) {
    return new Response('Memorisle could not load the app shell.', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const headers = new Headers(asset.headers);
  for (const [name, value] of Object.entries(SHELL_HEADERS)) headers.set(name, value);

  return new Response(request.method === 'HEAD' ? null : asset.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const legacy = legacyTarget(pathname);
    if (legacy) {
      return Response.redirect(new URL(`${legacy}${url.search}`, url.origin).toString(), 301);
    }

    if (isAppPath(pathname) || isLoginPath(pathname)) {
      return shellResponse(request, env, 200);
    }

    // A missing script, style, image or font is an asset error, never a page.
    if (looksLikeAsset(pathname)) {
      return new Response('Not found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    // Anything else is a client-side route we do not publish: render the 404
    // page inside the app shell, with an honest status code.
    return shellResponse(request, env, 404);
  },
};
