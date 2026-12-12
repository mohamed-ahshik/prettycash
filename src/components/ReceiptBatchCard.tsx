import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { isItemValid } from '../services/receiptBatch/draft';
import type { BatchItem } from '../services/receiptBatch/types';
import { fonts, radii, shadows, text } from '../theme';
import type { ThemeColors } from '../theme';
import { ReceiptBatchRow } from './ReceiptBatchRow';

interface ReceiptBatchCardProps {
  items: BatchItem[];
  onConfirm: (captureId: string) => void;
  onConfirmAll: () => void;
  onEdit: (captureId: string) => void;
  onRetry: (captureId: string) => void;
  onViewAll: () => void;
}

function rank(item: BatchItem): number {
  if (item.status === 'ready') return 0;
  if (item.status === 'failed') return 1;
  return 2;
}

function isReading(item: BatchItem): boolean {
  return item.status === 'queued' || item.status === 'sending' || item.status === 'reading';
}

export function ReceiptBatchCard({
  items,
  onConfirm,
  onConfirmAll,
  onEdit,
  onRetry,
  onViewAll,
}: ReceiptBatchCardProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();

  if (items.length === 0) return null;

  const sorted = [...items].sort(
    (a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt,
  );
  const visible = sorted.slice(0, 3);
  const readyValid = items.filter(isItemValid).length;
  const reading = items.filter(isReading).length;
  const failed = items.filter((item) => item.status === 'failed').length;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={[text.overline, styles.title]}>Ready to confirm</Text>
          <View style={styles.chip}>
            <Text style={styles.chipText}>{readyValid}</Text>
          </View>
        </View>
        {readyValid > 0 ? (
          <Pressable
            onPress={onConfirmAll}
            accessibilityRole="button"
            accessibilityLabel={`Confirm all ${readyValid} ready receipts`}
            style={styles.confirmAll}
          >
            <Text style={styles.confirmAllText}>Confirm all ({readyValid})</Text>
          </Pressable>
        ) : null}
      </View>

      <View>
        {visible.map((item) => (
          <ReceiptBatchRow
            key={item.captureId}
            item={item}
            ownerId={item.ownerId}
            onConfirm={() => onConfirm(item.captureId)}
            onRetry={() => onRetry(item.captureId)}
            onEdit={() => onEdit(item.captureId)}
          />
        ))}
      </View>

      {items.length > 3 || reading > 0 || failed > 0 ? (
        <Pressable
          onPress={onViewAll}
          accessibilityRole="button"
          accessibilityLabel={`View all ${items.length} receipts`}
          style={styles.footer}
        >
          <Text style={styles.footerText}>
            View all ({items.length})
            {reading > 0 ? ` · ${reading} reading` : ''}
            {failed > 0 ? ` · ${failed} failed` : ''}
          </Text>
          <Text style={[styles.footerText, { color: colors.primary }]}>Review</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    marginTop: 16,
    padding: 20,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.e1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.mutedForeground,
  },
  chip: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    color: colors.secondaryForeground,
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  confirmAll: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmAllText: {
    color: colors.primaryForeground,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  footer: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 4,
  },
  footerText: {
    color: colors.mutedForeground,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});
