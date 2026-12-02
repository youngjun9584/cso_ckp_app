/**
 * 당월(KST 등록월) 거래처별 EDI 등록 현황 + 거래처별 당월 중복 제출 방지 (같은 판정 로직을 둘이 함께 쓴다).
 *
 * 거래처 식별 (DESIGN §2.5, §5.7)
 *  - 앱 제출 건: ckp_app_edi_submission.client_idx = 내 거래처 idx. 제출한 사용자(usr_id)는 보지 않는다 →
 *    같은 달에 거래처가 인계(mannager_by_hospital.user_id 변경, idx 유지)되어도 이전 담당자의 유효 사진이 그대로 "등록 완료"로 잡힌다.
 *  - 이전 방식 등록분(앱 제출에 속하지 않은 edi 행): 같은 edi.user_id + 정규화(공백·대소문자)한 hospital_name = 거래처명.
 *    다른 담당자의 edi 행은 이름만으로는 같은 거래처라고 볼 근거가 없어 맞추지 않는다(이름만 같은 다른 병원 가능).
 *  - 거래처 삭제 후 재등록(idx 변경)·사업자번호(선택 입력)로는 이어 붙이지 않는다 — 운영에서 따로 확인할 사례.
 * 유효 사진: edi 행이 실제로 남아 있고(삭제요청 deal_type 도 포함) reg_ymd 가 당월이며 관리자 복사본(is_copy)이 아닌 것.
 *  제출 헤더·photo_count 는 보지 않는다(관리자가 edi 행을 지우면 즉시 미등록이 되어 재등록할 수 있어야 한다).
 */
import type { Capabilities } from '../../db/schema-check.js';
import type { ClientApproval, EdiClientMonthStatusItem, EdiClientMonthStatusResponse } from '../../contract.js';
import type { Queryable } from '../../db/pool.js';
import { AppError } from '../../lib/errors.js';
import { currentYmKst, ymDateRange } from '../../lib/kst.js';
import { approvalOf, isSelectableForEdi, normalizedNameSql } from '../clients/clients.js';

export const MONTH_ALREADY_REGISTERED_MESSAGE =
  '이번 달에 이미 EDI를 등록한 거래처입니다. 거래처당 한 달에 한 번만 등록할 수 있으며, 등록한 사진이 모두 삭제되면 다시 등록할 수 있습니다.';

function copyFilter(caps: Capabilities): string {
  return caps.ediIsCopy ? 'AND COALESCE(e.is_copy, false) = false' : '';
}

/**
 * 거래처별 당월 유효 사진 수 (0인 거래처는 결과에 없음). clientIdxs 를 주면 그 거래처만 센다.
 * 한 번의 SQL 로 집계한다 — 거래처마다 따로 조회하지 않는다.
 */
export async function countValidPhotosByClient(
  q: Queryable,
  caps: Capabilities,
  usrId: string,
  ym: string,
  clientIdxs: number[] | null = null,
): Promise<Map<number, number>> {
  const { from, toExclusive } = ymDateRange(ym);
  const { rows } = await q.query<{ client_idx: number; photo_count: number }>(
    `WITH my AS (
       SELECT h.idx, ${normalizedNameSql('h.hospital')} AS norm
         FROM public.mannager_by_hospital h
        WHERE h.user_id = $1 AND ($4::int[] IS NULL OR h.idx = ANY($4::int[]))
     ),
     app_rows AS (
       SELECT s.client_idx, e.idx AS edi_idx
         FROM public.ckp_app_edi_submission s
         JOIN my ON my.idx = s.client_idx
         JOIN public.ckp_app_edi_submission_photo p ON p.submission_id = s.submission_id
         JOIN public.edi e ON e.idx = p.edi_idx
        WHERE e.reg_ymd >= $2::date AND e.reg_ymd < $3::date ${copyFilter(caps)}
     ),
     legacy_rows AS (
       SELECT my.idx AS client_idx, e.idx AS edi_idx
         FROM public.edi e
         JOIN my ON e.hospital_name IS NOT NULL AND my.norm = ${normalizedNameSql('e.hospital_name')}
        WHERE e.user_id = $1 AND e.reg_ymd >= $2::date AND e.reg_ymd < $3::date ${copyFilter(caps)}
          AND NOT EXISTS (SELECT 1 FROM public.ckp_app_edi_submission_photo x WHERE x.edi_idx = e.idx)
     )
     SELECT u.client_idx, count(DISTINCT u.edi_idx)::int AS photo_count
       FROM (SELECT * FROM app_rows UNION ALL SELECT * FROM legacy_rows) u
      GROUP BY u.client_idx`,
    [usrId, from, toExclusive, clientIdxs],
  );
  return new Map(rows.map((r) => [r.client_idx, r.photo_count]));
}

export interface MonthStatusOptions {
  approvalRequiredForEdi: boolean;
}

interface ClientRow {
  idx: number;
  hospital: string | null;
  approval: boolean | null;
}

/** GET /v1/edi/client-status — 로그인 사용자의 거래처 전체 + 당월 집계 */
export async function getClientMonthStatus(
  q: Queryable,
  caps: Capabilities,
  usrId: string,
  now: Date,
  opts: MonthStatusOptions,
): Promise<EdiClientMonthStatusResponse> {
  const ym = currentYmKst(now);
  const [clients, counts] = await Promise.all([
    q.query<ClientRow>(
      `SELECT idx, hospital::text AS hospital, approval FROM public.mannager_by_hospital
        WHERE user_id = $1 ORDER BY hospital COLLATE "C", idx`,
      [usrId],
    ),
    countValidPhotosByClient(q, caps, usrId, ym),
  ]);

  const items: EdiClientMonthStatusItem[] = [];
  const summary = { total: 0, registered: 0, unregistered: 0, excluded: 0 };
  for (const c of clients.rows) {
    const name = c.hospital?.trim() ?? '';
    const approval: ClientApproval = approvalOf(c.approval);
    const selectable = isSelectableForEdi(c.approval, opts.approvalRequiredForEdi) && name !== '';
    const photoCount = counts.get(c.idx) ?? 0;
    const state = photoCount > 0 ? 'registered' : 'unregistered';
    if (selectable) {
      summary.total += 1;
      if (state === 'registered') summary.registered += 1;
      else summary.unregistered += 1;
    } else {
      summary.excluded += 1;
    }
    items.push({ clientIdx: c.idx, clientName: name, approval, selectableForEdi: selectable, state, photoCount });
  }
  return { ym, summary, items };
}

/** 제출 트랜잭션: 같은 거래처·같은 달 제출을 직렬화한다 (Idempotency 잠금 다음에 잡는다) */
export async function lockClientMonth(q: Queryable, clientIdx: number, ym: string): Promise<void> {
  await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ckp-edi-client-month:${clientIdx}:${ym}`]);
}

/** 당월 유효 사진이 1장이라도 남아 있으면 409 EDI_MONTH_ALREADY_REGISTERED */
export async function assertClientNotRegisteredThisMonth(
  q: Queryable,
  caps: Capabilities,
  usrId: string,
  clientIdx: number,
  ym: string,
): Promise<void> {
  const counts = await countValidPhotosByClient(q, caps, usrId, ym, [clientIdx]);
  const photoCount = counts.get(clientIdx) ?? 0;
  if (photoCount > 0) {
    throw new AppError('EDI_MONTH_ALREADY_REGISTERED', MONTH_ALREADY_REGISTERED_MESSAGE, {
      fields: { clientIdx: MONTH_ALREADY_REGISTERED_MESSAGE },
      details: { clientIdx, ym, photoCount },
    });
  }
}
