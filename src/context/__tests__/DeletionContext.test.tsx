import React from 'react';
import { AppState, Pressable, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockAuthState: {
  session: { user: { id: string } } | null;
  signOut: jest.Mock;
} = {
  session: { user: { id: 'user-1' } },
  signOut: jest.fn(),
};

const mockGetUser = jest.fn();
const mockGetDeletionRequest = jest.fn();
const mockRequestDeletion = jest.fn();
const mockCancelDeletion = jest.fn();
const mockDeleteAccountNow = jest.fn();
const mockCapture = jest.fn();

jest.mock('../AuthContext', () => ({
  useAuth: () => mockAuthState,
}));
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => mockGetUser() },
  },
}));
jest.mock('../../lib/posthog', () => ({
  posthog: { capture: (...args: unknown[]) => mockCapture(...args) },
}));
jest.mock('../../data/repositories/deletionRepo', () => ({
  getDeletionRequest: (...args: unknown[]) => mockGetDeletionRequest(...args),
  requestDeletion: (...args: unknown[]) => mockRequestDeletion(...args),
  cancelDeletion: (...args: unknown[]) => mockCancelDeletion(...args),
  deleteAccountNow: (...args: unknown[]) => mockDeleteAccountNow(...args),
}));

import { DeletionProvider, useDeletion } from '../DeletionContext';

function Probe() {
  const { loading, request, requestDeletion, cancelDeletion, deleteAccountNow } = useDeletion();
  return (
    <>
      <Text>{`loading:${loading} request:${request ? JSON.stringify(request) : 'null'}`}</Text>
      <Pressable testID="request" onPress={requestDeletion} />
      <Pressable testID="cancel" onPress={cancelDeletion} />
      <Pressable testID="delete-now" onPress={deleteAccountNow} />
    </>
  );
}

let appStateChangeHandler: ((state: string) => void) | undefined;

function text(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => node.props.children)
    .join(' | ');
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render(node: React.ReactElement): Promise<TestRenderer.ReactTestRenderer> {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(node);
  });
  await flush();
  return renderer;
}

async function press(renderer: TestRenderer.ReactTestRenderer, testID: string): Promise<void> {
  const node = renderer.root
    .findAllByProps({ testID })
    .find((n) => typeof n.props.onPress === 'function');
  await act(async () => {
    await node?.props.onPress();
  });
  await flush();
}

async function triggerAppStateActive(): Promise<void> {
  await act(async () => {
    appStateChangeHandler?.('active');
  });
  await flush();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  mockAuthState.session = { user: { id: 'user-1' } };
  mockAuthState.signOut.mockReset().mockResolvedValue(undefined);
  mockGetUser.mockReset().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  mockGetDeletionRequest.mockReset().mockResolvedValue(null);
  mockRequestDeletion.mockReset();
  mockCancelDeletion.mockReset().mockResolvedValue(undefined);
  mockDeleteAccountNow.mockReset().mockResolvedValue(undefined);
  mockCapture.mockReset();
  appStateChangeHandler = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, handler) => {
    if (type === 'change') appStateChangeHandler = handler as unknown as (state: string) => void;
    return { remove: jest.fn() };
  });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('starts loading true when a session exists and becomes false after the query', async () => {
  const gate = deferred<{ data: { user: { id: string } | null }; error: null }>();
  mockGetUser.mockReturnValue(gate.promise);
  mockGetDeletionRequest.mockResolvedValue(null);

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <DeletionProvider>
        <Probe />
      </DeletionProvider>,
    );
  });

  expect(text(renderer)).toContain('loading:true');

  await act(async () => {
    gate.resolve({ data: { user: { id: 'user-1' } }, error: null });
  });
  await flush();

  expect(text(renderer)).toContain('loading:false');
  expect(text(renderer)).toContain('request:null');
});

it('leaves request null when there is no deletion request', async () => {
  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(mockGetUser).toHaveBeenCalled();
  expect(text(renderer)).toContain('loading:false');
  expect(text(renderer)).toContain('request:null');
});

it('populates request with a pending deletion request', async () => {
  mockGetDeletionRequest.mockResolvedValue({
    userId: 'user-1',
    requestedAt: '2026-12-11T00:00:00Z',
    purgeAfter: '2027-01-10T00:00:00Z',
    requestedVia: 'app',
    status: 'pending',
  });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(text(renderer)).toContain('"purgeAfter":"2027-01-10T00:00:00Z"');
  expect(text(renderer)).toContain('"status":"pending"');
});

it('leaves request null when the repository returns a cancelled row', async () => {
  mockGetDeletionRequest.mockResolvedValue({
    userId: 'user-1',
    requestedAt: '2026-12-11T00:00:00Z',
    purgeAfter: '2027-01-10T00:00:00Z',
    requestedVia: 'app',
    status: 'cancelled',
  });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(text(renderer)).toContain('loading:false');
  expect(text(renderer)).toContain('request:null');
});

it('fails open when the deletion query errors', async () => {
  mockGetDeletionRequest.mockRejectedValue(new Error('boom'));

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(text(renderer)).toContain('loading:false');
  expect(text(renderer)).toContain('request:null');
  expect(console.warn).toHaveBeenCalled();
});

it('signs out when getUser returns a 401', async () => {
  mockGetUser.mockResolvedValue({
    data: { user: null },
    error: { status: 401, message: 'jwt expired' },
  });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(mockAuthState.signOut).toHaveBeenCalled();
  expect(mockGetDeletionRequest).not.toHaveBeenCalled();
  expect(text(renderer)).toContain('loading:false');
});

it('fails open without signing out on a non-auth getUser error', async () => {
  mockGetUser.mockResolvedValue({
    data: { user: null },
    error: { status: 500, message: 'server error' },
  });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(mockAuthState.signOut).not.toHaveBeenCalled();
  expect(mockGetDeletionRequest).not.toHaveBeenCalled();
  expect(text(renderer)).toContain('loading:false');
  expect(text(renderer)).toContain('request:null');
});

it('requestDeletion sets a pending request with the returned purgeAfter', async () => {
  mockRequestDeletion.mockResolvedValue({ purgeAfter: '2027-01-10T00:00:00Z' });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  await press(renderer, 'request');

  expect(mockRequestDeletion).toHaveBeenCalled();
  expect(text(renderer)).toContain('"purgeAfter":"2027-01-10T00:00:00Z"');
  expect(text(renderer)).toContain('"requestedVia":"app"');
  expect(text(renderer)).toContain('"status":"pending"');
  expect(text(renderer)).toContain('"userId":"user-1"');
  expect(text(renderer)).toMatch(/"requestedAt":"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  expect(mockCapture).toHaveBeenCalledWith('account_deletion_requested');
});

it('cancelDeletion clears the request', async () => {
  mockGetDeletionRequest.mockResolvedValue({
    userId: 'user-1',
    requestedAt: '2026-12-11T00:00:00Z',
    purgeAfter: '2027-01-10T00:00:00Z',
    requestedVia: 'app',
    status: 'pending',
  });

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );
  expect(text(renderer)).toContain('"status":"pending"');

  await press(renderer, 'cancel');

  expect(mockCancelDeletion).toHaveBeenCalled();
  expect(mockCapture).toHaveBeenCalledWith('account_deletion_cancelled');
  expect(text(renderer)).toContain('request:null');
});

it('deleteAccountNow calls the repository then signs out', async () => {
  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  await press(renderer, 'delete-now');

  expect(mockDeleteAccountNow).toHaveBeenCalled();
  expect(mockCapture).toHaveBeenCalledWith('account_deleted');
  expect(mockAuthState.signOut).toHaveBeenCalled();
});

it('re-fetches when AppState becomes active', async () => {
  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(mockGetDeletionRequest).toHaveBeenCalledTimes(1);

  await triggerAppStateActive();

  expect(mockGetDeletionRequest).toHaveBeenCalledTimes(2);
});

it('does not re-fetch when only the signOut reference changes', async () => {
  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  expect(mockGetDeletionRequest).toHaveBeenCalledTimes(1);

  mockAuthState.signOut = jest.fn();
  await act(async () => {
    renderer.update(
      <DeletionProvider>
        <Probe />
      </DeletionProvider>,
    );
  });
  await flush();

  expect(mockGetDeletionRequest).toHaveBeenCalledTimes(1);
});

it('requestDeletion rejects when there is no authenticated user', async () => {
  mockAuthState.session = null;

  const renderer = await render(
    <DeletionProvider>
      <Probe />
    </DeletionProvider>,
  );

  let caught: unknown;
  const node = renderer.root
    .findAllByProps({ testID: 'request' })
    .find((n) => typeof n.props.onPress === 'function');
  await act(async () => {
    try {
      await node?.props.onPress();
    } catch (e) {
      caught = e;
    }
  });

  expect(caught).toBeInstanceOf(Error);
  expect((caught as Error).message).toBe('not authenticated');
  expect(mockRequestDeletion).not.toHaveBeenCalled();
});
