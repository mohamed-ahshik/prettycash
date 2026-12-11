import { deletePostHogPersons } from '../_shared/posthog';

function response(body: unknown, status = 202) {
  return new Response(JSON.stringify(body), { status });
}

it('chunks distinct ids at 1000', async () => {
  const fetcher = jest.fn().mockImplementation(async () =>
    response({ persons_found: 1, persons_queued_for_deletion: 1, deletion_errors: [] }),
  );
  const ids = Array.from({ length: 1001 }, (_, i) => `id-${i}`);

  const result = await deletePostHogPersons(ids, {
    apiKey: 'phx_test',
    projectId: '123',
    apiHost: 'https://us.posthog.com/',
    fetcher: fetcher as unknown as typeof fetch,
  });

  expect(result).toEqual({ batches: 2, queued: 2 });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).distinct_ids).toHaveLength(1000);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).distinct_ids).toEqual(['id-1000']);
  expect(fetcher.mock.calls[0][0]).toBe(
    'https://us.posthog.com/api/projects/123/persons/bulk_delete/',
  );
});

it('treats persons_found 0 as success', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 0, persons_queued_for_deletion: 0, deletion_errors: [] }),
  );

  await expect(
    deletePostHogPersons(['u1'], { apiKey: 'k', projectId: '1', fetcher } as any),
  ).resolves.toEqual({ batches: 1, queued: 0 });
});

it('throws when deletion_errors is non-empty', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 1, persons_queued_for_deletion: 0, deletion_errors: [{ person_uuid: 'x' }] }),
  );

  await expect(
    deletePostHogPersons(['u1'], { apiKey: 'k', projectId: '1', fetcher } as any),
  ).rejects.toThrow('PostHog deletion returned errors');
});

it('throws on a non-2xx response', async () => {
  const fetcher = jest.fn().mockResolvedValue(response({}, 500));

  await expect(
    deletePostHogPersons(['u1'], { apiKey: 'k', projectId: '1', fetcher } as any),
  ).rejects.toThrow('PostHog deletion failed with 500');
});

it('throws when configuration is missing', async () => {
  await expect(
    deletePostHogPersons(['u1'], {
      apiKey: '',
      projectId: '',
      fetcher: jest.fn() as unknown as typeof fetch,
    }),
  ).rejects.toThrow('PostHog deletion is not configured');
});

it('trims whitespace around the key, project id, and host', async () => {
  const fetcher = jest.fn().mockResolvedValue(
    response({ persons_found: 0, persons_queued_for_deletion: 0, deletion_errors: [] }),
  );

  await deletePostHogPersons(['u1'], {
    apiKey: ' phx_test ',
    projectId: ' 123 ',
    apiHost: ' https://us.posthog.com/ ',
    fetcher: fetcher as unknown as typeof fetch,
  });

  expect(fetcher.mock.calls[0][0]).toBe(
    'https://us.posthog.com/api/projects/123/persons/bulk_delete/',
  );
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer phx_test');
});

it('rejects a project API key instead of making a doomed request', async () => {
  const fetcher = jest.fn();

  await expect(
    deletePostHogPersons(['u1'], {
      apiKey: 'phc_project_key',
      projectId: '123',
      fetcher: fetcher as unknown as typeof fetch,
    }),
  ).rejects.toThrow('personal API key');

  expect(fetcher).not.toHaveBeenCalled();
});
