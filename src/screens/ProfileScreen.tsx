import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AboutModal } from '../components/AboutModal';
import { AlertBanner } from '../components/AlertBanner';
import { CurrencyPickerModal } from '../components/CurrencyPickerModal';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import { Icon } from '../components/Icon';
import { RecurringModal } from '../components/RecurringModal';
import { SegmentedControl } from '../components/SegmentedControl';
import type { SegmentedControlOption } from '../components/SegmentedControl';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { PageLogo } from '../components/PageLogo';
import { getProfile, upsertProfile } from '../data/repositories/profileRepo';
import { deleteRecurring, insertRecurring, listRecurring, setRecurringActive } from '../data/repositories/recurringRepo';
import { formatEntitlementEnd, formatTrialEnd } from '../lib/entitlement';
import { hapticSelection, setHapticsEnabled } from '../lib/haptics';
import { openPrivacyPolicy } from '../lib/legalLinks';
import { posthog } from '../lib/posthog';
import { brand, fonts, radii, shadows, text } from '../theme';
import type { ThemeColors, ThemePreference } from '../theme';
import { RecurringItem, UserProfile } from '../types';
import { getErrorMessage } from '../utils/errorMessage';

const APPEARANCE_OPTIONS: SegmentedControlOption<ThemePreference>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function ProfileScreen() {
  const styles = useThemedStyles(makeStyles);
  const { session, signOut } = useAuth();
  const { setCurrency } = useCurrency();
  const { preference, setPreference, colors } = useTheme();
  const {
    isPro,
    isReady,
    isTrial,
    expirationDate,
    willRenew,
    managementURL,
    openPaywall,
    restorePurchases,
    simulate,
  } = useSubscription();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recurringVisible, setRecurringVisible] = useState(false);
  const [currencyVisible, setCurrencyVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);

  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    setLoading(true);

    Promise.all([getProfile(), listRecurring()])
      .then(([profileData, recurring]) => {
        if (cancelled) return;
        setProfile(profileData);
        setHapticsEnabled(profileData?.hapticsEnabled ?? true);
        setCurrency(profileData?.currency ?? 'USD ($)');
        setRecurringItems(recurring);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session]);

  const updateProfile = (patch: Partial<UserProfile>) => {
    if (!profile) return;
    if (patch.hapticsEnabled !== undefined) setHapticsEnabled(patch.hapticsEnabled);
    if (patch.currency !== undefined) setCurrency(patch.currency);
    const next = { ...profile, ...patch };
    setProfile(next);
    upsertProfile(next)
      .then(() => setError(null))
      .catch((e) => setError(getErrorMessage(e)));
  };

  const handleToggleRecurring = (id: string) => {
    const item = recurringItems.find((it) => it.id === id);
    if (!item) return;
    const next = !item.active;
    setRecurringItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, active: next } : it))
    );
    setRecurringActive(id, next)
      .then(() => posthog?.capture('recurring_item_updated', { is_active: next }))
      .catch((e) => setError(getErrorMessage(e)));
  };

  const handleAddRecurring = async (newItem: Omit<RecurringItem, 'id' | 'active'>) => {
    try {
      const created = await insertRecurring(newItem);
      setRecurringItems((prev) => [created, ...prev]);
      posthog?.capture('recurring_item_created', { recurring_type: created.type });
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    try {
      await deleteRecurring(id);
      setRecurringItems((prev) => prev.filter((it) => it.id !== id));
      posthog?.capture('recurring_item_deleted');
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  const handleManageSubscription = async () => {
    try {
      await Linking.openURL(managementURL);
    } catch (error) {
      console.warn('[RevenueCat] failed to open management URL', error);
      Alert.alert(
        'PrettyCash Pro',
        'Could not open Google Play. Manage your subscription in Play Store > Payments & subscriptions.',
      );
    }
  };

  const handleRestorePurchases = async () => {
    setRestoring(true);
    try {
      const restored = await restorePurchases();
      Alert.alert(
        'PrettyCash Pro',
        restored ? 'Purchases restored.' : 'No active subscription found.',
      );
    } catch (error) {
      console.warn('[RevenueCat] failed to restore purchases', error);
      Alert.alert(
        'PrettyCash Pro',
        'Could not restore purchases. Please try again later.',
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (error && !profile) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>No profile found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const activeCount = recurringItems.filter((it) => it.active).length;
  const trialEnd = isTrial ? formatTrialEnd(expirationDate) : null;
  const subscriptionEnd = isPro && !isTrial ? formatEntitlementEnd(expirationDate) : null;
  const proSubtitle = isTrial
    ? trialEnd
      ? `Trial active, ends ${trialEnd}`
      : 'Trial active'
    : subscriptionEnd
      ? willRenew
        ? `Renews ${subscriptionEnd}`
        : `Expires ${subscriptionEnd}`
      : 'Unlimited AI receipt scans';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {error ? <AlertBanner message={error} /> : null}

        <PageLogo page="profile" style={styles.pageLogo} />

        {/* Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{profile.initial}</Text>
          </View>
          <Text style={styles.userName} numberOfLines={1}>
            {profile.name}
          </Text>
          <Text style={styles.userEmail} numberOfLines={1} ellipsizeMode="middle">
            {profile.email}
          </Text>
          <Text style={styles.userSubtitle}>Member since {profile.memberSince}</Text>
        </View>

        {/* Subscription */}
        <Text style={[text.overline, styles.sectionHeading]}>Subscription</Text>
        {!isReady ? (
          <View style={styles.menuRow}>
            <View style={[styles.menuIconBox, { backgroundColor: colors.secondary }]}>
              <Icon name="crown-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle}>PrettyCash Pro</Text>
              <Text style={styles.menuSubtitle}>Checking subscription…</Text>
            </View>
          </View>
        ) : isPro ? (
          <View style={styles.menuRow}>
            <View style={[styles.menuIconBox, { backgroundColor: colors.secondary }]}>
              <Icon name="crown-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle}>PrettyCash Pro</Text>
              <Text style={styles.menuSubtitle}>{proSubtitle}</Text>
            </View>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
            onPress={openPaywall}
          >
            <View style={[styles.menuIconBox, { backgroundColor: colors.secondary }]}>
              <Icon name="crown-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle}>PrettyCash Pro</Text>
              <Text style={styles.menuSubtitle}>Unlock unlimited AI receipt scans</Text>
            </View>
            <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
          </Pressable>
        )}
        {isReady && isPro ? (
          <Pressable
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
            onPress={() => void handleManageSubscription()}
            accessibilityRole="button"
            accessibilityLabel="Manage subscription in Google Play"
          >
            <View style={[styles.menuIconBox, { backgroundColor: colors.muted }]}>
              <Icon name="open-in-new" size={20} color={colors.foreground} />
            </View>
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle}>Manage subscription</Text>
              <Text style={styles.menuSubtitle}>Cancel or change in Google Play</Text>
            </View>
          </Pressable>
        ) : null}
        {isReady && !isPro ? (
          <Pressable
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
            onPress={() => void handleRestorePurchases()}
            disabled={restoring}
            accessibilityRole="button"
            accessibilityState={{ disabled: restoring, busy: restoring }}
          >
            <View style={[styles.menuIconBox, { backgroundColor: colors.muted }]}>
              <Icon name="restore" size={20} color={colors.foreground} />
            </View>
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle}>Restore Purchases</Text>
              <Text style={styles.menuSubtitle}>
                {restoring
                  ? 'Checking your subscriptions…'
                  : 'Already subscribed on another device?'}
              </Text>
            </View>
            {restoring ? (
              <ActivityIndicator size="small" color={colors.mutedForeground} />
            ) : (
              <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
            )}
          </Pressable>
        ) : null}

        {__DEV__ ? (
          <View style={styles.devBox}>
            <Text style={styles.devTitle}>Developer subscription simulator</Text>
            <View style={styles.devRow}>
              {([
                ['trial', 'Fresh trial'],
                ['expired', 'Expired'],
                ['pro', 'Pro'],
                [null, 'Reset'],
              ] as const).map(([mode, label]) => (
                <Pressable
                  key={label}
                  style={styles.devButton}
                  onPress={() => simulate(mode)}
                >
                  <Text style={styles.devButtonText}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Recurring Section */}
        <Text style={[text.overline, styles.sectionHeading]}>Schedule</Text>
        <Pressable
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
          onPress={() => setRecurringVisible(true)}
        >
          <View style={[styles.menuIconBox, { backgroundColor: colors.secondary }]}>
            <Icon name="calendar-sync" size={20} color={colors.primary} />
          </View>
          <View style={styles.menuInfo}>
            <Text style={styles.menuTitle}>Recurring Transactions</Text>
            <Text style={styles.menuSubtitle}>{activeCount} active schedules</Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
        </Pressable>

        {/* Settings Section */}
        <Text style={[text.overline, styles.sectionHeading]}>Settings</Text>
        <View style={styles.settingsCard}>
          <Pressable style={styles.settingItem} onPress={() => setCurrencyVisible(true)}>
            <View style={styles.settingLeft}>
              <Icon name="currency-usd" size={20} color={colors.primary} />
              <Text style={styles.settingLabel}>Currency</Text>
            </View>
            <View style={styles.settingRight}>
              <Text style={styles.settingValue}>{profile.currency}</Text>
              <Icon name="chevron-right" size={18} color={colors.mutedForeground} />
            </View>
          </Pressable>

          <View style={[styles.settingItem, styles.borderTop]}>
            <View style={styles.settingLeft}>
              <Icon name="bell-outline" size={20} color={colors.primary} />
              <Text style={styles.settingLabel}>Payment Reminders</Text>
            </View>
            <Switch
              value={profile.notificationsEnabled}
              onValueChange={(val) => {
                hapticSelection();
                updateProfile({ notificationsEnabled: val });
              }}
              trackColor={{ false: colors.border, true: colors.secondary }}
              thumbColor={profile.notificationsEnabled ? colors.primary : brand.white}
            />
          </View>

          <View style={[styles.settingItem, styles.borderTop]}>
            <View style={styles.settingLeft}>
              <Icon name="vibrate" size={20} color={colors.primary} />
              <Text style={styles.settingLabel}>Haptic Feedback</Text>
            </View>
            <Switch
              value={profile.hapticsEnabled}
              onValueChange={(val) => {
                updateProfile({ hapticsEnabled: val });
                hapticSelection();
              }}
              trackColor={{ false: colors.border, true: colors.secondary }}
              thumbColor={profile.hapticsEnabled ? colors.primary : brand.white}
            />
          </View>

          <View style={[styles.settingItem, styles.borderTop]}>
            <View style={styles.settingLeft}>
              <Icon name="tag-multiple-outline" size={20} color={colors.primary} />
              <View style={styles.settingText}>
                <Text style={styles.settingLabel}>Auto-categorize receipts</Text>
                <Text style={styles.settingHint}>
                  AI will pick one of your expense categories. If undetermined, it will default to
                  Uncategorized.
                </Text>
              </View>
            </View>
            <Switch
              value={profile.autoCategorize}
              onValueChange={(val) => {
                hapticSelection();
                updateProfile({ autoCategorize: val });
              }}
              trackColor={{ false: colors.border, true: colors.secondary }}
              thumbColor={profile.autoCategorize ? colors.primary : brand.white}
            />
          </View>

          <View style={[styles.settingItem, styles.borderTop]}>
            <View style={styles.settingLeft}>
              <Icon name="theme-light-dark" size={20} color={colors.primary} />
              <Text style={styles.settingLabel}>Appearance</Text>
            </View>
            <View style={styles.appearanceControl}>
              <SegmentedControl
                selected={preference}
                onSelect={(next) => {
                  setPreference(next);
                  updateProfile({ themePreference: next });
                }}
                options={APPEARANCE_OPTIONS}
                style={styles.appearanceSegment}
                compact
              />
            </View>
          </View>
        </View>

        {/* About Section */}
        <Text style={[text.overline, styles.sectionHeading]}>General</Text>
        <Pressable
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
          onPress={() => setAboutVisible(true)}
        >
          <View style={[styles.menuIconBox, { backgroundColor: colors.muted }]}>
            <Icon name="information-outline" size={20} color={colors.foreground} />
          </View>
          <View style={styles.menuInfo}>
            <Text style={styles.menuTitle}>About PrettyCash</Text>
            <Text style={styles.menuSubtitle}>Version 1.0.0</Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
          onPress={() => {
            void openPrivacyPolicy();
          }}
          accessibilityRole="link"
          accessibilityLabel="Open Privacy Policy"
        >
          <View style={[styles.menuIconBox, { backgroundColor: colors.muted }]}>
            <Icon name="shield-lock-outline" size={20} color={colors.foreground} />
          </View>
          <View style={styles.menuInfo}>
            <Text style={styles.menuTitle}>Privacy Policy</Text>
            <Text style={styles.menuSubtitle}>How PrettyCash handles your data</Text>
          </View>
          <Icon name="open-in-new" size={20} color={colors.mutedForeground} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.menuRow, styles.deleteRow, pressed && styles.pressed]}
          onPress={() => setDeleteVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Delete account"
        >
          <View style={[styles.menuIconBox, { backgroundColor: colors.dangerSurface }]}>
            <Icon name="delete-outline" size={20} color={colors.expenseText} />
          </View>
          <View style={styles.menuInfo}>
            <Text style={[styles.menuTitle, styles.deleteTitle]}>Delete account</Text>
            <Text style={styles.menuSubtitle}>
              Permanently remove your data after a 30-day grace period.
            </Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.menuRow, styles.signOutRow, pressed && styles.pressed]}
          onPress={() => {
            void handleSignOut();
          }}
        >
          <View style={[styles.menuIconBox, { backgroundColor: colors.dangerSurface }]}>
            <Icon name="logout" size={20} color={colors.expenseText} />
          </View>
          <View style={styles.menuInfo}>
            <Text style={[styles.menuTitle, styles.signOutTitle]}>Sign out</Text>
            <Text style={styles.menuSubtitle}>Return to the sign-in screen</Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.mutedForeground} />
        </Pressable>
      </ScrollView>

      <RecurringModal
        visible={recurringVisible}
        items={recurringItems}
        onClose={() => setRecurringVisible(false)}
        onToggleActive={handleToggleRecurring}
        onAddItem={handleAddRecurring}
        onDeleteItem={handleDeleteRecurring}
      />

      <CurrencyPickerModal
        visible={currencyVisible}
        selected={profile.currency}
        onSelect={(cur) => updateProfile({ currency: cur })}
        onClose={() => setCurrencyVisible(false)}
      />

      <AboutModal visible={aboutVisible} onClose={() => setAboutVisible(false)} />

      <DeleteAccountModal visible={deleteVisible} onClose={() => setDeleteVisible(false)} />
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorText: {
    fontSize: 14,
    fontFamily: fonts.medium,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 120,
  },
  pageLogo: {
    marginBottom: 16,
  },
  heroCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    alignItems: 'center',
    marginBottom: 20,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.primaryForeground,
  },
  userName: {
    width: '100%',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.foreground,
    textAlign: 'center',
    marginBottom: 4,
  },
  userEmail: {
    width: '100%',
    fontSize: 13,
    fontFamily: fonts.medium,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  userSubtitle: {
    width: '100%',
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: 4,
  },
  sectionHeading: {
    color: colors.mutedForeground,
    marginTop: 10,
    marginBottom: 8,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
    marginBottom: 16,
    ...shadows.e1,
  },
  menuIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutRow: {
    marginTop: -4,
    borderColor: colors.dangerSurface,
  },
  signOutTitle: {
    color: colors.expenseText,
  },
  deleteRow: {
    borderColor: colors.dangerSurface,
  },
  deleteTitle: {
    color: colors.expenseText,
  },
  menuInfo: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.foreground,
  },
  menuSubtitle: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  settingsCard: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    marginBottom: 16,
    ...shadows.e1,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  settingLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  settingText: {
    flexShrink: 1,
  },
  settingLabel: {
    fontSize: 14,
    fontFamily: fonts.medium,
    color: colors.foreground,
  },
  settingHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  settingRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  settingValue: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semibold,
    color: colors.mutedForeground,
  },
  appearanceControl: {
    flexBasis: 176,
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 168,
    maxWidth: 176,
  },
  appearanceSegment: {
    marginTop: 0,
    marginBottom: 0,
    padding: 3,
  },
  pressed: {
    opacity: 0.85,
  },
  devBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.muted,
  },
  devTitle: {
    fontSize: 11,
    fontFamily: fonts.semibold,
    color: colors.mutedForeground,
    marginBottom: 8,
  },
  devRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  devButton: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  devButtonText: {
    fontSize: 11,
    fontFamily: fonts.medium,
    color: colors.foreground,
  },
});
