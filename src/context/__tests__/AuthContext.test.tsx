import React from 'react';
import { Linking, Pressable } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockSession = { user: { id: 'user-1' } };
const mockSignOut = jest.fn();
const mockOnAuthStateChange = jest.fn();
const mockSignOutFromGoogle = jest.fn();
const mockSignInWithGoogleNative = jest.fn();
const mockUnregisterPushToken = jest.fn();
const mockPurgeReceiptBatchUser = jest.fn();
const mockResolveInitialSession = jest.fn();

jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: jest.fn(() => 'prettycash://auth/callback'),
}));
jest.mock('../../lib/posthog', () => ({ posthog: null }));
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: (...args: unknown[]) => mockSignOut(...args),
      onAuthStateChange: (...args: unknown[]) => mockOnAuthStateChange(...args),
    },
  },
}));
jest.mock('../../lib/notifications', () => ({
  unregisterPushToken: (...args: unknown[]) => mockUnregisterPushToken(...args),
}));
jest.mock('../../services/googleAuth', () => ({
  signInWithGoogleNative: (...args: unknown[]) => mockSignInWithGoogleNative(...args),
  signOutFromGoogle: (...args: unknown[]) => mockSignOutFromGoogle(...args),
}));
jest.mock('../../services/receiptBatch/purge', () => ({
  purgeReceiptBatchUser: (...args: unknown[]) => mockPurgeReceiptBatchUser(...args),
}));
jest.mock('../session', () => ({
  resolveInitialSession: (...args: unknown[]) => mockResolveInitialSession(...args),
}));

import { AuthProvider, useAuth } from '../AuthContext';

function Probe() {
  const { signOut } = useAuth();
  return (
    <Pressable
      testID="sign-out"
      onPress={() => {
        void signOut();
      }}
    />
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderProvider(): Promise<TestRenderer.ReactTestRenderer> {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
  await flush();
  return renderer;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockResolveInitialSession.mockResolvedValue({ session: mockSession, error: null });
  mockSignOut.mockResolvedValue({ error: null });
  mockOnAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: jest.fn() } },
  });
  mockSignOutFromGoogle.mockResolvedValue(undefined);
  mockUnregisterPushToken.mockResolvedValue(undefined);
  mockPurgeReceiptBatchUser.mockResolvedValue(undefined);
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest.spyOn(Linking, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
});

it('clears the cached Google account before signing out of Supabase', async () => {
  const renderer = await renderProvider();
  const button = renderer.root.findByProps({ testID: 'sign-out' });

  await act(async () => {
    button.props.onPress();
  });
  await flush();

  expect(mockSignOutFromGoogle).toHaveBeenCalledTimes(1);
  expect(mockSignOut).toHaveBeenCalled();
  expect(mockSignOutFromGoogle.mock.invocationCallOrder[0]).toBeLessThan(
    mockSignOut.mock.invocationCallOrder[0],
  );
});
