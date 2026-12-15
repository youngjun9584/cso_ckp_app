-- 003_ckp_app_user_document.sql 롤백 — 계정 서류 원장 테이블 삭제 (저장소의 이미지 객체는 지우지 않는다)
-- 적용 후 서버를 다시 시작하면 계정 서류 기능만 503 SCHEMA_NOT_READY 로 응답한다.
BEGIN;
DROP TABLE IF EXISTS public.ckp_app_user_document;
COMMIT;
