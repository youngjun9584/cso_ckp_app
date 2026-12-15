-- ============================================================================
-- CKP 앱 API 전용 테이블 (추가 전용 마이그레이션, 선택 사항)
--   * 계정 서류 원장: 사용자가 앱 계정 화면에서 올린 교육수료증·판촉영업자신고증·사업자등록증 사진.
--   * 다시 올려도 이전 행을 지우거나 바꾸지 않는다(이력 보존) — 앱은 종류별 가장 최근 행만 보여주고,
--     관리자 화면은 usr_id 별 전체 이력을 created_at DESC 로 조회한다. 이미지는 public_url(S3 공개 URL)로 연다.
--   * 이 테이블이 없으면 서버는 계정 서류 기능만 503 SCHEMA_NOT_READY 로 응답하고 나머지 기능은 그대로 동작한다.
--   * 기존 테이블(edi, mannager_by_hospital, sys_app_usr_mng 등)은 변경하지 않는다.
--   * 적용 전 운영 DB 백업 및 DBA 검토 필수. 롤백: 003_ckp_app_user_document.rollback.sql
--
--   관리자 이력 조회 예
--     SELECT usr_id, doc_type, public_url, created_at
--       FROM public.ckp_app_user_document
--      WHERE usr_id = $1 ORDER BY doc_type, created_at DESC;
--   현재(최신)본만
--     SELECT DISTINCT ON (usr_id, doc_type) * FROM public.ckp_app_user_document ORDER BY usr_id, doc_type, created_at DESC;
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ckp_app_user_document (
    document_id      uuid          PRIMARY KEY,
    usr_id           varchar(50)   NOT NULL,              -- sys_app_usr_mng.usr_id
    doc_type         varchar(30)   NOT NULL,              -- 서류 종류 (아래 CHECK)
    storage_driver   varchar(10)   NOT NULL,              -- 's3' | 'local'
    object_key       varchar(300)  NOT NULL UNIQUE,       -- 원본(정규화 JPEG) 저장 키
    thumb_key        varchar(300)  NOT NULL,              -- 썸네일 저장 키
    public_url       varchar(300),                        -- 관리자 화면에서 열 공개 URL (S3). local 은 'local:' + 키
    content_type     varchar(50)   NOT NULL,
    bytes            integer       NOT NULL CHECK (bytes > 0),
    width            integer       NOT NULL CHECK (width > 0),
    height           integer       NOT NULL CHECK (height > 0),
    sha256           char(64)      NOT NULL,
    original_name    varchar(200),                        -- 앱이 보낸 파일 이름(참고용)
    created_at       timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ckp_app_user_document_type_ck CHECK (doc_type IN (
        'EDUCATION_CERTIFICATE',     -- 교육수료증
        'SALES_AGENT_REGISTRATION',  -- 판촉영업자신고증
        'BUSINESS_REGISTRATION'      -- 사업자등록증
    ))
);

-- 사용자·종류별 최신본 조회 / 관리자 이력 조회
CREATE INDEX IF NOT EXISTS ckp_app_user_document_user_type_created_idx
    ON public.ckp_app_user_document (usr_id, doc_type, created_at DESC);

COMMIT;
