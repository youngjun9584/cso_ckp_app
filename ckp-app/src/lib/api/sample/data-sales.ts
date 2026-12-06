/**
 * 샘플 매출 (public.sales 흉내). 서버 domain/sales/sales.ts 와 같은 규칙으로 집계한다:
 * 매출액 = 단가 × 수량(수수료 없음), 매출월 'YYYY-MM', 거래처·제약사는 행의 이름을 앞뒤 공백만 지워 정확히 비교.
 * 당월(KST)부터 거슬러 올라가며 결정적으로 만든다.
 */
import type { SalesFilter, SalesFilterOptions, SalesLineItem, SalesMonthDetailResponse, SalesMonthItem, SalesMonthlyResponse, SalesTotal } from '../contract';
import { SAMPLE_MEDICINES } from './data-medicines';
import { addMonths, kstYm } from '@/lib/kst';

export interface SampleSalesRow {
  owner: string;
  hospitalName: string;
  pharmacistName: string;
  medicineName: string;
  unitPrice: number;
  quantity: number;
  ym: string;
}

/** 결정적 난수 (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Plan {
  owner: string;
  hospital: string;
  companies: string[];
  months: number;
  skip?: number[];
}

const PLANS: Plan[] = [
  { owner: 'ckp_demo', hospital: '서울바른내과의원', companies: ['CKP제약', '한결제약'], months: 14 },
  { owner: 'ckp_demo', hospital: '한빛정형외과의원', companies: ['한결제약', '온유제약'], months: 14, skip: [3, 4] },
  { owner: 'ckp_demo', hospital: '연세사랑소아청소년과의원', companies: ['다온약품'], months: 9 },
  { owner: 'ckp_demo', hospital: '온누리가정의학과의원', companies: ['CKP제약', '새빛바이오', '청명약품'], months: 14 },
  { owner: 'ckp_demo', hospital: '새봄산부인과의원', companies: ['온유제약'], months: 5 },
  // 거래처 목록에는 없는 옛 거래처명 — 7개월 전까지만 매출이 있다
  { owner: 'ckp_demo', hospital: '옛둔산가정의학과', companies: ['새빛바이오'], months: 14, skip: [0, 1, 2, 3, 4, 5, 6] },
];

export function buildSampleSales(currentYm: string): SampleSalesRow[] {
  const rand = rng(20261206);
  const products = SAMPLE_MEDICINES.filter((m) => m.price !== null && m.price > 0);
  const byCompany = new Map<string, typeof products>();
  for (const p of products) {
    const key = p.company ?? '';
    const list = byCompany.get(key);
    if (list) list.push(p);
    else byCompany.set(key, [p]);
  }
  const rows: SampleSalesRow[] = [];
  for (const plan of PLANS) {
    for (let back = 0; back < plan.months; back++) {
      if (plan.skip?.includes(back)) continue;
      const ym = addMonths(currentYm, -back);
      for (const company of plan.companies) {
        const list = byCompany.get(company) ?? [];
        if (list.length === 0) continue;
        const n = Math.min(list.length, 2 + Math.floor(rand() * 3));
        for (let i = 0; i < n; i++) {
          const product = list[(i * 3 + back) % list.length]!;
          rows.push({
            owner: plan.owner,
            hospitalName: plan.hospital,
            pharmacistName: company,
            medicineName: product.name,
            unitPrice: product.price ?? 0,
            quantity: 10 + Math.floor(rand() * 290),
            ym,
          });
        }
      }
    }
  }
  return rows;
}

export const SAMPLE_SALES: SampleSalesRow[] = buildSampleSales(kstYm());

const byteCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function matches(row: SampleSalesRow, filter: SalesFilter): boolean {
  if (filter.hospital !== null && row.hospitalName.trim() !== filter.hospital) return false;
  if (filter.pharmacist !== null && row.pharmacistName.trim() !== filter.pharmacist) return false;
  return true;
}

function totalOf(rows: readonly SampleSalesRow[]): SalesTotal {
  let amount = 0;
  let quantity = 0;
  for (const r of rows) {
    amount += r.unitPrice * r.quantity;
    quantity += r.quantity;
  }
  return { amount: Math.round(amount), quantity, lines: rows.length };
}

function sumTotals(items: readonly SalesTotal[]): SalesTotal {
  return items.reduce((t, i) => ({ amount: t.amount + i.amount, quantity: t.quantity + i.quantity, lines: t.lines + i.lines }), { amount: 0, quantity: 0, lines: 0 });
}

export function sampleSalesFilterOptions(rows: readonly SampleSalesRow[]): SalesFilterOptions {
  return {
    hospitals: [...new Set(rows.map((r) => r.hospitalName.trim()).filter(Boolean))].sort(byteCompare),
    pharmacists: [...new Set(rows.map((r) => r.pharmacistName.trim()).filter(Boolean))].sort(byteCompare),
    months: [...new Set(rows.map((r) => r.ym))].sort(byteCompare).reverse(),
  };
}

export function sampleMonthlySales(rows: readonly SampleSalesRow[], filter: SalesFilter, from: string, to: string): SalesMonthlyResponse {
  const hit = rows.filter((r) => matches(r, filter) && r.ym >= from && r.ym <= to);
  const months = [...new Set(hit.map((r) => r.ym))].sort(byteCompare).reverse();
  const items: SalesMonthItem[] = months.map((ym) => ({ ym, ...totalOf(hit.filter((r) => r.ym === ym)) }));
  return { filter, from, to, items, total: sumTotals(items) };
}

export function sampleMonthSalesDetail(rows: readonly SampleSalesRow[], ym: string, filter: SalesFilter): SalesMonthDetailResponse {
  const hit = rows.filter((r) => matches(r, filter) && r.ym === ym);
  const groups = new Map<string, SampleSalesRow[]>();
  for (const r of hit) {
    const key = `${r.hospitalName.trim()}\u0000${r.pharmacistName.trim()}\u0000${r.medicineName.trim()}\u0000${r.unitPrice}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  const items: SalesLineItem[] = [...groups.entries()]
    .map(([key, list]) => {
      const [hospitalName = '', pharmacistName = '', medicineName = ''] = key.split('\u0000');
      return { hospitalName, pharmacistName, medicineName, unitPrice: list[0]?.unitPrice ?? 0, ...totalOf(list) };
    })
    .sort((a, b) => byteCompare(a.hospitalName, b.hospitalName) || byteCompare(a.pharmacistName, b.pharmacistName) || byteCompare(a.medicineName, b.medicineName) || a.unitPrice - b.unitPrice);
  return { ym, filter, items, total: sumTotals(items) };
}
