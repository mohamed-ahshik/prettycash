import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertBanner } from '../components/AlertBanner';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { PLAY_STORE_SUBSCRIPTIONS_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useDeletion } from '../context/DeletionContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { formatPurgeDate, isPurgeOverdue } from '../lib/deletion';
import { radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { getErrorMessage } from '../utils/errorMessage';

export function DeletionPendingScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { request, cancelDeletion, deleteAccountNow } = useDeletion();
  const { signOut } = useAuth();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!request) return null;

  const overdue = isPurgeOverdue(request.purgeAfter);

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await cancelDeletion();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNow = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccountNow();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete immediately?', 'This cannot be undone. Deleting your account does not cancel a Google Play subscription.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete now', style: 'destructive', onPress: () => void handleDeleteNow() },
    ]);
  };

  const handleSignOut = async () => {
    setError(null);
    try {
      await signOut();
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  const handleManageSubscription = () => {
    void Linking.openURL(PLAY_STORE_SUBSCRIPTIONS_URL);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <BrandMark size={64} style={styles.brandMark} />
        <Text style={styles.title}>Account scheduled for deletion</Text>
        <Text style={styles.body}>
          {`Your account and data will be permanently deleted on ${formatPurgeDate(request.purgeAfter)}.`}
        </Text>
        {overdue ? (
          <Text style={styles.progressText}>Deletion is in progress</Text>
        ) : (
          <Text style={styles.body}>You can cancel any time before then.</Text>
        )}

        <View style={styles.warningBox}>
          <Icon name="alert-outline" size={18} color={colors.expenseText} />
          <View style={styles.warningContent}>
            <Text style={styles.warningText}>
              Deleting your account does not cancel a Google Play subscription. Cancel it in Play or
              you will keep being charged.
            </Text>
            <Pressable
              testID="manage-subscription"
              onPress={handleManageSubscription}
              accessibilityRole="link"
              accessibilityLabel="Manage subscription"
            >
              <Text style={styles.linkText}>Manage subscription</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.retentionText}>
          Purchase records and encrypted backups may be retained for accounting, tax, or disaster
          recovery, as described in the Privacy Policy.
        </Text>

        {error ? <AlertBanner message={error} /> : null}
      </ScrollView>

      <View style={styles.footer}>
        {!overdue ? (
          <View style={styles.buttonRow}>
            <Pressable
              testID="cancel-deletion"
              style={[styles.button, styles.primaryButton, busy && styles.buttonDisabled]}
              onPress={() => void handleCancel()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Cancel deletion"
              accessibilityState={{ disabled: busy, busy }}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.primaryButtonText}>Cancel deletion</Text>
              )}
            </Pressable>
            <Pressable
              testID="delete-now"
              style={[styles.button, styles.dangerButton, busy && styles.buttonDisabled]}
              onPress={confirmDelete}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Delete now"
              accessibilityState={{ disabled: busy }}
            >
              <Text style={styles.dangerButtonText}>Delete now</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          testID="sign-out"
          style={styles.signOutButton}
          onPress={() => void handleSignOut()}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 40,
      paddingBottom: 24,
      alignItems: 'center',
    },
    brandMark: {
      marginBottom: 16,
    },
    title: {
      ...text.title,
      color: colors.foreground,
      textAlign: 'center',
      marginBottom: 12,
    },
    body: {
      ...text.body,
      color: colors.foreground,
      textAlign: 'center',
      marginBottom: 12,
    },
    progressText: {
      ...text.subhead,
      color: colors.expenseText,
      textAlign: 'center',
      marginBottom: 12,
    },
    warningBox: {
      flexDirection: 'row',
      gap: 8,
      backgroundColor: colors.dangerSurface,
      borderRadius: radii.sm,
      padding: 12,
      marginTop: 12,
      marginBottom: 12,
      alignSelf: 'stretch',
    },
    warningContent: {
      flex: 1,
    },
    warningText: {
      ...text.body,
      color: colors.foreground,
    },
    linkText: {
      ...text.label,
      color: colors.expenseText,
      marginTop: 6,
    },
    retentionText: {
      ...text.caption,
      color: colors.mutedForeground,
      textAlign: 'center',
      marginTop: 4,
    },
    footer: {
      paddingHorizontal: 24,
      paddingTop: 8,
      paddingBottom: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
    },
    button: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
    },
    primaryButton: {
      backgroundColor: colors.primary,
    },
    primaryButtonText: {
      ...text.bodyLg,
      color: colors.primaryForeground,
    },
    dangerButton: {
      backgroundColor: colors.expenseText,
    },
    dangerButtonText: {
      ...text.bodyLg,
      color: colors.primaryForeground,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    signOutButton: {
      marginTop: 12,
      alignSelf: 'center',
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    signOutText: {
      ...text.label,
      color: colors.mutedForeground,
    },
  });
