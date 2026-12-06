/**
 * 매출 확인 (매출 확인 탭 첫 화면, DESIGN §6.5)
 * - 내 매출(담당자 = 로그인 사용자)만, 수수료 없이 단가×수량 합계.
 * - 기간(최근 6·12·24개월)만 고른다 → 내 매출 전체의 월별 선그래프(SalesTrendChart) + 월별 표(월·수량·건수·매출액, 매출 없는 달은 0).
 * - 월을 누르면 그 달의 거래처·제약사·제품·약가별 표(/sales/[ym]). 거래처·제약사 선택 상자는 그 상세 화면에 있다.
 */
import { useMemo, useState } from 'react';
import { Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { AppHeader, Button, Card, EmptyState, ErrorState, Screen, SegmentedControl, SkeletonRows, Text, toast, useContentLayout } from '@/components/ui';
import { getErrorMessage, type SalesFilter } from '@/lib/api';
import { formatYm } from '@/lib/kst';
import { colors, spacing } from '@/theme';
import { formatQuantity, formatWon } from './format';
import { PERIOD_OPTIONS, monthsBetween, periodRange, useMonthlySales, useSalesFilterOptions, type SalesPeriod } from './queries';
import { MonthTable } from './SalesTable';
import { SalesTrendChart } from './SalesTrendChart';

const isWeb = Platform.OS === 'web';

export function SalesScreen() {
  const { wide } = useContentLayout();
  const [period, setPeriod] = useState<SalesPeriod>('12');
  const [pulling, setPulling] = useState(false);
  const [selectedYm, setSelectedYm] = useState<string | null>(null);
  // 기간이 바뀌면 그래프 선택을 푼다
  const changePeriod = (v: SalesPeriod) => {
    setPeriod(v);
    setSelectedYm(null);
  };

  const filter = useMemo<SalesFilter>(() => ({ hospital: null, pharmacist: null }), []);
  const { from, to } = useMemo(() => periodRange(period), [period]);
  const options = useSalesFilterOptions();
  const monthly = useMonthlySales(filter, from, to);
  const data = monthly.data;

  const months = useMemo(() => monthsBetween(from, to), [from, to]);
  const chartMonths = useMemo(() => [...months].reverse(), [months]);
  const byYm = useMemo(() => new Map((data?.items ?? []).map((i) => [i.ym, i])), [data]);
  const hasAnySales = (options.data?.months.length ?? 0) > 0;

  const refresh = async () => {
    const [a, b] = await Promise.all([options.refetch(), monthly.refetch()]);
    const failed = a.isError ? a.error : b.isError ? b.error : null;
    if (failed) toast.error(getErrorMessage(failed));
  };
  const onPullRefresh = async () => {
    setPulling(true);
    try {
      await refresh();
    } finally {
      setPulling(false);
    }
  };

  const openMonth = (ym: string) =>
    router.navigate({ pathname: '/sales/[ym]', params: { ym } });

  let body = null;
  if (monthly.isPending) body = <SkeletonRows count={6} variant="row" />;
  else if (monthly.isError && !data) body = <ErrorState error={monthly.error} onRetry={() => void monthly.refetch()} retrying={monthly.isRefetching} />;
  else if (data && data.items.length === 0)
    body = (
      <EmptyState
        icon="stats-chart-outline"
        title={hasAnySales ? '이 조건의 매출이 없습니다' : '등록된 매출이 없습니다'}
        description={hasAnySales ? '거래처·제약사·기간을 바꿔 보세요.' : '관리자가 매출을 올리면 여기에서 월별로 확인할 수 있습니다.'}
        compact
      />
    );
  else if (data) body = <MonthTable months={months} byYm={byYm} total={data.total} wide={wide} onPressMonth={openMonth} />;

  return (
    <Screen
      header={<AppHeader title="매출 확인" subtitle="수수료 제외 · 월별 매출" />}
      scroll
      refreshControl={!isWeb ? <RefreshControl refreshing={pulling} onRefresh={() => void onPullRefresh()} tintColor={colors.primary} /> : undefined}
    >
      <View style={styles.stack}>
        <Card style={styles.filterCard}>
          <Text variant="label" tone="secondary">
            조회 기간
          </Text>
          <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={changePeriod} accessibilityLabel="조회 기간" />
        </Card>

        <Card style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View style={styles.flex}>
              <Text variant="label" tone="secondary">
                {formatYm(from)} ~ {formatYm(to)} 매출 합계
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={2}>
                내 매출 전체 · 수수료 제외 · 거래처·제약사는 달을 눌러 고릅니다
              </Text>
            </View>
            {isWeb ? <Button title="새로 고침" variant="ghost" size="sm" icon="refresh" loading={monthly.isFetching && !pulling} disabled={monthly.isPending} onPress={() => void refresh()} /> : null}
          </View>
          {data ? (
            <>
              <Text variant="titleLg" accessibilityLiveRegion="polite" style={styles.total}>
                {formatWon(data.total.amount)}
              </Text>
              <Text variant="secondary" tone="secondary">
                수량 {formatQuantity(data.total.quantity)} · 매출 {data.total.lines}건 · 매출 있는 달 {data.items.length}개월
              </Text>
            </>
          ) : monthly.isError ? (
            <Text variant="secondary" tone="danger">
              매출을 불러오지 못해 합계를 표시하지 않습니다.
            </Text>
          ) : (
            <Text variant="secondary" tone="secondary">
              매출을 불러오는 중입니다…
            </Text>
          )}
        </Card>

        {data && data.items.length > 0 ? (
          <Card style={styles.chartCard}>
            <View style={styles.chartTop}>
              <Text variant="label" tone="secondary">
                월별 매출 추이
              </Text>
              <Text variant="caption" tone="muted">
                그래프를 누르면 그 달 값이 보입니다
              </Text>
            </View>
            <SalesTrendChart months={chartMonths} byYm={byYm} selectedYm={selectedYm} onSelect={setSelectedYm} onOpenMonth={openMonth} wide={wide} />
          </Card>
        ) : null}
        <Text variant="label" tone="secondary">
          월별 매출
        </Text>
        {body}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: spacing.md },
  filterCard: { gap: spacing.sm },
  summaryCard: { gap: spacing.xs },
  summaryTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  chartCard: { gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  chartTop: { paddingHorizontal: spacing.sm, gap: spacing.xxs },
  total: { marginTop: spacing.xs, letterSpacing: -0.5 },
});
