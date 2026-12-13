export type IslandTheme =
  | 'meadow'
  | 'desert'
  | 'glacier'
  | 'volcano'
  | 'swamp'
  | 'crystal'
  | 'autumn';

export type IslandPalette = {
  label: string;
  skyFrom: string;
  skyTo: string;
  grass: string;
  grassDark: string;
  rock: string;
  rockDark: string;
  ink: string;
  water: string;
  accent: string;
  glow: string;
};

export const ISLAND_THEMES: Record<IslandTheme, IslandPalette> = {
  meadow: {
    label: 'Meadow isle',
    skyFrom: '#e4f2e7',
    skyTo: '#f8fcf8',
    grass: '#9cc48f',
    grassDark: '#74a36a',
    rock: '#b58a66',
    rockDark: '#8b6548',
    ink: '#2f4a44',
    water: '#8ccfce',
    accent: '#e9c46a',
    glow: '#cfe8c7',
  },
  desert: {
    label: 'Sunstone isle',
    skyFrom: '#f8ecd3',
    skyTo: '#fffaf0',
    grass: '#e7c27e',
    grassDark: '#cf9f55',
    rock: '#c9905d',
    rockDark: '#9c693e',
    ink: '#4e3a2a',
    water: '#8ecfc6',
    accent: '#7fb685',
    glow: '#f4dfae',
  },
  glacier: {
    label: 'Frost isle',
    skyFrom: '#e2f1f8',
    skyTo: '#f9fdff',
    grass: '#e6f3f8',
    grassDark: '#bcd8e6',
    rock: '#8296a9',
    rockDark: '#5f7387',
    ink: '#2c4050',
    water: '#9fd8ec',
    accent: '#7fc8e8',
    glow: '#d4ecf5',
  },
  volcano: {
    label: 'Ember isle',
    skyFrom: '#f7e5dd',
    skyTo: '#fff8f4',
    grass: '#6d5b58',
    grassDark: '#4f3f3d',
    rock: '#6f4a44',
    rockDark: '#4a322f',
    ink: '#2f2422',
    water: '#e07a5f',
    accent: '#f2a65a',
    glow: '#f3c6b4',
  },
  swamp: {
    label: 'Moss isle',
    skyFrom: '#e7f0de',
    skyTo: '#f8fcf4',
    grass: '#9ab884',
    grassDark: '#76975f',
    rock: '#8e7c64',
    rockDark: '#6b5b48',
    ink: '#33402c',
    water: '#a9c98f',
    accent: '#a7c957',
    glow: '#d8e8c7',
  },
  crystal: {
    label: 'Amethyst isle',
    skyFrom: '#ede6f7',
    skyTo: '#fbf9ff',
    grass: '#ae93ce',
    grassDark: '#8b6cae',
    rock: '#705a87',
    rockDark: '#534064',
    ink: '#3a2c48',
    water: '#c9a7eb',
    accent: '#d6b8f2',
    glow: '#e2d3f2',
  },
  autumn: {
    label: 'Amber isle',
    skyFrom: '#f8e9d8',
    skyTo: '#fff9f1',
    grass: '#cba36d',
    grassDark: '#a87e4e',
    rock: '#9c7453',
    rockDark: '#775640',
    ink: '#463225',
    water: '#9ecfc9',
    accent: '#e08e45',
    glow: '#f3d7b6',
  },
};

const THEME_ORDER: IslandTheme[] = [
  'meadow',
  'desert',
  'glacier',
  'autumn',
  'crystal',
  'swamp',
  'volcano',
];

function hashKey(key: string) {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

export function themeForKey(key: string, index = 0): IslandTheme {
  return THEME_ORDER[(hashKey(key) + index) % THEME_ORDER.length];
}

/** Round-robin themes so neighbouring islands always look different. */
export function themeForIndex(index: number): IslandTheme {
  return THEME_ORDER[((index % THEME_ORDER.length) + THEME_ORDER.length) % THEME_ORDER.length];
}

export function isIslandTheme(value: string | null | undefined): value is IslandTheme {
  return Boolean(value && value in ISLAND_THEMES);
}

export function themePalette(theme: IslandTheme) {
  return ISLAND_THEMES[theme] ?? ISLAND_THEMES.meadow;
}

/** Turns a 0–100 mastery score into 0–3 stars. */
export function starsForMastery(mastery: number) {
  if (!Number.isFinite(mastery) || mastery <= 0) return 0;
  if (mastery >= 90) return 3;
  if (mastery >= 60) return 2;
  return 1;
}

/** Turns island completion into 0–3 stars. */
export function starsForProgress(mastered: number, total: number) {
  if (!total) return 0;
  const ratio = mastered / total;
  if (ratio >= 1) return 3;
  if (ratio >= 0.6) return 2;
  if (ratio > 0) return 1;
  return 0;
}
