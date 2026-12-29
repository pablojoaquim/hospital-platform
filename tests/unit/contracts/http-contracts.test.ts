import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  API_ERROR_CODES,
  apiErrorCodeSchema,
  cursorSchema,
  dateSchema,
  errorEnvelopeSchema,
  isoDateTimeSchema,
  paginatedEnvelopeSchema,
  paginationLimitSchema,
  paginationMetaSchema,
  requestIdSchema,
  responseMetaSchema,
  successEnvelopeSchema,
  uuidSchema,
} from '@hmp/contracts';

const VALID_REQUEST_ID = '3f6b1c2e-8a4d-4f0e-9b7c-1d2e3f4a5b6c';

describe('@hmp/contracts HTTP primitives', () => {
  it('validates UUIDs', () => {
    expect(uuidSchema.safeParse(VALID_REQUEST_ID).success).toBe(true);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
  });

  it('validates calendar dates including leap years', () => {
    expect(dateSchema.safeParse('2024-02-29').success).toBe(true);
    expect(dateSchema.safeParse('2026-12-31').success).toBe(true);
    expect(dateSchema.safeParse('2025-02-29').success).toBe(false);
    expect(dateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(dateSchema.safeParse('2026-1-01').success).toBe(false);
    expect(dateSchema.safeParse('2026-12-31T00:00:00Z').success).toBe(false);
  });

  it('accepts only ISO-8601 UTC timestamps ending in Z', () => {
    expect(isoDateTimeSchema.safeParse('2026-12-28T14:03:11.123Z').success).toBe(true);
    expect(isoDateTimeSchema.safeParse('2026-12-28T14:03:11Z').success).toBe(true);
    expect(isoDateTimeSchema.safeParse('2026-12-28T14:03:11.123456789Z').success).toBe(true);
    expect(isoDateTimeSchema.safeParse('2026-12-28T14:03:11+00:00').success).toBe(false);
    expect(isoDateTimeSchema.safeParse('2026-12-28T14:03:11.123').success).toBe(false);
    expect(isoDateTimeSchema.safeParse('2026-02-30T10:00:00Z').success).toBe(false);
    expect(isoDateTimeSchema.safeParse('2026-12-28T24:00:00Z').success).toBe(false);
    expect(isoDateTimeSchema.safeParse('2026-12-28T10:60:00Z').success).toBe(false);
  });

  it('validates opaque base64url cursors and request correlation IDs', () => {
    expect(cursorSchema.safeParse('eyJzIjpbXSwiaWQiOiJ4In0').success).toBe(true);
    expect(cursorSchema.safeParse('').success).toBe(false);
    expect(cursorSchema.safeParse('bad cursor=').success).toBe(false);
    expect(cursorSchema.safeParse('a'.repeat(2049)).success).toBe(false);
    expect(requestIdSchema.safeParse('req_123-ABC').success).toBe(true);
    expect(requestIdSchema.safeParse('has space').success).toBe(false);
    expect(requestIdSchema.safeParse('a'.repeat(65)).success).toBe(false);
  });

  it('coerces and bounds the general pagination limit', () => {
    expect(paginationLimitSchema.parse(undefined)).toBe(20);
    expect(paginationLimitSchema.parse('50')).toBe(50);
    expect(paginationLimitSchema.parse(200)).toBe(200);
    expect(paginationLimitSchema.safeParse('0').success).toBe(false);
    expect(paginationLimitSchema.safeParse('201').success).toBe(false);
    expect(paginationLimitSchema.safeParse(1.5).success).toBe(false);
  });
});

describe('@hmp/contracts response envelopes', () => {
  it('enforces strict success and pagination meta envelopes', () => {
    const meta = { requestId: VALID_REQUEST_ID };
    expect(responseMetaSchema.safeParse(meta).success).toBe(true);
    expect(responseMetaSchema.safeParse({ ...meta, extra: true }).success).toBe(false);

    const successSchema = successEnvelopeSchema(z.object({ id: uuidSchema }));
    expect(successSchema.safeParse({ data: { id: VALID_REQUEST_ID }, meta }).success).toBe(true);
    expect(successSchema.safeParse({ data: { id: 'bad' }, meta }).success).toBe(false);
    expect(
      successSchema.safeParse({ data: { id: VALID_REQUEST_ID }, meta, extra: true }).success,
    ).toBe(false);

    const pageMeta = {
      requestId: VALID_REQUEST_ID,
      nextCursor: 'eyJzIjpbXSwiaWQiOiJ4In0',
      hasMore: true,
      limit: 20,
    };
    expect(paginationMetaSchema.safeParse(pageMeta).success).toBe(true);
    expect(
      paginationMetaSchema.safeParse({ ...pageMeta, nextCursor: null, hasMore: false }).success,
    ).toBe(true);
    expect(
      paginationMetaSchema.safeParse({ ...pageMeta, nextCursor: null, hasMore: true }).success,
    ).toBe(false);
    expect(
      paginationMetaSchema.safeParse({ ...pageMeta, nextCursor: 'abc', hasMore: false }).success,
    ).toBe(false);

    const paginatedSchema = paginatedEnvelopeSchema(z.object({ id: uuidSchema }));
    expect(
      paginatedSchema.safeParse({
        data: [{ id: VALID_REQUEST_ID }],
        meta: { ...pageMeta, nextCursor: null, hasMore: false },
      }).success,
    ).toBe(true);
    expect(
      paginatedSchema.safeParse({
        data: { id: VALID_REQUEST_ID },
        meta: { ...pageMeta, nextCursor: null, hasMore: false },
      }).success,
    ).toBe(false);
  });

  it('matches the canonical error envelope and error code catalog', () => {
    expect(API_ERROR_CODES).toHaveLength(19);
    expect(API_ERROR_CODES).not.toContain('NOT_FOUND');
    expect(apiErrorCodeSchema.safeParse('RESOURCE_NOT_FOUND').success).toBe(true);
    expect(apiErrorCodeSchema.safeParse('NOT_FOUND').success).toBe(false);

    const envelope = {
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'The requested resource was not found.',
        requestId: VALID_REQUEST_ID,
      },
    };
    expect(errorEnvelopeSchema.safeParse(envelope).success).toBe(true);
    expect(
      errorEnvelopeSchema.safeParse({
        ...envelope,
        error: {
          ...envelope.error,
          details: { fields: [{ path: 'birthDate', code: 'invalid_string' }] },
        },
      }).success,
    ).toBe(true);
    expect(errorEnvelopeSchema.safeParse({ ...envelope, extra: 'not-allowed' }).success).toBe(
      false,
    );
    expect(
      errorEnvelopeSchema.safeParse({
        error: { ...envelope.error, code: 'NOT_FOUND' },
      }).success,
    ).toBe(false);
  });
});
