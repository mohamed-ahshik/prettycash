import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PLAY_STORE_SUBSCRIPTIONS_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useDeletion } from '../context/DeletionContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { getErrorMessage } from '../utils/errorMessage';
import { AlertBanner } from './AlertBanner';
import { Icon } from './Icon';

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  email: 'Email',
  google: 'Google',
  apple: 'Apple',
  facebook: 'Facebook',
};

function signInMethodLabels(
  email: string | undefined,
  identities: { provider: string }[] | undefined,
): string[] {
  if (identities && identities.length > 0) {
    const labels = identities.map(
      (identity) => PROVIDER_LABELS[identity.provider] ?? identity.provider,
    );
    return Array.from(new Set(labels));
  }
  return email ? [email] : [];
}

export function DeleteAccountModal({ visible, onClose }: DeleteAccountModalProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { session } = useAuth();
  const { requestDeletion } = useDeletion();

  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setConfirmation('');
      setError(null);
      setSubmitting(false);
    }
  }, [visible]);

  const confirmed = confirmation.trim().toUpperCase() === 'DELETE';
  const methods = signInMethodLabels(session?.user.email, session?.user.identities);

  const handleManageSubscription = () => {
    void Linking.openURL(PLAY_STORE_SUBSCRIPTIONS_URL);
  };

  const handleSubmit = async () => {
    if (!confirmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await requestDeletion();
      onClose();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text style={styles.title}>Delete your PrettyCash account?</Text>
          <Pressable
            style={styles.closeButton}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Icon name="close" size={20} color={colors.mutedForeground} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {error ? <AlertBanner message={error} /> : null}

          <Text style={styles.body}>
            Your account and data will be scheduled for deletion. You have 30 days to change your
            mind.
          </Text>
          <Text style={styles.body}>
            Recurring transactions continue to post during the grace period so cancelling leaves a
            complete ledger, but push reminders are paused.
          </Text>

          <Text style={styles.sectionTitle}>What will be deleted</Text>
          <Text style={styles.body}>
            Profile, transactions, categories, recurring schedules, receipt images, and push token.
          </Text>

          <Text style={styles.sectionTitle}>Sign-in methods</Text>
          <Text style={styles.body}>You will lose access through every method listed here.</Text>
          <View style={styles.methodList}>
            {methods.map((method) => (
              <View key={method} style={styles.methodChip}>
                <Text style={styles.methodText}>{method}</Text>
              </View>
            ))}
          </View>

          <View style={styles.warningBox}>
            <Icon name="alert-outline" size={18} color={colors.expenseText} />
            <View style={styles.warningContent}>
              <Text style={styles.warningText}>
                Deleting your account does not cancel a Google Play subscription. Cancel it in Play
                or you will keep being charged.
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
        </ScrollView>

        <View style={styles.footer}>
          <Text style={styles.fieldLabel}>Type DELETE to confirm</Text>
          <TextInput
            testID="confirmation-input"
            style={styles.input}
            accessibilityLabel="Type DELETE to confirm"
            placeholder="DELETE"
            placeholderTextColor={colors.mutedForeground}
            value={confirmation}
            onChangeText={setConfirmation}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!submitting}
          />
          <View style={styles.buttonRow}>
            <Pressable
              testID="cancel-deletion"
              style={[styles.button, styles.cancelButton]}
              onPress={onClose}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              accessibilityState={{ disabled: submitting }}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="schedule-deletion"
              style={[
                styles.button,
                styles.dangerButton,
                (!confirmed || submitting) && styles.buttonDisabled,
              ]}
              onPress={handleSubmit}
              disabled={!confirmed || submitting}
              accessibilityRole="button"
              accessibilityLabel="Schedule deletion"
              accessibilityState={{ disabled: !confirmed || submitting, busy: submitting }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.dangerButtonText}>Schedule deletion</Text>
              )}
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 8,
    },
    title: {
      flex: 1,
      ...text.heading,
      color: colors.foreground,
    },
    closeButton: {
      padding: 6,
      borderRadius: 16,
      backgroundColor: colors.muted,
      marginLeft: 12,
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 24,
    },
    body: {
      ...text.body,
      color: colors.foreground,
      marginBottom: 12,
    },
    sectionTitle: {
      ...text.subhead,
      color: colors.foreground,
      marginTop: 12,
      marginBottom: 6,
    },
    methodList: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 4,
      marginBottom: 16,
    },
    methodChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    methodText: {
      ...text.caption,
      color: colors.foreground,
    },
    warningBox: {
      flexDirection: 'row',
      gap: 8,
      backgroundColor: colors.dangerSurface,
      borderRadius: radii.sm,
      padding: 12,
      marginBottom: 12,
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
      marginTop: 4,
    },
    footer: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    fieldLabel: {
      ...text.label,
      color: colors.foreground,
      marginBottom: 6,
    },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.sm,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.foreground,
      fontFamily: fonts.regular,
      marginBottom: 12,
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
    cancelButton: {
      backgroundColor: colors.muted,
    },
    cancelButtonText: {
      ...text.bodyLg,
      color: colors.foreground,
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
  });
