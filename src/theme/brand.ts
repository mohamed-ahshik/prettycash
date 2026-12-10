/**
 * Official PrettyCash brand values.
 * The six kit colours are the source of truth; the rest are documented derivations.
 */
export const brand = {
  white: '#FFFFFF',
  green: '#00674F',
  mint: '#34D399',
  amber: '#EEA60E',
  yellow: '#FECB37',
  paleYellow: '#FEE160',

  // Pressed state for primary buttons.
  greenPressed: '#005440',
  // Text and icons on mint surfaces.
  greenDeep: '#004D3B',
  // Soft mint fill (mint at ~12% over white).
  mintSurface: '#E7FAF3',
  // Layered mint fill (mint at ~22% over white).
  mintSurfaceStrong: '#D1F5E6',
  // Soft yellow fill (pale yellow at ~15% over white).
  yellowSurface: '#FFF7D6',
  // Accessible text on yellow surfaces.
  yellowForeground: '#6B4E00',
} as const;
