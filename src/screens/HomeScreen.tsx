import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BalanceCard } from '../components/BalanceCard';
import { DailyTransactionList } from '../components/DailyTransactionList';
import { EditTransactionSheet } from '../components/EditTransactionSheet';
import { EmptyState } from '../components/EmptyState';
import { MonthPicker } from '../components/MonthPicker';
import { MonthYearPickerModal } from '../components/MonthYearPickerModal';
import { ReceiptBatchCard } from '../components/ReceiptBatchCard';
import { useMonth } from '../context/MonthContext';
import { useReceiptBatch } from '../context/ReceiptBatchContext';
import { useTransactions } from '../context/TransactionsContext';
import { useThemedStyles } from '../context/ThemeContext';
import { PageLogo } from '../components/PageLogo';
import { radii, shadows, text } from '../theme';
import type { ThemeColors } from '../theme';
import { Transaction } from '../types';
import { filterByMonth, monthBalance, monthTotals } from '../utils/aggregate';
import { formatHeaderDate, MONTH_NAMES } from '../utils/format';
import { groupTransactionsByDay } from '../utils/groupTransactions';

export function HomeScreen() {
  const styles = useThemedStyles(makeStyles);
  const { transactions } = useTransactions();
  const batch = useReceiptBatch();
  const { month, year, setMonth } = useMonth();
  const [pickerVisible, setPickerVisible] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`;
  const balance = useMemo(() => monthBalance(transactions, ym), [transactions, ym]);
  const totals = useMemo(() => monthTotals(transactions, ym), [transactions, ym]);
  const groups = useMemo(
    () => groupTransactionsByDay(filterByMonth(transactions, ym)),
    [transactions, ym],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <PageLogo page="home" />
          <Text style={[text.caption, styles.date]}>{formatHeaderDate()}</Text>
        </View>

        <MonthPicker
          month={`${MONTH_NAMES[month]} ${year}`}
          onPress={() => setPickerVisible(true)}
        />

        <BalanceCard total={balance} income={totals.income} expense={totals.expense} />

        <ReceiptBatchCard
          items={batch.items}
          onConfirm={(captureId) => {
            void batch.confirm(captureId).catch((error) => {
              Alert.alert(
                'Could not confirm',
                error instanceof Error ? error.message : 'Try again.',
              );
            });
          }}
          onConfirmAll={() => {
            void batch.confirmAll();
          }}
          onEdit={(captureId) => batch.openReview(captureId)}
          onRetry={(captureId) => {
            void batch.retry(captureId).catch((error) => {
              Alert.alert('Could not retry', error instanceof Error ? error.message : 'Try again.');
            });
          }}
          onViewAll={() => batch.openReview()}
        />

        <View style={styles.sectionHeader}>
          <Text style={[text.overline, styles.sectionTitle]}>Daily transactions</Text>
        </View>

        <View style={styles.listCard}>
          {groups.length === 0 ? (
            <EmptyState
              icon="receipt"
              title="No transactions yet"
              subtitle="Tap the camera to scan a receipt, or the pencil to enter it manually."
            />
          ) : (
            <DailyTransactionList key={ym} groups={groups} onPressTransaction={setEditing} />
          )}
        </View>
      </ScrollView>

      <MonthYearPickerModal
        visible={pickerVisible}
        selectedMonth={month}
        selectedYear={year}
        onClose={() => setPickerVisible(false)}
        onSelect={(m, y) => setMonth(m, y)}
      />

      <EditTransactionSheet transaction={editing} onClose={() => setEditing(null)} />
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 120,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  date: {
    color: colors.mutedForeground,
    marginTop: 0,
  },
  sectionHeader: {
    marginTop: 16,
  },
  sectionTitle: {
    color: colors.mutedForeground,
  },
  listCard: {
    marginTop: 12,
    borderRadius: radii.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingBottom: 8,
    ...shadows.e1,
  },
});
