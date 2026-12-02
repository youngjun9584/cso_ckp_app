/**
 * 당월 거래처별 EDI 등록 현황(GET /v1/edi/client-status) + 거래처별 당월 중복 제출 방지 (domain/edi/month-status.ts)
 * 시계: 2026-06-10 03:00 UTC = 2026-06-10 12:00 KST → 등록월 2026-06, 대상 월 당월 2026-05 / 전월 2026-04 / 전전월 2026-03
 * 시드(ckp_demo, 이전 방식): A 서울튼튼내과의원 오늘 3장 / B 한빛소아청소년과의원 2일 전 2장(삭제요청 1 포함)+관리자 복사본 1장 /
 *                            C 대전연세정형외과 35일 전(5월) 1장 / D 미소가정의학과의원 1일 전 1장(월·시각 없음)
 *       (ckp_md5)          : X 청주바른내과 오늘 1장
 * ckp_demo 거래처 16곳 = 등록 대상 12곳(승인 9 + 미지정 3) + 승인 대기 4곳
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  EdiClientMonthStatusItem,
  EdiClientMonthStatusResponse,
  EdiSubmissionCreateResponse,
  EdiSubmissionDetail,
  EdiSubmissionListResponse,
} from '../src/contract.js';
import { createTestApp, type TestContext } from './helpers.js';
import { clientIdx, count, errorOf, photosOf, submitOk, submitRaw, uploadMany } from './edi-fixtures.js';

const NOW = '2026-06-10T03:00:00Z';
const DUP_CODE = 'EDI_MONTH_ALREADY_REGISTERED';

let t: TestContext;
let seoul: number; // ckp_demo, 승인, 이전 방식 3장(오늘)
let hanbit: number; // ckp_demo, 승인, 이전 방식 2장 + 복사본 1장(2일 전)
let yonsei: number; // ckp_demo, 승인, 이번 달 등록 없음(5월에 1장)
let saebom: number; // ckp_demo, 승인, 등록 없음
let daedeok: number; // ckp_demo, 승인, 등록 없음
let pending: number; // ckp_demo, 승인 대기
let seoulOfMd5: number; // ckp_md5, 승인, 이름만 같은 별개 병원
let cheongju: number; // ckp_md5, 승인, 이전 방식 1장(오늘)

async function status(usrId: string): Promise<EdiClientMonthStatusResponse> {
  const res = await t.app.inject({ method: 'GET', url: '/v1/edi/client-status', headers: await t.authHeaders(usrId) });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<EdiClientMonthStatusResponse>();
}

async function itemOf(usrId: string, idx: number): Promise<EdiClientMonthStatusItem> {
  const found = (await status(usrId)).items.find((i) => i.clientIdx === idx);
  if (!found) throw new Error(`현황에 거래처 없음: ${usrId}/${idx}`);
  return found;
}

async function submit(usrId: string, idx: number, n: number, targetYm = '2026-05', key?: string) {
  const ids = await uploadMany(t, usrId, n);
  return submitRaw(t, usrId, { clientIdx: idx, targetYm, photos: photosOf(ids) }, key ?? randomUUID());
}

async function submitAndExpectDuplicate(usrId: string, idx: number, n = 1, targetYm = '2026-05') {
  const before = await ediCount();
  const res = await submit(usrId, idx, n, targetYm);
  expect(res.statusCode, res.body).toBe(409);
  expect(errorOf(res).code).toBe(DUP_CODE);
  expect(await ediCount()).toBe(before);
  return errorOf(res);
}

const ediCount = () => count(t, 'SELECT count(*) AS n FROM public.edi');

/** 앱 제출 건의 edi 행을 모두 '삭제요청' 으로 표시 (관리자 검토 상태) */
async function markDeleteRequested(s: EdiSubmissionDetail): Promise<void> {
  await t.db.query("UPDATE public.edi SET deal_type = '삭제요청' WHERE idx = ANY($1::int[])", [s.photos.map((p) => p.ediIdx)]);
}

async function deleteEdi(idxs: (number | null)[]): Promise<void> {
  await t.db.query('DELETE FROM public.edi WHERE idx = ANY($1::int[])', [idxs]);
}

/** 이전 방식 등록분을 직접 넣는다 (관리자·웹에서 등록한 행) */
async function insertLegacy(usrId: string, hospital: string, regYmd: string, opts: { isCopy?: boolean; createAt?: string } = {}): Promise<number> {
  const { rows } = await t.db.query<{ idx: number }>(
    `INSERT INTO public.edi (deal_type, hospital_name, pharmacist, user_id, reg_ymd, month, is_ocr, print, move_month, aws_url, create_at, is_copy)
     VALUES ('기존', $1, '', $2, $3::date, '당월', false, false, false, 'https://example.com/legacy.jpg', $4, $5) RETURNING idx`,
    [hospital, usrId, regYmd, opts.createAt ?? `${regYmd} 10:00:00`, opts.isCopy ?? false],
  );
  return rows[0]!.idx;
}

beforeAll(async () => {
  t = await createTestApp({ now: NOW });
  seoul = await clientIdx(t, 'ckp_demo', '서울튼튼내과의원');
  hanbit = await clientIdx(t, 'ckp_demo', '한빛소아청소년과의원');
  yonsei = await clientIdx(t, 'ckp_demo', '대전연세정형외과');
  saebom = await clientIdx(t, 'ckp_demo', '새봄산부인과의원');
  daedeok = await clientIdx(t, 'ckp_demo', '대덕종합병원');
  pending = await clientIdx(t, 'ckp_demo', '참편한통증의학과');
  seoulOfMd5 = await clientIdx(t, 'ckp_md5', '서울튼튼내과의원');
  cheongju = await clientIdx(t, 'ckp_md5', '청주바른내과');
});

afterAll(async () => {
  await t?.close();
});

describe('GET /v1/edi/client-status — 당월 현황', () => {
  it('시드 기준: 등록월 2026-06, 등록 대상 12곳 중 완료 3곳(서울튼튼·한빛·미소가정), 승인 대기 4곳은 제외', async () => {
    const r = await status('ckp_demo');
    expect(r.ym).toBe('2026-06');
    expect(r.summary).toEqual({ total: 12, registered: 3, unregistered: 9, excluded: 4 });
    expect(r.items).toHaveLength(16);
    // 요약은 항목 전체에서 계산한 값과 같다 (검색·페이지는 앱에서만 하므로 숫자가 흔들리지 않는다)
    const selectable = r.items.filter((i) => i.selectableForEdi);
    expect(selectable).toHaveLength(12);
    expect(selectable.filter((i) => i.state === 'registered').map((i) => i.clientName).sort()).toEqual(['미소가정의학과의원', '서울튼튼내과의원', '한빛소아청소년과의원']);
    expect(r.items.filter((i) => !i.selectableForEdi).every((i) => i.approval === 'pending')).toBe(true);

    // 관리자 복사본은 세지 않는다: 한빛 = 2장(삭제요청 1장 포함), 서울튼튼 = 3장
    expect(await itemOf('ckp_demo', hanbit)).toMatchObject({ state: 'registered', photoCount: 2, approval: 'approved', selectableForEdi: true });
    expect(await itemOf('ckp_demo', seoul)).toMatchObject({ state: 'registered', photoCount: 3 });
    // 5월에만 등록한 대전연세는 6월 현황에서 미등록
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'unregistered', photoCount: 0 });
    // 응답에 다른 사용자·사진 정보는 없다
    expect(Object.keys(r.items[0]!).sort()).toEqual(['approval', 'clientIdx', 'clientName', 'photoCount', 'selectableForEdi', 'state']);
    // 거래처명 순 (hospital COLLATE "C")
    const names = r.items.map((i) => i.clientName);
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it('다른 사용자의 현황은 그 사용자의 거래처만: ckp_md5 는 청주바른(이전 방식 1장)만 완료, 이름만 같은 서울튼튼은 미등록', async () => {
    const r = await status('ckp_md5');
    expect(r.items.map((i) => i.clientName).sort()).toEqual(['공주우리병원', '서울튼튼내과의원', '청주바른내과']);
    expect(r.summary).toEqual({ total: 2, registered: 1, unregistered: 1, excluded: 1 });
    expect(await itemOf('ckp_md5', cheongju)).toMatchObject({ state: 'registered', photoCount: 1 });
    expect(await itemOf('ckp_md5', seoulOfMd5)).toMatchObject({ state: 'unregistered', photoCount: 0 });
  });

  it('인증 없으면 401', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/v1/edi/client-status' })).statusCode).toBe(401);
  });
});

describe('당월 중복 제출 방지 — 같은 거래처는 등록월에 한 번', () => {
  let first: EdiSubmissionDetail;

  it('6월에 5월 실적으로 3장 제출 → 완료 1곳 증가(사진 3장 = 거래처 1곳), 대상 연월을 바꿔도 같은 달 추가 제출은 409', async () => {
    const before = (await status('ckp_demo')).summary;
    first = (await submit('ckp_demo', yonsei, 3)).json<EdiSubmissionCreateResponse>().submission;
    expect(first).toMatchObject({ clientIdx: yonsei, targetYm: '2026-05', monthLabel: '당월', regYmd: '2026-06-10', photoCount: 3 });

    const after = await status('ckp_demo');
    expect(after.summary).toEqual({ ...before, registered: before.registered + 1, unregistered: before.unregistered - 1 });
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered', photoCount: 3 });

    for (const ym of ['2026-05', '2026-04', '2026-03']) {
      const err = await submitAndExpectDuplicate('ckp_demo', yonsei, 2, ym);
      expect(err).toMatchObject({ code: DUP_CODE, details: { clientIdx: yonsei, ym: '2026-06', photoCount: 3 } });
      expect(err.message).toContain('이번 달에 이미 EDI를 등록한 거래처');
      expect(err.fields?.clientIdx).toBeTruthy();
    }
    // 거절된 제출의 사진은 PENDING 그대로 (다른 거래처에 다시 쓸 수 있다)
    expect(await count(t, "SELECT count(*) AS n FROM public.ckp_app_edi_upload WHERE usr_id = 'ckp_demo' AND status = 'PENDING'")).toBe(6);
  });

  it('이전 방식(웹) 등록분이 있는 거래처도 앱 제출을 막는다 (서울튼튼 3장·한빛 2장)', async () => {
    await submitAndExpectDuplicate('ckp_demo', seoul);
    await submitAndExpectDuplicate('ckp_demo', hanbit);
    // 복사본만 남은 거래처는 완료가 아니다: 한빛의 복사본 아닌 2장을 지우면 미등록 → 제출 가능
    const { rows } = await t.db.query<{ idx: number; is_copy: boolean | null }>(
      "SELECT idx, is_copy FROM public.edi WHERE user_id = 'ckp_demo' AND hospital_name = '한빛소아청소년과의원' ORDER BY idx",
      [],
    );
    expect(rows.filter((r) => r.is_copy).length).toBe(1);
    await deleteEdi(rows.filter((r) => !r.is_copy).map((r) => r.idx));
    expect(await itemOf('ckp_demo', hanbit)).toMatchObject({ state: 'unregistered', photoCount: 0 });
    const ok = await submit('ckp_demo', hanbit, 1);
    expect(ok.statusCode, ok.body).toBe(201);
    expect(await itemOf('ckp_demo', hanbit)).toMatchObject({ state: 'registered', photoCount: 1 });
  });

  it('승인 대기 거래처는 월 중복보다 승인 안내가 먼저 (409 CLIENT_NOT_SELECTABLE), 현황에서도 등록 대상 제외', async () => {
    const res = await submit('ckp_demo', pending, 1);
    expect(res.statusCode).toBe(409);
    expect(errorOf(res).code).toBe('CLIENT_NOT_SELECTABLE');
    expect(await itemOf('ckp_demo', pending)).toMatchObject({ approval: 'pending', selectableForEdi: false, state: 'unregistered' });
  });

  it('두 기기가 다른 Idempotency-Key 로 같은 거래처에 동시에 제출하면 하나만 저장된다', async () => {
    const [a, b] = await Promise.all([uploadMany(t, 'ckp_demo', 2), uploadMany(t, 'ckp_demo', 2)]);
    const keyA = randomUUID();
    const keyB = randomUUID();
    const before = await ediCount();
    const [ra, rb] = await Promise.all([
      submitRaw(t, 'ckp_demo', { clientIdx: saebom, targetYm: '2026-05', photos: photosOf(a) }, keyA),
      submitRaw(t, 'ckp_demo', { clientIdx: saebom, targetYm: '2026-04', photos: photosOf(b) }, keyB),
    ]);
    expect([ra.statusCode, rb.statusCode].sort()).toEqual([201, 409]);
    const failed = ra.statusCode === 409 ? ra : rb;
    const won = ra.statusCode === 201 ? { res: ra, key: keyA, photos: a, ym: '2026-05' } : { res: rb, key: keyB, photos: b, ym: '2026-04' };
    expect(errorOf(failed).code).toBe(DUP_CODE);
    expect(await ediCount()).toBe(before + 2);
    expect(await itemOf('ckp_demo', saebom)).toMatchObject({ state: 'registered', photoCount: 2 });

    // 성공한 요청을 같은 키·같은 본문으로 다시 보내면 (이미 등록 완료 상태여도) 기존 결과를 돌려준다
    const replay = await submitRaw(t, 'ckp_demo', { clientIdx: saebom, targetYm: won.ym, photos: photosOf(won.photos) }, won.key);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json<EdiSubmissionCreateResponse>()).toMatchObject({ replayed: true, submission: { id: won.res.json<EdiSubmissionCreateResponse>().submission.id } });
    expect(await ediCount()).toBe(before + 2);
  });

  it('삭제요청 → 일부 실제 삭제 → 마지막 사진 실제 삭제: 완료 → 완료 → 미등록, 그 뒤 재등록 가능', async () => {
    // 삭제요청은 실제 삭제 전까지 등록 상태 유지
    await markDeleteRequested(first);
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered', photoCount: 3 });
    await submitAndExpectDuplicate('ckp_demo', yonsei);

    // 3장 중 1장만 실제 삭제 → 완료 유지
    await deleteEdi([first.photos[0]!.ediIdx]);
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered', photoCount: 2 });
    await submitAndExpectDuplicate('ckp_demo', yonsei);

    // 마지막 사진까지 실제 삭제 → 미등록 (제출 헤더·photo_count 는 그대로 남아 있어도 무관)
    await deleteEdi([first.photos[1]!.ediIdx, first.photos[2]!.ediIdx]);
    expect(await count(t, 'SELECT count(*) AS n FROM public.ckp_app_edi_submission WHERE submission_id = $1', [first.id])).toBe(1);
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'unregistered', photoCount: 0 });

    const again = await submit('ckp_demo', yonsei, 2);
    expect(again.statusCode, again.body).toBe(201);
    expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered', photoCount: 2 });
  });

  it('과거 중복 제출이 여러 건이면 한 건을 지워도 다른 유효 사진이 남아 있는 동안 재등록을 막는다', async () => {
    // 서울튼튼: 시드 3장(09:12) + 웹에서 한 번 더 등록한 1장(14:00) 이 같은 달에 있는 상태
    const extra = await insertLegacy('ckp_demo', '서울튼튼내과의원', '2026-06-10', { createAt: '2026-06-10 14:00:00' });
    expect(await itemOf('ckp_demo', seoul)).toMatchObject({ state: 'registered', photoCount: 4 });
    const seed = await t.db.query<{ idx: number }>("SELECT idx FROM public.edi WHERE user_id = 'ckp_demo' AND hospital_name = '서울튼튼내과의원' AND idx <> $1", [extra]);
    await deleteEdi(seed.rows.map((r) => r.idx));
    expect(await itemOf('ckp_demo', seoul)).toMatchObject({ state: 'registered', photoCount: 1 });
    await submitAndExpectDuplicate('ckp_demo', seoul);
    await deleteEdi([extra]);
    expect(await itemOf('ckp_demo', seoul)).toMatchObject({ state: 'unregistered', photoCount: 0 });
    const ok = await submit('ckp_demo', seoul, 1);
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it('앱 제출과 이전 방식 사진이 함께 있어도 같은 사진·거래처를 이중 집계하지 않고, 복사본만 있으면 완료가 아니다', async () => {
    // 대덕종합: 앱 2장 + 웹 1장 + 관리자 복사본 1장 → 3장 (복사본 제외, 앱 사진은 이름 매칭으로 다시 세지 않음)
    const s = (await submit('ckp_demo', daedeok, 2)).json<EdiSubmissionCreateResponse>().submission;
    await insertLegacy('ckp_demo', '대덕종합병원', '2026-06-10');
    const copy = await insertLegacy('ckp_demo', '대덕종합병원', '2026-06-10', { isCopy: true });
    expect(await itemOf('ckp_demo', daedeok)).toMatchObject({ state: 'registered', photoCount: 3 });
    expect((await status('ckp_demo')).items.filter((i) => i.clientName === '대덕종합병원')).toHaveLength(1);

    // 복사본만 남으면 미등록
    await deleteEdi([...s.photos.map((p) => p.ediIdx), ...(await t.db.query<{ idx: number }>("SELECT idx FROM public.edi WHERE hospital_name = '대덕종합병원' AND COALESCE(is_copy, false) = false", [])).rows.map((r) => r.idx)]);
    expect(await count(t, 'SELECT count(*) AS n FROM public.edi WHERE idx = $1', [copy])).toBe(1);
    expect(await itemOf('ckp_demo', daedeok)).toMatchObject({ state: 'unregistered', photoCount: 0 });

    // 거래처명 공백·대소문자 차이는 같은 거래처로 본다 (이전 방식 등록분)
    await insertLegacy('ckp_demo', ' good   morning 의원 ', '2026-06-10');
    const gm = await clientIdx(t, 'ckp_demo', 'Good Morning 의원');
    expect(await itemOf('ckp_demo', gm)).toMatchObject({ state: 'registered', photoCount: 1 });
  });
});

describe('담당자 인계·동명 거래처', () => {
  async function listIds(usrId: string, ym = '2026-06'): Promise<string[]> {
    const res = await t.app.inject({ method: 'GET', url: `/v1/edi/submissions?ym=${ym}&pageSize=100`, headers: await t.authHeaders(usrId) });
    expect(res.statusCode).toBe(200);
    return res.json<EdiSubmissionListResponse>().items.map((i) => i.id);
  }

  it('이름만 같은 별개 병원: ckp_demo 의 서울튼튼 등록이 ckp_md5 의 서울튼튼 제출을 막지 않는다', async () => {
    await insertLegacy('ckp_demo', '서울튼튼내과의원', '2026-06-10');
    expect(await itemOf('ckp_demo', seoul)).toMatchObject({ state: 'registered' });
    expect(await itemOf('ckp_md5', seoulOfMd5)).toMatchObject({ state: 'unregistered', photoCount: 0 });
    const res = await submit('ckp_md5', seoulOfMd5, 1);
    expect(res.statusCode, res.body).toBe(201);
    expect(await itemOf('ckp_md5', seoulOfMd5)).toMatchObject({ state: 'registered', photoCount: 1 });
  });

  it('같은 달 인계: 이전 담당자의 6월 앱 제출은 새 담당자에게 "등록 완료"로만 보이고 제출은 막힌다, 상세·내역은 열리지 않는다', async () => {
    // 위 테스트에서 ckp_md5 가 자기 서울튼튼(seoulOfMd5)에 6월 제출을 마친 상태 → 같은 달에 ckp_demo 로 인계
    const theirs = (await listIds('ckp_md5')).find((id) => !id.startsWith('legacy-'))!;
    expect(theirs).toBeTruthy();
    await t.db.query("UPDATE public.mannager_by_hospital SET user_id = 'ckp_demo' WHERE idx = $1", [seoulOfMd5]);
    try {
      const mine = await itemOf('ckp_demo', seoulOfMd5);
      expect(mine).toMatchObject({ clientIdx: seoulOfMd5, clientName: '서울튼튼내과의원', approval: 'approved', selectableForEdi: true, state: 'registered' });
      expect(mine.photoCount).toBeGreaterThanOrEqual(1);
      expect(Object.keys(mine).sort()).toEqual(['approval', 'clientIdx', 'clientName', 'photoCount', 'selectableForEdi', 'state']);
      await submitAndExpectDuplicate('ckp_demo', seoulOfMd5);
      // 이전 담당자의 제출 상세·내역은 새 담당자에게 노출되지 않는다
      expect(await listIds('ckp_demo')).not.toContain(theirs);
      const detail = await t.app.inject({ method: 'GET', url: `/v1/edi/submissions/${theirs}`, headers: await t.authHeaders('ckp_demo') });
      expect(detail.statusCode).toBe(404);
      // 이전 담당자 쪽 현황에서는 사라진다
      expect((await status('ckp_md5')).items.some((i) => i.clientIdx === seoulOfMd5)).toBe(false);
    } finally {
      await t.db.query("UPDATE public.mannager_by_hospital SET user_id = 'ckp_md5' WHERE idx = $1", [seoulOfMd5]);
    }
  });

  it('다른 달 인계: 이전 담당자가 5월에 제출한 거래처를 6월에 인계받으면 6월 제출은 허용된다', async () => {
    t.clock.set('2026-05-20T03:00:00Z');
    try {
      const may = await submit('ckp_md5', cheongju, 1, '2026-04');
      expect(may.statusCode, may.body).toBe(201);
      expect(may.json<EdiSubmissionCreateResponse>().submission.regYmd).toBe('2026-05-20');
    } finally {
      t.clock.set(NOW);
    }
    await t.db.query("UPDATE public.mannager_by_hospital SET user_id = 'ckp_demo' WHERE idx = $1", [cheongju]);
    try {
      // 이전 담당자의 5월 앱 제출·6월 웹 등록(X-1, 다른 user_id 의 이전 방식 행)은 새 담당자 기준 6월 등록으로 보지 않는다
      expect(await itemOf('ckp_demo', cheongju)).toMatchObject({ state: 'unregistered', photoCount: 0 });
      const res = await submit('ckp_demo', cheongju, 1);
      expect(res.statusCode, res.body).toBe(201);
      expect(await itemOf('ckp_demo', cheongju)).toMatchObject({ state: 'registered', photoCount: 1 });
    } finally {
      await t.db.query("UPDATE public.mannager_by_hospital SET user_id = 'ckp_md5' WHERE idx = $1", [cheongju]);
    }
  });
});

describe('한국 시간 월말·월초', () => {
  it('6월 30일 23:59 KST 에는 6월 현황·차단, 2분 뒤(7월 1일 00:01 KST)에는 7월 현황으로 초기화되고 제출도 다시 허용된다', async () => {
    t.clock.set('2026-06-30T14:59:00Z'); // 2026-06-30 23:59 KST
    try {
      const june = await status('ckp_demo');
      expect(june.ym).toBe('2026-06');
      expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered' });
      await submitAndExpectDuplicate('ckp_demo', yonsei, 1, '2026-05');

      t.clock.advance(2 * 60_000); // 2026-07-01 00:01 KST → 당월 2026-06 / 전월 2026-05
      const july = await status('ckp_demo');
      expect(july.ym).toBe('2026-07');
      expect(july.summary).toEqual({ total: 12, registered: 0, unregistered: 12, excluded: 4 });
      const res = await submit('ckp_demo', yonsei, 1, '2026-06');
      expect(res.statusCode, res.body).toBe(201);
      expect(res.json<EdiSubmissionCreateResponse>().submission.regYmd).toBe('2026-07-01');
      expect(await itemOf('ckp_demo', yonsei)).toMatchObject({ state: 'registered', photoCount: 1 });
      // 7월에 두 번째 제출은 다시 막힌다
      await submitAndExpectDuplicate('ckp_demo', yonsei, 1, '2026-06');
    } finally {
      t.clock.set(NOW);
    }
  });
});

describe('설정 차이', () => {
  it('CLIENT_APPROVAL_REQUIRED_FOR_EDI=false 면 승인 대기 거래처도 등록 대상(분모)에 들어간다', async () => {
    const t2 = await createTestApp({ now: NOW, env: { CLIENT_APPROVAL_REQUIRED_FOR_EDI: 'false' } });
    try {
      const res = await t2.app.inject({ method: 'GET', url: '/v1/edi/client-status', headers: await t2.authHeaders('ckp_demo') });
      expect(res.statusCode).toBe(200);
      const r = res.json<EdiClientMonthStatusResponse>();
      expect(r.summary).toEqual({ total: 16, registered: 3, unregistered: 13, excluded: 0 });
      expect(r.items.every((i) => i.selectableForEdi)).toBe(true);
    } finally {
      await t2.close();
    }
  });
});
