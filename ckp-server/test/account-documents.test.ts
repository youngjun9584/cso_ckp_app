/**
 * 계정 서류 (/v1/account/documents, migrations/003) — contract '계정 서류' 절
 *  - 올릴 때마다 새 행, 이전 행은 그대로(이력 보존). 조회는 종류별 최신본만.
 *  - 서명 URL(k=d)은 소유자만 열 수 있다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UserDocumentListResponse, UserDocumentUploadResponse } from '../src/contract.js';
import { readImageMeta } from '../src/lib/image.js';
import { createTestApp, type TestContext } from './helpers.js';
import { count, errorOf, getFile, jpeg, multipart } from './edi-fixtures.js';

const NOW = '2026-09-30T15:30:00Z'; // 2026-10-01 00:30 KST

let t: TestContext;

beforeAll(async () => {
  t = await createTestApp({ now: NOW });
});

afterAll(async () => {
  await t?.close();
});

interface UploadOpts {
  type?: string;
  data?: Buffer;
  name?: string;
  omitType?: boolean;
  omitFile?: boolean;
  fileFirst?: boolean;
}

async function uploadRaw(usrId: string, o: UploadOpts = {}) {
  const fields: Record<string, string> = o.omitType ? {} : { type: o.type ?? 'businessRegistration' };
  const file = o.omitFile ? undefined : { name: o.name ?? 'doc.jpg', type: 'image/jpeg', data: o.data ?? (await jpeg(1000, 1400)) };
  const mp = multipart(fields, file, o.fileFirst);
  return t.app.inject({ method: 'POST', url: '/v1/account/documents', payload: mp.payload, headers: { ...mp.headers, ...(await t.authHeaders(usrId)) } });
}

async function uploadOk(usrId: string, o: UploadOpts = {}) {
  const res = await uploadRaw(usrId, o);
  expect(res.statusCode, res.body).toBe(201);
  return res.json<UserDocumentUploadResponse>().document;
}

async function list(usrId: string) {
  const res = await t.app.inject({ method: 'GET', url: '/v1/account/documents', headers: await t.authHeaders(usrId) });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<UserDocumentListResponse>().items;
}

describe('GET /v1/account/documents', () => {
  it('등록한 적 없으면 빈 목록', async () => {
    expect(await list('ckp_md5')).toEqual([]);
  });

  it('인증 필요', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/account/documents' });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /v1/account/documents', () => {
  it('정상 업로드: 201, 새 행, 저장 키는 documents/<KST 연월>/, 서명 URL 로 썸네일·원본 열람', async () => {
    const doc = await uploadOk('ckp_demo', { type: 'educationCertificate', data: await jpeg(1200, 1600) });
    expect(doc).toMatchObject({ type: 'educationCertificate', width: 1200, height: 1600 });
    expect(doc.createdAt).toBe('2026-10-01 00:30:00');
    expect(doc.thumbUrl).toMatch(/^http:\/\/localhost(:80)?\/v1\/files\/[\w-]+\.[\w-]+$/);

    const { rows } = await t.db.query<{ doc_type: string; object_key: string; thumb_key: string; public_url: string; original_name: string; usr_id: string }>(
      'SELECT doc_type, object_key, thumb_key, public_url, original_name, usr_id FROM public.ckp_app_user_document WHERE document_id = $1',
      [doc.documentId],
    );
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row).toMatchObject({ doc_type: 'EDUCATION_CERTIFICATE', usr_id: 'ckp_demo', original_name: 'doc.jpg' });
    expect(row.object_key).toBe(`uploads/users/ckp/documents/202610/${doc.documentId}.jpg`);
    expect(row.thumb_key).toBe(`uploads/users/ckp/documents/202610/${doc.documentId}_thumb.jpg`);
    expect(row.public_url).toBe(`local:${row.object_key}`);

    const thumb = await getFile(t, doc.thumbUrl);
    expect(thumb.statusCode).toBe(200);
    expect(thumb.headers['content-type']).toBe('image/jpeg');
    const tm = await readImageMeta(thumb.rawPayload);
    expect(Math.max(tm.width, tm.height)).toBe(480);

    const full = await getFile(t, doc.imageUrl);
    expect(full.statusCode).toBe(200);
    const fm = await readImageMeta(full.rawPayload);
    expect([fm.width, fm.height]).toEqual([1200, 1600]);
  });

  it('다시 올리면 새 행이 추가되고 이전 행은 남는다(이력) — 조회는 최신본만', async () => {
    const first = await uploadOk('ckp_demo', { type: 'salesAgentRegistration' });
    t.clock.advance(60_000);
    const second = await uploadOk('ckp_demo', { type: 'salesAgentRegistration' });
    expect(second.documentId).not.toBe(first.documentId);

    expect(await count(t, `SELECT count(*)::int AS n FROM public.ckp_app_user_document WHERE usr_id = 'ckp_demo' AND doc_type = 'SALES_AGENT_REGISTRATION'`)).toBe(2);

    const items = await list('ckp_demo');
    const sales = items.find((d) => d.type === 'salesAgentRegistration');
    expect(sales?.documentId).toBe(second.documentId);
    // 종류 순서: 교육수료증 → 판촉영업자신고증 (사업자등록증은 아직 없음)
    expect(items.map((d) => d.type)).toEqual(['educationCertificate', 'salesAgentRegistration']);

    // 이전 등록본의 서명 URL 도 소유자는 계속 열 수 있다(관리자 이력과 같은 파일)
    expect((await getFile(t, first.thumbUrl)).statusCode).toBe(200);
  });

  it('파일이 종류보다 먼저 와도 처리된다', async () => {
    const doc = await uploadOk('ckp_demo', { type: 'businessRegistration', fileFirst: true });
    expect(doc.type).toBe('businessRegistration');
    expect((await list('ckp_demo')).map((d) => d.type)).toEqual(['educationCertificate', 'salesAgentRegistration', 'businessRegistration']);
  });

  it('종류가 없거나 틀리면 400 (fields.type)', async () => {
    const missing = await uploadRaw('ckp_demo', { omitType: true });
    expect(missing.statusCode).toBe(400);
    expect(errorOf(missing).fields?.type).toContain('서류 종류');
    const wrong = await uploadRaw('ckp_demo', { type: 'passport' });
    expect(wrong.statusCode).toBe(400);
    expect(errorOf(wrong).code).toBe('VALIDATION_FAILED');
  });

  it('파일이 없으면 400 (fields.file)', async () => {
    const res = await uploadRaw('ckp_demo', { omitFile: true });
    expect(res.statusCode).toBe(400);
    expect(errorOf(res).fields?.file).toContain('파일이 없습니다');
  });

  it('이미지가 아니면 415, 너무 작으면 422', async () => {
    const notImage = await uploadRaw('ckp_demo', { data: Buffer.from('%PDF-1.4 not an image at all, really not'), name: 'doc.pdf' });
    expect(notImage.statusCode).toBe(415);
    expect(errorOf(notImage).code).toBe('UNSUPPORTED_FILE_TYPE');
    const small = await uploadRaw('ckp_demo', { data: await jpeg(200, 300) });
    expect(small.statusCode).toBe(422);
    expect(errorOf(small).code).toBe('IMAGE_TOO_SMALL');
  });

  it('다른 사용자의 서명 URL 은 404, 다른 사용자 목록에는 보이지 않는다', async () => {
    const mine = (await list('ckp_demo'))[0]!;
    const token = t.app.deps.tokens.signFileToken({ k: 'd', id: mine.documentId, v: 'full', u: 'ckp_md5' });
    const res = await t.app.inject({ method: 'GET', url: `/v1/files/${token}` });
    expect(res.statusCode).toBe(404);
    expect(await list('ckp_md5')).toEqual([]);
  });

  it('승인 대기 사용자는 401 (인증 플러그인과 동일)', async () => {
    const res = await uploadRaw('ckp_wait');
    expect(res.statusCode).toBe(401);
  });
});

describe('migrations/003 없음', () => {
  it('조회·등록 모두 503 SCHEMA_NOT_READY, 다른 기능은 정상', async () => {
    const t2 = await createTestApp({ now: NOW, userDocumentTable: false });
    try {
      expect(t2.capabilities.userDocumentTable).toBe(false);
      const res = await t2.app.inject({ method: 'GET', url: '/v1/account/documents', headers: await t2.authHeaders('ckp_demo') });
      expect(res.statusCode).toBe(503);
      expect(errorOf(res).code).toBe('SCHEMA_NOT_READY');
      const me = await t2.app.inject({ method: 'GET', url: '/v1/auth/me', headers: await t2.authHeaders('ckp_demo') });
      expect(me.statusCode).toBe(200);
    } finally {
      await t2.close();
    }
  });
});
