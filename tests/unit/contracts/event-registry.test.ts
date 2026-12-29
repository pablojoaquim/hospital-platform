import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  DISPLAY_PUBLISH_ALLOWLIST,
  DISPLAY_REFRESH_SOCKET_EVENT,
  UnknownEventError,
  WS_DISPLAY_CHANNEL,
  assertKnownEvent,
  createEventEnvelopeSchema,
  createEventRegistry,
  defineEvent,
  eventEnvelopeSchema,
  eventVersionSchema,
  isDisplayPublishEventType,
} from '@hmp/contracts';

const VALID_UUID = '3f6b1c2e-8a4d-4f0e-9b7c-1d2e3f4a5b6c';
const OTHER_UUID = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';

describe('event envelope schema', () => {
  const envelope = {
    id: VALID_UUID,
    eventType: 'QueueEntryCreated',
    eventVersion: 1,
    tenantId: OTHER_UUID,
    aggregateType: 'QueueEntry',
    aggregateId: VALID_UUID,
    occurredAt: '2026-12-28T14:03:11.123Z',
    correlationId: 'req_123-ABC',
    causationId: VALID_UUID,
    actorUserId: OTHER_UUID,
    payload: { queueId: OTHER_UUID },
  };

  it('requires eventVersion to be a positive integer', () => {
    expect(eventVersionSchema.safeParse(1).success).toBe(true);
    expect(eventVersionSchema.safeParse(0).success).toBe(false);
    expect(eventVersionSchema.safeParse(-1).success).toBe(false);
    expect(eventVersionSchema.safeParse(1.5).success).toBe(false);
  });

  it('accepts a complete envelope and tolerates unknown top-level fields', () => {
    expect(eventEnvelopeSchema.safeParse(envelope).success).toBe(true);
    expect(eventEnvelopeSchema.safeParse({ ...envelope, futureField: 'ignored' }).success).toBe(
      true,
    );
    expect(eventEnvelopeSchema.safeParse({ ...envelope, eventVersion: 0 }).success).toBe(false);
    expect(eventEnvelopeSchema.safeParse({ ...envelope, occurredAt: '2026-12-28' }).success).toBe(
      false,
    );
    expect(eventEnvelopeSchema.safeParse({ ...envelope, payload: 'not-an-object' }).success).toBe(
      false,
    );
  });

  it('validates typed payloads with createEventEnvelopeSchema', () => {
    const schema = createEventEnvelopeSchema(z.object({ queueId: z.string().uuid() }));
    expect(schema.safeParse(envelope).success).toBe(true);
    expect(schema.safeParse({ ...envelope, payload: { queueId: 'not-a-uuid' } }).success).toBe(
      false,
    );
  });
});

describe('event registry', () => {
  it('ships an empty registry where unregistered event types fail assertKnownEvent', () => {
    const registry = createEventRegistry();
    expect(registry.listEvents()).toEqual([]);
    expect(() => registry.assertKnownEvent('PatientRegistered', 1)).toThrow(UnknownEventError);
    expect(() => assertKnownEvent('__UnregisteredEvent__', 1)).toThrow(UnknownEventError);
  });

  it('registers and freezes events with an explicit version and routes', () => {
    const registry = createEventRegistry();
    const payload = z.object({ queueId: z.string().uuid() });
    const registration = registry.registerEvent('QueueEntryCreated', 1, payload, ['internal']);

    expect(registration.eventType).toBe('QueueEntryCreated');
    expect(registration.eventVersion).toBe(1);
    expect(registration.schema).toBe(payload);
    expect(registration.routes).toEqual(['internal']);
    expect(Object.isFrozen(registration)).toBe(true);
    expect(Object.isFrozen(registration.routes)).toBe(true);
    expect(registry.hasEvent('QueueEntryCreated', 1)).toBe(true);
    expect(registry.getEvent('QueueEntryCreated', 1)).toBe(registration);
    expect(registry.assertKnownEvent('QueueEntryCreated', 1)).toBe(registration);
    expect(registry.listEvents()).toEqual([registration]);
  });

  it('rejects duplicate, invalid or non-catalog display registrations', () => {
    const registry = createEventRegistry();
    const payload = z.object({});
    registry.registerEvent('QueueEntryCreated', 1, payload, ['internal']);

    expect(() => registry.registerEvent('QueueEntryCreated', 1, payload, ['internal'])).toThrow(
      /Duplicate event registration/,
    );
    expect(() => registry.registerEvent('QueueEntryCreated', 0, payload, ['internal'])).toThrow(
      TypeError,
    );
    expect(() => registry.registerEvent('QueueEntryCreated', 1.5, payload, ['internal'])).toThrow(
      TypeError,
    );
    expect(() => registry.registerEvent('QueueEntryCreated', 1, payload, [])).toThrow(TypeError);
    expect(() =>
      registry.registerEvent('QueueEntryCreated', 2, payload, ['internal', 'internal']),
    ).toThrow(TypeError);
    expect(() => registry.registerEvent('QueueEntryCreated', 1, payload, ['ws:display'])).toThrow(
      /ws:display publish allowlist/,
    );
  });

  it('allows ws:display only for the three allowlisted display event types', () => {
    const registry = createEventRegistry();
    const payload = z.object({});

    for (const eventType of DISPLAY_PUBLISH_ALLOWLIST) {
      const registration = registry.registerEvent(eventType, 1, payload, [
        'internal',
        'ws:display',
      ]);
      expect(registration.routes).toEqual(['internal', 'ws:display']);
    }

    expect(WS_DISPLAY_CHANNEL).toBe('ws:display');
    expect(DISPLAY_REFRESH_SOCKET_EVENT).toBe('display.refresh');
    expect(DISPLAY_PUBLISH_ALLOWLIST).toEqual([
      'PatientCalled',
      'PatientRecalled',
      'internal.display.refresh',
    ]);
    expect(isDisplayPublishEventType('PatientCalled')).toBe(true);
    expect(isDisplayPublishEventType('QueueEntryCreated')).toBe(false);
  });

  it('validates event registrations with defineEvent without mutating registries', () => {
    const registration = defineEvent({
      eventType: 'internal.display.refresh',
      eventVersion: 1,
      schema: z.object({
        sectorId: z.string().uuid(),
        reasonCode: z.string().regex(/^[A-Z0-9_]{1,40}$/),
      }),
      routes: ['ws:display'],
    });
    expect(registration.eventType).toBe('internal.display.refresh');
    expect(Object.isFrozen(registration)).toBe(true);
    expect(() =>
      defineEvent({
        eventType: '9-invalid',
        eventVersion: 1,
        schema: z.object({}),
        routes: ['internal'],
      }),
    ).toThrow(TypeError);
  });
});
