import { useEffect } from 'react';
import {
  OG_IMAGE,
  publicMetaFor,
  type PublicMeta,
  type PublicPath,
} from './site';

/**
 * Browser-side head updates for client-side navigation. The first HTML a
 * crawler sees is prerendered with the same values by scripts/prerender.mjs;
 * this keeps the tab title, canonical URL and social tags correct when someone
 * moves between public pages through the React router.
 */

function metaTag(attribute: 'name' | 'property', key: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  return tag;
}

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  metaTag(attribute, key).setAttribute('content', content);
}

export function setCanonical(href: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function setJsonLd(jsonLd: unknown | null) {
  const existing = document.getElementById('page-jsonld');
  if (!jsonLd) {
    existing?.remove();
    return;
  }
  const script = (existing as HTMLScriptElement | null) ?? document.createElement('script');
  script.id = 'page-jsonld';
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  if (!existing) document.head.appendChild(script);
}

export function applyPublicMeta(meta: PublicMeta) {
  document.title = meta.title;
  setMeta('name', 'description', meta.description);
  setMeta('name', 'robots', meta.robots);
  setCanonical(meta.canonical);

  setMeta('property', 'og:type', meta.type);
  setMeta('property', 'og:title', meta.ogTitle);
  setMeta('property', 'og:description', meta.description);
  setMeta('property', 'og:url', meta.canonical);
  setMeta('property', 'og:image', OG_IMAGE.url);
  setMeta('property', 'og:image:width', String(OG_IMAGE.width));
  setMeta('property', 'og:image:height', String(OG_IMAGE.height));
  setMeta('property', 'og:image:type', OG_IMAGE.type);
  setMeta('property', 'og:image:alt', OG_IMAGE.alt);

  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', meta.ogTitle);
  setMeta('name', 'twitter:description', meta.description);
  setMeta('name', 'twitter:image', OG_IMAGE.url);
  setMeta('name', 'twitter:image:alt', OG_IMAGE.alt);

  // Prerendered public pages already carry a JSON-LD graph whose hash the
  // Content-Security-Policy allows. Rewriting it in the browser would either
  // violate that policy or leave data for the wrong page, so the static graph
  // is left alone. Only a page with no graph at all (the dev server) gets one.
  if (!document.getElementById('page-jsonld')) setJsonLd(meta.jsonLd);
}

export function applyAppMeta(title: string, description: string) {
  document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'robots', 'noindex, nofollow');
  setCanonical(null);
  setJsonLd(null);
}

export function usePageMeta(path: PublicPath) {
  useEffect(() => {
    applyPublicMeta(publicMetaFor(path));
  }, [path]);
}
