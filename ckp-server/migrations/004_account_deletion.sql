-- ============================================================================
-- CKP 앱 API 전용 테이블 (추가 전용 마이그레이션) — 계정 영구 삭제 (domain/users/deletion.ts)
--   * 2026-11-23 운영 서버(/opt/ckp)에서 003_account_deletion.sql 로 먼저 적용된 파일을 2026-12-21 저장소에 004 로 수록했다
--     (003 번호는 ckp_app_user_document 가 사용). 테이블 존재 여부는 코드가 to_regclass 로 확인하므로 파일 번호와 무관하다.
--   * ckp_app_deleted_account: 삭제된 계정의 업무 행(edi·sales 등)에 남기는 무작위 식별자와 삭제 시각
--   * ckp_app_deleted_login: 삭제된 아이디의 해시 — 토큰 만료 전까지 로그인·재가입·파일 토큰을 막는다
--   * ckp_app_object_deletion: 보관 기간이 지난 사진 객체 삭제 대기열 (scripts/purge-deleted-accounts.ts 가 처리)
--   * 롤백: 004_account_deletion.rollback.sql
-- ============================================================================
-- No existing account/business rows are changed by this migration.
BEGIN;
CREATE TABLE IF NOT EXISTS public.ckp_app_deleted_account (
  subject varchar(50) PRIMARY KEY,
  deleted_at timestamptz NOT NULL
);
-- One-way identifiers are retained only until all pre-deletion tokens expire.
CREATE TABLE IF NOT EXISTS public.ckp_app_deleted_login (
  id_hash char(64) PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ckp_app_object_deletion (
  object_key text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
