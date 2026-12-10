jest.mock('../../../lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
    functions: { invoke: jest.fn() },
  },
}));

import { supabase } from '../../../lib/supabase';
import {
  getDeletionRequest,
  requestDeletion,
  cancelDeletion,
  deleteAccountNow,
} from '../deletionRepo';

const from = supabase.from as unknown as jest.Mock;
const invoke = supabase.functions.invoke as unknown as jest.Mock;

beforeEach(() => {
  from.mockReset();
  invoke.mockReset();
});

it('maps the deletion request row', async () => {
  const maybeSingle = jest.fn().mockResolvedValue({
    data: {
      user_id: 'u1',
      requested_at: '2026-12-11T00:00:00Z',
      purge_after: '2027-01-10T00:00:00Z',
      requested_via: 'app',
      status: 'pending',
    },
    error: null,
  });
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  from.mockReturnValue({ select });

  await expect(getDeletionRequest()).resolves.toEqual({
    userId: 'u1',
    requestedAt: '2026-12-11T00:00:00Z',
    purgeAfter: '2027-01-10T00:00:00Z',
    requestedVia: 'app',
    status: 'pending',
  });
  expect(from).toHaveBeenCalledWith('deletion_requests');
  expect(select).toHaveBeenCalledWith('user_id, requested_at, purge_after, requested_via, status');
  expect(eq).toHaveBeenCalledWith('status', 'pending');
});

it('returns null when there is no deletion request', async () => {
  const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
  from.mockReturnValue({ select: jest.fn(() => ({ eq: jest.fn(() => ({ maybeSingle })) })) });

  await expect(getDeletionRequest()).resolves.toBeNull();
});

it('throws when reading the deletion request fails', async () => {
  const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: { message: 'boom' } });
  from.mockReturnValue({ select: jest.fn(() => ({ eq: jest.fn(() => ({ maybeSingle })) })) });

  await expect(getDeletionRequest()).rejects.toEqual({ message: 'boom' });
});

it('invokes request and returns purgeAfter', async () => {
  invoke.mockResolvedValue({
    data: { purgeAfter: '2027-01-10T00:00:00Z' },
    error: null,
  });

  await expect(requestDeletion()).resolves.toEqual({ purgeAfter: '2027-01-10T00:00:00Z' });
  expect(invoke).toHaveBeenCalledWith('delete-account', {
    body: { action: 'request' },
  });
});

it('invokes cancel with the cancel action', async () => {
  invoke.mockResolvedValue({ data: null, error: null });

  await expect(cancelDeletion()).resolves.toBeUndefined();
  expect(invoke).toHaveBeenCalledWith('delete-account', {
    body: { action: 'cancel' },
  });
});

it('invokes delete-now with the delete-now action', async () => {
  invoke.mockResolvedValue({ data: null, error: null });

  await expect(deleteAccountNow()).resolves.toBeUndefined();
  expect(invoke).toHaveBeenCalledWith('delete-account', {
    body: { action: 'delete-now' },
  });
});

it('surfaces the function error message', async () => {
  invoke.mockResolvedValue({
    data: null,
    error: { message: 'FunctionsHttpError', context: { json: async () => ({ error: 'deletion_in_progress' }) } },
  });

  await expect(cancelDeletion()).rejects.toThrow('deletion_in_progress');
});

it('falls back to the error message when the body has no error string', async () => {
  invoke.mockResolvedValue({
    data: null,
    error: { message: 'FunctionsFetchError', context: { json: async () => ({}) } },
  });

  await expect(deleteAccountNow()).rejects.toThrow('FunctionsFetchError');
});
