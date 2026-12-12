import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCategories } from '../context/CategoriesContext';
import { useCurrency } from '../context/CurrencyContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useBalanceVisibility } from '../hooks/useBalanceVisibility';
import { EXPENSE_MASK } from '../lib/balanceVisibility';
import { isDraftValid } from '../services/receiptBatch/draft';
import type { BatchItem } from '../services/receiptBatch/types';
import { useBatchPhotoUri } from '../services/receiptBatch/useBatchPhotoUri';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { formatSignedAmount } from '../utils/format';
import { CategoryAvatar } from './CategoryAvatar';

interface ReceiptBatchRowProps {
  item: BatchItem;
  ownerId: string;
  onConfirm: () => void;
  onRetry: () => void;
  onEdit: () => void;
  onCancel?: () => void;
}

function isReading(item: BatchItem): boolean {
  return item.status === 'queued' || item.status === 'sending' || item.status === 'reading';
}

function needsDetails(item: BatchItem): boolean {
  return Boolean(item.draft) && !isDraftValid(item.draft!);
}

function checkTotal(item: BatchItem): boolean {
  return item.warnings?.includes('items_mismatch') ?? false;
}

export function ReceiptBatchRow({
  item,
  ownerId,
  onConfirm,
  onRetry,
  onEdit,
  onCancel,
}: ReceiptBatchRowProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { expenseCategories } = useCategories();
  const { symbol, decimals } = useCurrency();
  const { hidden } = useBalanceVisibility();
  const category = expenseCategories.find((entry) => entry.id === item.draft?.categoryId);
  const thumbnailUri = useBatchPhotoUri(ownerId, item.localFileName);
  const amount = item.draft?.amount ?? 0;
  const title = item.draft?.merchant?.trim() || (isReading(item) ? 'Reading receipt…' : 'Receipt');
  const valid = item.status === 'ready' && Boolean(item.draft) && isDraftValid(item.draft!);
  const canRetry =
    item.status === 'failed' &&
    Boolean(item.error?.retryable) &&
    item.error?.code !== 'NOT_A_RECEIPT';

  const meta = (() => {
    if (isReading(item)) {
      return item.jobId ? 'Reading receipt…' : 'Waiting to scan…';
    }
    if (item.status === 'failed') return item.error?.message ?? 'Could not read this receipt.';
    if (needsDetails(item)) return 'Needs details';
    if (checkTotal(item)) return 'Check total';
    return category?.name ?? 'Uncategorized';
  })();

  const amountText = hidden
    ? EXPENSE_MASK
    : formatSignedAmount('expense', amount, symbol, decimals);

  return (
    <Pressable
      onPress={item.status === 'ready' || item.status === 'failed' ? onEdit : undefined}
      disabled={isReading(item)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${meta}. ${hidden ? 'Amount hidden' : amountText}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {thumbnailUri ? (
        <Image
          source={{ uri: thumbnailUri }}
          style={styles.thumbnail}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <CategoryAvatar
          icon={category?.icon ?? 'receipt'}
          colorBg={category?.colorBg ?? colors.muted}
          colorFg={category?.colorFg ?? colors.mutedForeground}
          size={44}
        />
      )}

      <View style={styles.info}>
        <Text style={[text.bodyLg, styles.name]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[text.caption, styles.meta]} numberOfLines={1}>
            {meta}
          </Text>
          {item.status === 'ready' && checkTotal(item) && !needsDetails(item) ? (
            <View style={styles.warning}>
              <Text style={styles.warningText}>Check total</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.trailing}>
        <Text style={[text.bodyLg, text.money, styles.amount]}>{amountText}</Text>
        {valid ? (
          <Pressable
            onPress={onConfirm}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${title}`}
            style={styles.action}
          >
            <Text style={styles.actionText}>Confirm</Text>
          </Pressable>
        ) : null}
        {item.status === 'failed' ? (
          <View style={styles.failedActions}>
            {canRetry ? (
              <Pressable
                onPress={onRetry}
                accessibilityRole="button"
                accessibilityLabel={`Retry ${title}`}
                style={styles.textAction}
              >
                <Text style={styles.link}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onEdit}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${title}`}
              style={styles.textAction}
            >
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          </View>
        ) : null}
        {isReading(item) && onCancel ? (
          <Pressable
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel={`Cancel ${title}`}
            style={styles.textAction}
          >
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingVertical: 10,
  },
  pressed: {
    opacity: 0.85,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.muted,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    color: colors.foreground,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  meta: {
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  warning: {
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  warningText: {
    color: colors.accentForeground,
    fontFamily: fonts.bold,
    fontSize: 10,
  },
  trailing: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    color: colors.expenseText,
  },
  action: {
    minHeight: 32,
    minWidth: 68,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: colors.secondaryForeground,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  failedActions: {
    flexDirection: 'row',
    gap: 10,
  },
  textAction: {
    minHeight: 32,
    justifyContent: 'center',
  },
  link: {
    color: colors.primary,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
});
