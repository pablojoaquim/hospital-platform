/** Redis pub/sub channel consumed only by the display WebSocket server. */
export const WS_DISPLAY_CHANNEL = 'ws:display' as const;

/**
 * Strict publish allowlist for `ws:display` (ADR-022). Everything else stays
 * on internal channels and is never forwarded to public display rooms.
 */
export const DISPLAY_PUBLISH_ALLOWLIST = [
  'PatientCalled',
  'PatientRecalled',
  'internal.display.refresh',
] as const;

export type DisplayPublishEventType = (typeof DISPLAY_PUBLISH_ALLOWLIST)[number];

export function isDisplayPublishEventType(value: string): value is DisplayPublishEventType {
  return (DISPLAY_PUBLISH_ALLOWLIST as readonly string[]).includes(value);
}

/** Socket.IO event emitted to display rooms after an `internal.display.refresh`. */
export const DISPLAY_REFRESH_SOCKET_EVENT = 'display.refresh' as const;
