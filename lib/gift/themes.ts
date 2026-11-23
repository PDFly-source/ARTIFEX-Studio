import type { GiftCustomTheme, GiftThemeId } from '@/types/gift';

export interface GiftTheme {
  id: GiftThemeId;
  name: string;
  description: string;
  /** Swatch colours shown in the picker (also used for the app UI chrome). */
  swatch: [string, string, string];
  colors: {
    background: string;
    backgroundAlt: string;
    surface: string;
    surfaceStrong: string;
    primary: string;
    primarySoft: string;
    secondary: string;
    text: string;
    textMuted: string;
    border: string;
  };
  fonts: {
    display: string;
    body: string;
  };
}

const SERIF = "'Playfair Display', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif";
const SANS = "'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif";

export const GIFT_THEMES: Record<GiftThemeId, GiftTheme> = {
  'romantic-rose': {
    id: 'romantic-rose',
    name: 'Romantic Rose',
    description: 'Blush gradients, soft serif type, warm light.',
    swatch: ['#F7D9DE', '#C9436B', '#5B1B2E'],
    colors: {
      background: '#FFF5F7',
      backgroundAlt: '#FBE3E8',
      surface: '#FFFFFF',
      surfaceStrong: '#FDEDF0',
      primary: '#C9436B',
      primarySoft: '#F6C9D4',
      secondary: '#8E3D5B',
      text: '#3B1220',
      textMuted: '#8A6470',
      border: '#F0CCD5',
    },
    fonts: { display: SERIF, body: SANS },
  },
  'midnight-love': {
    id: 'midnight-love',
    name: 'Midnight Love',
    description: 'Deep navy night sky with warm gold accents.',
    swatch: ['#0A0F24', '#1B2450', '#E9C46A'],
    colors: {
      background: '#070B1A',
      backgroundAlt: '#0E1530',
      surface: '#131C3B',
      surfaceStrong: '#1B2550',
      primary: '#E9C46A',
      primarySoft: '#3A3357',
      secondary: '#8BA4FF',
      text: '#F3F5FF',
      textMuted: '#A5AECD',
      border: '#25305A',
    },
    fonts: { display: SERIF, body: SANS },
  },
  'luxury-gold': {
    id: 'luxury-gold',
    name: 'Luxury Gold',
    description: 'Champagne gold on deep espresso, editorial spacing.',
    swatch: ['#1A1408', '#C9A227', '#F4E4B8'],
    colors: {
      background: '#14100A',
      backgroundAlt: '#1F1810',
      surface: '#241C12',
      surfaceStrong: '#2E2417',
      primary: '#C9A227',
      primarySoft: '#4A3A1C',
      secondary: '#F4E4B8',
      text: '#F8F2E4',
      textMuted: '#BEB096',
      border: '#3B2F1D',
    },
    fonts: { display: SERIF, body: SANS },
  },
  'birthday-celebration': {
    id: 'birthday-celebration',
    name: 'Birthday Celebration',
    description: 'Confetti brights on cream, playful rounded type.',
    swatch: ['#FFF7E8', '#FF5E7A', '#3D6BFF'],
    colors: {
      background: '#FFF9EF',
      backgroundAlt: '#FFEFD6',
      surface: '#FFFFFF',
      surfaceStrong: '#FFF3E0',
      primary: '#FF5E7A',
      primarySoft: '#FFD9E1',
      secondary: '#3D6BFF',
      text: '#2B1B12',
      textMuted: '#8A7263',
      border: '#F6E1C8',
    },
    fonts: { display: SANS, body: SANS },
  },
  'minimal-elegance': {
    id: 'minimal-elegance',
    name: 'Minimal Elegance',
    description: 'Quiet neutrals, hairline rules, generous whitespace.',
    swatch: ['#F7F7F5', '#111111', '#9A9A93'],
    colors: {
      background: '#F8F8F6',
      backgroundAlt: '#EFEFEC',
      surface: '#FFFFFF',
      surfaceStrong: '#F2F2EF',
      primary: '#111111',
      primarySoft: '#E4E4DF',
      secondary: '#6B6B63',
      text: '#14140F',
      textMuted: '#6E6E66',
      border: '#E2E2DC',
    },
    fonts: { display: SERIF, body: SANS },
  },
  'aurora-dream': {
    id: 'aurora-dream',
    name: 'Aurora Dream',
    description: 'Teal and violet aurora gradients on near-black.',
    swatch: ['#06121A', '#22D3B8', '#8B7BFF'],
    colors: {
      background: '#050F16',
      backgroundAlt: '#0A1B26',
      surface: '#0D2431',
      surfaceStrong: '#123040',
      primary: '#22D3B8',
      primarySoft: '#14424A',
      secondary: '#8B7BFF',
      text: '#EAFBFF',
      textMuted: '#96B6C2',
      border: '#1B3A48',
    },
    fonts: { display: SANS, body: SANS },
  },
  'vintage-memories': {
    id: 'vintage-memories',
    name: 'Vintage Memories',
    description: 'Sepia paper, polaroid frames, typewriter body.',
    swatch: ['#F2E6D0', '#A9762F', '#4A3826'],
    colors: {
      background: '#F4EAD8',
      backgroundAlt: '#EADCC2',
      surface: '#FBF4E6',
      surfaceStrong: '#F1E4CC',
      primary: '#A9762F',
      primarySoft: '#E4D2B0',
      secondary: '#7A5C3B',
      text: '#3B2C1C',
      textMuted: '#7C6749',
      border: '#DCC9A8',
    },
    fonts: { display: SERIF, body: SANS },
  },
  custom: {
    id: 'custom',
    name: 'Custom Theme',
    description: 'Your own colours, applied to the selected layout.',
    swatch: ['#101828', '#7657FF', '#E9EDF7'],
    colors: {
      background: '#0F1524',
      backgroundAlt: '#141C30',
      surface: '#18213A',
      surfaceStrong: '#1F2A47',
      primary: '#7657FF',
      primarySoft: '#2A2F5C',
      secondary: '#28D7E5',
      text: '#F2F5FF',
      textMuted: '#A4B0C8',
      border: '#27324F',
    },
    fonts: { display: SERIF, body: SANS },
  },
};

export const GIFT_THEME_ORDER: GiftThemeId[] = [
  'romantic-rose',
  'midnight-love',
  'luxury-gold',
  'birthday-celebration',
  'minimal-elegance',
  'aurora-dream',
  'vintage-memories',
  'custom',
];

/** Resolve the effective colour set, honouring a custom palette when present. */
export function resolveTheme(
  themeId: GiftThemeId,
  custom: GiftCustomTheme | null
): GiftTheme {
  const base = GIFT_THEMES[themeId] ?? GIFT_THEMES['romantic-rose'];
  if (themeId !== 'custom' || !custom) return base;

  return {
    ...base,
    colors: {
      ...base.colors,
      background: custom.background,
      backgroundAlt: custom.surface,
      surface: custom.surface,
      surfaceStrong: custom.surface,
      primary: custom.primary,
      primarySoft: custom.secondary,
      secondary: custom.secondary,
      text: custom.text,
      border: custom.secondary,
    },
  };
}
