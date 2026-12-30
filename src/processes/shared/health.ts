/** Skeleton liveness payload (ADR-020 `/health/live` shape). */
export const HEALTH_LIVE_BODY = Object.freeze({ status: 'ok' as const });

/**
 * Skeleton readiness payload. E03-T07 replaces this with real PostgreSQL and
 * Redis probes following the ADR-020 `/health/ready` contract.
 */
export const HEALTH_READY_BODY = Object.freeze({
  status: 'ok' as const,
  checks: Object.freeze({ postgres: 'ok' as const, redis: 'ok' as const }),
});

export type HealthLiveBody = typeof HEALTH_LIVE_BODY;
export type HealthReadyBody = typeof HEALTH_READY_BODY;
