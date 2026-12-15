/**
 * 계정 서류 원장 (ckp_app_user_document, migrations/003) — contract '계정 서류' 절
 *  - 종류: 교육수료증·판촉영업자신고증·사업자등록증 (앱 값 ↔ DB 코드는 DOC_TYPE_CODES)
 *  - 올릴 때마다 새 행 INSERT. 이전 행은 지우거나 바꾸지 않는다(이력 보존, 관리자 화면이 전체 이력을 본다).
 *  - 앱 조회는 종류별 가장 최근 행 1개(DISTINCT ON).
 *  - 사진 검증·정규화는 EDI 와 같은 processPhoto(JPEG 정규화 + 썸네일). 저장 키: userDocumentKeys().
 */
import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { RouteDeps } from '../../app.js';
import { USER_DOCUMENT_TYPES, type UserDocument, type UserDocumentType } from '../../contract.js';
import type { Capabilities } from '../../db/schema-check.js';
import type { Queryable } from '../../db/pool.js';
import { AppError } from '../../lib/errors.js';
import { processPhoto } from '../../lib/image.js';
import { compactYmKst } from '../../lib/kst.js';
import { userDocumentKeys } from '../../storage/index.js';
import type { PhotoUrlSigner } from '../edi/common.js';

export const DOCUMENT_SCHEMA_NOT_READY_MESSAGE =
  '서류 등록에 필요한 서버 데이터베이스 준비가 완료되지 않아 이 기능을 사용할 수 없습니다. 관리자에게 문의해 주세요.';
export const DOCUMENT_TYPE_MESSAGE = '서류 종류가 올바르지 않습니다. (교육수료증·판촉영업자신고증·사업자등록증)';
export const DOCUMENT_NO_FILE_MESSAGE = '서류 사진 파일이 없습니다. 사진을 선택해 다시 올려 주세요.';

/** 앱 값 → DB doc_type 코드 (migrations/003 CHECK 제약과 같아야 한다) */
export const DOC_TYPE_CODES: Record<UserDocumentType, string> = {
  educationCertificate: 'EDUCATION_CERTIFICATE',
  salesAgentRegistration: 'SALES_AGENT_REGISTRATION',
  businessRegistration: 'BUSINESS_REGISTRATION',
};

const TYPE_BY_CODE = new Map<string, UserDocumentType>(USER_DOCUMENT_TYPES.map((t) => [DOC_TYPE_CODES[t], t]));

export function assertDocumentSchemaReady(caps: Capabilities): void {
  if (!caps.userDocumentTable) throw new AppError('SCHEMA_NOT_READY', DOCUMENT_SCHEMA_NOT_READY_MESSAGE);
}

export function parseDocumentType(value: unknown): UserDocumentType | null {
  const v = typeof value === 'string' ? value.trim() : '';
  return (USER_DOCUMENT_TYPES as readonly string[]).includes(v) ? (v as UserDocumentType) : null;
}

export interface DocumentRow {
  document_id: string;
  usr_id: string;
  doc_type: string;
  bytes: number;
  width: number;
  height: number;
  /** created_at 을 KST 'YYYY-MM-DD HH:mm:ss' 로 바꾼 값 */
  created_at_kst: string;
}

const DOCUMENT_COLUMNS = `document_id::text AS document_id, usr_id, doc_type, bytes, width, height,
  to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS') AS created_at_kst`;

export function toUserDocument(row: DocumentRow, signer: PhotoUrlSigner): UserDocument | null {
  const type = TYPE_BY_CODE.get(row.doc_type);
  if (!type) return null;
  return {
    documentId: row.document_id,
    type,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    thumbUrl: signer.document(row.document_id, 'thumb'),
    imageUrl: signer.document(row.document_id, 'full'),
    createdAt: row.created_at_kst,
  };
}

/** 사용자의 종류별 가장 최근 등록본 (USER_DOCUMENT_TYPES 순서) */
export async function listCurrentDocuments(q: Queryable, usrId: string, signer: PhotoUrlSigner): Promise<UserDocument[]> {
  const { rows } = await q.query<DocumentRow>(
    `SELECT DISTINCT ON (doc_type) ${DOCUMENT_COLUMNS}
       FROM public.ckp_app_user_document
      WHERE usr_id = $1
      ORDER BY doc_type, created_at DESC, document_id DESC`,
    [usrId],
  );
  const byType = new Map<UserDocumentType, UserDocument>();
  for (const r of rows) {
    const d = toUserDocument(r, signer);
    if (d) byType.set(d.type, d);
  }
  return USER_DOCUMENT_TYPES.flatMap((t) => {
    const d = byType.get(t);
    return d ? [d] : [];
  });
}

export interface StoreDocumentInput {
  usrId: string;
  type: UserDocumentType;
  buffer: Buffer;
  originalName: string | null;
  now: Date;
}

/**
 * 검증·정규화 → 저장소 기록 → 원장 INSERT(새 행). 오류는 AppError(415/422 등). 저장 후 DB 실패 시 방금 올린 객체를 지운다.
 */
export async function storeUserDocument(
  deps: Pick<RouteDeps, 'config' | 'db' | 'storage'>,
  input: StoreDocumentInput,
  log: FastifyBaseLogger,
): Promise<DocumentRow> {
  const { config, db, storage } = deps;
  const processed = await processPhoto(input.buffer, { minLongSide: config.photo.minLongSide });

  const documentId = randomUUID();
  const { objectKey, thumbKey } = userDocumentKeys(config.storage.keyPrefix, compactYmKst(input.now), documentId);
  const publicUrl = storage.publicUrl(objectKey);
  if (publicUrl && publicUrl.length > 300) {
    log.error({ driver: storage.driver, length: publicUrl.length }, '계정 서류 공개 URL 이 public_url 한도(300자)를 넘습니다 — S3_KEY_PREFIX/S3_PUBLIC_BASE_URL 확인 필요');
    throw new AppError('SERVER_ERROR', '사진 저장소 설정 문제로 지금은 서류를 올릴 수 없습니다. 관리자에게 문의해 주세요.', { status: 500 });
  }

  const removeObjects = async () => {
    await Promise.allSettled([storage.delete(objectKey), storage.delete(thumbKey)]);
  };

  try {
    await storage.put(objectKey, processed.image.buffer, processed.image.contentType);
    await storage.put(thumbKey, processed.thumb.buffer, processed.thumb.contentType);
  } catch (err) {
    await removeObjects();
    throw err;
  }

  try {
    const { rows } = await db.query<DocumentRow>(
      `INSERT INTO public.ckp_app_user_document
              (document_id, usr_id, doc_type, storage_driver, object_key, thumb_key, public_url, content_type,
               bytes, width, height, sha256, original_name, created_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING ${DOCUMENT_COLUMNS}`,
      [
        documentId,
        input.usrId,
        DOC_TYPE_CODES[input.type],
        storage.driver,
        objectKey,
        thumbKey,
        publicUrl,
        processed.image.contentType,
        processed.image.bytes,
        processed.image.width,
        processed.image.height,
        processed.sha256,
        input.originalName ? input.originalName.slice(0, 200) : null,
        input.now,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('계정 서류 INSERT 결과가 없습니다');
    return row;
  } catch (err) {
    await removeObjects();
    throw err;
  }
}
