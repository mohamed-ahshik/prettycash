import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useReceiptBatch } from '../context/ReceiptBatchContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { notify } from '../lib/confirm';
import { useReceiptPicker } from '../hooks/useReceiptPicker';
import {
  discardSessionCaptures,
  pickCameraCapture,
  pickGalleryCaptures,
  removeSessionCapture,
} from '../services/receiptBatch/picker';
import type { SessionCapture } from '../services/receiptBatch/types';
import { fonts, radii, shadows } from '../theme';
import type { ThemeColors } from '../theme';
import { motion } from '../theme/motion';
import { formatTrialEnd } from '../lib/entitlement';
import { hapticSelection } from '../lib/haptics';
import type { PickedReceiptImage } from '../services/receiptPicker';
import { AddActionSheet } from './AddActionSheet';
import { AddTransactionSheet } from './AddTransactionSheet';
import { CaptureBar } from './CaptureBar';
import { Icon } from './Icon';
import { PickerErrorSheet } from './PickerErrorSheet';
import { ReceiptBatchBanner } from './ReceiptBatchBanner';
import { ReceiptBatchScreen } from './ReceiptBatchScreen';
import { SplitAddButton } from './SplitAddButton';

type TabName = 'Home' | 'Insights' | 'Categories' | 'Profile';

const TAB_ICONS: Record<TabName, { active: string; inactive: string }> = {
  Home: { active: 'home', inactive: 'home-outline' },
  Insights: { active: 'chart-pie', inactive: 'chart-donut' },
  Categories: { active: 'shape', inactive: 'shape-outline' },
  Profile: { active: 'account', inactive: 'account-outline' },
};

interface TabItemProps {
  label: string;
  icon: string;
  color: string;
  isFocused: boolean;
  compact?: boolean;
  indicatorCount?: number;
  onPress: () => void;
}

function TabItem({ label, icon, color, isFocused, compact = false, indicatorCount = 0, onPress }: TabItemProps) {
  const styles = useThemedStyles(makeStyles);
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(0.92, motion.spring.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, motion.spring.press);
      }}
    >
      <Animated.View style={[styles.item, compact && styles.itemCompact, animatedStyle]}>
        <Icon name={icon} size={22} color={color} />
        {indicatorCount > 0 ? (
          <View
            style={styles.indicator}
            accessible
            accessibilityLabel={`${indicatorCount} receipts waiting`}
          >
            <Text style={styles.indicatorText}>{indicatorCount > 9 ? '9+' : indicatorCount}</Text>
          </View>
        ) : null}
        <Text
          style={[
            styles.label,
            compact && styles.labelCompact,
            isFocused && (compact ? styles.labelCompactActive : styles.labelActive),
            { color },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </Text>
        {isFocused ? <View style={styles.dot} /> : null}
      </Animated.View>
    </Pressable>
  );
}

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 340;
  const activeRoute = state.routes[state.index];
  const split = useReceiptPicker();
  const { user } = useAuth();
  const batch = useReceiptBatch();
  const { canScan, isReady, isTrial, expirationDate, openPaywall } = useSubscription();
  const [sheetVisible, setSheetVisible] = useState(false);
  const [addMenuVisible, setAddMenuVisible] = useState(false);
  const [initialImage, setInitialImage] = useState<PickedReceiptImage | null>(null);
  const [startManual, setStartManual] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  const [sessionCaptures, setSessionCaptures] = useState<SessionCapture[]>([]);
  const [captureBarVisible, setCaptureBarVisible] = useState(false);
  const [submittingCaptures, setSubmittingCaptures] = useState(false);
  const legacyWeb = Platform.OS === 'web' && !batch.available;

  const ensureEntry = (): boolean => {
    if (!isReady) {
      notify('PrettyCash Pro', 'Checking your subscription. Please try again in a moment.');
      return false;
    }
    if (!canScan) {
      openPaywall();
      return false;
    }
    return true;
  };

  const captureMore = async () => {
    if (!user || sessionCaptures.length >= 10) return;
    if (!ensureEntry()) return;
    try {
      const capture = await pickCameraCapture(user.id);
      if (!capture) return;
      setSessionCaptures((prev) => [...prev, capture]);
      setCaptureBarVisible(true);
    } catch {
      notify('Could not open the camera', 'Try again, or choose a photo from the gallery.');
    }
  };

  const scan = async () => {
    if (!ensureEntry()) return;
    if (legacyWeb) {
      split.clearError();
      const image = await split.pickFromCamera();
      if (!image) return;
      setInitialImage(image);
      setStartManual(false);
      setSheetVisible(true);
      return;
    }
    await captureMore();
  };

  const gallery = async () => {
    if (!ensureEntry()) return;
    if (legacyWeb) {
      split.clearError();
      const image = await split.pickFromGallery();
      if (!image) return;
      setInitialImage(image);
      setStartManual(false);
      setSheetVisible(true);
      return;
    }
    if (!user) return;
    let captures: SessionCapture[] = [];
    try {
      captures = await pickGalleryCaptures(user.id, 10 - sessionCaptures.length);
    } catch {
      notify('Could not open the gallery', 'Try again.');
      return;
    }
    if (captures.length === 0) return;
    const next = [...sessionCaptures, ...captures];
    setSubmittingCaptures(true);
    try {
      await batch.submitCaptures(next);
      setSessionCaptures([]);
      setCaptureBarVisible(false);
    } catch (error) {
      notify('Could not start scanning', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSubmittingCaptures(false);
    }
  };

  const retakeCapture = async (capture: SessionCapture) => {
    if (!user) return;
    await removeSessionCapture(user.id, capture.captureId);
    setSessionCaptures((prev) => prev.filter((entry) => entry.captureId !== capture.captureId));
    const next = await pickCameraCapture(user.id);
    if (next) setSessionCaptures((prev) => [...prev, next]);
  };

  const removeCapture = async (capture: SessionCapture) => {
    if (!user) return;
    await removeSessionCapture(user.id, capture.captureId);
    setSessionCaptures((prev) => prev.filter((entry) => entry.captureId !== capture.captureId));
  };

  const discardCaptures = async () => {
    if (user) await discardSessionCaptures(user.id);
    setSessionCaptures([]);
    setCaptureBarVisible(false);
  };

  const scanNow = async () => {
    if (sessionCaptures.length === 0) return;
    setSubmittingCaptures(true);
    try {
      await batch.submitCaptures(sessionCaptures);
      setSessionCaptures([]);
      setCaptureBarVisible(false);
    } catch (error) {
      notify('Could not start scanning', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSubmittingCaptures(false);
    }
  };

  const manual = () => {
    split.clearError();
    setInitialImage(null);
    setStartManual(true);
    setSheetVisible(true);
  };

  const closeSheet = () => {
    setSheetVisible(false);
    setInitialImage(null);
    setStartManual(false);
  };

  const retake = () => {
    closeSheet();
    setSheetKey((key) => key + 1);
    void scan();
  };

  const chooseAnother = () => {
    closeSheet();
    setSheetKey((key) => key + 1);
    void gallery();
  };

  const renderTab = (name: TabName) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return null;
    const { options } = descriptors[route.key];
    const isFocused = activeRoute.key === route.key;
    const label = options.title ?? name;
    const icons = TAB_ICONS[name];
    const color = isFocused ? colors.primary : colors.mutedForeground;

    return (
      <TabItem
        key={route.key}
        label={label}
        icon={isFocused ? icons.active : icons.inactive}
        color={color}
        isFocused={isFocused}
        compact={compact}
        indicatorCount={name === 'Home' ? batch.activeCount : 0}
        onPress={() => {
          hapticSelection();
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(name);
          }
        }}
      />
    );
  };

  const trialEnd = isTrial ? formatTrialEnd(expirationDate) : null;

  return (
    <View style={[styles.wrapper, compact && styles.wrapperCompact, { bottom: insets.bottom + 20 }]}>
      {activeRoute.name === 'Home' && batch.activeCount > 0 ? (
        <View style={styles.banner} pointerEvents="box-none">
          <ReceiptBatchBanner items={batch.items} onPress={() => batch.openReview()} />
        </View>
      ) : null}
      {trialEnd ? (
        <View style={styles.trialBadge}>
          <Text style={styles.trialBadgeText}>Trial ends {trialEnd}</Text>
        </View>
      ) : null}
      {renderTab('Home')}
      {renderTab('Insights')}
      <SplitAddButton
        onScan={() => {
          if (Platform.OS === 'web') setAddMenuVisible(true);
          else void scan();
        }}
        onGallery={
          Platform.OS === 'web'
            ? undefined
            : () => {
                void gallery();
              }
        }
        onManual={manual}
      />
      <AddActionSheet
        visible={addMenuVisible}
        onClose={() => setAddMenuVisible(false)}
        onTakePhoto={() => {
          setAddMenuVisible(false);
          void scan();
        }}
        onChoosePhotos={() => {
          setAddMenuVisible(false);
          void gallery();
        }}
        onManual={() => {
          setAddMenuVisible(false);
          manual();
        }}
      />
      {renderTab('Categories')}
      {renderTab('Profile')}
      <AddTransactionSheet
        key={sheetKey}
        visible={sheetVisible}
        initialImage={initialImage}
        startManual={startManual}
        onClose={closeSheet}
        onRetake={retake}
        onChoosePhoto={chooseAnother}
      />
      <PickerErrorSheet
        error={split.error}
        onGallery={() => {
          void gallery();
        }}
        onClose={split.clearError}
      />
      <CaptureBar
        visible={captureBarVisible}
        userId={user?.id ?? ''}
        captures={sessionCaptures}
        submitting={submittingCaptures}
        onAddAnother={() => {
          void captureMore();
        }}
        onRetakeCapture={(capture) => {
          void retakeCapture(capture);
        }}
        onRemoveCapture={(capture) => {
          void removeCapture(capture);
        }}
        onScan={() => {
          void scanNow();
        }}
        onClose={() => {
          void discardCaptures();
        }}
      />
      <ReceiptBatchScreen
        visible={batch.reviewVisible}
        onClose={batch.closeReview}
      />
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  trialBadge: {
    position: 'absolute',
    top: -26,
    alignSelf: 'center',
    backgroundColor: colors.foreground,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  trialBadgeText: {
    color: colors.background,
    fontSize: 10,
    fontFamily: fonts.semibold,
  },
  wrapper: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.e2,
  },
  item: {
    width: 50,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  itemCompact: {
    width: 46,
  },
  label: {
    fontSize: 8.5,
    fontFamily: fonts.medium,
  },
  labelActive: {
    fontFamily: fonts.bold,
  },
  labelCompact: {
    fontSize: 8,
    fontFamily: fonts.medium,
  },
  labelCompactActive: {
    fontFamily: fonts.bold,
  },
  wrapperCompact: {
    left: 12,
    right: 12,
    paddingHorizontal: 4,
  },
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 78,
  },
  indicator: {
    position: 'absolute',
    top: 1,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.expenseText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicatorText: {
    color: colors.background,
    fontFamily: fonts.bold,
    fontSize: 9,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});
