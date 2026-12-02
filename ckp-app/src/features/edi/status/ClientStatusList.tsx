/**
 * 당월 거래처 현황 (EDI 탭 첫 화면): "6월 EDI 등록현황 · 전체 20곳 / 등록 완료 12곳 / 미등록 8곳" + 전체/미등록/등록 완료 필터 + 거래처 행.
 * - 숫자는 서버 요약(summary) 그대로 — 검색·필터는 화면에서만 걸러 숫자가 흔들리지 않는다.
 * - 미등록 행의 [등록하기] → /edi/new?clientIdx=&clientName= (거래처 미리 선택; 작성 중인 초안 처리는 EdiNewScreen 의 기존 규칙을 따른다)
 * - 조회 실패는 오류 화면으로만 보여 주고 '미등록'으로 표시하지 않는다. 화면 재진입·앱 복귀·당겨서 새로 고침 때 서버를 다시 읽는다.
 */
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactElement } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  NoResults,
  SearchBar,
  SegmentedControl,
  SkeletonRows,
  Text,
  toast,
  useContentLayout,
} from '@/components/ui';
import { approvalBadgeInfo } from '@/features/clients';
import { getErrorMessage, type EdiClientMonthStatusItem, type EdiClientMonthSummary } from '@/lib/api';
import { navigateGuarded } from '@/lib/navigation-guard';
import { formatYm } from '@/lib/kst';
import { colors, radius, spacing } from '@/theme';
import { useEdiClientMonthStatus } from './queries';

const isWeb = Platform.OS === 'web';

export type StatusFilter = 'all' | 'unregistered' | 'registered';

const FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'unregistered', label: '미등록' },
  { value: 'registered', label: '등록 완료' },
];

/** 필터·검색 적용 (순수 함수) — 등록 대상이 아닌 거래처는 '전체'에서만 보인다 */
export function filterStatusItems(items: readonly EdiClientMonthStatusItem[], filter: StatusFilter, query: string): EdiClientMonthStatusItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'unregistered' && !(item.selectableForEdi && item.state === 'unregistered')) return false;
    if (filter === 'registered' && item.state !== 'registered') return false;
    return !q || item.clientName.toLowerCase().includes(q);
  });
}

/** '2026-06' → '6월 EDI 등록현황' */
export function statusTitle(ym: string | undefined): string {
  const m = ym ? Number(ym.slice(5, 7)) : NaN;
  return Number.isFinite(m) && m >= 1 ? `${m}월 EDI 등록현황` : 'EDI 등록현황';
}

export function summaryLine(s: EdiClientMonthSummary): string {
  return `전체 ${s.total}곳 / 등록 완료 ${s.registered}곳 / 미등록 ${s.unregistered}곳`;
}

let lastStartAt = 0;

/** 미등록 행의 [등록하기] — 거래처를 미리 선택해 새 등록 화면으로 (빠른 연타 방지) */
function startRegistration(item: EdiClientMonthStatusItem): void {
  const now = Date.now();
  if (now - lastStartAt < 700) return;
  lastStartAt = now;
  // navigate: 새 등록 화면이 이미 맨 위면 그 화면에 거래처만 넘긴다. 작성 중 초안이 있으면 EdiNewScreen 이 안내 뒤 거래처만 바꾸고 사진은 유지한다.
  router.navigate({ pathname: '/edi/new', params: { clientIdx: item.clientIdx, clientName: item.clientName } });
}

interface RowProps {
  item: EdiClientMonthStatusItem;
}

function StatusRow({ item }: RowProps) {
  const approval = approvalBadgeInfo(item.approval);
  const registered = item.state === 'registered';
  let stateText: string;
  let tone: 'success' | 'danger' | 'muted';
  if (registered) {
    stateText = `등록 완료 · 사진 ${item.photoCount}장`;
    tone = 'success';
  } else if (item.selectableForEdi) {
    stateText = '미등록';
    tone = 'danger';
  } else {
    stateText = item.approval === 'pending' ? '등록 대상 아님 · 승인 대기' : '등록 대상 아님';
    tone = 'muted';
  }
  const canStart = !registered && item.selectableForEdi;
  const a11y = [item.clientName, approval ? `승인 상태 ${approval.label}` : null, stateText].filter(Boolean).join(', ');

  return (
    <Card padded={false} accessibilityLabel={a11y} style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.dot, registered ? styles.dotDone : item.selectableForEdi ? styles.dotTodo : styles.dotNa]} />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
              {item.clientName || '거래처명 없음'}
            </Text>
            {approval && item.approval === 'pending' ? <Badge label={approval.label} tone={approval.tone} icon={approval.icon} /> : null}
          </View>
          <View style={styles.stateRow}>
            <Icon name={registered ? 'checkmark-circle' : item.selectableForEdi ? 'ellipse-outline' : 'remove-circle-outline'} size={14} color={tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : colors.textMuted} />
            <Text variant="secondary" tone={tone === 'muted' ? 'muted' : tone} numberOfLines={1}>
              {stateText}
            </Text>
          </View>
        </View>
        {canStart ? <Button title="등록하기" size="sm" icon="add" onPress={() => startRegistration(item)} accessibilityLabel={`${item.clientName} EDI 등록하기`} /> : null}
      </View>
    </Card>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

export function ClientStatusList() {
  const query = useEdiClientMonthStatus();
  const { contentStyle, wide } = useContentLayout();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [pulling, setPulling] = useState(false);
  const listRef = useRef<FlatList<EdiClientMonthStatusItem>>(null);

  // 다른 화면(새 등록·상세)에서 돌아오면 서버 상태를 다시 읽는다 (관리자가 그 사이 사진을 지웠을 수 있다)
  const focused = useIsFocused();
  const seenFocusRef = useRef(false);
  const onRefocus = useEffectEvent(() => {
    if (!query.isFetching) void query.refetch();
  });
  useEffect(() => {
    if (!focused) return;
    if (seenFocusRef.current) onRefocus();
    seenFocusRef.current = true;
  }, [focused]);

  const data = query.data;
  const items = useMemo(() => filterStatusItems(data?.items ?? [], filter, search), [data, filter, search]);

  const refresh = async () => {
    const result = await query.refetch();
    if (result.isError) toast.error(getErrorMessage(result.error));
  };
  const onPullRefresh = async () => {
    setPulling(true);
    try {
      await refresh();
    } finally {
      setPulling(false);
    }
  };

  const changeFilter = (next: StatusFilter) => {
    setFilter(next);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const clearSearch = () => {
    setInput('');
    setSearch('');
  };

  const goRegisterClient = () => void navigateGuarded('/clients/new', 'push');

  const header = (
    <View style={styles.header}>
      <Card style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View style={styles.flex}>
            <Text variant="heading" role="heading" accessibilityLiveRegion="polite">
              {statusTitle(data?.ym)}
            </Text>
            {data ? (
              <Text variant="secondary" tone="secondary">
                등록월 {formatYm(data.ym)} · 이번 달 업무 기준
              </Text>
            ) : null}
          </View>
          {isWeb ? (
            <Button title="새로 고침" variant="ghost" size="sm" icon="refresh" loading={query.isFetching && !pulling} disabled={query.isPending} onPress={() => void refresh()} />
          ) : null}
        </View>
        {data ? (
          <>
            <Text variant="bodyStrong" accessibilityLiveRegion="polite">
              {summaryLine(data.summary)}
            </Text>
            {data.summary.excluded > 0 ? (
              <Text variant="caption" tone="muted">
                승인 대기 등 등록 대상이 아닌 거래처 {data.summary.excluded}곳은 숫자에 넣지 않았습니다.
              </Text>
            ) : null}
          </>
        ) : query.isError ? (
          <Text variant="secondary" tone="danger">
            현황을 불러오지 못해 숫자를 표시하지 않습니다.
          </Text>
        ) : (
          <Text variant="secondary" tone="secondary">
            현황을 불러오는 중입니다…
          </Text>
        )}
      </Card>

      <SegmentedControl options={FILTERS} value={filter} onChange={changeFilter} accessibilityLabel="등록 상태 필터" disabled={!data} />
      <SearchBar
        value={input}
        onChangeText={setInput}
        onDebouncedChange={(text) => setSearch(text.trim())}
        onSubmit={(text) => setSearch(text.trim())}
        onClear={clearSearch}
        placeholder="거래처명 검색"
        accessibilityLabel="거래처명 검색"
      />
      {data && items.length > 0 ? (
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {search || filter !== 'all' ? `표시 ${items.length}곳` : `거래처 ${items.length}곳`}
        </Text>
      ) : null}
    </View>
  );

  let empty: ReactElement;
  if (query.isPending) {
    empty = (
      <View accessibilityRole="progressbar" accessibilityLabel="당월 현황을 불러오는 중입니다…" accessibilityState={{ busy: true }}>
        <SkeletonRows count={5} variant="row" />
      </View>
    );
  } else if (query.isError && !data) {
    empty = <ErrorState error={query.error} title="당월 현황을 불러오지 못했습니다" onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  } else if (search) {
    empty = <NoResults query={search} description="거래처명으로 검색할 수 있습니다." onClear={clearSearch} compact />;
  } else if (data && data.items.length === 0) {
    empty = (
      <EmptyState
        icon="business-outline"
        title="등록된 거래처가 없습니다"
        description="거래처를 먼저 등록한 뒤 EDI를 등록할 수 있습니다."
        actionLabel="거래처 등록"
        actionIcon="add"
        onAction={goRegisterClient}
      />
    );
  } else if (filter === 'unregistered') {
    empty = <EmptyState icon="checkmark-done-outline" title="이번 달 미등록 거래처가 없습니다" description="등록 대상 거래처의 EDI를 모두 등록했습니다." compact />;
  } else {
    empty = <EmptyState icon="documents-outline" title="이번 달 등록 완료한 거래처가 없습니다" description="미등록 거래처에서 등록하기를 눌러 시작하세요." compact />;
  }

  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={(item) => String(item.clientIdx)}
      renderItem={({ item }) => <StatusRow item={item} />}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      ListEmptyComponent={<View style={styles.emptyWrap}>{empty}</View>}
      contentContainerStyle={[contentStyle, styles.content, wide && styles.contentWide]}
      refreshing={isWeb ? undefined : pulling}
      onRefresh={isWeb ? undefined : () => void onPullRefresh()}
      keyboardShouldPersistTaps="handled"
      style={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  content: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxxl,
    flexGrow: 1,
  },
  contentWide: {
    paddingTop: spacing.xl,
  },
  header: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  summaryCard: {
    gap: spacing.xs,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  flexShrink: {
    flexShrink: 1,
  },
  emptyWrap: {
    paddingTop: spacing.sm,
  },
  separator: {
    height: spacing.sm,
  },
  card: {
    borderRadius: radius.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dotDone: {
    backgroundColor: colors.success,
  },
  dotTodo: {
    backgroundColor: colors.danger,
  },
  dotNa: {
    backgroundColor: colors.border,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
