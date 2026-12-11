import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { isItemValid } from '../services/receiptBatch/draft';
import type { BatchItem } from '../services/receiptBatch/types';
import { fonts, radii, shadows, text } from '../theme';
import type { ThemeColors } from '../theme';
import { Icon } from './Icon';

interface ReceiptBatchBannerProps {
  items: BatchItem[];
  onPress: () => void;
}

function isReading(item: BatchItem): boolean {
  return item.status === 'queued' || item.status === 'sending' || item.status === 'reading';
}

export function ReceiptBatchBanner({ items, onPress }: ReceiptBatchBannerProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (items.length === 0) return null;

  const ready = items.filter(isItemValid).length;
  const reading = items.filter(isReading).length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const settled = ready + failed;
  const total = items.length;

  if (ready > 0) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${ready} receipts ready to review`}
        style={styles.banner}
      >
        <View style={styles.copy}>
          <Text style={[text.label, styles.title]}>
            {ready} {ready === 1 ? 'receipt' : 'receipts'} ready to review
          </Text>
          <Text style={[text.caption, styles.subtitle]}>Action needed</Text>
        </View>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Review</Text>
          <Icon name="chevron-right" size={16} color={colors.primaryForeground} />
        </View>
      </Pressable>
    );
  }

  if (reading > 0) {
    const progress = total === 0 ? 0 : settled / total;
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Reading ${reading} receipts. ${settled} of ${total} done.`}
        style={styles.banner}
      >
        <View style={styles.copy}>
          <Text style={[text.label, styles.title]}>Reading {reading} receipts</Text>
          <Text style={[text.caption, styles.subtitle]}>
            {settled} of {total} done
          </Text>
          <View
            style={styles.track}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: total, now: settled }}
          >
            <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
        </View>
        <Icon name="chevron-right" size={18} color={colors.mutedForeground} />
      </Pressable>
    );
  }

  if (failed > 0) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${failed} receipts need attention`}
        style={styles.banner}
      >
        <View style={styles.copy}>
          <Text style={[text.label, styles.title]}>
            {failed} {failed === 1 ? 'receipt needs' : 'receipts need'} attention
          </Text>
          <Text style={[text.caption, styles.subtitle]}>Retry or edit</Text>
        </View>
        <Icon name="chevron-right" size={18} color={colors.mutedForeground} />
      </Pressable>
    );
  }

  return null;
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  banner: {
    minHeight: 54,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...shadows.e1,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    color: colors.foreground,
  },
  subtitle: {
    color: colors.mutedForeground,
  },
  pill: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  pillText: {
    color: colors.primaryForeground,
    fontSize: 12,
    fontFamily: fonts.semibold,
  },
  track: {
    marginTop: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.muted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});
