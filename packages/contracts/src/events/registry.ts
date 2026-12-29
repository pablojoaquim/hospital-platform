import type { z } from 'zod';
import { isDisplayPublishEventType } from './channels.js';
import { eventTypeSchema, eventVersionSchema } from './envelope.js';

export type EventRoute = 'internal' | 'ws:display';

export interface EventRegistration<S extends z.ZodTypeAny = z.ZodTypeAny> {
  readonly eventType: string;
  readonly eventVersion: number;
  readonly schema: S;
  readonly routes: readonly EventRoute[];
}

export interface EventRegistry {
  registerEvent<S extends z.ZodTypeAny>(
    type: string,
    version: number,
    schema: S,
    routing: readonly EventRoute[],
  ): EventRegistration<S>;
  hasEvent(eventType: string, eventVersion?: number): boolean;
  getEvent(eventType: string, eventVersion?: number): EventRegistration | undefined;
  assertKnownEvent(eventType: string, eventVersion?: number): EventRegistration;
  listEvents(): readonly EventRegistration[];
}

export class UnknownEventError extends Error {
  readonly eventType: string;
  readonly eventVersion: number;

  constructor(eventType: string, eventVersion: number) {
    super(`Unknown event type/version: ${eventType}@${eventVersion}`);
    this.name = 'UnknownEventError';
    this.eventType = eventType;
    this.eventVersion = eventVersion;
  }
}

function registrationKey(eventType: string, eventVersion: number): string {
  return `${eventType}@${eventVersion}`;
}

function freezeRegistration<S extends z.ZodTypeAny>(
  registration: EventRegistration<S>,
): EventRegistration<S> {
  const typeResult = eventTypeSchema.safeParse(registration.eventType);
  if (!typeResult.success) {
    throw new TypeError(`Invalid event type: ${String(registration.eventType)}`);
  }
  const versionResult = eventVersionSchema.safeParse(registration.eventVersion);
  if (!versionResult.success) {
    throw new TypeError('eventVersion must be a positive integer.');
  }
  if (typeof registration.schema?.safeParse !== 'function') {
    throw new TypeError('Event registration requires a Zod schema.');
  }
  if (registration.routes.length === 0) {
    throw new TypeError('Event registration requires at least one route.');
  }
  const routes = [...registration.routes];
  if (new Set(routes).size !== routes.length) {
    throw new TypeError('Event registration routes must be unique.');
  }
  for (const route of routes) {
    if (route !== 'internal' && route !== 'ws:display') {
      throw new TypeError(`Unsupported event route: ${String(route)}`);
    }
    if (route === 'ws:display' && !isDisplayPublishEventType(registration.eventType)) {
      throw new TypeError(
        `Event ${registration.eventType} is not on the ws:display publish allowlist (ADR-022).`,
      );
    }
  }
  return Object.freeze({
    eventType: registration.eventType,
    eventVersion: registration.eventVersion,
    schema: registration.schema,
    routes: Object.freeze(routes) as readonly EventRoute[],
  });
}

/** Validate and freeze an event registration without mutating global state. */
export function defineEvent<S extends z.ZodTypeAny>(
  registration: EventRegistration<S>,
): EventRegistration<S> {
  return freezeRegistration(registration);
}

/** Create an isolated event registry (used by tests and module-local registries). */
export function createEventRegistry(): EventRegistry {
  const registrations = new Map<string, EventRegistration>();

  function registerEvent<S extends z.ZodTypeAny>(
    type: string,
    version: number,
    schema: S,
    routing: readonly EventRoute[],
  ): EventRegistration<S> {
    const registration = freezeRegistration<S>({
      eventType: type,
      eventVersion: version,
      schema,
      routes: routing,
    });
    const key = registrationKey(registration.eventType, registration.eventVersion);
    if (registrations.has(key)) {
      throw new Error(`Duplicate event registration: ${key}`);
    }
    registrations.set(key, registration);
    return registration;
  }

  function getEvent(eventType: string, eventVersion = 1): EventRegistration | undefined {
    return registrations.get(registrationKey(eventType, eventVersion));
  }

  function hasEvent(eventType: string, eventVersion = 1): boolean {
    return registrations.has(registrationKey(eventType, eventVersion));
  }

  function assertKnownEvent(eventType: string, eventVersion = 1): EventRegistration {
    const registration = getEvent(eventType, eventVersion);
    if (!registration) throw new UnknownEventError(eventType, eventVersion);
    return registration;
  }

  function listEvents(): readonly EventRegistration[] {
    return Object.freeze(Array.from(registrations.values()));
  }

  return { registerEvent, hasEvent, getEvent, assertKnownEvent, listEvents };
}

/**
 * Default application registry. E01 ships an empty catalog; each owning epic
 * registers its canonical event schemas before emitting them.
 */
export const defaultEventRegistry: EventRegistry = createEventRegistry();

export function registerEvent<S extends z.ZodTypeAny>(
  type: string,
  version: number,
  schema: S,
  routing: readonly EventRoute[],
): EventRegistration<S> {
  return defaultEventRegistry.registerEvent(type, version, schema, routing);
}

export function assertKnownEvent(eventType: string, eventVersion = 1): EventRegistration {
  return defaultEventRegistry.assertKnownEvent(eventType, eventVersion);
}
