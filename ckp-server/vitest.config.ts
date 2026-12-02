import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));

// 테스트는 항상 인메모리 PGlite(개발 DB)와 임시 로컬 저장소만 사용한다. 실제 DB/S3 에 접속하지 않는다.
export default defineConfig({
  // 임시: 커밋 2e29ebe 가 가져오는 src/domain/users/deletion.ts 가 저장소에 없어 앱을 불러오지 못한다 → 테스트에서만 스텁으로 대체
  // (test/stubs/users-deletion.ts). 실제 모듈이 추가되면 이 alias 를 지운다.
  resolve: {
    alias: [{ find: /^.*\/domain\/users\/deletion\.js$/, replacement: path.resolve(here, 'test/stubs/users-deletion.ts') }],
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 90_000,
    teardownTimeout: 30_000,
    // PGlite 인스턴스는 파일마다 새로 띄운다. 메모리를 고려해 동시 실행 파일 수를 제한한다.
    maxWorkers: 4,
    env: {
      NODE_ENV: 'test',
    },
  },
});
