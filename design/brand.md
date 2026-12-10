# PrettyCash — Brand & Style Reference

Source of truth: `src/theme/` (`brand.ts`, `colors.ts`, `palettes.ts`, `typography.ts`, `text.ts`, `spacing.ts`).
Use these exact values when creating screens, screenshots, marketing images or illustrations.

---

## 1. Brand at a glance

- **Name:** PrettyCash · slug `prettycash`
- **Mascot:** a friendly seed with sprouting leaves and a golden coin — growth, saving and positive budgeting
- **Vibe:** calm, trustworthy, premium — forest green on warm paper
- **Primary accent:** `#00674F`
- **Typography:** Poppins 400 / 500 / 600 / 700
- **Page headers:** one page-specific logo per tab (40 px, 10 px radius, direct on the background)
- **Tab transition:** fade (`animation: 'fade'`)

---

## 2. Palette

### Brand primitives

| Token | Hex | Role |
|---|---|---|
| `brand.white` | `#FFFFFF` | Logo face, on-dark text |
| `brand.green` | `#00674F` | Primary, icon and splash background |
| `brand.mint` | `#34D399` | Brand accent, dark-mode primary |
| `brand.amber` | `#EEA60E` | Coin / premium highlights |
| `brand.yellow` | `#FECB37` | Decorative highlights |
| `brand.paleYellow` | `#FEE160` | Soft highlight surfaces |

### Derived values

| Token | Hex | Derivation |
|---|---|---|
| `brand.greenPressed` | `#005440` | Pressed green |
| `brand.greenDeep` | `#004D3B` | Text on mint |
| `brand.mintSurface` | `#E7FAF3` | Mint at ~12% over white |
| `brand.mintSurfaceStrong` | `#D1F5E6` | Mint at ~22% over white |
| `brand.yellowSurface` | `#FFF7D6` | Pale yellow at ~15% over white |
| `brand.yellowForeground` | `#6B4E00` | Text on yellow |

### Light tokens

| Token | Hex | Use |
|---|---|---|
| Background | `#FAFAFA` | App canvas |
| Card | `#FFFFFF` | Cards, sheets, tab bar |
| Foreground | `#1E2422` | Primary text |
| Muted text | `#5C6670` | Secondary text |
| Border | `#E6EDEB` | Hairlines |
| Muted fill | `#F0F5F3` | Inputs, inner tiles |
| Secondary | `#E7FAF3` | Soft mint fills |
| Secondary strong | `#D1F5E6` | Layered mint |
| On secondary | `#004D3B` | Text on mint |
| Accent | `#FFF7D6` | Soft yellow |
| On accent | `#6B4E00` | Text on yellow |

### Dark tokens

| Token | Hex |
|---|---|
| Background | `#0D1412` |
| Card | `#151D1A` |
| Foreground | `#ECF2EF` |
| Muted text | `#A3B0AB` |
| Border | `#263330` |
| Primary | `#34D399` |
| Secondary | `#1C2C26` |
| Accent | `#313422` |
| On accent | `#FEE160` |

### Semantic

| Token | Light | Dark | Use |
|---|---|---|---|
| Income | `#1B5E20` | `#7BDFA0` | Positive amounts |
| Expense | `#C0392B` | `#F87171` | Negative amounts |
| Danger surface | `#FDECEA` | `#2E1A18` | Error banners |

Semantic income/expense and category colours are functional. They are not replaced by the six brand colours.

---

## 3. Category accents

| Category | FG | BG |
|---|---|---|
| Food | `#FFB800` | `#FFF4D6` |
| Shopping | `#00B4D8` | `#E0F2FE` |
| Drinks | `#2EC4B6` | `#DFF0EB` |
| Travel | `#3B5BDB` | `#E8EFFD` |
| Fun | `#E67E22` | `#FFEEE3` |
| Bills | `#7C3AED` | `#F3E8FF` |
| Salary | `#2E7D32` | `#E8F5E9` |
| Freelance | `#0284C7` | `#E0F2FE` |
| Investments | `#D97706` | `#FEF3C7` |
| Gifts | `#E11D48` | `#FFE4E6` |

---

## 4. Typography

**Poppins** — 400 / 500 / 600 / 700. Never exceed weight 700.

| Style | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| Display | 40 / 44 | 700 | −1.0 | hero balance |
| Title | 28 / 34 | 700 | −0.6 | screen titles |
| Heading | 20 / 26 | 700 | −0.3 | sheet / card titles |
| Subhead | 16 / 22 | 600 | −0.1 | sections, buttons |
| Body large | 15 / 21 | 600 | 0 | row titles |
| Body | 14 / 20 | 400 | 0 | paragraphs |
| Label | 13 / 18 | 600 | 0 | labels |
| Caption | 12 / 16 | 500 | 0 | meta |
| Overline | 11 / 14 | 700 | +0.8, uppercase | section overlines |

Money uses `text.money` (`fontVariant: ['tabular-nums']`). Poppins has no `tnum` feature, so digit alignment matches the previous DM Sans behaviour. The balance display auto-shrinks to 72% to keep 7-figure amounts on one line.

Tab labels are 8.5 pt (8 pt compact) with 50/46 pt items so “Categories” fits Poppins.

The kit's 22–24 pt heading / 10–12 pt body sizes are print specs; the app keeps its accessible mobile scale above.

---

## 5. Shape, space, depth

**Radii:** `8 / 12 (inputs) / 16 (inner tiles) / 20 (cards) / 28 (sheet tops) / 999 (pills)`

**Spacing:** 4, 8, 12, 16, 20, 24
- Screen gutter: **20**
- Card padding: **20**
- Row height: **64**

**Elevation** (subtle, green-black):
- `e1` cards: `rgba(16,24,22,0.04)` + `rgba(16,24,22,0.05)`
- `e2` floating (tab bar, FAB): `rgba(16,24,22,0.10)`
- `e3` sheets/dialogs: `rgba(0,0,0,0.18)`

---

## 6. Logo

### Mascot mark

- `assets/brand-mark.png`, transparent, 512 × 512 with clear space.
- `BrandMark` is used on Login and About, on a `brand.green` tile.
- App icon: mascot on `brand.green`, 1024 × 1024, opaque.
- Android adaptive icon: foreground scaled inside the 66 dp safe circle; background `#00674F`; monochrome silhouette follows the same bounds.
- Notification icon: 96 × 96 all-white silhouette.

### Page logos

Every tab header uses its page-specific logo. No text title.

| Page | Asset |
|---|---|
| Home | `assets/page-logos/home.png` (`home_page_logo_2`) |
| Categories | `assets/page-logos/categories.png` |
| Insights | `assets/page-logos/insights.png` |
| Profile | `assets/page-logos/profile.png` |

- `PageLogo` renders **40 × 40** with `borderRadius: 10`, `resizeMode="contain"`, directly on the background — no tile.
- Assets are 160 × 160 transparent (4×) with consistent clear space, so all four align.
- Home and Insights put the date to the right; Categories keeps the Add button; Profile uses the logo alone.
- One fixed 40 px header slot on every page.

### Splash

- iOS: vertical lockup (`assets/splash-icon.png`) on `#00674F`.
- Android: mark only (`assets/splash-icon-android.png`); the system masks the splash image.
- Background is always `#00674F`, light and dark.
- The native splash is held until fonts load, then `AppSplash` takes over with the same asset and a light status bar.

---

## 7. Signature motifs

- Icon-in-tinted-circle category badges.
- Floating notched tab bar with a green split FAB (pencil / camera).
- Pill buttons, mint chips and the dotted balance card.
- Donut: expense red / income green at rest; category colours when drilled.

---

## 8. Do / Don't

**Do**
- Import from `src/theme`; never hardcode hex, rgba or font names in screens/components.
- Use `PageLogo` for tab headers and keep the fade transition.
- Keep generous white space and one strong green accent per composition.
- Use tabular money figures and the tinted-circle motif.
- Run `npm run test:brand` before a PR.

**Don't**
- Put a tile behind a page logo.
- Add a text title above a page logo.
- Reintroduce DM Sans or weights above 700.
- Recolour income/expense semantics (green = income, red = expense).
- Use hard black text, pure grey cards or shadows heavier than the tokens.
