import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';

import { PRIVACY_POLICY_URL } from '../config';

/**
 * Opens the privacy policy. The in-app browser is the preferred path; if the
 * platform blocks it (for example a web popup blocker), fall back to the
 * system browser so the link still works.
 */
export async function openPrivacyPolicy(url: string = PRIVACY_POLICY_URL): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch (error) {
    console.warn('[legal] failed to open the privacy policy in the in-app browser', error);
    try {
      await Linking.openURL(url);
    } catch (fallbackError) {
      console.warn('[legal] failed to open the privacy policy in the system browser', fallbackError);
      Alert.alert('Privacy Policy', 'Could not open the privacy policy. Please try again later.');
    }
  }
}
