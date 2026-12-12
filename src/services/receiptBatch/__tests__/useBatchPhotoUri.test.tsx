import React from 'react';
import { Platform, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockPreviewUri = jest.fn();
const mockResolveFile = jest.fn();

jest.mock('../webPhotoStore', () => ({
  webPhotoStore: { previewUri: (...args: unknown[]) => mockPreviewUri(...args) },
}));

jest.mock('../images', () => ({
  resolveFile: (...args: unknown[]) => mockResolveFile(...args),
}));

import { useBatchPhotoUri } from '../useBatchPhotoUri';

function Probe({ fileName }: { fileName: string }) {
  const uri = useBatchPhotoUri('user-1', fileName);
  return <Text>{uri ?? 'null'}</Text>;
}

async function render(fileName: string) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Probe fileName={fileName} />);
  });
  return renderer;
}

const text = (renderer: TestRenderer.ReactTestRenderer) =>
  String(renderer.root.findByType(Text).props.children);

beforeEach(() => {
  mockPreviewUri.mockReset();
  mockResolveFile.mockReset();
  jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  (Platform as unknown as { OS: string }).OS = 'ios';
});

it('loads an object URL from IndexedDB on web and revokes it on unmount', async () => {
  (Platform as unknown as { OS: string }).OS = 'web';
  mockPreviewUri.mockResolvedValue('blob:receipt-1');

  const renderer = await render('session/c1.jpg');

  expect(text(renderer)).toBe('blob:receipt-1');
  expect(mockPreviewUri).toHaveBeenCalledWith('user-1', 'session/c1.jpg');

  act(() => renderer.unmount());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:receipt-1');
});

it('uses the native file URI outside web', async () => {
  (Platform as unknown as { OS: string }).OS = 'ios';
  mockResolveFile.mockReturnValue({ uri: 'file:///receipt.jpg' });

  const renderer = await render('c1.jpg');

  expect(text(renderer)).toBe('file:///receipt.jpg');
  expect(mockPreviewUri).not.toHaveBeenCalled();
});

it('returns null when the web blob is missing', async () => {
  (Platform as unknown as { OS: string }).OS = 'web';
  mockPreviewUri.mockResolvedValue(null);

  const renderer = await render('missing.jpg');

  expect(text(renderer)).toBe('null');
});
