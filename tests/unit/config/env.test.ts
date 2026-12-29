import { describe, expect, it } from 'vitest';
import { EnvValidationError, baseEnvSchema, envSchema, loadEnv } from '@hmp/config';

const VALID_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://migration_owner:local@127.0.0.1:5432/hmp',
  DATABASE_RUNTIME_URL: 'postgresql://app_runtime:local@127.0.0.1:5432/hmp',
  REDIS_URL: 'redis://:local@127.0.0.1:6379/0',
  LOG_LEVEL: 'info',
};

function captureEnvError(source: NodeJS.ProcessEnv): EnvValidationError {
  try {
    loadEnv(baseEnvSchema, source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('Expected loadEnv to throw EnvValidationError');
}

describe('@hmp/config environment schema', () => {
  it('exposes the strict base schema as envSchema', () => {
    expect(envSchema).toBe(baseEnvSchema);
    expect(loadEnv(envSchema, VALID_ENV)).toEqual(VALID_ENV);
  });

  it('strips unrelated process variables and keeps only schema keys', () => {
    const parsed = loadEnv(envSchema, { ...VALID_ENV, UNRELATED_RUNTIME_VAR: 'ignored' });
    expect(parsed).toEqual(VALID_ENV);
  });

  it('rejects a missing DATABASE_RUNTIME_URL and lists only variable names', () => {
    const error = captureEnvError({ ...VALID_ENV, DATABASE_RUNTIME_URL: undefined });
    expect(error.variables).toEqual(['DATABASE_RUNTIME_URL']);
    expect(error.message).toBe('Invalid environment configuration: DATABASE_RUNTIME_URL');
    expect(error.message).not.toContain('postgresql://');
  });

  it('rejects an unknown NODE_ENV without echoing the invalid value', () => {
    const error = captureEnvError({ ...VALID_ENV, NODE_ENV: 'staging-secret-value' });
    expect(error.variables).toEqual(['NODE_ENV']);
    expect(error.message).not.toContain('staging-secret-value');
  });

  it('rejects a non-URL REDIS_URL without leaking the secret-bearing value', () => {
    const sentinel = 'redis-not-a-url-SECRET_SENTINEL_123';
    const error = captureEnvError({ ...VALID_ENV, REDIS_URL: sentinel });
    expect(error.variables).toEqual(['REDIS_URL']);
    expect(error.message).toBe('Invalid environment configuration: REDIS_URL');
    expect(error.message).not.toContain(sentinel);
  });

  it('collects every invalid variable name in sorted order', () => {
    const error = captureEnvError({
      NODE_ENV: 'invalid',
      DATABASE_URL: 'not-a-url',
      DATABASE_RUNTIME_URL: 'also-not-a-url',
      REDIS_URL: 'still-not-a-url',
      LOG_LEVEL: '',
    });
    expect(error.variables).toEqual([
      'DATABASE_RUNTIME_URL',
      'DATABASE_URL',
      'LOG_LEVEL',
      'NODE_ENV',
      'REDIS_URL',
    ]);
  });
});
