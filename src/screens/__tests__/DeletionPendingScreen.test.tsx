import React from 'react';
import { Alert, Linking, Text } from 'react-native';
import type { AlertButton } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { formatPurgeDate } from '../../lib/deletion';
import type { DeletionRequest } from '../../types/deletion';

const mockRequest: DeletionRequest = {
  userId: 'user-1',
  requestedAt: '2026-12-11T00:00:00Z',
  purgeAfter: '2027-01-10T00:00:00Z',
  requestedVia: 'app',
  status: 'pending',
};

const mockDeletion = {
  request: mockRequest as DeletionRequest | null,
  cancelDeletion: jest.fn(),
  deleteAccountNow: jest.fn(),
};
const mockSignOut = jest.fn();

jest.mock('../../context/DeletionContext', () => ({
  useDeletion: () => ({
    request: mockDeletion.request,
    cancelDeletion: (...args: unknown[]) => mockDeletion.cancelDeletion(...args),
    deleteAccountNow: (...args: unknown[]) => mockDeletion.deleteAccountNow(...args),
  }),
}));
jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ signOut: (...args: unknown[]) => mockSignOut(...args) }),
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
jest.mock('../../components/Icon', () => ({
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
import { DeletionPendingScreen } from '../DeletionPendingScreen';

function collectText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

function renderScreen(): TestRenderer.ReactTestRenderer {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<DeletionPendingScreen />);
  });
  return renderer;
}

beforeEach(() => {
  mockDeletion.request = { ...mockRequest };
  mockDeletion.cancelDeletion.mockReset();
  mockDeletion.deleteAccountNow.mockReset();
  mockSignOut.mockReset();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('renders "Account scheduled for deletion" and the formatted purge date', () => {
  const text = collectText(renderScreen());

  expect(text).toContain('Account scheduled for deletion');
  expect(text).toContain(
    `Your account and data will be permanently deleted on ${formatPurgeDate(mockRequest.purgeAfter)}.`,
  );
});

it('shows the cancel note, Play warning, Manage subscription link, and retention note', () => {
  const text = collectText(renderScreen());

  expect(text).toContain('You can cancel any time before then.');
  expect(text).toContain(
    'Deleting your account does not cancel a Google Play subscription. Cancel it in Play or you will keep being charged.',
  );
  expect(text).toContain('Manage subscription');
  expect(text).toContain(
    'Purchase records and encrypted backups may be retained for accounting, tax, or disaster recovery, as described in the Privacy Policy.',
  );
});

it('opens the Play subscriptions URL from the Manage subscription link', async () => {
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'manage-subscription' }).props.onPress();
  });

  expect(Linking.openURL).toHaveBeenCalledWith(PLAY_STORE_SUBSCRIPTIONS_URL);
});

it('calls cancelDeletion when "Cancel deletion" is pressed', async () => {
  mockDeletion.cancelDeletion.mockResolvedValue(undefined);
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'cancel-deletion' }).props.onPress();
  });

  expect(mockDeletion.cancelDeletion).toHaveBeenCalled();
});

it('shows a confirmation alert on "Delete now" and deletes only after confirmation', async () => {
  mockDeletion.deleteAccountNow.mockResolvedValue(undefined);
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'delete-now' }).props.onPress();
  });

  expect(Alert.alert).toHaveBeenCalled();
  expect(mockDeletion.deleteAccountNow).not.toHaveBeenCalled();

  const calls = (Alert.alert as jest.Mock).mock.calls;
  expect(calls[0][0]).toBe('Delete immediately?');
  expect(calls[0][1]).toBe(
    'This cannot be undone. Deleting your account does not cancel a Google Play subscription.',
  );

  const buttons = calls[0][2] as AlertButton[];
  const deleteButton = buttons.find((b) => b.style === 'destructive');
  expect(deleteButton).toBeDefined();

  await act(async () => {
    await deleteButton!.onPress!();
  });

  expect(mockDeletion.deleteAccountNow).toHaveBeenCalled();
});

it('hides "Cancel deletion" and shows "Deletion is in progress" when overdue', () => {
  mockDeletion.request = { ...mockRequest, purgeAfter: '2020-01-01T00:00:00Z' };

  const renderer = renderScreen();
  const text = collectText(renderer);

  expect(text).toContain('Deletion is in progress');
  expect(text).not.toContain('Cancel deletion');
  expect(text).not.toContain('Delete now');
  expect(renderer.root.findAllByProps({ testID: 'cancel-deletion' })).toHaveLength(0);
  expect(renderer.root.findAllByProps({ testID: 'delete-now' })).toHaveLength(0);
  expect(renderer.root.findByProps({ testID: 'sign-out' })).toBeTruthy();
});

it('calls signOut when "Sign out" is pressed', async () => {
  mockSignOut.mockResolvedValue(undefined);
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'sign-out' }).props.onPress();
  });

  expect(mockSignOut).toHaveBeenCalled();
});

it('shows an inline error and stays usable when cancel fails', async () => {
  mockDeletion.cancelDeletion.mockRejectedValue(new Error('cancel boom'));
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'cancel-deletion' }).props.onPress();
  });

  expect(collectText(renderer)).toContain('cancel boom');
  expect(renderer.root.findByProps({ testID: 'cancel-deletion' })).toBeTruthy();
});

it('shows an inline error and stays usable when delete-now fails', async () => {
  mockDeletion.deleteAccountNow.mockRejectedValue(new Error('delete boom'));
  const renderer = renderScreen();

  await act(async () => {
    await renderer.root.findByProps({ testID: 'delete-now' }).props.onPress();
  });

  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as AlertButton[];
  const deleteButton = buttons.find((b) => b.style === 'destructive');

  await act(async () => {
    await deleteButton!.onPress!();
  });

  expect(collectText(renderer)).toContain('delete boom');
  expect(renderer.root.findByProps({ testID: 'delete-now' })).toBeTruthy();
});
