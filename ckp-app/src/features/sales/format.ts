import type { SalesFilter } from '@/lib/api';
import { formatNumber } from '@/lib/format';

/** 1234567 → '1,234,567원' */
export function formatWon(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '';
  return `${formatNumber(Math.round(amount))}원`;
}

/** 수량: 정수면 그대로, 소수면 소수 첫째 자리까지 */
export function formatQuantity(quantity: number | null | undefined): string {
  if (quantity === null || quantity === undefined || !Number.isFinite(quantity)) return '';
  return formatNumber(Math.round(quantity * 10) / 10);
}

/** 적용 중인 필터 요약: '전체 거래처 · 전체 제약사' / '서울튼튼내과의원 · 한결제약' */
export function filterSummary(filter: SalesFilter): string {
  return `${filter.hospital ?? '전체 거래처'} · ${filter.pharmacist ?? '전체 제약사'}`;
}

/** 화면 이동 파라미터 → 필터 (빈 문자열·없음 = 전체) */
export function filterFromParams(params: { hospital?: string | string[]; pharmacist?: string | string[] }): SalesFilter {
  const one = (v: string | string[] | undefined) => {
    const s = Array.isArray(v) ? v[0] : v;
    const t = (s ?? '').trim();
    return t === '' ? null : t;
  };
  return { hospital: one(params.hospital), pharmacist: one(params.pharmacist) };
}
