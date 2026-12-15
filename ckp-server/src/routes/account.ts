/**
 * /v1/account — 계정 서류 (contract '계정 서류' 절). 모든 경로 인증 필요.
 *   GET  /documents   종류별 가장 최근 등록본 (교육수료증·판촉영업자신고증·사업자등록증)
 *   POST /documents   사진 1장 (multipart: type + file) → 201. 이전 등록본은 지우지 않는다(이력 보존 — 관리자 화면에서 전체 이력 조회)
 * ckp_app_user_document(migrations/003)가 없으면 503 SCHEMA_NOT_READY.
 */
import type { FastifyInstance } from 'fastify';
import type { RouteOptions } from '../app.js';
import type { UserDocumentListResponse, UserDocumentUploadResponse } from '../contract.js';
import { createPhotoUrlSigner } from '../domain/edi/common.js';
import {
  DOCUMENT_NO_FILE_MESSAGE,
  DOCUMENT_TYPE_MESSAGE,
  assertDocumentSchemaReady,
  listCurrentDocuments,
  parseDocumentType,
  storeUserDocument,
  toUserDocument,
} from '../domain/users/documents.js';
import { AppError } from '../lib/errors.js';
import { requireUser, userRateLimitKey } from '../plugins/auth.js';

/** 읽지 않을 파일 스트림을 끝까지 흘려보낸다(다음 part 로 진행하기 위해 필요) */
async function drain(stream: AsyncIterable<unknown>): Promise<void> {
  for await (const _chunk of stream) {
    // 버림
  }
}

export default async function accountRoutes(app: FastifyInstance, opts: RouteOptions): Promise<void> {
  const deps = opts.deps;
  const { db, capabilities, clock } = deps;

  app.get('/documents', { onRequest: app.authenticate }, async (request): Promise<UserDocumentListResponse> => {
    const user = requireUser(request);
    assertDocumentSchemaReady(capabilities);
    const signer = createPhotoUrlSigner(request, deps, user.usrId);
    return { items: await listCurrentDocuments(db, user.usrId, signer) };
  });

  app.post(
    '/documents',
    {
      onRequest: app.authenticate,
      config: { rateLimit: { max: 30, timeWindow: 60_000, keyGenerator: userRateLimitKey(app) } },
    },
    async (request, reply): Promise<UserDocumentUploadResponse> => {
      const user = requireUser(request);
      assertDocumentSchemaReady(capabilities);
      if (!request.isMultipart()) {
        throw new AppError('VALIDATION_FAILED', '서류 사진은 multipart/form-data 형식으로 보내야 합니다.', { status: 415 });
      }
      const invalidType = () => new AppError('VALIDATION_FAILED', DOCUMENT_TYPE_MESSAGE, { fields: { type: DOCUMENT_TYPE_MESSAGE } });

      let type: ReturnType<typeof parseDocumentType> = null;
      let typeSeen = false;
      let file: Buffer | null = null;
      let originalName: string | null = null;
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (file) {
            await drain(part.file);
            continue;
          }
          originalName = part.filename?.trim() || null;
          file = await part.toBuffer(); // PHOTO_MAX_BYTES 초과 → 413 FILE_TOO_LARGE
        } else if (part.fieldname === 'type' && !typeSeen) {
          typeSeen = true;
          type = parseDocumentType(part.value);
          if (!type) throw invalidType();
        }
      }
      if (!type) throw invalidType();
      if (!file || file.length === 0) throw new AppError('VALIDATION_FAILED', DOCUMENT_NO_FILE_MESSAGE, { fields: { file: DOCUMENT_NO_FILE_MESSAGE } });

      const row = await storeUserDocument(deps, { usrId: user.usrId, type, buffer: file, originalName, now: clock.now() }, request.log);
      const signer = createPhotoUrlSigner(request, deps, user.usrId);
      const document = toUserDocument(row, signer);
      if (!document) throw new AppError('SERVER_ERROR');
      reply.status(201);
      return { document };
    },
  );
}
