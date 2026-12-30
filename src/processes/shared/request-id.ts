import { randomUUID } from 'node:crypto';

export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;

/** Validate an incoming `X-Request-Id` header value or generate a UUID. */
export function resolveRequestId(value: string | readonly string[] | undefined): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === 'string' && REQUEST_ID_PATTERN.test(candidate)
    ? candidate
    : randomUUID();
}
