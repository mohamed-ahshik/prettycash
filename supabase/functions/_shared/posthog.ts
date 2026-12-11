export interface PostHogDeleteOptions {
  apiKey?: string;
  projectId?: string;
  apiHost?: string;
  fetcher?: typeof fetch;
}

const CHUNK_SIZE = 1000;
const DEFAULT_API_HOST = 'https://us.posthog.com';

function env(name: string): string | undefined {
  if (typeof Deno !== 'undefined') {
    return Deno.env.get(name);
  }
  return undefined;
}

export async function deletePostHogPersons(
  distinctIds: string[],
  options: PostHogDeleteOptions = {},
): Promise<{ batches: number; queued: number }> {
  const apiKey = (options.apiKey ?? env('POSTHOG_PERSONAL_API_KEY') ?? '').trim();
  const projectId = (options.projectId ?? env('POSTHOG_PROJECT_ID') ?? '').trim();
  const apiHost = (options.apiHost ?? env('POSTHOG_API_HOST') ?? DEFAULT_API_HOST)
    .trim()
    .replace(/\/+$/, '');
  const fetcher = options.fetcher ?? fetch;

  if (!apiKey || !projectId) {
    throw new Error('PostHog deletion is not configured');
  }

  if (apiKey.startsWith('phc_')) {
    throw new Error(
      'POSTHOG_PERSONAL_API_KEY is a project API key (phc_); use a personal API key (phx_)',
    );
  }

  const chunks: string[][] = [];
  for (let i = 0; i < distinctIds.length; i += CHUNK_SIZE) {
    chunks.push(distinctIds.slice(i, i + CHUNK_SIZE));
  }

  let queued = 0;
  for (const chunk of chunks) {
    const res = await fetcher(`${apiHost}/api/projects/${projectId}/persons/bulk_delete/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        distinct_ids: chunk,
        delete_events: true,
        delete_recordings: true,
      }),
    });

    if (!res.ok) {
      throw new Error(`PostHog deletion failed with ${res.status}`);
    }

    const body = await res.json();
    if (Array.isArray(body.deletion_errors) && body.deletion_errors.length > 0) {
      throw new Error('PostHog deletion returned errors');
    }

    queued += body.persons_queued_for_deletion ?? 0;
  }

  return { batches: chunks.length, queued };
}
