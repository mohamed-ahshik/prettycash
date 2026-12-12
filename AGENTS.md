
# superpowers specs and plans
- Always write Implementation status: in specs and plans so that when i run loop, it can be updated 


# Brand system
- Brand colours and fonts live in `src/theme` (`brand.ts`, `colors.ts`, `palettes.ts`, `typography.ts`). Import them; never hardcode hex/rgba values or font names in screens or components.
- Page headers use `PageLogo`; keep the tab transition on `fade`.
- Run `npm run test:brand` before opening a PR (CI also runs it via `npm test`).
- Full reference: `design/brand.md`.


# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.


# Cross-platform add flow
- Every add or capture action must work on both web and mobile.
- Do not hide camera or gallery behind a long press. Use an explicit tap, menu item, or separate button.
- Web file pickers must open from a direct user gesture; never from a timer, long press, or deferred callback.
- Implement and verify the web path first, then the mobile path, before opening the implementation PR.


# Database
Database are expensive and can grow very big. So before we make changes, we have to make sure there are not duplicates row and are well optimized . 