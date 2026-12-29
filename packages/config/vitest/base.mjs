/**
 * Shared Vitest baseline. E01-T06 extends this with integration, security and
 * concurrency projects (Testcontainers Postgres/Redis) once the test harness
 * exists.
 */
export const baseVitestConfig = {
  test: {
    environment: 'node',
    globals: false,
    passWithNoTests: false,
    restoreMocks: true,
    clearMocks: true,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
};
