/**
 * 매출 확인 (DESIGN §2.6, §5.5) — public.sales 조회 전용.
 *  - 범위: sales.manager = 로그인 사용자 ID 인 행만. 다른 담당자의 매출은 어떤 조건으로도 보이지 않는다.
 *  - 매출액 = medicine_pay(단가) × medicine_conut(수량). 수수료 컬럼(fees_*, insert_fees)은 읽지 않는다.
 *  - 매출월 = red_date 'YYYY-MM' 문자열(관리자 화면도 이 값으로 월을 고른다). reg_ymd(올린 날짜)는 쓰지 않는다.
 *  - 거래처·제약사 필터는 매출 행의 hospital_name / pharmacist_name 을 앞뒤 공백만 지워 정확히 비교한다
 *    (거래처 테이블·의약품 테이블과 연결하지 않는다 — 옛 이름으로 올라온 매출도 그대로 보인다).
 *  - 집계는 모두 SQL GROUP BY 한 번으로 끝낸다(월·행마다 따로 조회하지 않는다).
 */
import type { SalesFilter, SalesFilterOptions, SalesLineItem, SalesMonthDetailResponse, SalesMonthItem, SalesMonthlyResponse, SalesTotal } from '../../contract.js';
import type { Queryable } from '../../db/pool.js';
import type { Capabilities } from '../../db/schema-check.js';
import { AppError } from '../../lib/errors.js';
import { currentYmKst, isValidYm, ymAdd, ymDiff } from '../../lib/kst.js';

export const SALES_NOT_READY_MESSAGE = '매출 데이터 테이블이 준비되지 않아 매출을 조회할 수 없습니다. 관리자에게 문의해 주세요.';
export const SALES_RANGE_MESSAGE = '조회 시작 월은 종료 월보다 늦을 수 없습니다.';
export const SALES_SPAN_MESSAGE = `한 번에 최대 ${60}개월까지 조회할 수 있습니다.`;
export const SALES_YM_MESSAGE = '연월 형식이 올바르지 않습니다. (예: 2026-09)';

/** 기본 조회 범위: 당월(KST)까지 최근 12개월 */
export const DEFAULT_MONTHS = 12;
export const MAX_MONTHS = 60;

/** red_date 가 'YYYY-MM' 꼴인 행만 월 집계에 넣는다 (운영 데이터는 모두 7자지만 방어) */
const YM_ROW = `s.red_date ~ '^[0-9]{4}-[0-9]{2}$'`;

export function assertSalesReady(caps: Capabilities): void {
  if (!caps.salesTable) throw new AppError('SCHEMA_NOT_READY', SALES_NOT_READY_MESSAGE);
}

export interface SalesRange {
  from: string;
  to: string;
}

/** from/to 보정·검증. 둘 다 없으면 최근 12개월, 하나만 있으면 그 기준으로 12개월 */
export function resolveRange(now: Date, from: string | undefined, to: string | undefined): SalesRange {
  if (from !== undefined && !isValidYm(from)) throw new AppError('VALIDATION_FAILED', SALES_YM_MESSAGE, { fields: { from: SALES_YM_MESSAGE } });
  if (to !== undefined && !isValidYm(to)) throw new AppError('VALIDATION_FAILED', SALES_YM_MESSAGE, { fields: { to: SALES_YM_MESSAGE } });
  const end = to ?? (from ? ymAdd(from, DEFAULT_MONTHS - 1) : currentYmKst(now));
  const start = from ?? ymAdd(end, -(DEFAULT_MONTHS - 1));
  if (start > end) throw new AppError('VALIDATION_FAILED', SALES_RANGE_MESSAGE, { fields: { from: SALES_RANGE_MESSAGE } });
  if (ymDiff(end, start) >= MAX_MONTHS) throw new AppError('VALIDATION_FAILED', SALES_SPAN_MESSAGE, { fields: { from: SALES_SPAN_MESSAGE } });
  return { from: start, to: end };
}

/** 필터 값 정리: 공백만이면 null */
export function normalizeFilter(input: { hospital?: string | null; pharmacist?: string | null }): SalesFilter {
  const clean = (v: string | null | undefined) => {
    const t = (v ?? '').trim();
    return t === '' ? null : t;
  };
  return { hospital: clean(input.hospital), pharmacist: clean(input.pharmacist) };
}

/** WHERE 절 공통 부분: 내 행 + 거래처/제약사 필터 ($1 usrId, $2 hospital|null, $3 pharmacist|null) */
const OWN_ROWS = `s.manager = $1
      AND ($2::text IS NULL OR btrim(s.hospital_name) = $2::text)
      AND ($3::text IS NULL OR btrim(s.pharmacist_name) = $3::text)`;

const SUM_COLUMNS = `round(coalesce(sum(s.medicine_pay * s.medicine_conut), 0))::float8 AS amount,
       coalesce(sum(s.medicine_conut), 0)::float8 AS quantity,
       count(*)::int AS lines`;

interface TotalRow {
  amount: number;
  quantity: number;
  lines: number;
}

function toTotal(r: TotalRow): SalesTotal {
  return { amount: Math.round(Number(r.amount)), quantity: Number(r.quantity), lines: Number(r.lines) };
}

function sumTotals(items: readonly SalesTotal[]): SalesTotal {
  const t = { amount: 0, quantity: 0, lines: 0 };
  for (const i of items) {
    t.amount += i.amount;
    t.quantity += i.quantity;
    t.lines += i.lines;
  }
  t.quantity = Math.round(t.quantity * 1000) / 1000;
  return t;
}

/** GET /v1/sales/filters */
export async function getSalesFilterOptions(q: Queryable, usrId: string): Promise<SalesFilterOptions> {
  const { rows } = await q.query<{ hospitals: string[] | null; pharmacists: string[] | null; months: string[] | null }>(
    `SELECT
       (SELECT array_agg(v ORDER BY v COLLATE "C") FROM (SELECT DISTINCT btrim(s.hospital_name) AS v FROM public.sales s WHERE s.manager = $1 AND btrim(coalesce(s.hospital_name, '')) <> '') h) AS hospitals,
       (SELECT array_agg(v ORDER BY v COLLATE "C") FROM (SELECT DISTINCT btrim(s.pharmacist_name) AS v FROM public.sales s WHERE s.manager = $1 AND btrim(coalesce(s.pharmacist_name, '')) <> '') p) AS pharmacists,
       (SELECT array_agg(v ORDER BY v DESC) FROM (SELECT DISTINCT s.red_date AS v FROM public.sales s WHERE s.manager = $1 AND ${YM_ROW}) m) AS months`,
    [usrId],
  );
  const r = rows[0];
  return { hospitals: r?.hospitals ?? [], pharmacists: r?.pharmacists ?? [], months: r?.months ?? [] };
}

/** GET /v1/sales/monthly — 월별 합계(매출이 있는 달만, 최신순) */
export async function getMonthlySales(q: Queryable, usrId: string, filter: SalesFilter, range: SalesRange): Promise<SalesMonthlyResponse> {
  const { rows } = await q.query<TotalRow & { ym: string }>(
    `SELECT s.red_date AS ym, ${SUM_COLUMNS}
       FROM public.sales s
      WHERE ${OWN_ROWS}
        AND ${YM_ROW} AND s.red_date >= $4 AND s.red_date <= $5
      GROUP BY s.red_date
      ORDER BY s.red_date DESC`,
    [usrId, filter.hospital, filter.pharmacist, range.from, range.to],
  );
  const items: SalesMonthItem[] = rows.map((r) => ({ ym: r.ym, ...toTotal(r) }));
  return { filter, from: range.from, to: range.to, items, total: sumTotals(items) };
}

/** GET /v1/sales/monthly/:ym — 한 달 상세 (거래처 → 제약사 → 제품 → 약가). 약가(medicine_pay)가 다른 행은 따로 묶는다 */
export async function getMonthSalesDetail(q: Queryable, usrId: string, ym: string, filter: SalesFilter): Promise<SalesMonthDetailResponse> {
  if (!isValidYm(ym)) throw new AppError('VALIDATION_FAILED', SALES_YM_MESSAGE, { fields: { ym: SALES_YM_MESSAGE } });
  const { rows } = await q.query<TotalRow & { hospital: string; pharmacist: string; medicine: string; unit_price: number }>(
    `SELECT btrim(coalesce(s.hospital_name, '')) AS hospital,
            btrim(coalesce(s.pharmacist_name, '')) AS pharmacist,
            btrim(coalesce(s.medicine_name, '')) AS medicine,
            coalesce(s.medicine_pay, 0)::float8 AS unit_price,
            ${SUM_COLUMNS}
       FROM public.sales s
      WHERE ${OWN_ROWS} AND s.red_date = $4
      GROUP BY 1, 2, 3, 4
      ORDER BY btrim(coalesce(s.hospital_name, '')) COLLATE "C", btrim(coalesce(s.pharmacist_name, '')) COLLATE "C", btrim(coalesce(s.medicine_name, '')) COLLATE "C", coalesce(s.medicine_pay, 0)`,
    [usrId, filter.hospital, filter.pharmacist, ym],
  );
  const items: SalesLineItem[] = rows.map((r) => ({
    hospitalName: r.hospital,
    pharmacistName: r.pharmacist,
    medicineName: r.medicine,
    unitPrice: Number(r.unit_price),
    ...toTotal(r),
  }));
  return { ym, filter, items, total: sumTotals(items) };
}
