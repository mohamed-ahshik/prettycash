import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useCategories } from '../context/CategoriesContext';
import { useCurrency } from '../context/CurrencyContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useBalanceVisibility } from '../hooks/useBalanceVisibility';
import { EXPENSE_MASK } from '../lib/balanceVisibility';
import { isItemValid } from '../services/receiptBatch/draft';
import type { BatchItem } from '../services/receiptBatch/types';
import { fonts, radii, shadows, text } from '../theme';
import type { ThemeColors } from '../theme';
import { formatSignedAmount } from '../utils/format';
import { CategoryAvatar } from './CategoryAvatar';
import { Icon } from './Icon';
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

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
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
  const { expenseCategories } = useCategories();
  const { symbol, decimals } = useCurrency();
  const { hidden } = useBalanceVisibility();
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const readyItems = items.filter((item) => item.status === 'ready');
  if (readyItems.length === 0) return null;

  const validReady = readyItems.filter(isItemValid);
  const readyCount = validReady.length;
  const needsDetails = readyItems.length - readyCount;
  const reading = items.filter(isReading).length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const total = validReady.reduce((sum, item) => sum + (item.draft?.amount ?? 0), 0);

  const sorted = [...items].sort(
    (a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt,
  );
  const visible = sorted.slice(0, 3);

  const statusParts = [
    needsDetails > 0 ? `${needsDetails} ${plural(needsDetails, 'needs', 'need')} details` : null,
    reading > 0 ? `${reading} reading` : null,
    failed > 0 ? `${failed} failed` : null,
  ].filter(Boolean);
  const statusText = statusParts.length > 0 ? statusParts.join(' · ') : 'Tap to review';

  const title =
    readyCount > 0
      ? `${readyCount} ${plural(readyCount, 'receipt', 'receipts')} ready`
      : `${needsDetails} ${plural(needsDetails, 'receipt', 'receipts')} ${
          needsDetails === 1 ? 'needs' : 'need'
        } details`;

  const amountText =
    readyCount > 0
      ? hidden
        ? EXPENSE_MASK
        : formatSignedAmount('expense', total, symbol, decimals)
      : '—';

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setExpanded((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Collapse receipt summary' : 'Expand receipt summary'}
        accessibilityHint="Shows or hides the individual ready receipts"
        style={styles.header}
      >
        <View style={styles.titleRow}>
          <Text style={[text.overline, styles.title]}>Ready to confirm</Text>
          {readyCount > 0 ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>{readyCount}</Text>
            </View>
          ) : null}
        </View>
        <Icon
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.mutedForeground}
        />
      </Pressable>

      {expanded ? (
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
      ) : (
        <View style={styles.summary}>
          <View style={styles.avatars}>
            {readyItems.slice(0, 3).map((item) => {
              const category = expenseCategories.find(
                (entry) => entry.id === item.draft?.categoryId,
              );
              return (
                <View key={item.captureId} style={styles.avatarRing}>
                  <CategoryAvatar
                    icon={category?.icon ?? 'receipt'}
                    colorBg={category?.colorBg ?? colors.muted}
                    colorFg={category?.colorFg ?? colors.mutedForeground}
                    size={28}
                    iconSize={14}
                  />
                </View>
              );
            })}
          </View>

          <View style={styles.copy}>
            <Text style={styles.summaryTitle}>{title}</Text>
            <Text style={styles.summaryMeta} numberOfLines={1}>
              {statusText}
            </Text>
          </View>

          <View style={styles.trailing}>
            <Text style={[text.money, styles.amount]}>{amountText}</Text>
            {readyCount > 0 ? (
              <Pressable
                onPress={onConfirmAll}
                accessibilityRole="button"
                accessibilityLabel={`Confirm all ${readyCount} ready receipts`}
                style={styles.confirmAll}
              >
                <Text style={styles.confirmAllText}>Confirm all ({readyCount})</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      <Pressable
        onPress={onViewAll}
        accessibilityRole="button"
        accessibilityLabel={`View all ${items.length} receipts`}
        style={styles.footer}
      >
        <Text style={styles.footerText} numberOfLines={1}>
          View all ({items.length})
          {statusParts.length > 0 ? ` · ${statusParts.join(' · ')}` : ''}
        </Text>
        <Text style={[styles.footerText, styles.review]}>Review</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    marginTop: 16,
    padding: 16,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.e1,
  },
  header: {
    minHeight: 28,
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
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 2,
  },
  avatarRing: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginLeft: -7,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  summaryTitle: {
    color: colors.foreground,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  summaryMeta: {
    color: colors.mutedForeground,
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 14,
    marginTop: 1,
  },
  trailing: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    color: colors.expenseText,
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  confirmAll: {
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmAllText: {
    color: colors.primaryForeground,
    fontFamily: fonts.bold,
    fontSize: 10.5,
  },
  footer: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 9,
    paddingTop: 8,
  },
  footerText: {
    color: colors.mutedForeground,
    fontFamily: fonts.medium,
    fontSize: 10,
    flexShrink: 1,
  },
  review: {
    color: colors.primary,
    fontFamily: fonts.semibold,
  },
});
