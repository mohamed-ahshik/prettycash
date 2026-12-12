jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  Platform: { OS: 'web' },
}));

import { Alert, Platform } from 'react-native';
import { confirmAction, notify } from '../confirm';

const mockAlert = Alert.alert as jest.Mock;

beforeEach(() => {
  (Platform as unknown as { OS: string }).OS = 'web';
  mockAlert.mockReset();
  (window as unknown as { confirm: jest.Mock }).confirm = jest.fn();
  (window as unknown as { alert: jest.Mock }).alert = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('uses window.confirm on web and runs the action when accepted', () => {
  (window.confirm as jest.Mock).mockReturnValue(true);
  const onConfirm = jest.fn();

  confirmAction({
    title: 'Discard all receipts?',
    message: 'Every local draft will be deleted.',
    confirmLabel: 'Discard all',
    onConfirm,
  });

  expect(window.confirm).toHaveBeenCalledWith(
    'Discard all receipts?\n\nEvery local draft will be deleted.',
  );
  expect(onConfirm).toHaveBeenCalled();
});

it('does not run the action when web confirmation is rejected', () => {
  (window.confirm as jest.Mock).mockReturnValue(false);
  const onConfirm = jest.fn();

  confirmAction({ title: 'Remove?', message: 'Gone.', onConfirm });

  expect(onConfirm).not.toHaveBeenCalled();
});

it('uses the native Alert on mobile', () => {
  (Platform as unknown as { OS: string }).OS = 'ios';
  const onConfirm = jest.fn();

  confirmAction({
    title: 'Remove?',
    message: 'Gone.',
    confirmLabel: 'Remove',
    onConfirm,
  });

  expect(mockAlert).toHaveBeenCalledWith(
    'Remove?',
    'Gone.',
    expect.arrayContaining([
      expect.objectContaining({ text: 'Cancel', style: 'cancel' }),
      expect.objectContaining({ text: 'Remove', onPress: onConfirm }),
    ]),
  );
});

it('uses window.alert for web notices', () => {
  notify('Could not confirm', 'Try again.');

  expect(window.alert).toHaveBeenCalledWith('Could not confirm\n\nTry again.');
});

it('uses Alert.alert for native notices', () => {
  (Platform as unknown as { OS: string }).OS = 'ios';

  notify('Could not confirm', 'Try again.');

  expect(mockAlert).toHaveBeenCalledWith('Could not confirm', 'Try again.');
});
