import { describe, expect, it } from 'vitest';
import {
  EnvValidationError,
  apiEnvSchema,
  loadEnv,
  parseCorsOrigins,
  websocketEnvSchema,
  workerEnvSchema,
} from '@hmp/config';

const VALID_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://migration_owner:local@127.0.0.1:5432/hmp',
  DATABASE_RUNTIME_URL: 'postgresql://app_runtime:local@127.0.0.1:5432/hmp',
  REDIS_URL: 'redis://:local@127.0.0.1:6379/0',
  LOG_LEVEL: 'info',
};

function captureEnvError(parse: () => unknown): EnvValidationError {
  try {
    parse();
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('Expected EnvValidationError');
}

describe('@hmp/config process environment schemas', () => {
  it('uses local process port defaults: API 3001, WebSocket 3002, Worker 3003', () => {
    expect(loadEnv(apiEnvSchema, VALID_ENV)).toMatchObject({
      API_PORT: 3001,
      CORS_ALLOWED_ORIGINS: 'http://localhost:5173,http://localhost:5174',
    });
    expect(loadEnv(websocketEnvSchema, VALID_ENV)).toMatchObject({ WS_PORT: 3002 });
    expect(loadEnv(workerEnvSchema, VALID_ENV)).toMatchObject({ WORKER_PORT: 3003 });
  });

  it('coerces valid port overrides and rejects invalid ports with variable-name errors', () => {
    expect(loadEnv(apiEnvSchema, { ...VALID_ENV, API_PORT: '4000' }).API_PORT).toBe(4000);
    expect(loadEnv(websocketEnvSchema, { ...VALID_ENV, WS_PORT: '4002' }).WS_PORT).toBe(4002);
    expect(loadEnv(workerEnvSchema, { ...VALID_ENV, WORKER_PORT: '4003' }).WORKER_PORT).toBe(4003);

    const tooLow = captureEnvError(() => loadEnv(apiEnvSchema, { ...VALID_ENV, API_PORT: '0' }));
    expect(tooLow.variables).toEqual(['API_PORT']);
    const tooHigh = captureEnvError(() =>
      loadEnv(websocketEnvSchema, { ...VALID_ENV, WS_PORT: '70000' }),
    );
    expect(tooHigh.variables).toEqual(['WS_PORT']);
  });

  it('parses explicit CORS origins and rejects wildcards or non-origin values', () => {
    expect(parseCorsOrigins('http://localhost:5173, https://app.example.com')).toEqual([
      'http://localhost:5173',
      'https://app.example.com',
    ]);
    for (const invalid of ['', '*', 'http://localhost:5173/', 'http://localhost:5173, *']) {
      expect(() => parseCorsOrigins(invalid), invalid).toThrow(TypeError);
    }

    const wildcard = captureEnvError(() =>
      loadEnv(apiEnvSchema, { ...VALID_ENV, CORS_ALLOWED_ORIGINS: '*' }),
    );
    expect(wildcard.variables).toEqual(['CORS_ALLOWED_ORIGINS']);
    expect(wildcard.message).not.toContain('*');
  });

  it('rejects unknown LOG_LEVEL values', () => {
    const error = captureEnvError(() =>
      loadEnv(apiEnvSchema, { ...VALID_ENV, LOG_LEVEL: 'verbose-secret' }),
    );
    expect(error.variables).toEqual(['LOG_LEVEL']);
    expect(error.message).not.toContain('verbose-secret');
  });
});
