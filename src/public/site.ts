/**
 * Shared public-site metadata used by both the prerender build and the
 * browser app. Keeping titles, descriptions, FAQ copy and JSON-LD in one place
 * means the static HTML, the sitemap and the client-side head updates never
 * drift apart.
 *
 * Everything here is plain data so the prerender script can import it through
 * Vite SSR without touching the DOM.
 */

export const SITE_URL = 'https://memorisle.com';
export const SITE_NAME = 'Memorisle';
export const SITE_TAGLINE = 'Turn scattered notes into study islands you remember.';
export const SITE_DESCRIPTION =
  'Turn PDFs and handwritten notes into study islands with 10-question quizzes, spaced review and a map that shows your progress. Free to start.';
export const SITE_LAST_UPDATED = '2026-12-15';

export const OG_IMAGE = {
  url: `${SITE_URL}/logo.png`,
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: 'Memorisle — study islands for your notes',
};

export const PUBLIC_PATHS = ['/', '/about', '/privacy', '/terms'] as const;
export type PublicPath = (typeof PUBLIC_PATHS)[number];

export function isPublicPath(path: string): path is PublicPath {
  return (PUBLIC_PATHS as readonly string[]).includes(path);
}

export function canonicalFor(path: PublicPath) {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`;
}

export const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Upload your notes',
    text: 'Drop in one PDF or up to six photos of handwritten pages. Digital PDFs are read right on your device; scans and photos use AI to pull out the text.',
  },
  {
    step: '02',
    title: 'Check the transcript',
    text: 'You stay the editor. Low-confidence handwriting is highlighted so you can fix a word before anything becomes a quiz.',
  },
  {
    step: '03',
    title: 'Walk the island zones',
    text: 'Your notes are split into a route of bite-sized zones. Each zone has a 10-question quiz; score at least 70% to open the next stop.',
  },
  {
    step: '04',
    title: 'Come back on review day',
    text: 'Zones return for review in one, three or seven days depending on how you did. Reviews and repeat practice cost no energy.',
  },
] as const;

export const LANDING_FAQS = [
  {
    question: 'Is Memorisle free?',
    answer:
      'Yes. The core study loop - uploads, zones, quizzes, spaced reviews, streaks and daily quests - is free to use and no card is required. Optional Pro features may be added later; paid billing is not live today.',
  },
  {
    question: 'What can I upload?',
    answer:
      'One PDF or up to six photos of handwritten notes at a time. Memorisle accepts PDF, JPEG, PNG, WebP, HEIC and HEIF files up to 50 MB each. Digital PDFs are read in your browser, while scans and photos use AI to extract the text.',
  },
  {
    question: 'Is my handwriting read accurately?',
    answer:
      'Usually, yes, but handwriting varies. Memorisle highlights low-confidence words in the transcript so you can correct them before the island zones and quizzes are generated.',
  },
  {
    question: 'How does the review schedule work?',
    answer:
      'After a quiz, a zone comes back for review in one, three or seven days depending on your score. Reviews and repeat practice cost no energy, so revisiting is always open.',
  },
  {
    question: 'Does Memorisle work on my phone?',
    answer:
      'Yes. Memorisle is a responsive web app that can be installed to your home screen as a PWA, so there is no app store download required. Your account and islands stay in sync across devices.',
  },
  {
    question: 'What happens to my notes and account?',
    answer:
      'Uploads live in a private Supabase Storage bucket that only your signed-in account can read. Deleting your account from your profile removes your uploads, study data and login. AI features send the relevant page or text to Google Gemini only to extract, organise or quiz your material.',
  },
  {
    question: 'Is Memorisle a replacement for my teacher or course?',
    answer:
      'No. Memorisle is a study tool for the notes you already have. It helps you practise recall and space out review, but you should check its quizzes against your own source material - especially if a handwriting transcript or generated question looks off.',
  },
] as const;

export const FEATURE_LIST = [
  'PDF and handwritten note uploads',
  'AI-assisted text extraction with an editable transcript',
  'Ten-question multiple-choice quizzes with explanations',
  'Spaced review schedule',
  'Progress map with islands, zones and mastery stars',
  'XP, gems, streaks, daily quests and energy',
  'Installable progressive web app',
  'Private per-account document storage',
];

const organizationId = `${SITE_URL}/#organization`;
const websiteId = `${SITE_URL}/#website`;
const appId = `${SITE_URL}/#app`;

function organizationNode() {
  return {
    '@type': 'Organization',
    '@id': organizationId,
    name: SITE_NAME,
    url: SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/logo-mark.png`,
      width: 256,
      height: 256,
    },
  };
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': websiteId,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: 'en',
    publisher: { '@id': organizationId },
  };
}

function breadcrumbNode(path: PublicPath, name: string) {
  const items = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
  ];
  if (path !== '/') {
    items.push({
      '@type': 'ListItem',
      position: 2,
      name,
      item: canonicalFor(path),
    });
  }
  return { '@type': 'BreadcrumbList', '@id': `${canonicalFor(path)}#breadcrumb`, itemListElement: items };
}

function webPageNode(path: PublicPath, name: string, description: string, type: 'WebPage' | 'AboutPage') {
  return {
    '@type': type,
    '@id': `${canonicalFor(path)}#webpage`,
    url: canonicalFor(path),
    name,
    description,
    isPartOf: { '@id': websiteId },
    about: { '@id': organizationId },
    inLanguage: 'en',
    dateModified: SITE_LAST_UPDATED,
    breadcrumb: { '@id': `${canonicalFor(path)}#breadcrumb` },
  };
}

function softwareApplicationNode() {
  return {
    '@type': 'SoftwareApplication',
    '@id': appId,
    name: SITE_NAME,
    applicationCategory: 'EducationalApplication',
    applicationSubCategory: 'Study and revision tool',
    operatingSystem: 'Web browser, iOS, Android (installable PWA)',
    url: `${SITE_URL}/`,
    description:
      'Memorisle turns PDFs and handwritten notes into study islands with AI-assisted text extraction, 10-question quizzes, spaced review, progress maps, XP, gems, streaks and daily quests.',
    image: OG_IMAGE.url,
    screenshot: OG_IMAGE.url,
    featureList: FEATURE_LIST,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      description: 'Free to start. Optional Pro features are not billed yet.',
    },
    isPartOf: { '@id': websiteId },
    publisher: { '@id': organizationId },
  };
}

function howToNode() {
  return {
    '@type': 'HowTo',
    '@id': `${SITE_URL}/#how-it-works`,
    name: 'How Memorisle turns your notes into study islands',
    description:
      'Upload a PDF or photos of handwritten notes, check the extracted transcript, walk the zone quizzes and return for spaced reviews.',
    step: HOW_IT_WORKS.map((item, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: item.title,
      text: item.text,
      url: `${SITE_URL}/#how-it-works`,
    })),
  };
}

function faqNode() {
  return {
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/#faq`,
    mainEntity: LANDING_FAQS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

export type JsonLdGraph = {
  '@context': 'https://schema.org';
  '@graph': Record<string, unknown>[];
};

export type PublicMeta = {
  path: PublicPath;
  title: string;
  description: string;
  canonical: string;
  robots: string;
  type: 'website';
  ogTitle: string;
  jsonLd: JsonLdGraph;
};

const PAGE_COPY: Record<PublicPath, { title: string; description: string; name: string; type: 'WebPage' | 'AboutPage' }> = {
  '/': {
    name: 'Memorisle - Study islands for your notes',
    title: 'Memorisle — Turn scattered notes into study islands you remember',
    description: SITE_DESCRIPTION,
    type: 'WebPage',
  },
  '/about': {
    name: 'About Memorisle',
    title: 'About Memorisle — Why we turned studying into a map',
    description:
      'Memorisle is a study app built around active recall, spaced review and a simple idea: your notes should become a place you can explore, not a pile to reread.',
    type: 'AboutPage',
  },
  '/privacy': {
    name: 'Privacy Policy',
    title: 'Privacy Policy — Memorisle',
    description:
      'How Memorisle handles your account, uploaded notes, AI processing and study data, and how to delete your account and uploads.',
    type: 'WebPage',
  },
  '/terms': {
    name: 'Terms of Use',
    title: 'Terms of Use — Memorisle',
    description:
      'The plain-language terms for using Memorisle, including acceptable use, AI-generated study material and account deletion.',
    type: 'WebPage',
  },
};

export function publicMetaFor(path: PublicPath): PublicMeta {
  const copy = PAGE_COPY[path];
  const canonical = canonicalFor(path);
  const graph: Record<string, unknown>[] = [];

  if (path === '/') {
    graph.push(
      organizationNode(),
      websiteNode(),
      softwareApplicationNode(),
      webPageNode(path, copy.name, copy.description, 'WebPage'),
      breadcrumbNode(path, copy.name),
      howToNode(),
      faqNode(),
    );
  } else {
    graph.push(
      organizationNode(),
      websiteNode(),
      webPageNode(path, copy.name, copy.description, copy.type),
      breadcrumbNode(path, copy.name),
    );
  }

  return {
    path,
    title: copy.title,
    description: copy.description,
    canonical,
    robots: 'index, follow, max-image-preview:large',
    type: 'website',
    ogTitle: copy.title,
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  };
}

export const APP_SHELL_META = {
  title: 'Memorisle — Your study map',
  description: SITE_DESCRIPTION,
  robots: 'noindex, nofollow',
};

export function publicSitemapEntries() {
  return PUBLIC_PATHS.map((path) => ({
    path,
    loc: canonicalFor(path),
    changefreq: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? '1.0' : '0.5',
  }));
}
