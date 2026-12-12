import { reconcileItems } from '../images';
import type { BatchItem } from '../types';

const item = (captureId: string, overrides: Partial<BatchItem> = {}): BatchItem => ({
  captureId,
  ownerId: 'user-1',
  localFileName: `session/${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'queued',
  requestId: `request-${captureId}`,
  ...overrides,
});

function fakeFiles(state: {
  final?: string[];
  session?: string[];
}) {
  const finals = new Set(state.final ?? []);
  const sessions = new Set(state.session ?? []);
  const moved: string[] = [];
  const deleted: string[] = [];

  return {
    finals,
    sessions,
    moved,
    deleted,
    files: {
      existsFinal: (captureId: string) => finals.has(captureId),
      existsSession: (captureId: string) => sessions.has(captureId),
      moveSessionToFinal: async (captureId: string) => {
        moved.push(captureId);
        sessions.delete(captureId);
        finals.add(captureId);
      },
      deleteSession: (captureId: string) => {
        deleted.push(`session/${captureId}`);
        sessions.delete(captureId);
      },
      deleteFinal: (captureId: string) => {
        deleted.push(captureId);
        finals.delete(captureId);
      },
      listSessionIds: () => Array.from(sessions),
      listFinalIds: () => Array.from(finals),
    },
  };
}

it('marks an item failed when both files are missing', async () => {
  const { files } = fakeFiles({});

  const result = await reconcileItems([item('c1')], files);

  expect(result[0].status).toBe('failed');
  expect(result[0].error).toMatchObject({ code: 'PHOTO_MISSING', retryable: false });
});

it('promotes a session file when the final file is missing', async () => {
  const { files, moved } = fakeFiles({ session: ['c1'] });

  const result = await reconcileItems([item('c1')], files);

  expect(moved).toEqual(['c1']);
  expect(result[0].localFileName).toBe('c1.jpg');
  expect(result[0].status).toBe('queued');
});

it('deletes unreferenced session and final files', async () => {
  const { files, deleted } = fakeFiles({
    session: ['orphan-session'],
    final: ['orphan-final'],
  });

  await reconcileItems([], files);

  expect(deleted.sort()).toEqual(['orphan-final', 'session/orphan-session']);
});
