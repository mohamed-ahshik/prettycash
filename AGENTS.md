
# superpowers specs and plans
- Always write Implementation status: in specs and plans so that when i run loop, it can be updated 


# Brand system
- Brand colours and fonts live in `src/theme` (`brand.ts`, `colors.ts`, `palettes.ts`, `typography.ts`). Import them; never hardcode hex/rgba values or font names in screens or components.
- Page headers use `PageLogo` once it lands; keep the tab transition on `fade`.
- Run `npm run test:brand` before opening a PR (CI also runs it via `npm test`).
- Full reference: `design/brand.md`.


# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

