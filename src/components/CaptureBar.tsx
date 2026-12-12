import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { SessionCapture } from '../services/receiptBatch/types';
import { useBatchPhotoUri } from '../services/receiptBatch/useBatchPhotoUri';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';

interface CaptureBarProps {
  visible: boolean;
  userId: string;
  captures: SessionCapture[];
  submitting?: boolean;
  onAddAnother: () => void;
  onRetakeCapture: (capture: SessionCapture) => void;
  onRemoveCapture: (capture: SessionCapture) => void;
  onScan: () => void;
  onClose: () => void;
}

function CaptureThumbnail({
  userId,
  capture,
  onPress,
}: {
  userId: string;
  capture: SessionCapture;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const uri = useBatchPhotoUri(userId, capture.fileName);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel="Receipt photo"
      style={styles.thumbnailButton}
    >
      {uri ? <Image source={{ uri }} style={styles.thumbnail} /> : null}
    </Pressable>
  );
}

export function CaptureBar({
  visible,
  userId,
  captures,
  submitting = false,
  onAddAnother,
  onRetakeCapture,
  onRemoveCapture,
  onScan,
  onClose,
}: CaptureBarProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [selected, setSelected] = useState<SessionCapture | null>(null);
  const full = captures.length >= 10;

  const handleClose = () => {
    if (captures.length === 0) {
      onClose();
      return;
    }
    Alert.alert(
      `Discard ${captures.length} ${captures.length === 1 ? 'photo' : 'photos'}?`,
      'Photos are discarded if you close the app before scanning.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onClose },
      ],
    );
  };

  return (
    <BottomSheet visible={visible} onClose={handleClose} maxHeight={0.7}>
      <View style={styles.header}>
        <Text style={[text.overline, styles.count]}>{captures.length} of 10</Text>
        <Pressable
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close capture bar"
          style={styles.iconButton}
        >
          <Icon name="close" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.thumbnails}
      >
        {captures.map((capture) => (
          <CaptureThumbnail
            key={capture.captureId}
            userId={userId}
            capture={capture}
            onPress={() => setSelected(capture)}
          />
        ))}
      </ScrollView>

      <Text style={[text.caption, styles.hint]}>
        Photos are discarded if you close the app before scanning.
      </Text>

      <Pressable
        onPress={onScan}
        disabled={submitting || captures.length === 0}
        accessibilityRole="button"
        accessibilityLabel={`Scan ${captures.length} receipts now`}
        style={[styles.primary, (submitting || captures.length === 0) && styles.disabled]}
      >
        <Text style={styles.primaryText}>
          {submitting ? 'Starting…' : `Scan now (${captures.length})`}
        </Text>
      </Pressable>

      <Pressable
        onPress={onAddAnother}
        disabled={full || submitting}
        accessibilityRole="button"
        accessibilityLabel="Add another photo"
        style={[styles.secondary, (full || submitting) && styles.disabled]}
      >
        <Icon name="camera-plus-outline" size={20} color={colors.foreground} />
        <Text style={styles.secondaryText}>{full ? '10 of 10' : '+ Add another'}</Text>
      </Pressable>

      {selected ? (
        <View style={styles.sheetActions}>
          <Pressable
            onPress={() => {
              const capture = selected;
              setSelected(null);
              onRetakeCapture(capture);
            }}
            accessibilityRole="button"
            accessibilityLabel="Retake photo"
            style={styles.action}
          >
            <Text style={styles.actionText}>Retake photo</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const capture = selected;
              setSelected(null);
              onRemoveCapture(capture);
            }}
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            style={styles.action}
          >
            <Text style={[styles.actionText, styles.danger]}>Remove photo</Text>
          </Pressable>
          <Pressable
            onPress={() => setSelected(null)}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            style={styles.action}
          >
            <Text style={styles.actionText}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  count: {
    color: colors.mutedForeground,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnails: {
    gap: 10,
    paddingVertical: 12,
  },
  thumbnailButton: {
    width: 76,
    height: 76,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.muted,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  hint: {
    color: colors.mutedForeground,
    marginBottom: 12,
  },
  primary: {
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.primaryForeground,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  secondary: {
    minHeight: 48,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  secondaryText: {
    color: colors.foreground,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  disabled: {
    opacity: 0.45,
  },
  sheetActions: {
    marginTop: 12,
    borderRadius: radii.md,
    backgroundColor: colors.secondary,
    overflow: 'hidden',
  },
  action: {
    minHeight: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  actionText: {
    color: colors.foreground,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  danger: {
    color: colors.expenseText,
  },
});
