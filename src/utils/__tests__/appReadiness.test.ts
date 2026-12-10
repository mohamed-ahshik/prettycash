import { isAppReady } from '../appReadiness';

it('is ready once fonts load', () => {
  expect(isAppReady(true, null)).toBe(true);
});

it('is ready when the font loader reports an error', () => {
  expect(isAppReady(false, new Error('font load failed'))).toBe(true);
});

it('is not ready while fonts are still loading', () => {
  expect(isAppReady(false, null)).toBe(false);
});
