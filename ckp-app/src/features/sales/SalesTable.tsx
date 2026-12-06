/**
 * 매출 확인 표 (DESIGN §6.5) — 어느 폭에서도 가로 스크롤 없이 한눈에 들어오게 그린다.
 * - MonthTable: 월 | 수량 | 건수(넓은 화면만) | 매출액 — 행을 누르면 그 달 상세. 매출 없는 달은 흐리게 0.
 * - DetailTable: 거래처별 묶음 머리글(거래처명 + 소계) 아래
 *     넓은 화면: 제품명 | 제약사 | 약가 | 수량 | 매출액
 *     좁은 화면: 제품명(아래 제약사 작은 글씨) | 약가(원) | 수량 | 매출액(원) — 숫자에서 '원'을 빼고 머리글에 올려 폭을 줄인다.
 * 숫자는 모두 오른쪽 정렬·고정폭 숫자(tabular-nums). 수수료 열은 없다.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text, type TextVariant } from '@/components/ui';
import { asInteraction } from '@/components/ui/pressable-state';
import type { SalesLineItem, SalesMonthItem, SalesTotal } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { formatYm } from '@/lib/kst';
import { colors, focusRing, radius, spacing } from '@/theme';
import { formatQuantity, formatWon } from './format';

interface Column {
  key: string;
  label: string;
  style: StyleProp<ViewStyle>;
  align?: 'right';
}

/** 열 너비(고정 열은 셀 안쪽 여백 포함) */
const W = {
  wide: { quantity: 88, lines: 64, unitPrice: 104, amount: 128 },
  narrow: { quantity: 52, unitPrice: 66, amount: 90 },
} as const;

function HeaderRow({ columns, compact }: { columns: Column[]; compact: boolean }) {
  return (
    <View style={[styles.row, styles.header, compact && styles.rowCompact]} aria-hidden>
      {columns.map((col) => (
        <View key={col.key} style={[styles.cell, compact && styles.cellCompact, col.style, col.align === 'right' && styles.right]}>
          <Text variant={compact ? 'caption' : 'label'} weight="semibold" tone="secondary" align={col.align} numberOfLines={1}>
            {col.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

interface NumProps {
  children: ReactNode;
  strong?: boolean;
  muted?: boolean;
  /** 좁은 화면: 13px */
  compact?: boolean;
}

function Num({ children, strong, muted, compact }: NumProps) {
  const variant: TextVariant = compact ? 'caption' : strong ? 'bodyStrong' : 'secondary';
  return (
    <Text variant={variant} weight={strong ? 'semibold' : undefined} tone={muted ? 'muted' : 'default'} align="right" numberOfLines={1} style={styles.num}>
      {children}
    </Text>
  );
}

/** 좁은 화면 금액: '원' 없이 숫자만 (머리글에 '(원)') */
const won = (amount: number, compact: boolean) => (compact ? formatNumber(Math.round(amount)) : formatWon(amount));

/* ───────────── 월별 표 ───────────── */

export interface MonthTableProps {
  months: readonly string[];
  byYm: ReadonlyMap<string, SalesMonthItem>;
  total: SalesTotal | undefined;
  wide: boolean;
  onPressMonth: (ym: string) => void;
}

export function MonthTable({ months, byYm, total, wide, onPressMonth }: MonthTableProps) {
  const compact = !wide;
  const w = wide ? W.wide : { ...W.narrow, lines: 0 };
  const columns: Column[] = [
    { key: 'ym', label: '월', style: styles.flexCell },
    { key: 'quantity', label: '수량', style: { width: w.quantity }, align: 'right' },
    ...(wide ? [{ key: 'lines', label: '건수', style: { width: W.wide.lines }, align: 'right' as const }] : []),
    { key: 'amount', label: compact ? '매출액(원)' : '매출액', style: { width: w.amount }, align: 'right' },
  ];
  const cell = (width: number) => [styles.cell, compact && styles.cellCompact, styles.right, { width }];

  return (
    <View style={styles.table}>
      <HeaderRow columns={columns} compact={compact} />
      {months.map((ym) => {
        const item = byYm.get(ym);
        const empty = !item || item.lines === 0;
        const label = formatYm(ym);
        const a11y = empty ? `${label}, 매출 없음` : `${label}, 수량 ${formatQuantity(item.quantity)}, ${item.lines}건, 매출 ${formatWon(item.amount)}`;
        return (
          <Pressable
            key={ym}
            onPress={() => onPressMonth(ym)}
            disabled={empty}
            accessibilityRole="button"
            accessibilityLabel={a11y}
            accessibilityHint={empty ? undefined : '그 달의 제품별 매출을 엽니다'}
            accessibilityState={{ disabled: empty }}
            style={(state) => {
              const { hovered, pressed, focused } = asInteraction(state);
              return [
                styles.row,
                styles.bodyRow,
                compact && styles.rowCompact,
                empty && styles.emptyRow,
                !empty && (hovered || focused) && styles.hovered,
                pressed && styles.pressed,
                focused && focusRing,
              ];
            }}
          >
            <View style={[styles.cell, compact && styles.cellCompact, styles.flexCell]}>
              <Text variant={empty ? 'secondary' : 'bodyStrong'} tone={empty ? 'muted' : 'default'} numberOfLines={1}>
                {label}
              </Text>
            </View>
            <View style={cell(w.quantity)}>
              <Num compact={compact} muted={empty}>
                {empty ? '0' : formatQuantity(item.quantity)}
              </Num>
            </View>
            {wide ? (
              <View style={cell(W.wide.lines)}>
                <Num muted={empty}>{empty ? '0' : String(item.lines)}</Num>
              </View>
            ) : null}
            <View style={cell(w.amount)}>
              <Num compact={compact} strong={!empty} muted={empty}>
                {empty ? '0' : won(item.amount, compact)}
              </Num>
            </View>
          </Pressable>
        );
      })}
      {total ? (
        <View style={[styles.row, styles.footer, compact && styles.rowCompact]} accessibilityLabel={`합계, 수량 ${formatQuantity(total.quantity)}, ${total.lines}건, 매출 ${formatWon(total.amount)}`}>
          <View style={[styles.cell, compact && styles.cellCompact, styles.flexCell]}>
            <Text variant="bodyStrong" numberOfLines={1}>
              합계
            </Text>
          </View>
          <View style={cell(w.quantity)}>
            <Num compact={compact} strong>
              {formatQuantity(total.quantity)}
            </Num>
          </View>
          {wide ? (
            <View style={cell(W.wide.lines)}>
              <Num strong>{String(total.lines)}</Num>
            </View>
          ) : null}
          <View style={cell(w.amount)}>
            <Num compact={compact} strong>
              {won(total.amount, compact)}
            </Num>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/* ───────────── 한 달 상세 표 ───────────── */

export interface DetailSection {
  title: string;
  amount: number;
  quantity: number;
  data: SalesLineItem[];
}

/** 거래처별 묶음 (서버 정렬 순서 유지) */
export function groupByHospital(items: readonly SalesLineItem[]): DetailSection[] {
  const sections: DetailSection[] = [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    if (last && last.title === item.hospitalName) {
      last.data.push(item);
      last.amount += item.amount;
      last.quantity += item.quantity;
    } else {
      sections.push({ title: item.hospitalName, amount: item.amount, quantity: item.quantity, data: [item] });
    }
  }
  return sections;
}

export interface DetailTableProps {
  sections: readonly DetailSection[];
  total: SalesTotal;
  wide: boolean;
}

export function DetailTable({ sections, total, wide }: DetailTableProps) {
  const compact = !wide;
  const w = wide ? W.wide : W.narrow;
  const columns: Column[] = wide
    ? [
        { key: 'medicine', label: '제품명', style: styles.medicineWide },
        { key: 'pharmacist', label: '제약사', style: styles.pharmacistWide },
        { key: 'unitPrice', label: '약가', style: { width: w.unitPrice }, align: 'right' },
        { key: 'quantity', label: '수량', style: { width: w.quantity }, align: 'right' },
        { key: 'amount', label: '매출액', style: { width: w.amount }, align: 'right' },
      ]
    : [
        { key: 'medicine', label: '제품명 · 제약사', style: styles.flexCell },
        { key: 'unitPrice', label: '약가(원)', style: { width: w.unitPrice }, align: 'right' },
        { key: 'quantity', label: '수량', style: { width: w.quantity }, align: 'right' },
        { key: 'amount', label: '매출액(원)', style: { width: w.amount }, align: 'right' },
      ];
  const cell = (width: number) => [styles.cell, compact && styles.cellCompact, styles.right, { width }];

  return (
    <View style={styles.table}>
      <HeaderRow columns={columns} compact={compact} />
      {sections.map((section) => (
        <View key={section.title}>
          <View
            style={[styles.row, styles.groupRow, compact && styles.groupRowCompact]}
            accessibilityRole="header"
            accessibilityLabel={`${section.title || '거래처명 없음'}, 수량 ${formatQuantity(section.quantity)}, 소계 ${formatWon(section.amount)}`}
          >
            <Text variant={compact ? 'secondary' : 'bodyStrong'} weight="semibold" numberOfLines={1} style={styles.flexCell}>
              {section.title || '거래처명 없음'}
            </Text>
            {wide ? (
              <Text variant="secondary" tone="secondary" numberOfLines={1} style={styles.num}>
                수량 {formatQuantity(section.quantity)}
              </Text>
            ) : null}
            <Text variant={compact ? 'secondary' : 'bodyStrong'} weight="semibold" tone="primary" numberOfLines={1} style={styles.num}>
              {formatWon(section.amount)}
            </Text>
          </View>
          {section.data.map((item, index) => (
            <View
              key={`${item.pharmacistName}|${item.medicineName}|${item.unitPrice}|${index}`}
              style={[styles.row, styles.bodyRow, compact && styles.rowCompact]}
              accessibilityLabel={`${item.medicineName || '제품명 없음'}, ${item.pharmacistName || '제약사 없음'}, 약가 ${formatWon(item.unitPrice)}, 수량 ${formatQuantity(item.quantity)}, 매출 ${formatWon(item.amount)}`}
            >
              <View style={[styles.cell, compact && styles.cellCompact, wide ? styles.medicineWide : styles.flexCell]}>
                <Text variant={compact ? 'secondary' : 'body'} numberOfLines={2}>
                  {item.medicineName || '제품명 없음'}
                </Text>
                {compact ? (
                  <Text variant="caption" tone="secondary" numberOfLines={1}>
                    {item.pharmacistName || '제약사 없음'}
                    {item.lines > 1 ? ` · ${item.lines}건` : ''}
                  </Text>
                ) : item.lines > 1 ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {item.lines}건 합산
                  </Text>
                ) : null}
              </View>
              {wide ? (
                <View style={[styles.cell, styles.pharmacistWide]}>
                  <Text variant="secondary" tone="secondary" numberOfLines={2}>
                    {item.pharmacistName || '제약사 없음'}
                  </Text>
                </View>
              ) : null}
              <View style={cell(w.unitPrice)}>
                <Num compact={compact}>{won(item.unitPrice, compact)}</Num>
              </View>
              <View style={cell(w.quantity)}>
                <Num compact={compact}>{formatQuantity(item.quantity)}</Num>
              </View>
              <View style={cell(w.amount)}>
                <Num compact={compact} strong>
                  {won(item.amount, compact)}
                </Num>
              </View>
            </View>
          ))}
        </View>
      ))}
      <View style={[styles.row, styles.footer, compact && styles.rowCompact]} accessibilityLabel={`합계, 수량 ${formatQuantity(total.quantity)}, 매출 ${formatWon(total.amount)}`}>
        <View style={[styles.cell, compact && styles.cellCompact, styles.flexCell]}>
          <Text variant="bodyStrong" numberOfLines={1}>
            합계
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            매출 {total.lines}건
          </Text>
        </View>
        <View style={cell(w.unitPrice)} />
        <View style={cell(w.quantity)}>
          <Num compact={compact} strong>
            {formatQuantity(total.quantity)}
          </Num>
        </View>
        <View style={cell(w.amount)}>
          <Num compact={compact} strong>
            {won(total.amount, compact)}
          </Num>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  rowCompact: { paddingHorizontal: spacing.xs },
  header: {
    minHeight: 40,
    backgroundColor: '#F7F9FC',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  bodyRow: {
    minHeight: 48,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
  },
  emptyRow: { backgroundColor: colors.bg },
  hovered: { backgroundColor: '#F4F8FC' },
  pressed: { backgroundColor: colors.primarySoft },
  groupRow: {
    minHeight: 44,
    gap: spacing.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primarySoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  groupRowCompact: { gap: spacing.sm, paddingHorizontal: spacing.sm },
  footer: {
    minHeight: 48,
    paddingVertical: spacing.sm,
    backgroundColor: '#F7F9FC',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  cell: { paddingHorizontal: spacing.sm, justifyContent: 'center' },
  cellCompact: { paddingHorizontal: spacing.xs },
  right: { alignItems: 'flex-end' },
  flexCell: { flex: 1, minWidth: 0 },
  medicineWide: { flex: 2.2, minWidth: 0 },
  pharmacistWide: { flex: 1.2, minWidth: 0 },
  num: { fontVariant: ['tabular-nums'] },
});
