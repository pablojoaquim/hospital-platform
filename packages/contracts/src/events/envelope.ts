import { z } from 'zod';
import { isoDateTimeSchema, requestIdSchema, uuidSchema } from '../http/primitives.js';

/** Event type name (`PatientCalled`, `internal.display.refresh`, ...). */
export const eventTypeSchema = z
  .string()
  .min(2)
  .max(128)
  .regex(/^[A-Za-z][A-Za-z0-9_.]*$/u, 'Invalid event type name.');

/** Monotonic event schema version per event type; starts at 1 (ADR-022). */
export const eventVersionSchema = z.number().int().min(1);

/**
 * Transport envelope for outbox events delivered to Redis/internal consumers.
 * Unknown top-level fields are kept for forward-compatible consumers;
 * payloads are validated with the registered payload schema.
 */
export const eventEnvelopeSchema = z
  .object({
    id: uuidSchema,
    eventType: eventTypeSchema,
    eventVersion: eventVersionSchema,
    tenantId: uuidSchema.nullable(),
    aggregateType: z.string().min(1).max(64),
    aggregateId: uuidSchema,
    occurredAt: isoDateTimeSchema,
    correlationId: requestIdSchema,
    causationId: uuidSchema.optional(),
    actorUserId: uuidSchema.optional(),
    payload: z.record(z.string(), z.unknown()),
  })
  .passthrough();

/** Build an envelope schema whose payload is validated by a typed Zod schema. */
export const createEventEnvelopeSchema = <T extends z.ZodTypeAny>(payloadSchema: T) =>
  eventEnvelopeSchema.extend({ payload: payloadSchema });

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
