import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { AppHeader, Button, Screen, SegmentedControl, useContentLayout } from '@/components/ui';
import { EdiHistoryList } from '@/features/edi/history';
import { ClientStatusList } from '@/features/edi/status';
import { spacing } from '@/theme';

type EdiView = 'status' | 'history';

const VIEWS: readonly { value: EdiView; label: string }[] = [
  { value: 'status', label: '당월 거래처 현황' },
  { value: 'history', label: '등록 내역' },
];

/**
 * EDI 탭 첫 화면: '당월 거래처 현황'(이번 달 업무 — 내 거래처 중 어디를 제출했고 어디가 남았는지) 과
 * '등록 내역'(기존 — 등록월별 제출 건, 과거 월 조회, 상세 진입) 을 상단 탭으로 나눈다.
 */
export default function EdiTabScreen() {
  const [view, setView] = useState<EdiView>('status');
  const { contentStyle } = useContentLayout();

  // navigate: 이미 새 등록 화면이 맨 위면 그 화면을 쓴다 → 빠르게 두 번 눌러도 작성 화면이 두 개 쌓이지 않는다
  const openNew = () => router.navigate('/edi/new');

  return (
    <Screen padded={false} header={<AppHeader title="EDI" right={<Button title="새 EDI 등록" icon="add" size="sm" onPress={openNew} />} />}>
      <View style={[contentStyle, styles.switcher]}>
        <SegmentedControl options={VIEWS} value={view} onChange={setView} accessibilityLabel="EDI 화면 선택" />
      </View>
      {view === 'status' ? <ClientStatusList /> : <EdiHistoryList onNew={openNew} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  switcher: {
    paddingTop: spacing.md,
  },
});
