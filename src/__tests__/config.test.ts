import {
  DEFAULT_PRIVACY_POLICY_URL,
  resolvePrivacyPolicyUrl,
  resolveShowAuthUI,
  resolveVisionBaseUrl,
} from '../config';

const STALE = 'http://192.168.85.188:8000/api/v1';
const METRO = '192.168.0.5:8081';

it('derives the backend host from Metro when the env URL is a stale private IP', () => {
  expect(resolveVisionBaseUrl(STALE, METRO, true)).toBe('http://192.168.0.5:8000/api/v1');
});

it('derives the backend host when the env URL is empty', () => {
  expect(resolveVisionBaseUrl('', METRO, true)).toBe('http://192.168.0.5:8000/api/v1');
});

it('keeps a public backend URL in development', () => {
  expect(resolveVisionBaseUrl('https://vision.example.com/api/v1', METRO, true))
    .toBe('https://vision.example.com/api/v1');
});

it('uses the env URL when Metro is behind a public tunnel', () => {
  expect(resolveVisionBaseUrl(STALE, 'c-test.on.expo.app', true)).toBe(STALE);
});

it('uses the env URL in production', () => {
  expect(resolveVisionBaseUrl(STALE, METRO, false)).toBe(STALE);
});

it('handles a hostUri with a scheme', () => {
  expect(resolveVisionBaseUrl(STALE, 'exp://192.168.0.5:8081', true))
    .toBe('http://192.168.0.5:8000/api/v1');
});

describe('resolvePrivacyPolicyUrl', () => {
  it('falls back to the live policy URL when unset or blank', () => {
    expect(resolvePrivacyPolicyUrl(undefined)).toBe('https://prettycash.app/privacy');
    expect(resolvePrivacyPolicyUrl('')).toBe('https://prettycash.app/privacy');
    expect(resolvePrivacyPolicyUrl('   ')).toBe('https://prettycash.app/privacy');
  });

  it('accepts an https override and trims it', () => {
    expect(resolvePrivacyPolicyUrl(' https://example.com/privacy ')).toBe(
      'https://example.com/privacy',
    );
  });

  it('rejects non-https values', () => {
    expect(resolvePrivacyPolicyUrl('javascript:alert(1)')).toBe(DEFAULT_PRIVACY_POLICY_URL);
    expect(resolvePrivacyPolicyUrl('http://prettycash.app/privacy')).toBe(DEFAULT_PRIVACY_POLICY_URL);
    expect(resolvePrivacyPolicyUrl('prettycash.app/privacy')).toBe(DEFAULT_PRIVACY_POLICY_URL);
  });
});

describe('resolveShowAuthUI', () => {
  it('hides the login screen when DEV_LOGIN_OFF is true', () => {
    expect(resolveShowAuthUI(true)).toBe(false);
    expect(resolveShowAuthUI('true')).toBe(false);
    expect(resolveShowAuthUI('1')).toBe(false);
  });

  it('shows the login screen by default and for false values', () => {
    expect(resolveShowAuthUI(undefined)).toBe(true);
    expect(resolveShowAuthUI(false)).toBe(true);
    expect(resolveShowAuthUI('false')).toBe(true);
    expect(resolveShowAuthUI('0')).toBe(true);
  });

  it('never disables the login UI in production', () => {
    expect(resolveShowAuthUI(true, false)).toBe(true);
  });
});
