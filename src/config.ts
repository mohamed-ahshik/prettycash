import Constants from 'expo-constants';

function isTruthy(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1';
}

export function resolveShowAuthUI(value: unknown, isDev: boolean = __DEV__): boolean {
  if (!isDev) return true;
  return !isTruthy(value);
}

const extra = Constants.expoConfig?.extra as { devLoginOff?: unknown } | undefined;
const configuredDevLoginOff = process.env.EXPO_PUBLIC_DEV_LOGIN_OFF ?? extra?.devLoginOff;

export const SHOW_AUTH_UI = resolveShowAuthUI(configuredDevLoginOff);

export const PLAY_STORE_SUBSCRIPTIONS_URL =
  'https://play.google.com/store/account/subscriptions?package=com.mohamedahshik.prettycash';

// Play reviewer account. When this email is entered on the login screen, a
// password field replaces the magic-link flow. Everyone else keeps OTP.
export const REVIEWER_EMAIL = process.env.EXPO_PUBLIC_TEST_EMAIL ?? '';

export const DEFAULT_PRIVACY_POLICY_URL = 'https://prettycash.app/privacy';

export function resolvePrivacyPolicyUrl(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_PRIVACY_POLICY_URL;
  const trimmed = value.trim();
  return /^https:\/\//i.test(trimmed) ? trimmed : DEFAULT_PRIVACY_POLICY_URL;
}

export const PRIVACY_POLICY_URL = resolvePrivacyPolicyUrl(
  process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL,
);

const PRIVATE_HOST = /^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function hostFromUri(uri: string | null | undefined): string | null {
  if (!uri) return null;
  const withoutScheme = uri.replace(/^[a-z]+:\/\//i, '');
  return withoutScheme.split(':')[0].split('/')[0] || null;
}

export function resolveVisionBaseUrl(
  envUrl: string,
  hostUri: string | null,
  isDev: boolean,
): string {
  const metroHost = hostFromUri(hostUri);
  if (!isDev || !metroHost || !PRIVATE_HOST.test(metroHost)) {
    return envUrl;
  }
  const envHost = hostFromUri(envUrl);
  if (envHost && !PRIVATE_HOST.test(envHost)) {
    return envUrl;
  }
  return `http://${metroHost}:8000/api/v1`;
}

export function getVisionConfig() {
  const envUrl = process.env.EXPO_PUBLIC_VISION_BASE_URL ?? '';
  return {
    baseUrl: resolveVisionBaseUrl(envUrl, Constants.expoConfig?.hostUri ?? null, __DEV__),
    apiKey: process.env.EXPO_PUBLIC_VISION_API_KEY ?? '',
  };
}
