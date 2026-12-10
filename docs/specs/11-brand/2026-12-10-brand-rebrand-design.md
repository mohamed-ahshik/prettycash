# PrettyCash — Brand Rebrand (Spec)

**Date:** 2026-12-10
**Status:** Approved
**Implementation status:** Implemented in PRs 1–3; pending merge and device verification.

---

## 1. Overview & objective

PrettyCash has an official brand kit in `docs/design_documents/prettycash_design/`: mascot logo, Poppins typography, six-colour palette, app icons and a splash screen. The app still ships the previous identity — DM Sans, the P-leaf mark, and the old icon/splash.

This work adopts the new brand **inside the app** (approach 2 from the design discussion):

- Poppins replaces DM Sans.
- The mascot replaces the P-leaf everywhere it appears, and each tab page header uses its page-specific logo.
- App icon, adaptive icon, splash and favicon are regenerated from the kit.
- Tab navigation keeps the existing fade transition.
- The six brand colours become the theme's source of truth, with the existing semantic colours kept for function.
- Guardrails make the brand tokens the default for every future PR and small change.

Layouts stay as they are. The 8 mockup screens in the kit already match the current screen structures.

---

## 2. Goals, non-goals, anti-goals

### Goals

1. The app looks like the brand kit: Poppins, mascot, page logos, brand green/mint/amber palette.
2. One place defines brand values (`src/theme/brand.ts`), and UI code consumes tokens.
3. A fresh install shows the new app icon and splash screen.
4. Each tab header shows its page logo at a consistent position, and tab changes keep the fade transition.
5. Existing light/dark behaviour and accessibility contrast are preserved.
6. New raw hex colours or font names in UI code fail the test suite.

### Non-goals

- Redesigning screens or matching every pixel of the mockups (that was approach 3).
- App Store / Play Store listing screenshots.
- Migrating category colours already stored in Supabase.
- Marketing site, email templates or social assets.
- New illustrations beyond the kit.

### Anti-goals

- A half-rebrand where the icon is new but the in-app mark or font is old.
- Removing the red expense / green income semantics to force the six-colour palette.
- Making body text 10–12pt (the kit's print sizing) and hurting readability.
- Introducing raw colour values back into screens and components.

---

## 3. Constraints

- Expo SDK **58** (`expo ^58.0.21`). Config follows the v58 docs; `expo-splash-screen` config plugin, not the legacy `splash` key.
- `docs/design_documents/` is gitignored. Builds must not depend on it: all runtime images are generated once and committed under `assets/`.
- Two themes: light and dark, both must keep WCAG AA for the pairs already covered by `src/theme/__tests__/palette.test.ts`.
- The current type scale is accessible and responsive; it stays. Only the font family and colours change.
- `npm test` currently passes: 39 suites, 227 tests. The change must keep it green.
- Native folders (`android/`, `ios/`) are generated and untracked; `app.json` is the source of truth.

---

## 4. Approaches considered

| # | Approach | Trade-off | Decision |
|---|---|---|---|
| 1 | Swap font + asset files only | Fast, but old mint/peach surfaces remain and the kit's palette is not adopted | Rejected |
| 2 | **Brand tokens + assets, layouts untouched** | Complete and coherent; moderate diff through existing tokens | **Chosen** |
| 3 | #2 + screen-by-screen pixel alignment to the 8 mockups | Closest to artwork, but large and risks regressing features the mockups don't show | Rejected |

Approach 2 was chosen because the mockups are built from the current layouts, so screen rewrites add risk without changing what users understand.

---

## 5. Design

### 5.1 Brand primitives — new `src/theme/brand.ts`

The kit's six colours become the only brand constants:

| Constant | Hex | Role |
|---|---|---|
| `brand.white` | `#FFFFFF` | Logo face, on-dark text |
| `brand.green` | `#00674F` | Primary, app-icon and splash background |
| `brand.mint` | `#34D399` | Brand accent, dark-mode primary |
| `brand.amber` | `#EEA60E` | Coin / premium highlights |
| `brand.yellow` | `#FECB37` | Decorative highlights |
| `brand.paleYellow` | `#FEE160` | Soft highlight surfaces |

Derived brand values (documented next to the primitives):

| Constant | Hex | Derivation |
|---|---|---|
| `brand.greenPressed` | `#005440` | Existing pressed green |
| `brand.greenDeep` | `#004D3B` | Text on mint |
| `brand.mintSurface` | `#E7FAF3` | `#34D399` at ~12% over white |
| `brand.mintSurfaceStrong` | `#D1F5E6` | `#34D399` at ~22% over white |
| `brand.yellowSurface` | `#FFF7D6` | `#FEE160` at ~15% over white |
| `brand.yellowForeground` | `#6B4E00` | Accessible text on yellow surfaces |

`colors.ts` and `palettes.ts` import these constants. Light palette changes:

| Token | Before | After |
|---|---|---|
| `primary` | `#00674F` | unchanged (from `brand.green`) |
| `primaryPressed` | `#005440` | unchanged (from `brand.greenPressed`) |
| `secondary` | `#DFF0EB` | `#E7FAF3` |
| `secondaryStrong` | `#C9E7DE` | `#D1F5E6` |
| `secondaryForeground` | `#004D3B` | unchanged (from `brand.greenDeep`) |
| `accent` | `#FFEEE3` | `#FFF7D6` |
| `accentForeground` | `#7A4A2E` | `#6B4E00` |
| `dark accent` | `#2E211A` | `#313422` (pale yellow over dark card) |
| `dark accentForeground` | `#F0C3A4` | `#FEE160` |

Everything else — neutral surfaces, borders, income/expense semantics, dark surfaces — stays at its current value. Dark mode already uses `#34D399` as primary; it now references `brand.mint` instead of a literal, and its peach accent is replaced by the brand yellow pair above.

**My call:** keep income green (`#1B5E20` / `#7BDFA0`), expense red (`#C0392B` / `#F87171`) and the category palette (`src/data/categoriesData.ts`, `src/data/seed.ts`). They are functional colours, they appear in the kit's own mockups, and category values are persisted in Supabase.

### 5.2 Typography

- Add `@expo-google-fonts/poppins`; remove `@expo-google-fonts/dm-sans`.
- Load `Poppins_400Regular`, `Poppins_500Medium`, `Poppins_600SemiBold`, `Poppins_700Bold` in `App.tsx`.
- `src/theme/typography.ts`:

```ts
export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
} as const;
```

- `src/theme/text.ts` keeps its current sizes, line heights and tracking. The kit's 22–24pt heading / 10–12pt body sizes are print specs; the app's 28/20/16/14/12 scale stays for mobile readability.
- `text.money` keeps `fontVariant: ['tabular-nums']`. Poppins has no `tnum` feature (same as DM Sans today), so numeric alignment behaviour is unchanged; verify the balance does not jitter on re-render.
- Audit local text styles. Four styles set `fontSize` without a family today and would keep rendering in the system font: `TransactionRow.meta`, `TabBar.label`, `TabBar.labelCompact`, `SegmentedControl.compactLabel`. Each gets a Poppins family. New local text styles must always pair `fontSize` with `fontFamily`.
- No `fontWeight` above `700`. Eight styles in `AnalysisProgress.tsx` and `AnalysisErrorCard.tsx` ask for `800` while already using `fonts.bold`; the redundant overrides are removed so Poppins Bold is the heaviest rendered face.
- Tab labels use 8.5 pt (8 pt compact) with 50/46 pt items, sized so the longer Poppins word “Categories” fits without truncation.
- The balance value uses `numberOfLines={1}` with `adjustsFontSizeToFit` / `minimumFontScale={0.72}`, so a 7-figure amount stays on one line at 320 pt.

**My call:** use all four Poppins weights, Bold for display/title/heading and Regular/Medium for body, rather than making every string bold as the kit's one-line label suggests.

### 5.3 Logo in the app

**Login and About**

- Replace `assets/brand-mark.png` with the mascot mark, transparent, 512×512, cropped with clear space.
- `BrandMark` keeps its API and file path, so the component itself does not change.
- Login and About keep their mark layouts, but their tile backgrounds change from `colors.secondary` to `brand.green`: the new mascot has a white face and mint body, which disappear on the light `#E7FAF3` tile (white face ≈1.05:1). The launcher-icon green keeps the mark legible in both themes.
- Login keeps the mark-only layout; About keeps mark + “PrettyCash” text.

**Page headers**

Each tab screen replaces its text title with its page-specific logo from `docs/design_documents/page_logos/`:

| Page | Asset |
|---|---|
| Home | `home_page_logo_2.png` (the darker-outline variant) |
| Categories | `categories_page_logo.png` |
| Insights | `insight_page_logo.png` |
| Profile | `profile_page_logo.png` |

- New `PageLogo` component: **40 × 40**, `borderRadius: 10`, `resizeMode="contain"`, rendered directly on the page background with **no tile**.
- One fixed 40 px header slot on every screen so all four logos sit at the same top/left position. Home and Insights put the date to the right; Categories keeps the Add button on the right; Profile shows the logo alone.
- Runtime assets are normalized to **160 × 160** transparent PNGs (4× for 40 pt): trimmed to the artwork, centered with 4% clear space, so the visible art aligns across pages.
- No page-title text remains in these headers. The multi-colour wordmark stays a marketing lockup and is not added to the UI.

**Navigation transition**

- Keep the existing **fade** transition (`animation: 'fade'` in `App.tsx`). The prototype compared fade, slide and rise; fade was chosen. A guard test pins the `animation: 'fade'` setting so a future PR does not change it silently.

### 5.4 App icon, adaptive icon, splash, favicon

Generate from the kit's SVG/transparent PNG sources (one-off script; source files stay out of git):

| Asset | Output | Notes |
|---|---|---|
| `assets/icon.png` | 1024×1024, opaque | Mascot on `#00674F`, no rounded corners; iOS masks it |
| `assets/android-icon-foreground.png` | 1024×1024, transparent | Mascot scaled inside the 66 dp safe circle (~313 px radius at 1024), centered |
| `assets/android-icon-background.png` | 1024×1024 | Solid `#00674F` (kept for completeness; `app.json` uses `backgroundColor`) |
| `assets/android-icon-monochrome.png` | 432×432, transparent | White silhouette from the mascot alpha, same 66 dp proportion (~132 px radius) |
| `assets/splash-icon.png` | Transparent vertical lockup | iOS: mark + “PrettyCash” wordmark, 8% clear space on every side |
| `assets/splash-icon-android.png` | Transparent mark only | Android 12+ masks the splash image into the icon slot; a wordmark would be cropped or unreadable |
| `assets/notification-icon.png` | 96×96, transparent | All-white mascot silhouette for Android notifications, ~60% of the canvas |
| `assets/page-logos/{home,categories,insights,profile}.png` | 160×160, transparent | Normalized page-header logos at 4×; 40 pt display, 10 px radius, no tile |
| `assets/favicon.png` | 48×48 | Mascot on `#00674F` |

`app.json` changes:

```jsonc
{
  "icon": "./assets/icon.png",
  "android": {
    "adaptiveIcon": {
      "backgroundColor": "#00674F",
      "foregroundImage": "./assets/android-icon-foreground.png",
      "monochromeImage": "./assets/android-icon-monochrome.png"
    }
  },
  "plugins": [
    // ...
    ["expo-splash-screen", {
      "backgroundColor": "#00674F",
      "image": "./assets/splash-icon.png",
      "imageWidth": 220,
      "resizeMode": "contain",
      "android": {
        "image": "./assets/splash-icon-android.png",
        "imageWidth": 160,
        "dark": {
          "backgroundColor": "#00674F",
          "image": "./assets/splash-icon-android.png"
        }
      },
      "dark": {
        "backgroundColor": "#00674F",
        "image": "./assets/splash-icon.png"
      }
    }],
    ["expo-notifications", {
      "icon": "./assets/notification-icon.png",
      "color": "#00674F"
    }]
  ]
}
```

- Install `expo-splash-screen` (`npx expo install expo-splash-screen`) in the typography/launch PR, alongside the assets. It is not a dependency today, and `App.tsx` imports it in the same PR.
- The splash is a flat `#00674F` field with the centered lockup. The kit's decorative wave shapes are not reproduced — the config plugin only supports one image on a solid background, and this keeps the splash clean on every aspect ratio. The kit's splash SVG uses `#006E54`, but the palette green `#00674F` wins so the splash, app icon and in-app chrome match. **My call**, flagged as a small deviation from the artwork.
- Native splash only renders in a release build; Expo Go shows the app icon instead (Expo v58 docs).

**Launch behaviour (no light flash).** Today `App.tsx` returns `null` while fonts load, then `Gate` and `Bootstrap` render an in-app `Splash` with a hardcoded light background and mint tile — so a dark-mode launch flashes light after the native splash.

- Call `SplashScreen.preventAutoHideAsync()` at module scope in `App.tsx`.
- Hide it with a short fade from the root view's `onLayout`, after the first app frame renders.
- Replace both in-app `Splash` call sites (`Gate` and `Bootstrap`) with one `AppSplash` component: `#00674F` background (both themes), the **same splash image as the native splash for the platform** (iOS lockup, Android mark-only) at matching width, a white spinner and a light status bar. This avoids both the white flash and a visible size jump at handoff.
- The splash image is a brand moment, not navigation chrome; the wordmark is allowed there and nowhere else in the app UI.

### 5.5 Documentation and scaffold

- Rewrite `design/brand.md`: new palette, Poppins mapping, logo usage, asset inventory, light/dark rules, and “always use tokens” examples. It becomes the human-readable companion to `src/theme/`.
- Add `AGENTS.md` section **Brand system**: import from `src/theme`, never hardcode hex/rgba/font names in screens or components; run `npm run test:brand` before a PR; link to `design/brand.md`.
- `src/theme/brand.ts` is the scaffold every new screen/component starts from.
- `PageLogo` is the scaffold for every page header; new tab pages must use it instead of a text title.

### 5.6 Guardrails for every PR and small change

1. **Jest guardrail test** — `src/theme/__tests__/brand-guardrails.test.ts`:
   - Asserts the six brand constants equal the kit's hex values.
   - Scans `App.tsx`, `src/screens/**` and `src/components/**` for raw brand colours (`#RGB`, `#RRGGBB`, `rgb(`/`rgba(`), string-literal `fontFamily:`, and `fontWeight` `800`/`900`. Fails with the offending file/line.
   - **Allowed functional literals:** `rgba(255,255,255,…)` and `rgba(0,0,0,…)` for translucent overlays/shadows, and `#000`/`#000000` for SVG gradient masks (`BalanceCard`). SVG `url(#id)` references (for example `#fade`) are stripped before scanning. No other literals.
   - A second scan walks each **individual** `StyleSheet` style object and fails when it sets `fontSize` without `fontFamily` (or a text/font spread).
   - Allowlist: `src/theme/**`, `src/components/SocialLogo.tsx` (third-party Google/Apple colours), and `__tests__` folders.
   - The scans are tested against inline fixtures so the guard cannot silently stop working.
   - The DM Sans absence scan (added with the typography PR) excludes `__tests__` and builds its pattern from fragments, so the guardrail file does not match itself.
   - A navigation guard reads `App.tsx` and asserts `animation: 'fade'` is still present.
2. **npm script** — `"test:brand": "jest src/theme/__tests__/brand-guardrails.test.ts"`, so a small PR can check the brand rule in seconds.
3. **PR template** — `.github/pull_request_template.md` checklist:
   - No new raw colours/font names outside `src/theme` (brand test passes).
   - New visual work uses Poppins, the mascot and brand tokens.
   - Checked in light and dark mode.
   - `npm test` passes.
4. **GitHub Actions** — `.github/workflows/ci.yml` runs `npm ci`, `npm test -- --runInBand` and `npx tsc --noEmit` on every pull request and on pushes to `main`. This is the hard guarantee that the guardrail cannot be skipped.
5. **Cleanup so the guard passes on the current tree:**
   - `ProfileScreen.tsx` (×3) and `RecurringModal.tsx` (×1): `thumbColor: '#FFFFFF'` → `brand.white`.
   - `AnalysisProgress.tsx` and `AnalysisErrorCard.tsx`: remove the eight redundant `fontWeight: '800'` overrides (the styles already use `fonts.bold`).
   - `SplitAddButton.tsx`: white-alpha overlays stay as allowed functional literals.
   - `BalanceCard.tsx`: `#000` mask stops stay as allowed functional literals.
   - Tests and data files keep their literals (category data is intentionally literal).

---

## 6. File map

| Area | Files |
|---|---|
| Brand scaffold | `src/theme/brand.ts` (new), `colors.ts`, `palettes.ts`, `typography.ts`, `index.ts` |
| Font loading + splash handoff | `App.tsx` (fonts, `SplashScreen.preventAutoHideAsync`/`hide`, branded `AppSplash` in `Gate` and `Bootstrap`), `src/components/AppSplash.tsx`, `src/utils/appReadiness.ts`, `app.json` splash plugin, `assets/splash-icon*.png`, `package.json`, `package-lock.json` |
| Logo | `assets/brand-mark.png`, `src/components/BrandMark.tsx` (no change expected), `src/screens/LoginScreen.tsx`, `src/components/AboutModal.tsx` (green tiles) |
| Page logos | `src/components/PageLogo.tsx` (new), `assets/page-logos/*.png` (new), `src/screens/HomeScreen.tsx`, `InsightsScreen.tsx`, `CategoriesScreen.tsx`, `ProfileScreen.tsx` |
| Native assets/config | `assets/icon.png`, `assets/android-icon-*.png`, `assets/notification-icon.png`, `assets/favicon.png`, `app.json` icon/adaptive/notifications |
| Token cleanup | `src/screens/ProfileScreen.tsx`, `src/components/RecurringModal.tsx`, `src/components/AnalysisProgress.tsx`, `src/components/AnalysisErrorCard.tsx` |
| Typography audit | `src/components/TransactionRow.tsx`, `src/components/TabBar.tsx`, `src/components/SegmentedControl.tsx` |
| Guardrails | `src/theme/__tests__/brand-guardrails.test.ts`, `package.json`, `tsconfig.json` (Node types for the file scan), `.github/pull_request_template.md`, `.github/workflows/ci.yml` |
| Docs | `design/brand.md`, `AGENTS.md`, this spec, `docs/specs/specs-index.md` |

---

## 7. Acceptance criteria

1. `rg "DMSans|dm-sans"` returns no matches in `src/`, `App.tsx` or `package.json`, excluding `__tests__` (the guardrail builds its pattern from fragments).
2. Every rendered text style resolves to a Poppins family, including the four local styles identified in §5.2; no UI style sets a weight above 700; no fallback-font flash on launch.
3. `brand.ts` exports the six kit primitives plus the documented derived values; the palette test passes for every AA pair.
4. Light and dark app screens render with the new type, mascot, page logos and palette; layouts, navigation and behavior are otherwise unchanged.
5. The launcher icon, adaptive icon, splash, favicon and Android notification icon are the mascot artwork; Android's splash uses the mark-only asset, including in dark mode.
6. Login and About show the mascot mark on a brand-green tile, legible in both themes.
7. Cold start goes native splash → branded in-app loading screen with no light flash and no visible size jump, in both themes; the loading screen has a light status bar.
8. Each tab header shows its 40 px page logo with 10 px radius, no tile and no text title, at the same top/left position on all four pages; Home uses `home_page_logo_2`.
9. Switching tabs keeps the fade transition (`animation: 'fade'`).
10. Adding `color: '#123456'` to a screen or component makes `npm run test:brand` fail; `rgba(0,0,0,0.1)` and `rgba(255,255,255,0.2)` pass as functional literals, and the same change in `src/data/` or `SocialLogo.tsx` passes.
11. `npm test -- --runInBand` passes (39+ suites), and `npx tsc --noEmit` is clean.
12. A pull request shows the CI job running Jest and `tsc`, plus the brand checklist.

---

## 8. Verification

- `npx expo install @expo-google-fonts/poppins expo-splash-screen`
- `npm uninstall @expo-google-fonts/dm-sans`
- `npm run test:brand`
- `npm test -- --runInBand`
- `npx tsc --noEmit`
- `npx expo config --type introspect` (verifies the icon/splash/notification mods)
- Release-build visual check on Android and iOS: launcher icon, adaptive icon, notification icon, splash (iOS lockup / Android mark-only, light and dark), and the native-splash → app transition (Expo Go cannot show the native splash).
- Manual pass over cold start plus Login, Home, Insights, Categories, Profile and About in light and dark.
- Tab through all four pages in light and dark: each page logo must sit at the same position, and the transition must be fade.

---

## 9. What is left to the builder

- Exact asset generation script/tooling (PIL is available locally; the outputs and dimensions are specified).
- Whether to keep a copy of the source SVGs under `design/` for future regeneration. Runtime PNGs must be committed; the full design kit stays ignored.
- CI runner details (Node version, caching) as long as `npm test -- --runInBand` runs on PRs.
- Any letter-spacing tweaks needed for Poppins at display sizes, provided the type scale and WCAG contrast stay unchanged.
- Splash animation options (`SplashScreen.setOptions`); not required for the rebrand.
