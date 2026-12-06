/**
 * /v1/sales — 매출 확인 (DESIGN §2.6, §5.5). 모두 인증 필요. 내 매출(sales.manager = 사용자 ID)만, 수수료 제외.
 *   GET /filters                                  → SalesFilterOptions (거래처명·제약사명·매출월 선택지)
 *   GET /monthly?hospital=&pharmacist=&from=&to=  → SalesMonthlyResponse (월별 합계, 기본 최근 12개월·최대 60개월)
 *   GET /monthly/:ym?hospital=&pharmacist=        → SalesMonthDetailResponse (한 달 상세: 거래처·제약사·제품별 합계)
 * sales 테이블이 없으면 503 SCHEMA_NOT_READY.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RouteOptions } from '../app.js';
import type { SalesFilterOptions, SalesMonthDetailResponse, SalesMonthlyResponse } from '../contract.js';
import { assertSalesReady, getMonthSalesDetail, getMonthlySales, getSalesFilterOptions, normalizeFilter, resolveRange } from '../domain/sales/sales.js';
import { parseInput } from '../lib/validation.js';
import { requireUser } from '../plugins/auth.js';

const text = z.string().trim().max(200, '200자 이하로 입력해 주세요.').optional();
const ymText = z.string().trim().optional();

const FilterQuery = z.object({ hospital: text, pharmacist: text });
const MonthlyQuery = FilterQuery.extend({ from: ymText, to: ymText });
const YmParams = z.object({ ym: z.string().trim() });

export default async function salesRoutes(app: FastifyInstance, opts: RouteOptions): Promise<void> {
  const { db, capabilities, clock } = opts.deps;

  app.get('/filters', { onRequest: app.authenticate }, async (request): Promise<SalesFilterOptions> => {
    assertSalesReady(capabilities);
    return getSalesFilterOptions(db, requireUser(request).usrId);
  });

  app.get('/monthly', { onRequest: app.authenticate }, async (request): Promise<SalesMonthlyResponse> => {
    assertSalesReady(capabilities);
    const query = parseInput(MonthlyQuery, request.query);
    const range = resolveRange(clock.now(), query.from || undefined, query.to || undefined);
    return getMonthlySales(db, requireUser(request).usrId, normalizeFilter(query), range);
  });

  app.get('/monthly/:ym', { onRequest: app.authenticate }, async (request): Promise<SalesMonthDetailResponse> => {
    assertSalesReady(capabilities);
    const { ym } = parseInput(YmParams, request.params);
    const query = parseInput(FilterQuery, request.query);
    return getMonthSalesDetail(db, requireUser(request).usrId, ym, normalizeFilter(query));
  });
}
