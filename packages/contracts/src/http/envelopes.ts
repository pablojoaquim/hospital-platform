import { z } from 'zod';
import { cursorSchema, requestIdSchema } from './primitives.js';

/** Canonical API error codes from `specs/_shared/api-conventions.md` §3. */
export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'IDEMPOTENCY_KEY_REQUIRED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'TENANT_SUSPENDED',
  'RESOURCE_NOT_FOUND',
  'INVALID_STATE_TRANSITION',
  'CONFLICT',
  'DUPLICATE_OPEN_EPISODE',
  'MERGE_LOCAL_CHART_CONFLICT',
  'APPOINTMENT_CONFLICT',
  'ROOM_OCCUPIED',
  'CONSULTATION_ALREADY_HAS_ROOM',
  'IDEMPOTENCY_KEY_MISMATCH',
  'ENROLLMENT_CODE_INVALID',
  'BUSINESS_RULE_VIOLATION',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const responseMetaSchema = z
  .object({
    requestId: requestIdSchema,
  })
  .strict();

export const paginationMetaSchema = z
  .object({
    requestId: requestIdSchema,
    nextCursor: cursorSchema.nullable(),
    hasMore: z.boolean(),
    limit: z.number().int().min(1).max(200),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.hasMore && value.nextCursor === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['nextCursor'],
        message: 'nextCursor is required when hasMore is true.',
      });
    }
    if (!value.hasMore && value.nextCursor !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['nextCursor'],
        message: 'nextCursor must be null when hasMore is false.',
      });
    }
  });

export const errorDetailsSchema = z.record(z.string(), z.unknown());

export const errorEnvelopeSchema = z
  .object({
    error: z
      .object({
        code: apiErrorCodeSchema,
        message: z.string().min(1),
        requestId: requestIdSchema,
        details: errorDetailsSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const successEnvelopeSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z
    .object({
      data: dataSchema,
      meta: responseMetaSchema,
    })
    .strict();

export const paginatedEnvelopeSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z
    .object({
      data: z.array(itemSchema),
      meta: paginationMetaSchema,
    })
    .strict();

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;
