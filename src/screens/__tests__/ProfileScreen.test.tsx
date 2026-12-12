import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockOpenPrivacyPolicy = jest.fn();
const mockSignOut = jest.fn();
const mockSession = { user: { id: 'user-1' } };

const mockProfile = {
  initial: 'M',
  name: 'Mo',
  email: 'mo@example.com',
  memberSince: 'December 2026',
  currency: 'USD ($)',
  notificationsEnabled: true,
  hapticsEnabled: true,
  themePreference: 'system' as const,
  autoCategorize: true,
};

const mockColors = {
  background: '#FAFAFA',
  card: '#FFFFFF',
  border: '#E6EDEB',
  primary: '#00674F',
  primaryForeground: '#FFFFFF',
  secondary: '#E3F2ED',
  muted: '#F0F5F3',
  mutedForeground: '#5C6670',
  foreground: '#1E2422',
  dangerSurface: '#FDECEA',
  expenseText: '#C0392B',
};

jest.mock('../../lib/legalLinks', () => ({
  openPrivacyPolicy: (...args: unknown[]) => mockOpenPrivacyPolicy(...args),
}));
jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ session: mockSession, signOut: (...args: unknown[]) => mockSignOut(...args) }),
}));
jest.mock('../../context/CurrencyContext', () => ({
  useCurrency: () => ({ setCurrency: jest.fn() }),
}));
jest.mock('../../context/SubscriptionContext', () => ({
  useSubscription: () => ({
    isPro: false,
    isReady: true,
    isTrial: false,
    expirationDate: null,
    willRenew: false,
    managementURL: 'https://play.google.com',
    openPaywall: jest.fn(),
    restorePurchases: jest.fn(),
    simulate: jest.fn(),
  }),
}));
jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ preference: 'system', setPreference: jest.fn(), colors: mockColors }),
  useThemedStyles: () => ({}),
}));
jest.mock('../../data/repositories/profileRepo', () => ({
  getProfile: jest.fn(() => Promise.resolve(mockProfile)),
  upsertProfile: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../data/repositories/recurringRepo', () => ({
  deleteRecurring: jest.fn(),
  insertRecurring: jest.fn(),
  listRecurring: jest.fn(() => Promise.resolve([])),
  setRecurringActive: jest.fn(),
}));
jest.mock('../../lib/haptics', () => ({
  hapticSelection: jest.fn(),
  setHapticsEnabled: jest.fn(),
}));
jest.mock('../../lib/posthog', () => ({ posthog: null }));
jest.mock('../../components/AboutModal', () => ({ AboutModal: () => null }));
jest.mock('../../components/AlertBanner', () => ({ AlertBanner: () => null }));
jest.mock('../../components/CurrencyPickerModal', () => ({ CurrencyPickerModal: () => null }));
jest.mock('../../components/DeleteAccountModal', () => ({ DeleteAccountModal: () => null }));
jest.mock('../../components/Icon', () => ({ Icon: () => null }));
jest.mock('../../components/PageLogo', () => ({ PageLogo: () => null }));
jest.mock('../../components/RecurringModal', () => ({ RecurringModal: () => null }));
jest.mock('../../components/SegmentedControl', () => ({ SegmentedControl: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(View, props, children),
  };
});

import { ProfileScreen } from '../ProfileScreen';

function collectText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

async function renderScreen(): Promise<TestRenderer.ReactTestRenderer> {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<ProfileScreen />);
  });
  return renderer;
}

beforeEach(() => {
  mockOpenPrivacyPolicy.mockReset();
  mockSignOut.mockReset();
});

it('shows a Privacy Policy row', async () => {
  const text = collectText(await renderScreen());

  expect(text).toContain('Privacy Policy');
  expect(text).toContain('How PrettyCash handles your data');
});

it('opens the privacy policy from the row', async () => {
  const renderer = await renderScreen();
  const row = renderer.root.findByProps({ accessibilityLabel: 'Open Privacy Policy' });

  await act(async () => {
    row.props.onPress();
  });

  expect(mockOpenPrivacyPolicy).toHaveBeenCalledTimes(1);
});
