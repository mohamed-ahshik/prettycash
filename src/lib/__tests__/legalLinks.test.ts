import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';

import { PRIVACY_POLICY_URL } from '../../config';
import { openPrivacyPolicy } from '../legalLinks';

describe('openPrivacyPolicy', () => {
  let openBrowser: jest.SpyInstance;
  let openURL: jest.SpyInstance;
  let alert: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    openBrowser = jest.spyOn(WebBrowser, 'openBrowserAsync');
    openURL = jest.spyOn(Linking, 'openURL');
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens the privacy policy in the in-app browser', async () => {
    openBrowser.mockResolvedValueOnce({ type: 'opened' });

    await openPrivacyPolicy();

    expect(openBrowser).toHaveBeenCalledWith(PRIVACY_POLICY_URL);
    expect(openURL).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('falls back to the system browser when the in-app browser fails', async () => {
    openBrowser.mockRejectedValueOnce(new Error('blocked'));
    openURL.mockResolvedValueOnce(true);

    await openPrivacyPolicy('https://example.com/privacy');

    expect(openURL).toHaveBeenCalledWith('https://example.com/privacy');
    expect(alert).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  it('alerts the user when both browsers fail', async () => {
    openBrowser.mockRejectedValueOnce(new Error('blocked'));
    openURL.mockRejectedValueOnce(new Error('no browser'));

    await openPrivacyPolicy();

    expect(alert).toHaveBeenCalledWith(
      'Privacy Policy',
      expect.stringContaining('Could not open the privacy policy'),
    );
  });
});
