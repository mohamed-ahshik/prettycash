# PrettyCash Brand Rebrand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adopt the official PrettyCash brand kit inside the app — Poppins, mascot logo, app icon, splash and six-colour palette — and enforce the tokens for every future PR.

**Architecture:** Three stacked PRs, each independently reviewable and testable. PR 1 adds the brand primitive layer and guardrails, PR 2 swaps typography and the launch experience, PR 3 replaces the app icon, in-app marks, page-header logos and notification icon, then rewrites the brand reference. Layouts stay; the only screen-level change is replacing header titles with page logos, and tab navigation keeps fade.

**Tech Stack:** Expo SDK 58, React Native 0.88, TypeScript 6, Jest 30 + jest-expo, `expo-splash-screen`, `@expo-google-fonts/poppins`.

**Spec:** `docs/specs/11-brand/2026-12-10-brand-rebrand-design.md`

**Implementation status:** Implemented in PRs 1–3; pending merge and device verification.

## Global Constraints

- Expo SDK 58. Configure the splash through the `expo-splash-screen` config plugin; the legacy `splash` key is not used.
- Exact brand values: `#FFFFFF`, `#00674F`, `#34D399`, `#EEA60E`, `#FECB37`, `#FEE160`.
- Derived values: `#005440`, `#004D3B`, `#E7FAF3`, `#D1F5E6`, `#313422`, `#FFF7D6`, `#6B4E00`, `#FEE160`.
- Poppins weights `400 / 500 / 600 / 700`; keep the existing type scale, tracking and `text.money`. No `fontWeight` above `700`.
- Keep semantic income/expense colours and category colours; they are functional and persisted.
- All runtime images are committed under `assets/`; `docs/design_documents/` stays gitignored.
- Palette contrast tests must keep passing for every AA pair.
- No raw brand hex/rgba or string-literal `fontFamily` in `App.tsx`, `src/screens/**` or `src/components/**`, except the allowlist in the spec.
- Page headers: each tab uses its page logo at 36×36 with 10 px radius, direct on the background, no tile and no title. Home uses `home_page_logo_2`. All four must sit at the same top/left.
- Tab navigation stays on **fade** (`animation: 'fade'`), pinned by a guard test.
- Branch/PR stack: `feat/brand-foundation` → `main`, then `feat/brand-typography` → `feat/brand-foundation`, then `feat/brand-assets` → `feat/brand-typography`.
- Run `npm test -- --runInBand` and `npx tsc --noEmit` before each PR is opened; CI runs both.

## Review Focus

1. **Poppins is wider than DM Sans** — long screen titles, buttons and tab labels can wrap or clip at 320 pt width. Task 4 carries a manual 320 pt check of Home, Insights, Categories, Profile, Login and the tab bar.
2. **Font load failure must not trap the app on the splash** — Task 7 handles the `useFonts` error path; Task 7's test pins `isAppReady`.
3. **iOS icons must be opaque and Android adaptive art must survive launcher masks** — Task 8's verification asserts every `icon.png` pixel has alpha 255 and both foreground and monochrome art stay inside the 66 dp safe circle (~313 px at 1024, ~132 px at 432).
4. **Cold start must not flash white in dark mode and the handoff should not jump** — Task 7 renders the same splash image as the native splash for the platform and asserts the brand-green background; the PR includes a dark-mode cold-start check.
5. **Large money values can overflow the 40 pt balance display with a wider font** — Task 5 includes a manual check with a 7-figure amount in the Home balance card.
6. **Page logos can drift or lose legibility** — Task 10 normalizes each asset to a 144×144 canvas and asserts the box is 36×36/radius 10; the manual pass checks all four at the same position in light and dark.

---

## PR 1 — Brand foundation

Branch: `feat/brand-foundation` (base `main`).

### Task 1: Brand primitives

**Files:**
- Create: `src/theme/brand.ts`
- Create: `src/theme/__tests__/brand.test.ts`
- Modify: `src/theme/index.ts`

**Interfaces:**
- Produces: `brand` object with `white`, `green`, `mint`, `amber`, `yellow`, `paleYellow`, `greenPressed`, `greenDeep`, `mintSurface`, `mintSurfaceStrong`, `yellowSurface`, `yellowForeground`.

- [ ] **Step 1: Write the failing test**

```ts
import { brand } from '../brand';

it('matches the official brand kit', () => {
  expect(brand).toMatchObject({
    white: '#FFFFFF',
    green: '#00674F',
    mint: '#34D399',
    amber: '#EEA60E',
    yellow: '#FECB37',
    paleYellow: '#FEE160',
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest src/theme/__tests__/brand.test.ts -v`
Expected: FAIL — cannot find module `../brand`.

- [ ] **Step 3: Create `src/theme/brand.ts`**

Export the six kit values and the six derived values listed in Global Constraints, with a one-line comment on each derived value's role.

- [ ] **Step 4: Export `brand` from `src/theme/index.ts`**

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest src/theme/__tests__/brand.test.ts -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/theme/brand.ts src/theme/__tests__/brand.test.ts src/theme/index.ts
git commit -m "feat: add brand primitives"
```

### Task 2: Palettes consume brand primitives

**Files:**
- Modify: `src/theme/colors.ts`
- Modify: `src/theme/palettes.ts`
- Modify: `src/theme/__tests__/palette.test.ts`

**Interfaces:**
- Consumes: `brand` from Task 1.
- Produces: unchanged `lightColors` / `darkColors` token keys; light `secondary`, `secondaryStrong`, `accent`, `accentForeground` and dark `primary`, `accent`, `accentForeground` now use brand values.

- [ ] **Step 1: Write the failing mapping test**

Add to `palette.test.ts`:

```ts
import { brand } from '../brand';

it('maps the light palette to brand primitives', () => {
  expect(lightColors.primary).toBe(brand.green);
  expect(lightColors.primaryPressed).toBe(brand.greenPressed);
  expect(lightColors.secondary).toBe(brand.mintSurface);
  expect(lightColors.secondaryStrong).toBe(brand.mintSurfaceStrong);
  expect(lightColors.secondaryForeground).toBe(brand.greenDeep);
  expect(lightColors.accent).toBe(brand.yellowSurface);
  expect(lightColors.accentForeground).toBe(brand.yellowForeground);
});

it('maps dark accents and primary to brand values', () => {
  expect(darkColors.primary).toBe(brand.mint);
  expect(darkColors.accent).toBe('#313422');
  expect(darkColors.accentForeground).toBe(brand.paleYellow);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest src/theme/__tests__/palette.test.ts -v`
Expected: FAIL on `secondary` (`#DFF0EB` vs `#E7FAF3`).

- [ ] **Step 3: Update the palettes**

- `colors.ts`: `secondary: brand.mintSurface`, `secondaryStrong: brand.mintSurfaceStrong`, `accent: brand.yellowSurface`, `accentForeground: brand.yellowForeground`; use `brand.green` / `brand.greenPressed` / `brand.greenDeep` for the matching tokens.
- `palettes.ts`: `darkColors.primary = brand.mint`; `darkColors.accent = '#313422'` (pale yellow at ~12% over the dark card, no peach); `darkColors.accentForeground = brand.paleYellow`. Keep every other dark value as-is.

- [ ] **Step 4: Run both theme suites**

Run: `npx jest src/theme -v`
Expected: PASS, including every AA contrast pair.

- [ ] **Step 5: Commit**

```bash
git add src/theme/colors.ts src/theme/palettes.ts src/theme/__tests__/palette.test.ts
git commit -m "feat: derive palette from brand primitives"
```

### Task 3: Guardrail, CI and token cleanup

**Files:**
- Create: `src/theme/__tests__/brand-guardrails.test.ts`
- Create: `.github/pull_request_template.md`
- Create: `.github/workflows/ci.yml`
- Modify: `package.json` (add `test:brand`, `@types/node`)
- Modify: `tsconfig.json` (`types: ["jest", "node"]`)
- Modify: `AGENTS.md` (Brand system section)
- Modify: `src/screens/ProfileScreen.tsx:370,386,408`
- Modify: `src/components/RecurringModal.tsx:137`

**Interfaces:**
- Produces: `npm run test:brand`; CI job `test` running Jest and `tsc`.

- [ ] **Step 1: Write the failing guardrail test**

In `src/theme/__tests__/brand-guardrails.test.ts`, implement (the file uses `fs`, `path` and `__dirname`; Step 4 adds Node types):

- `collectUiFiles()` walking `App.tsx`, `src/screens/**` and `src/components/**`, skipping `__tests__`, `src/theme/**` and `src/components/SocialLogo.tsx`.
- `findViolations(source)` returning `{ line, value }` for:
  - hex literals `/#[0-9a-fA-F]{3,8}\b/g`, except `#000` and `#000000`; first strip `url(#...)` references (the `#fade` gradient id in `BalanceCard`);
  - `rgb(` / `rgba(` literals whose argument list does not start with `255,255,255` or `0,0,0` after whitespace normalisation;
  - string-literal `fontFamily:` values;
  - `fontWeight` values `800` or `900`.
- Tests:
  - every collected file has zero violations (report file + line + value in the failure message);
  - an inline fixture with `color: '#123456'` produces one violation;
  - inline fixtures with `rgba(0,0,0,0.1)` and `rgba(255, 255, 255, 0.22)` produce zero violations.

- [ ] **Step 2: Run it to verify it fails on the real tree**

Run: `npx jest src/theme/__tests__/brand-guardrails.test.ts -v`
Expected: FAIL listing `ProfileScreen.tsx` (three `#FFFFFF`), `RecurringModal.tsx` (one `#FFFFFF`), `AnalysisProgress.tsx` and `AnalysisErrorCard.tsx` (eight `fontWeight: '800'`).

- [ ] **Step 3: Clean up the literals**

- `ProfileScreen.tsx`: replace the three `thumbColor` fallbacks with `brand.white` (import `brand` from `../theme`).
- `RecurringModal.tsx`: same for its one `thumbColor`.
- `AnalysisProgress.tsx` and `AnalysisErrorCard.tsx`: delete the eight redundant `fontWeight: '800'` lines; each style already uses `fonts.bold`.

- [ ] **Step 4: Add the scaffold files**

- `package.json`: `"test:brand": "jest src/theme/__tests__/brand-guardrails.test.ts"`; add `@types/node` to `devDependencies`.
- `tsconfig.json`: `"types": ["jest", "node"]` so the guardrail's `fs`/`path` imports typecheck.
- `.github/pull_request_template.md`: checklist from spec §5.6.
- `.github/workflows/ci.yml`: on `pull_request` and `push` to `main`; Node 22 with npm cache; `npm ci`; `npm test -- --runInBand`; `npx tsc --noEmit`.
- `AGENTS.md`: “Brand system” section — use `src/theme`, no raw hex/rgba/font names in UI, run `npm run test:brand`, link to `design/brand.md`.

- [ ] **Step 5: Run the guard, full suite and typecheck**

Run: `npm run test:brand && npm test -- --runInBand && npx tsc --noEmit`
Expected: all PASS.

- [ ] **Step 6: Commit and open PR 1**

```bash
git add -A
git commit -m "chore: enforce brand tokens in UI code"
git push -u origin feat/brand-foundation
gh pr create --base main --title "Brand foundation: tokens and guardrails" --body "Adds brand primitives, derives the palette, enforces tokens in UI code, and adds CI. Spec: docs/specs/11-brand/2026-12-10-brand-rebrand-design.md"
```

---

## PR 2 — Typography and launch

Branch: `feat/brand-typography` (base `feat/brand-foundation`).

### Task 4: Poppins replaces DM Sans

**Files:**
- Modify: `package.json`, `package-lock.json`
- Modify: `App.tsx:1-50`
- Modify: `src/theme/typography.ts`
- Modify: `src/theme/__tests__/brand-guardrails.test.ts`

**Interfaces:**
- Produces: `fonts` values `Poppins_400Regular`, `Poppins_500Medium`, `Poppins_600SemiBold`, `Poppins_700Bold`.

- [ ] **Step 1: Write the failing assertions**

Add to `brand-guardrails.test.ts`:

```ts
import { fonts } from '../typography';

it('uses Poppins weights only', () => {
  expect(fonts).toEqual({
    regular: 'Poppins_400Regular',
    medium: 'Poppins_500Medium',
    semibold: 'Poppins_600SemiBold',
    bold: 'Poppins_700Bold',
  });
});
```

Scan `App.tsx`, `src/` (excluding `__tests__`) and `package.json` for `DMSans` / `dm-sans`; assert zero matches. Build the pattern from string fragments (`'DM' + 'Sans'`, `'dm-' + 'sans'`) so the test file does not match itself.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest src/theme/__tests__/brand-guardrails.test.ts -v`
Expected: FAIL on the DM Sans names.

- [ ] **Step 3: Swap the package and font map**

```bash
npx expo install @expo-google-fonts/poppins
npm uninstall @expo-google-fonts/dm-sans
```

Update `src/theme/typography.ts` to the four Poppins names and `App.tsx`'s `useFonts` imports/keys.

- [ ] **Step 4: Run the guard and the full suite**

Run: `npm run test:brand && npm test -- --runInBand`
Expected: PASS.

- [ ] **Step 5: Manual width check**

At 320 pt width, open Home, Insights, Categories, Profile, Login and the tab bar. No title, button label or tab label may clip or wrap to a second line. Record the result in the PR.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json App.tsx src/theme/typography.ts src/theme/__tests__/brand-guardrails.test.ts
git commit -m "feat: switch typography to Poppins"
```

### Task 5: Fix text styles with no family or unsupported weight

**Files:**
- Modify: `src/theme/__tests__/brand-guardrails.test.ts`
- Modify: `src/components/TransactionRow.tsx:76-79`
- Modify: `src/components/TabBar.tsx` (`label`, `labelCompact`)
- Modify: `src/components/SegmentedControl.tsx` (`compactLabel`)

**Interfaces:**
- Produces: every local `StyleSheet` style object that sets `fontSize` also sets `fontFamily`; no UI style sets a weight above 700.

- [ ] **Step 1: Write the failing style scan**

Add a test helper that extracts each `StyleSheet.create({...})` block, walks each **individual** top-level style object, and returns names where that object contains `fontSize:` but no `fontFamily:` or `...text.`/`...fonts` spread. Assert the result is empty for every UI file.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest src/theme/__tests__/brand-guardrails.test.ts -v`
Expected: FAIL with `TransactionRow.meta`, `TabBar.label`, `TabBar.labelCompact`, `SegmentedControl.compactLabel`.

- [ ] **Step 3: Add the families**

- `TransactionRow.meta`: `fontFamily: fonts.medium`.
- `TabBar.label` and `labelCompact`: `fontFamily: fonts.semibold`.
- `SegmentedControl.compactLabel`: `fontFamily: fonts.semibold`.

- [ ] **Step 4: Run the guard and the full suite**

Run: `npm run test:brand && npm test -- --runInBand`
Expected: PASS.

- [ ] **Step 5: Manual money check**

Open Home with a 7-figure balance in the selected currency; the balance must stay on one line inside the card, and the display must not jitter when the value re-renders.

- [ ] **Step 6: Commit**

```bash
git add src/theme/__tests__/brand-guardrails.test.ts src/components/TransactionRow.tsx src/components/TabBar.tsx src/components/SegmentedControl.tsx
git commit -m "fix: give every local text style a font family"
```

### Task 6: Splash assets

**Files:**
- Modify: `assets/splash-icon.png`
- Create: `assets/splash-icon-android.png`
- Modify: `package.json`, `package-lock.json` (install `expo-splash-screen`)

**Interfaces:**
- Produces: iOS lockup and Android mark-only splash images, plus the `expo-splash-screen` dependency that Task 7 imports.

- [ ] **Step 1: Install the splash package in this PR**

```bash
npx expo install expo-splash-screen
```

`App.tsx` imports it in Task 7, so it must land in this PR.

- [ ] **Step 2: Generate the two splash images**

```python
from PIL import Image, ImageChops

GREEN = (0, 103, 79)
MASCOT = "docs/design_documents/prettycash_design/ICON APPS/PNG/1024TRANSPARANT .png"
SPLASH = "docs/design_documents/prettycash_design/SPLASH SCREEN/PNG/SPLASHSCREEN_3.png"

def trim(im):
    alpha = im.getchannel("A").point(lambda a: 255 if a > 8 else 0)
    return im.crop(alpha.getbbox())

def pad(im, ratio=0.08):
    p = int(max(im.size) * ratio)
    canvas = Image.new("RGBA", (im.width + 2 * p, im.height + 2 * p), (0, 0, 0, 0))
    canvas.alpha_composite(im, (p, p))
    return canvas

mark = trim(Image.open(MASCOT).convert("RGBA"))

# Android: mark only, 10% padding
android = pad(mark, 0.10)
android.save("assets/splash-icon-android.png")

# iOS: lockup cropped with margin, green keyed out, then 8% padding
crop = Image.open(SPLASH).convert("RGBA").crop((290, 1020, 950, 1850))
bg = Image.new("RGB", crop.size, GREEN)
diff = ImageChops.difference(crop.convert("RGB"), bg)
alpha = diff.split()[0]
for channel in diff.split()[1:]:
    alpha = ImageChops.lighter(alpha, channel)
crop.putalpha(alpha.point(lambda v: 0 if v < 12 else 255))
pad(trim(crop)).save("assets/splash-icon.png")
```

- [ ] **Step 3: Verify the images**

```bash
python3 - <<'EOF'
from PIL import Image
for path in ("assets/splash-icon.png", "assets/splash-icon-android.png"):
    im = Image.open(path).convert("RGBA")
    assert im.getchannel("A").getextrema()[0] == 0, path
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    x0, y0, x1, y1 = a.getbbox()
    margin = min(x0, y0, im.width - x1, im.height - y1)
    assert margin >= int(max(im.size) * 0.05), (path, margin)
print("splash assets ok")
EOF
```

Expected: `splash assets ok`.

- [ ] **Step 4: Commit**

```bash
git add assets/splash-icon.png assets/splash-icon-android.png package.json package-lock.json
git commit -m "feat: add brand splash assets"
```

### Task 7: Launch handoff and branded loading screen

**Files:**
- Create: `src/components/AppSplash.tsx`
- Create: `src/components/__tests__/AppSplash.test.tsx`
- Create: `src/utils/appReadiness.ts`
- Create: `src/utils/__tests__/appReadiness.test.ts`
- Modify: `App.tsx`
- Modify: `app.json`

**Interfaces:**
- Produces: `isAppReady(fontsLoaded: boolean, fontError: Error | null): boolean`; `AppSplash` component.
- Consumes: `brand`, `Platform`, `Image`, `ActivityIndicator`, `StatusBar`.

- [ ] **Step 1: Write the failing tests**

`isAppReady`: true when loaded, true when an error is present, false while loading without error.

`AppSplash`: root view background is `brand.green`; it renders an `Image` whose width is 220 (iOS test env), not `BrandMark`; the `ActivityIndicator` colour is `brand.white`; a light `StatusBar` is rendered.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/components/__tests__/AppSplash.test.tsx src/utils/__tests__/appReadiness.test.ts -v`
Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement**

- `src/utils/appReadiness.ts`: `return fontsLoaded || fontError !== null;`.
- `src/components/AppSplash.tsx`: plain `View`, `flex: 1`, centered, `backgroundColor: brand.green`; `Image` source is `require('../../assets/splash-icon.png')` on iOS and `require('../../assets/splash-icon-android.png')` elsewhere, `width` 220 on iOS and 160 on Android, `resizeMode="contain"`; white `ActivityIndicator`; `<StatusBar style="light" />`.
- `App.tsx`:
  - at module scope: `SplashScreen.preventAutoHideAsync()` (catch and ignore rejection) and `SplashScreen.setOptions({ duration: 300, fade: true })`;
  - `const [fontsLoaded, fontError] = useFonts({...})`;
  - `if (!isAppReady(fontsLoaded, fontError)) return null;`
  - add `onLayout={() => SplashScreen.hide()}` to `GestureHandlerRootView`;
  - replace the internal `Splash` with `AppSplash` in **both** `Gate` and `Bootstrap`;
  - delete the old `Splash` function and `splashStyles`; drop the now-unused `lightColors`, `BrandMark`, `Animated` and `FadeIn` imports.
- `app.json`: add **only** the `expo-splash-screen` plugin block from spec §5.4, including `android.dark.image = "./assets/splash-icon-android.png"`. Leave the `expo-notifications` plugin untouched until PR 3.

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx jest src/components/__tests__/AppSplash.test.tsx src/utils/__tests__/appReadiness.test.ts -v`
Expected: PASS.

Run: `npm test -- --runInBand`
Expected: PASS.

- [ ] **Step 5: Verify the config mods**

```bash
node -e "const p=require('./app.json').expo.plugins.find(x=>Array.isArray(x)&&x[0]==='expo-splash-screen'); if(!p||p[1].android.dark.image!=='./assets/splash-icon-android.png') process.exit(1); console.log('splash config ok')"
npx expo config --type introspect >/tmp/prettycash-config.txt && grep -q "expo-splash-screen" /tmp/prettycash-config.txt && echo "introspect ok"
```

Expected: `splash config ok` and `introspect ok`.

- [ ] **Step 6: Cold-start check**

In light and dark mode, cold start the app: native splash → green loading screen → app, with no white flash and no visible size jump. Record the result in the PR.

- [ ] **Step 7: Commit and open PR 2**

```bash
git add -A
git commit -m "feat: switch to Poppins and brand the launch experience"
git push -u origin feat/brand-typography
gh pr create --base feat/brand-foundation --title "Brand typography and launch experience" --body "Poppins, missing font-family fixes, splash assets, and a brand-green splash handoff. Spec: docs/specs/11-brand/2026-12-10-brand-rebrand-design.md"
```

---

## PR 3 — Icon, page logos and notification

Branch: `feat/brand-assets` (base `feat/brand-typography`).

### Task 8: Generate icon and mark assets

**Files:**
- Modify: `assets/brand-mark.png`
- Modify: `assets/icon.png`
- Modify: `assets/android-icon-foreground.png`
- Modify: `assets/android-icon-background.png`
- Modify: `assets/android-icon-monochrome.png`
- Modify: `assets/favicon.png`
- Create: `assets/notification-icon.png`

- [ ] **Step 1: Generate with the local sources**

```python
from PIL import Image
from math import hypot

GREEN = (0, 103, 79)
MASCOT = "docs/design_documents/prettycash_design/ICON APPS/PNG/1024TRANSPARANT .png"

def trim(im):
    alpha = im.getchannel("A").point(lambda a: 255 if a > 8 else 0)
    return im.crop(alpha.getbbox())

def place(art, size, scale, background=(0, 0, 0, 0)):
    canvas = Image.new("RGBA", (size, size), background)
    w, h = int(art.width * scale), int(art.height * scale)
    art = art.resize((w, h), Image.LANCZOS)
    canvas.alpha_composite(art, ((size - w) // 2, (size - h) // 2))
    return canvas

mark = trim(Image.open(MASCOT).convert("RGBA"))
half_diagonal = 0.5 * hypot(mark.width, mark.height)

# Brand mark: 512 canvas, ~12% clear space
place(mark, 512, min(512 * 0.76 / mark.width, 512 * 0.76 / mark.height)).save("assets/brand-mark.png")

# iOS icon: match kit proportions, opaque green
icon = place(mark, 1024, 1024 * 0.844 / mark.height, GREEN + (255,))
icon.convert("RGB").save("assets/icon.png")
icon.resize((48, 48), Image.LANCZOS).convert("RGB").save("assets/favicon.png")

# Android foreground: 66 dp safe radius = 312 px at 1024
place(mark, 1024, 312 / half_diagonal).save("assets/android-icon-foreground.png")
Image.new("RGBA", (1024, 1024), GREEN + (255,)).save("assets/android-icon-background.png")

# Monochrome: same safe proportion at 432 (132 px radius)
mono = place(mark, 432, 132 / half_diagonal)
white = Image.new("RGBA", mono.size, (255, 255, 255, 0))
white.putalpha(mono.getchannel("A"))
white.save("assets/android-icon-monochrome.png")

# Android notification icon: 96x96 white silhouette, ~60% canvas
note = place(mark, 96, 96 * 0.60 / mark.height)
white = Image.new("RGBA", note.size, (255, 255, 255, 0))
white.putalpha(note.getchannel("A"))
white.save("assets/notification-icon.png")
```

- [ ] **Step 2: Verify sizes, opacity, alpha and the safe zones**

```bash
python3 - <<'EOF'
from PIL import Image
from math import hypot

checks = [
    ("assets/icon.png", (1024, 1024), "opaque"),
    ("assets/brand-mark.png", (512, 512), "alpha"),
    ("assets/android-icon-foreground.png", (1024, 1024), "alpha"),
    ("assets/android-icon-monochrome.png", (432, 432), "alpha"),
    ("assets/notification-icon.png", (96, 96), "alpha"),
    ("assets/favicon.png", (48, 48), "opaque"),
]
for path, size, mode in checks:
    im = Image.open(path).convert("RGBA")
    assert im.size == size, (path, im.size)
    a = im.getchannel("A")
    if mode == "opaque": assert a.getextrema() == (255, 255), (path, a.getextrema())
    if mode == "alpha": assert a.getextrema()[0] == 0, (path, a.getextrema())

for path, limit in (("assets/android-icon-foreground.png", 314), ("assets/android-icon-monochrome.png", 134)):
    im = Image.open(path).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    x0, y0, x1, y1 = a.getbbox()
    cx, cy = im.width / 2, im.height / 2
    radius = max(hypot(cx - x0, cy - y0), hypot(cx - x1, cy - y1))
    assert radius <= limit, (path, radius)
print("assets ok")
EOF
```

Expected: `assets ok`.

- [ ] **Step 3: Commit**

```bash
git add assets/
git commit -m "feat: replace icon and mark with the mascot"
```

### Task 9: Native icon and notification config

**Files:**
- Modify: `app.json`

- [ ] **Step 1: Update `app.json`**

- `android.adaptiveIcon.backgroundColor`: `#00674F`.
- Keep the icon, foreground and monochrome paths.
- Replace the `"expo-notifications"` plugin string with:

```json
["expo-notifications", {
  "icon": "./assets/notification-icon.png",
  "color": "#00674F"
}]
```

- [ ] **Step 2: Fix Login and About tiles**

In `src/screens/LoginScreen.tsx` and `src/components/AboutModal.tsx`, set the mark tile background to `brand.green` instead of `colors.secondary`. The new mascot has a white face and mint body; on the light mint surface the face disappears (1.05:1). Keep the existing sizes and radii.

- [ ] **Step 3: Verify the config mods**

```bash
node -e "const p=require('./app.json').expo.plugins.find(x=>Array.isArray(x)&&x[0]==='expo-notifications'); if(!p||p[1].icon!=='./assets/notification-icon.png') process.exit(1); console.log('notifications config ok')"
npx expo config --type introspect >/tmp/prettycash-config.txt && grep -q "expo-notifications" /tmp/prettycash-config.txt && echo "introspect ok"
```

Expected: `notifications config ok` and `introspect ok`.

- [ ] **Step 4: Manual check**

In light and dark mode, open Login and About: the mascot reads clearly on the green tile. On Android 13+, check the small notification icon and tint.

- [ ] **Step 5: Commit**

```bash
git add app.json src/screens/LoginScreen.tsx src/components/AboutModal.tsx
git commit -m "feat: configure branded icon and notification assets"
```

### Task 10: Page logos in the tab headers

**Files:**
- Create: `assets/page-logos/home.png`, `assets/page-logos/categories.png`, `assets/page-logos/insights.png`, `assets/page-logos/profile.png`
- Create: `src/components/PageLogo.tsx`
- Create: `src/components/__tests__/PageLogo.test.tsx`
- Modify: `src/screens/HomeScreen.tsx:36-42`
- Modify: `src/screens/InsightsScreen.tsx:39-45`
- Modify: `src/screens/CategoriesScreen.tsx:27-34`
- Modify: `src/screens/ProfileScreen.tsx:210`
- Modify: `src/theme/__tests__/brand-guardrails.test.ts`

**Interfaces:**
- Produces: `PageLogo({ page, size = 36, style })`; `PageLogoPage = 'home' | 'categories' | 'insights' | 'profile'`.
- Consumes: the four normalized PNGs; `Image`, `ImageStyle`.

- [ ] **Step 1: Write the failing `PageLogo` test**

Assert that each page renders an `Image` with `width: 36`, `height: 36`, `borderRadius: 10`, `resizeMode: 'contain'`, a distinct non-empty source, and an accessibility label containing the page name.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest src/components/__tests__/PageLogo.test.tsx -v`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Generate the four page-logo assets**

```python
from PIL import Image

SOURCES = {
    "home": "docs/design_documents/page_logos/home_page_logo_2.png",
    "categories": "docs/design_documents/page_logos/categories_page_logo.png",
    "insights": "docs/design_documents/page_logos/insight_page_logo.png",
    "profile": "docs/design_documents/page_logos/profile_page_logo.png",
}
for page, path in SOURCES.items():
    im = Image.open(path).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    im = im.crop(a.getbbox())
    scale = min((144 * 0.92) / im.width, (144 * 0.92) / im.height)
    im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    canvas = Image.new("RGBA", (144, 144), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((144 - im.width) // 2, (144 - im.height) // 2))
    canvas.save(f"assets/page-logos/{page}.png")
```

Expected: four 144×144 transparent PNGs with 4% clear space; Home uses the darker-outline `home_page_logo_2`.

- [ ] **Step 4: Implement `PageLogo`**

Static `require` map for the four sources; render an `Image` with `{ width: size, height: size, borderRadius: 10 }` plus the passed style. Accessibility label: `"${Page} page logo"`.

- [ ] **Step 5: Run the test**

Run: `npx jest src/components/__tests__/PageLogo.test.tsx -v`
Expected: PASS.

- [ ] **Step 6: Replace the four headers**

- `HomeScreen`: replace the `PrettyCash` title with `<PageLogo page="home" />`; keep the date, put it on the right, and set the header row to `space-between` + `center`. Remove `brandingTitle` if unused.
- `InsightsScreen`: same with `<PageLogo page="insights" />`.
- `CategoriesScreen`: replace the `Categories` title with `<PageLogo page="categories" />`; the Add button stays on the right.
- `ProfileScreen`: replace the `Profile` title with `<PageLogo page="profile" />`.
- Keep the 20 px gutter. The logo box is the fixed 36 px header slot on every page.

- [ ] **Step 7: Pin the fade transition**

Add to `brand-guardrails.test.ts`:

```ts
it('keeps the tab fade transition', () => {
  const app = fs.readFileSync(path.join(__dirname, '../../../App.tsx'), 'utf8');
  expect(app).toContain("animation: 'fade'");
});
```

Run: `npm run test:brand`
Expected: PASS.

- [ ] **Step 8: Run tests and typecheck**

Run: `npm test -- --runInBand && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 9: Manual check**

Tab through all four pages in light and dark: each logo sits at the same top/left, none looks clipped, and the transition stays fade. Record the result in the PR.

- [ ] **Step 10: Commit**

```bash
git add assets/page-logos src/components/PageLogo.tsx src/components/__tests__/PageLogo.test.tsx src/screens/HomeScreen.tsx src/screens/InsightsScreen.tsx src/screens/CategoriesScreen.tsx src/screens/ProfileScreen.tsx src/theme/__tests__/brand-guardrails.test.ts
git commit -m "feat: use page logos in tab headers"
```

### Task 11: Brand docs and final verification

**Files:**
- Modify: `design/brand.md`
- Modify: `docs/specs/11-brand/2026-12-10-brand-rebrand-design.md`
- Modify: `docs/plans/11-brand/2026-12-10-brand-rebrand.md` (checkboxes)

- [ ] **Step 1: Rewrite `design/brand.md`**

Replace the DM Sans / old-mark sections with: the six brand values, derived surfaces, Poppins weight mapping, logo usage (mark / page logos / lockup / clear space), asset inventory (including page logos and notification icon), light/dark rules, and the “use `src/theme` tokens” examples.

- [ ] **Step 2: Update statuses**

- Spec: `**Status:** Approved`, `**Implementation status:** Implemented in PRs 1–3; pending merge and device verification.`
- Plan: tick completed steps and record the status.

- [ ] **Step 3: Final verification**

```bash
npm run test:brand
npm test -- --runInBand
npx tsc --noEmit
```

Expected: all PASS.

- [ ] **Step 4: Release-build check**

Build a release on Android and iOS; verify launcher icon, adaptive icon, notification icon, splash (iOS lockup / Android mark-only), and cold start. Expo Go cannot show the native splash.

- [ ] **Step 5: Commit and open PR 3**

```bash
git add -A
git commit -m "docs: document the rebrand and update implementation status"
git push -u origin feat/brand-assets
gh pr create --base feat/brand-typography --title "Brand assets, page logos and native icon" --body "Replaces the P-leaf with the mascot across the icon, adaptive icon, notification icon and in-app mark; adds the four page-header logos; keeps the fade transition; updates brand docs and status. Spec: docs/specs/11-brand/2026-12-10-brand-rebrand-design.md"
```

---

## PR merge order

1. Merge PR 1 into `main`.
2. GitHub retargets PR 2 to `main`; merge it.
3. GitHub retargets PR 3 to `main`; merge it.
4. Confirm `main` runs Jest and `tsc` green in CI.
