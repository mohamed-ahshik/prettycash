import React from 'react';
import { Linking, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockAuthState: {
  session: { user: { email?: string; identities?: { provider: string }[] } } | null;
} = {
  session: {
    user: {
      email: 'user@example.com',
      identities: [{ provider: 'email' }, { provider: 'google' }],
    },
  },
};

const mockRequestDeletion = jest.fn();

jest.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));
jest.mock('../../context/DeletionContext', () => ({
  useDeletion: () => ({
    requestDeletion: (...args: unknown[]) => mockRequestDeletion(...args),
  }),
}));
jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      foreground: '#1E2422',
      mutedForeground: '#5C6670',
      muted: '#F0F5F3',
      border: '#E6EDEB',
      background: '#FAFAFA',
      card: '#FFFFFF',
      primary: '#00674F',
      primaryForeground: '#FFFFFF',
      expenseText: '#C0392B',
      dangerSurface: '#FDECEA',
    },
  }),
  useThemedStyles: () => ({}),
}));
jest.mock('../Icon', () => ({
  Icon: () => null,
}));
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(View, props, children),
  };
});

import { PLAY_STORE_SUBSCRIPTIONS_URL } from '../../config';
import { DeleteAccountModal } from '../DeleteAccountModal';

function collectText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

function renderModal(onClose = jest.fn()): TestRenderer.ReactTestRenderer {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<DeleteAccountModal visible onClose={onClose} />);
  });
  return renderer;
}

function scheduleButton(renderer: TestRenderer.ReactTestRenderer) {
  return renderer.root.findByProps({ testID: 'schedule-deletion' });
}

function typeConfirmation(renderer: TestRenderer.ReactTestRenderer, value: string): void {
  act(() => {
    renderer.root.findByProps({ testID: 'confirmation-input' }).props.onChangeText(value);
  });
}

async function pressSchedule(renderer: TestRenderer.ReactTestRenderer): Promise<void> {
  await act(async () => {
    await scheduleButton(renderer).props.onPress();
  });
}

beforeEach(() => {
  mockAuthState.session = {
    user: {
      email: 'user@example.com',
      identities: [{ provider: 'email' }, { provider: 'google' }],
    },
  };
  mockRequestDeletion.mockReset();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('renders the title "Delete your PrettyCash account?"', () => {
  expect(collectText(renderModal())).toContain('Delete your PrettyCash account?');
});

it('keeps the submit button disabled until the field equals DELETE case-insensitively', () => {
  const renderer = renderModal();

  expect(scheduleButton(renderer).props.disabled).toBe(true);

  typeConfirmation(renderer, 'delete');
  expect(scheduleButton(renderer).props.disabled).toBe(false);

  typeConfirmation(renderer, 'DELETE ');
  expect(scheduleButton(renderer).props.disabled).toBe(false);

  typeConfirmation(renderer, 'nope');
  expect(scheduleButton(renderer).props.disabled).toBe(true);
});

it('renders linked sign-in methods from session.user.identities', () => {
  const text = collectText(renderModal());

  expect(text).toContain('Email');
  expect(text).toContain('Google');
});

it('falls back to the account email when identities are missing', () => {
  mockAuthState.session = { user: { email: 'user@example.com' } };

  expect(collectText(renderModal())).toContain('user@example.com');
});

it('shows the provider name for an unknown identity provider', () => {
  mockAuthState.session = { user: { identities: [{ provider: 'github' }] } };

  expect(collectText(renderModal())).toContain('github');
});

it('shows the Play subscription warning and Manage subscription link', () => {
  const text = collectText(renderModal());

  expect(text).toContain(
    'Deleting your account does not cancel a Google Play subscription. Cancel it in Play or you will keep being charged.',
  );
  expect(text).toContain('Manage subscription');
});

it('opens the Play subscriptions URL from the Manage subscription link', async () => {
  const renderer = renderModal();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'manage-subscription' }).props.onPress();
  });

  expect(Linking.openURL).toHaveBeenCalledWith(PLAY_STORE_SUBSCRIPTIONS_URL);
});

it('calls requestDeletion then onClose on a successful submit', async () => {
  mockRequestDeletion.mockResolvedValue({ purgeAfter: '2027-01-10T00:00:00Z' });
  const onClose = jest.fn();
  const renderer = renderModal(onClose);

  typeConfirmation(renderer, 'DELETE');
  await pressSchedule(renderer);

  expect(mockRequestDeletion).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

it('keeps the modal open and shows the error on a rejected submit', async () => {
  mockRequestDeletion.mockRejectedValue(new Error('boom'));
  const onClose = jest.fn();
  const renderer = renderModal(onClose);

  typeConfirmation(renderer, 'DELETE');
  await pressSchedule(renderer);

  expect(mockRequestDeletion).toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(collectText(renderer)).toContain('boom');
});
