import { brand } from './brand';

export const colors = {
  background: '#FAFAFA',
  foreground: '#1E2422',
  card: '#FFFFFF',
  primary: brand.green,
  primaryPressed: brand.greenPressed,
  primaryForeground: brand.white,
  secondary: brand.mintSurface,
  secondaryStrong: brand.mintSurfaceStrong,
  secondaryForeground: brand.greenDeep,
  muted: '#F0F5F3',
  mutedForeground: '#5C6670',
  accent: brand.yellowSurface,
  accentForeground: brand.yellowForeground,
  border: '#E6EDEB',
  ring: brand.green,
  incomeText: '#1B5E20',
  expenseText: '#C0392B',
  overlay: 'rgba(16,24,22,0.45)',
  dangerSurface: '#FDECEA',
} as const;
