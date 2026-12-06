/**
 * 한 달 매출 상세 (/sales/[ym]?hospital=&pharmacist=)
 * - 거래처 / 제약사 선택 상자(전체 포함, 내 매출 행의 이름만)로 걸러 본다. 고른 값은 주소 파라미터가 원본이다(setParams — 뒤로 가기·공유 시 유지).
 * - 거래처별로 묶은 표 — 제품명 | 제약사 | 약가 | 수량 | 매출액(좁은 화면은 제약사를 제품명 아래에). 수수료는 없다.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppHeader, Card, EmptyState, ErrorState, Screen, SelectField, SkeletonRows, Text, useContentLayout } from '@/components/ui';
import { formatYm } from '@/lib/kst';
import { spacing } from '@/theme';
import { filterFromParams, filterSummary, formatQuantity, formatWon } from './format';
import { useSalesFilterOptions, useSalesMonthDetail } from './queries';
import { DetailTable, groupByHospital } from './SalesTable';

export { groupByHospital } from './SalesTable';

export function SalesMonthDetailScreen() {
  const params = useLocalSearchParams<{ ym: string; hospital?: string; pharmacist?: string }>();
  const ym = (Array.isArray(params.ym) ? params.ym[0] : params.ym) ?? '';
  const filter = useMemo(() => filterFromParams(params), [params]);
  const { wide } = useContentLayout();
  const options = useSalesFilterOptions();
  const query = useSalesMonthDetail(ym, filter);
  const data = query.data;
  const sections = useMemo(() => groupByHospital(data?.items ?? []), [data]);
  const title = formatYm(ym) || '매출 상세';
  const filtered = filter.hospital !== null || filter.pharmacist !== null;

  const setHospital = (v: string | null) => router.setParams({ hospital: v ?? '' });
  const setPharmacist = (v: string | null) => router.setParams({ pharmacist: v ?? '' });

  let body = null;
  if (query.isPending) body = <SkeletonRows count={6} variant="row" />;
  else if (query.isError) body = <ErrorState error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} />;
  else if (data && data.items.length === 0)
    body = (
      <EmptyState
        icon="stats-chart-outline"
        title={filtered ? '이 조건의 매출이 없습니다' : '이 달에는 매출이 없습니다'}
        description={filtered ? '거래처·제약사를 전체로 바꿔 보세요.' : '다른 달을 선택해 보세요.'}
        compact
      />
    );
  else if (data) body = <DetailTable sections={sections} total={data.total} wide={wide} />;

  return (
    <Screen header={<AppHeader title={title} subtitle="매출 상세 · 거래처별" back backHref="/sales" />} scroll>
      <View style={styles.stack}>
        <Card style={styles.filterCard}>
          <View style={[styles.selects, wide && styles.selectsWide]}>
            <View style={wide ? styles.flex : undefined}>
              <SelectField label="거래처" value={filter.hospital} options={options.data?.hospitals ?? []} onChange={setHospital} allLabel="전체 거래처" icon="business-outline" disabled={options.isPending} />
            </View>
            <View style={wide ? styles.flex : undefined}>
              <SelectField label="제약사" value={filter.pharmacist} options={options.data?.pharmacists ?? []} onChange={setPharmacist} allLabel="전체 제약사" icon="flask-outline" disabled={options.isPending} />
            </View>
          </View>
          {options.isError ? (
            <Text variant="caption" tone="danger">
              거래처·제약사 목록을 불러오지 못했습니다. 아래 매출은 현재 조건 기준입니다.
            </Text>
          ) : null}
        </Card>

        <Card style={styles.summary}>
          <Text variant="label" tone="secondary">
            {title} 매출 합계
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {filterSummary(filter)} · 수수료 제외
          </Text>
          {data ? (
            <>
              <Text variant="titleLg" accessibilityLiveRegion="polite" style={styles.total}>
                {formatWon(data.total.amount)}
              </Text>
              <Text variant="secondary" tone="secondary">
                수량 {formatQuantity(data.total.quantity)} · 매출 {data.total.lines}건 · 거래처 {sections.length}곳
              </Text>
            </>
          ) : query.isError ? (
            <Text variant="secondary" tone="danger">
              매출을 불러오지 못했습니다.
            </Text>
          ) : (
            <Text variant="secondary" tone="secondary">
              불러오는 중입니다…
            </Text>
          )}
        </Card>
        <Text variant="label" tone="secondary">
          제품별 매출
        </Text>
        {body}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: spacing.md },
  filterCard: { gap: spacing.md },
  selects: { gap: spacing.md },
  selectsWide: { flexDirection: 'row' },
  summary: { gap: spacing.xs },
  total: { marginTop: spacing.xs, letterSpacing: -0.5 },
});
