-- 004_account_deletion.sql 롤백 — 계정 삭제 보조 테이블 삭제. 이미 삭제된 계정의 업무 행에 남은 deleted_* 식별자는 되돌리지 않는다.
BEGIN;
DROP TABLE IF EXISTS public.ckp_app_object_deletion;
DROP TABLE IF EXISTS public.ckp_app_deleted_login;
DROP TABLE IF EXISTS public.ckp_app_deleted_account;
COMMIT;
