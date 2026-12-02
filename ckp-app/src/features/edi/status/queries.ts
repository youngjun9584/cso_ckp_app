/**
 * 당월 거래처별 EDI 등록 현황 조회 (React Query).
 * 관리자가 외부 화면에서 사진을 지울 수 있으므로 화면에 들어올 때·앱이 다시 활성화될 때마다 서버를 다시 읽는다(staleTime 0).
 * 제출 성공·월 중복 거절 뒤에는 invalidateEdiClientStatus 로 새로 고친다.
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { getApi, type EdiClientMonthStatusItem, type EdiClientMonthStatusResponse } from '@/lib/api';

export const EDI_CLIENT_STATUS_QUERY_KEY = ['edi', 'client-status'] as const;

export function useEdiClientMonthStatus(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: EDI_CLIENT_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => getApi().getEdiClientMonthStatus({ signal }),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    enabled: options.enabled ?? true,
  });
}

export function invalidateEdiClientStatus(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: EDI_CLIENT_STATUS_QUERY_KEY });
}

/** 거래처 idx → 현황 항목 (조회 전·실패면 빈 Map — "모름"이지 "미등록"이 아니다) */
export function statusByClient(data: EdiClientMonthStatusResponse | undefined): Map<number, EdiClientMonthStatusItem> {
  const map = new Map<number, EdiClientMonthStatusItem>();
  for (const item of data?.items ?? []) map.set(item.clientIdx, item);
  return map;
}

export const MONTH_REGISTERED_PICKER_MESSAGE = '이번 달 EDI가 이미 등록된 거래처입니다.';
export const MONTH_REGISTERED_STEP_MESSAGE = '이번 달 EDI가 이미 등록된 거래처입니다. 다른 거래처를 선택하거나, 등록한 사진이 모두 삭제된 뒤 다시 등록해 주세요.';
