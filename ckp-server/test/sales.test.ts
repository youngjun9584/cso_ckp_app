/**
 * /v1/sales — 매출 확인 (domain/sales/sales.ts)
 * 시계: 2026-06-10 03:00 UTC → 당월(KST) 2026-06. 시드(dev-seed buildSales)는 당월부터 거슬러 올라가며 ckp_demo / ckp_md5 매출을 넣는다.
 * 기대값은 응답을 믿지 않고 sales 테이블 원본 행을 읽어 JS 로 다시 계산해 비교한다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, SalesFilterOptions, SalesMonthDetailResponse, SalesMonthlyResponse } from '../src/contract.js';
import { normalizeFilter, resolveRange } from '../src/domain/sales/sales.js';
import { createTestApp, type TestContext } from './helpers.js';

const NOW = '2026-06-10T03:00:00Z';

interface RawRow {
  hospital_name: string;
  medicine_name: string;
  medicine_pay: number;
  medicine_conut: number;
  manager: string;
  red_date: string;
  pharmacist_name: string;
}

let t: TestContext;
let raw: RawRow[] = [];

async function get<T>(usrId: string, url: string, expectStatus = 200): Promise<T> {
  const res = await t.app.inject({ method: 'GET', url, headers: await t.authHeaders(usrId) });
  expect(res.statusCode, `${url} → ${res.body}`).toBe(expectStatus);
  return res.json<T>();
}

const mine = (usrId: string) => raw.filter((r) => r.manager === usrId);
const amountOf = (rows: RawRow[]) => Math.round(rows.reduce((s, r) => s + r.medicine_pay * r.medicine_conut, 0));
const quantityOf = (rows: RawRow[]) => rows.reduce((s, r) => s + r.medicine_conut, 0);
const byteSort = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

beforeAll(async () => {
  t = await createTestApp({ now: NOW });
  const { rows } = await t.db.query<RawRow>(
    `SELECT hospital_name, medicine_name, medicine_pay::float8 AS medicine_pay, medicine_conut::float8 AS medicine_conut, manager, red_date, pharmacist_name FROM public.sales`,
  );
  raw = rows;
  expect(raw.length).toBeGreaterThan(50);
}, 90_000);

afterAll(async () => {
  await t.close();
});

describe('GET /v1/sales/filters', () => {
  it('내 매출 행의 거래처명·제약사명(바이트순)·매출월(최신순)만 돌려준다', async () => {
    const f = await get<SalesFilterOptions>('ckp_demo', '/v1/sales/filters');
    const rows = mine('ckp_demo');
    expect(f.hospitals).toEqual([...new Set(rows.map((r) => r.hospital_name.trim()))].sort(byteSort));
    expect(f.pharmacists).toEqual([...new Set(rows.map((r) => r.pharmacist_name.trim()))].sort(byteSort));
    expect(f.months).toEqual([...new Set(rows.map((r) => r.red_date))].sort().reverse());
    // 거래처 테이블에 없는 옛 거래처명도 매출 행에 있으면 그대로 나온다
    expect(f.hospitals).toContain('옛둔산가정의학과');
    expect(f.months[0]).toBe('2026-06');
    // 다른 담당자(ckp_md5)의 거래처는 보이지 않는다
    expect(f.hospitals).not.toContain('청주바른내과');
  });

  it('다른 담당자는 자기 매출의 선택지만 본다', async () => {
    const f = await get<SalesFilterOptions>('ckp_md5', '/v1/sales/filters');
    expect(f.hospitals).toEqual(['청주바른내과']);
    expect(f.pharmacists.sort(byteSort)).toEqual([...new Set(mine('ckp_md5').map((r) => r.pharmacist_name))].sort(byteSort));
  });
});

describe('GET /v1/sales/monthly', () => {
  it('기본 범위는 당월까지 최근 12개월이고, 월별 합계 = 단가×수량 합(수수료 제외)', async () => {
    const res = await get<SalesMonthlyResponse>('ckp_demo', '/v1/sales/monthly');
    expect(res.from).toBe('2025-07');
    expect(res.to).toBe('2026-06');
    expect(res.filter).toEqual({ hospital: null, pharmacist: null });
    const rows = mine('ckp_demo').filter((r) => r.red_date >= '2025-07' && r.red_date <= '2026-06');
    const months = [...new Set(rows.map((r) => r.red_date))].sort().reverse();
    expect(res.items.map((i) => i.ym)).toEqual(months);
    for (const item of res.items) {
      const m = rows.filter((r) => r.red_date === item.ym);
      expect(item.amount).toBe(amountOf(m));
      expect(item.quantity).toBe(quantityOf(m));
      expect(item.lines).toBe(m.length);
      expect(Object.keys(item).sort()).toEqual(['amount', 'lines', 'quantity', 'ym']);
    }
    expect(res.total.amount).toBe(res.items.reduce((s, i) => s + i.amount, 0));
    expect(res.total.lines).toBe(rows.length);
    // 시드에는 13·14개월 전 매출도 있어 범위 밖이 잘리는지 확인된다
    expect(mine('ckp_demo').some((r) => r.red_date < '2025-07')).toBe(true);
  });

  it('거래처·제약사 필터는 공백을 제외한 정확한 이름으로 좁힌다', async () => {
    const q = (h: string, p?: string) =>
      `/v1/sales/monthly?hospital=${encodeURIComponent(h)}${p ? `&pharmacist=${encodeURIComponent(p)}` : ''}&from=2025-01&to=2026-06`;
    const byHospital = await get<SalesMonthlyResponse>('ckp_demo', q('  대덕종합병원 '));
    expect(byHospital.filter).toEqual({ hospital: '대덕종합병원', pharmacist: null });
    const rows = mine('ckp_demo').filter((r) => r.hospital_name === '대덕종합병원' && r.red_date >= '2025-01');
    expect(byHospital.total.amount).toBe(amountOf(rows));
    expect(byHospital.total.lines).toBe(rows.length);

    const both = await get<SalesMonthlyResponse>('ckp_demo', q('대덕종합병원', '동진약품'));
    const rows2 = rows.filter((r) => r.pharmacist_name === '동진약품');
    expect(rows2.length).toBeGreaterThan(0);
    expect(rows2.length).toBeLessThan(rows.length);
    expect(both.total.amount).toBe(amountOf(rows2));
    expect(both.items.every((i) => i.lines > 0)).toBe(true);

    // 부분 일치는 없다 → 빈 결과
    const partial = await get<SalesMonthlyResponse>('ckp_demo', q('대덕'));
    expect(partial.items).toEqual([]);
    expect(partial.total).toEqual({ amount: 0, quantity: 0, lines: 0 });
  });

  it('다른 담당자의 매출은 이름을 지정해도 보이지 않는다', async () => {
    const res = await get<SalesMonthlyResponse>('ckp_md5', `/v1/sales/monthly?hospital=${encodeURIComponent('서울튼튼내과의원')}`);
    expect(res.items).toEqual([]);
    const own = await get<SalesMonthlyResponse>('ckp_md5', '/v1/sales/monthly');
    expect(own.total.amount).toBe(amountOf(mine('ckp_md5')));
  });

  it('from/to 검증: 형식 오류·역순·60개월 초과는 400', async () => {
    const bad = async (qs: string, field: string) => {
      const body = await get<ApiErrorBody>('ckp_demo', `/v1/sales/monthly?${qs}`, 400);
      expect(body.error.code).toBe('VALIDATION_FAILED');
      expect(body.error.fields).toHaveProperty(field);
    };
    await bad('from=2026-6', 'from');
    await bad('to=202606', 'to');
    await bad('from=2026-05&to=2026-04', 'from');
    await bad('from=2020-01&to=2026-06', 'from');
    // 60개월 정확히는 허용
    const ok = await get<SalesMonthlyResponse>('ckp_demo', '/v1/sales/monthly?from=2021-07&to=2026-06');
    expect(ok.from).toBe('2021-07');
  });

  it('resolveRange: 한쪽만 주면 그 기준으로 12개월', () => {
    const now = new Date(NOW);
    expect(resolveRange(now, undefined, undefined)).toEqual({ from: '2025-07', to: '2026-06' });
    expect(resolveRange(now, '2025-01', undefined)).toEqual({ from: '2025-01', to: '2025-12' });
    expect(resolveRange(now, undefined, '2025-03')).toEqual({ from: '2024-04', to: '2025-03' });
    expect(normalizeFilter({ hospital: '  ', pharmacist: ' 한결제약 ' })).toEqual({ hospital: null, pharmacist: '한결제약' });
  });
});

describe('GET /v1/sales/monthly/:ym', () => {
  it('한 달 상세는 거래처→제약사→제품→약가 순으로 묶이고 합계가 월 합계와 같다', async () => {
    const monthly = await get<SalesMonthlyResponse>('ckp_demo', '/v1/sales/monthly');
    const ym = monthly.items[0]!.ym;
    const detail = await get<SalesMonthDetailResponse>('ckp_demo', `/v1/sales/monthly/${ym}`);
    expect(detail.ym).toBe(ym);
    const { ym: _ym, ...monthTotal } = monthly.items[0]!;
    expect(detail.total).toEqual(monthTotal);
    const rows = mine('ckp_demo').filter((r) => r.red_date === ym);
    const keys = rows.map((r) => `${r.hospital_name}\u0000${r.pharmacist_name}\u0000${r.medicine_name}\u0000${r.medicine_pay}`);
    expect(detail.items.length).toBe(new Set(keys).size);
    const sorted = [...detail.items].sort(
      (a, b) => byteSort(a.hospitalName, b.hospitalName) || byteSort(a.pharmacistName, b.pharmacistName) || byteSort(a.medicineName, b.medicineName) || a.unitPrice - b.unitPrice,
    );
    expect(detail.items).toEqual(sorted);
    for (const line of detail.items) {
      const m = rows.filter((r) => r.hospital_name === line.hospitalName && r.pharmacist_name === line.pharmacistName && r.medicine_name === line.medicineName && r.medicine_pay === line.unitPrice);
      expect(m.length).toBe(line.lines);
      expect(line.amount).toBe(amountOf(m));
      expect(line.quantity).toBe(quantityOf(m));
      expect(line.unitPrice).toBeGreaterThan(0);
      expect(Object.keys(line).sort()).toEqual(['amount', 'hospitalName', 'lines', 'medicineName', 'pharmacistName', 'quantity', 'unitPrice']);
    }
  });

  it('필터를 적용한 상세, 매출 없는 달, 잘못된 연월', async () => {
    const filtered = await get<SalesMonthDetailResponse>('ckp_demo', `/v1/sales/monthly/2026-06?pharmacist=${encodeURIComponent('한결제약')}`);
    expect(filtered.items.length).toBeGreaterThan(0);
    expect(filtered.items.every((i) => i.pharmacistName === '한결제약')).toBe(true);
    const empty = await get<SalesMonthDetailResponse>('ckp_demo', '/v1/sales/monthly/2019-01');
    expect(empty.items).toEqual([]);
    expect(empty.total).toEqual({ amount: 0, quantity: 0, lines: 0 });
    const bad = await get<ApiErrorBody>('ckp_demo', '/v1/sales/monthly/2026-13', 400);
    expect(bad.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('공통', () => {
  it('인증 없이는 401', async () => {
    for (const url of ['/v1/sales/filters', '/v1/sales/monthly', '/v1/sales/monthly/2026-06']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(401);
    }
  });

  it('sales 테이블이 없으면 503 SCHEMA_NOT_READY', async () => {
    const caps = t.app.deps.capabilities;
    const before = caps.salesTable;
    caps.salesTable = false;
    try {
      for (const url of ['/v1/sales/filters', '/v1/sales/monthly', '/v1/sales/monthly/2026-06']) {
        const body = await get<ApiErrorBody>('ckp_demo', url, 503);
        expect(body.error.code).toBe('SCHEMA_NOT_READY');
        expect(body.error.message).toContain('매출');
      }
    } finally {
      caps.salesTable = before;
    }
  });
});
