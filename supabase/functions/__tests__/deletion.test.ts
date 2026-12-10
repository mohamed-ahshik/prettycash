import {
  isDueForPurge,
  listReceiptJobIds,
  purgeUser,
  receiptPaths,
} from '../_shared/deletion';

it('is due at or after purge_after', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  expect(isDueForPurge('2026-12-11T00:00:00Z', now)).toBe(true);
  expect(isDueForPurge('2026-12-11T00:00:01Z', now)).toBe(false);
});

it('builds receipt paths under the user folder', () => {
  expect(receiptPaths('u1', ['a.jpg', 'b.png'])).toEqual(['u1/a.jpg', 'u1/b.png']);
});

it('paginates receipt job ids until a short page', async () => {
  const range = jest
    .fn()
    .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: `j${i}` })), error: null })
    .mockResolvedValueOnce({ data: [{ id: 'last' }], error: null });
  const admin = { from: () => ({ select: () => ({ eq: () => ({ range }) }) }) } as any;

  const ids = await listReceiptJobIds(admin, 'u1');

  expect(ids).toHaveLength(1001);
  expect(range).toHaveBeenNthCalledWith(1, 0, 999);
  expect(range).toHaveBeenNthCalledWith(2, 1000, 1999);
});

it('purges PostHog, jobs, receipts, then the auth user', async () => {
  const calls: string[] = [];
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [{ id: 'j1' }], error: null }) }) }),
      delete: () => ({ eq: async () => { calls.push('jobs'); return { error: null }; } }),
    }),
    storage: {
      from: () => ({
        list: async () => ({ data: [{ id: '1', name: 'a.jpg' }], error: null }),
        remove: async () => { calls.push('receipts'); return { error: null }; },
      }),
    },
    auth: { admin: { deleteUser: async () => { calls.push('auth'); return { error: null }; } } },
  } as any;

  await purgeUser(admin, 'u1', {
    deletePostHogPersons: async (ids) => { calls.push(`posthog:${ids.join(',')}`); },
  });

  expect(calls).toEqual(['posthog:u1,j1', 'jobs', 'receipts', 'auth']);
});

it('stops before the auth user when PostHog deletion fails', async () => {
  const deleteUser = jest.fn();
  const admin = {
    from: () => ({ select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }) }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    auth: { admin: { deleteUser } },
  } as any;

  await expect(
    purgeUser(admin, 'u1', {
      deletePostHogPersons: async () => { throw new Error('posthog down'); },
    }),
  ).rejects.toThrow('posthog down');

  expect(deleteUser).not.toHaveBeenCalled();
});

it('is a no-op when the user has no receipts', async () => {
  const remove = jest.fn();
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove }) },
    auth: { admin: { deleteUser: async () => ({ error: null }) } },
  } as any;

  await purgeUser(admin, 'u1', { deletePostHogPersons: async () => {} });

  expect(remove).not.toHaveBeenCalled();
});

it('resolves when the auth user is already missing (404)', async () => {
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    auth: {
      admin: { deleteUser: async () => ({ error: { status: 404, message: 'User not found' } }) },
    },
  } as any;

  await expect(
    purgeUser(admin, 'u1', { deletePostHogPersons: async () => {} }),
  ).resolves.toBeUndefined();
});

it('rejects when deleting the auth user fails with a non-404 error', async () => {
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ range: async () => ({ data: [], error: null }) }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    auth: {
      admin: { deleteUser: async () => ({ error: { status: 500, message: 'boom' } }) },
    },
  } as any;

  await expect(
    purgeUser(admin, 'u1', { deletePostHogPersons: async () => {} }),
  ).rejects.toEqual({ status: 500, message: 'boom' });
});
