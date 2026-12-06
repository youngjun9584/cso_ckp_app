/** 매출 확인 조회 (GET /v1/sales/filters, /monthly, /monthly/:ym) */
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { getApi, type SalesFilter } from '@/lib/api';
import { addMonths, kstYm } from '@/lib/kst';

/** 기간 선택지: 당월(KST)까지 최근 N개월 */
export type SalesPeriod = '6' | '12' | '24';

export const PERIOD_OPTIONS: readonly { value: SalesPeriod; label: string }[] = [
  { value: '6', label: '최근 6개월' },
  { value: '12', label: '최근 12개월' },
  { value: '24', label: '최근 24개월' },
];

export function periodRange(period: SalesPeriod, now: Date = new Date()): { from: string; to: string } {
  const to = kstYm(now);
  return { from: addMonths(to, -(Number(period) - 1)), to };
}

/** from..to 사이 모든 연월 (최신순) — 매출이 없는 달도 0 으로 보여 주기 위해 */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ym = to; ym >= from; ym = addMonths(ym, -1)) {
    out.push(ym);
    if (out.length > 120) break;
  }
  return out;
}

export const salesKeys = {
  all: ['sales'] as const,
  filters: ['sales', 'filters'] as const,
  monthly: (filter: SalesFilter, from: string, to: string) => ['sales', 'monthly', { ...filter, from, to }] as const,
  detail: (ym: string, filter: SalesFilter) => ['sales', 'detail', ym, filter] as const,
};

export function useSalesFilterOptions() {
  return useQuery({
    queryKey: salesKeys.filters,
    queryFn: ({ signal }) => getApi().getSalesFilterOptions({ signal }),
    staleTime: 5 * 60_000,
  });
}

export function useMonthlySales(filter: SalesFilter, from: string, to: string) {
  return useQuery({
    queryKey: salesKeys.monthly(filter, from, to),
    queryFn: ({ signal }) =>
      getApi().getMonthlySales({ hospital: filter.hospital ?? undefined, pharmacist: filter.pharmacist ?? undefined, from, to }, { signal }),
    staleTime: 60_000,
    // 필터를 바꾸는 동안 이전 결과를 유지해 화면이 깜빡이지 않게 한다
    placeholderData: keepPreviousData,
  });
}

export function useSalesMonthDetail(ym: string, filter: SalesFilter) {
  return useQuery({
    queryKey: salesKeys.detail(ym, filter),
    queryFn: ({ signal }) => getApi().getMonthSalesDetail(ym, { hospital: filter.hospital ?? undefined, pharmacist: filter.pharmacist ?? undefined }, { signal }),
    staleTime: 60_000,
    enabled: /^\d{4}-\d{2}$/.test(ym),
  });
}
