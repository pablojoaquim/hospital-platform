import { describe, expect, it } from 'vitest';
import {
  createDomainError,
  err,
  flatMapResult,
  isDomainError,
  isErr,
  isOk,
  mapResult,
  ok,
  type Result,
  type TenantId,
} from '@hmp/domain';

describe('@hmp/domain Result and error primitives', () => {
  it('constructs frozen Ok and Err results with type guards', () => {
    const success = ok(42);
    const failure = err('DOMAIN_FAILURE');

    expect(success).toEqual({ ok: true, value: 42 });
    expect(failure).toEqual({ ok: false, error: 'DOMAIN_FAILURE' });
    expect(Object.isFrozen(success)).toBe(true);
    expect(Object.isFrozen(failure)).toBe(true);
    expect(isOk(success)).toBe(true);
    expect(isErr(success)).toBe(false);
    expect(isErr(failure)).toBe(true);
    expect(isOk(failure)).toBe(false);
  });

  it('maps and flat-maps only Ok values', () => {
    const success: Result<number, string> = ok(2);
    const failure: Result<number, string> = err('bad');

    expect(mapResult(success, (value) => value * 3)).toEqual({ ok: true, value: 6 });
    expect(mapResult<number, number, string>(failure, (value) => value * 3)).toBe(failure);
    expect(flatMapResult(success, (value) => (value > 1 ? ok('large') : err('small')))).toEqual({
      ok: true,
      value: 'large',
    });
    expect(flatMapResult<number, string, string>(failure, () => ok('never'))).toBe(failure);
  });

  it('creates serialisable frozen non-PHI domain errors', () => {
    const tenantId = '3f6b1c2e-8a4d-4f0e-9b7c-1d2e3f4a5b6c' as TenantId;
    const error = createDomainError('RESOURCE_NOT_FOUND', 'Not found.', { tenantId });

    expect(error).toEqual({
      _tag: 'DomainError',
      code: 'RESOURCE_NOT_FOUND',
      message: 'Not found.',
      details: { tenantId },
    });
    expect(Object.isFrozen(error)).toBe(true);
    expect(Object.isFrozen(error.details)).toBe(true);
    expect(isDomainError(error)).toBe(true);
    expect(isDomainError(new Error('plain'))).toBe(false);
    expect(isDomainError(null)).toBe(false);
  });
});
