import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import AboutPage from './pages/about';
import LandingPage from './pages/landing';
import PrivacyPage from './pages/privacy';
import TermsPage from './pages/terms';
import { PublicLayout } from './public-layout';
import {
  OG_IMAGE,
  SITE_LAST_UPDATED,
  SITE_NAME,
  publicMetaFor,
  publicSitemapEntries,
  type PublicPath,
} from './site';

/**
 * Build-time entry used by scripts/prerender.mjs. It is not part of the browser
 * bundle. Rendering through MemoryRouter means the same Layout and Link
 * components run here as they do in the app, so the static HTML and the
 * hydrated page cannot drift apart.
 */

const PAGES: Record<PublicPath, ComponentType> = {
  '/': LandingPage,
  '/about': AboutPage,
  '/privacy': PrivacyPage,
  '/terms': TermsPage,
};

export function renderPublicPage(path: PublicPath) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <PublicLayout path={path}>{createElement(PAGES[path])}</PublicLayout>
    </MemoryRouter>,
  );
}

export { OG_IMAGE, SITE_LAST_UPDATED, SITE_NAME, publicMetaFor, publicSitemapEntries };
export type { PublicPath };
