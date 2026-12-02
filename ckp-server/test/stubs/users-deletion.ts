/**
 * 테스트 전용 임시 스텁 — 커밋 2e29ebe 의 routes/auth.ts 가 가져오는 src/domain/users/deletion.ts 가 저장소에 없다.
 * (계정 삭제 기능의 실제 구현은 이 저장소에 커밋되지 않았다.) 그 모듈이 추가되면 vitest.config.ts 의 alias 와 이 파일을 지운다.
 * 여기서는 아무것도 지우지 않는다: loginDeleted 는 항상 false, deleteAccount 는 500 SERVER_ERROR.
 */
import type { Queryable } from '../../src/db/pool.js';
import { AppError } from '../../src/lib/errors.js';

export async function loginDeleted(_db: Queryable, _usrId: string, _now: Date): Promise<boolean> {
  return false;
}

export async function deleteAccount(_db: Queryable, _usrId: string, _now: Date, _retainSec: number): Promise<void> {
  throw new AppError('SERVER_ERROR', '계정 삭제 기능이 아직 준비되지 않았습니다.');
}
