import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { parseCorsOrigins, type ApiEnv } from '@hmp/config';
import { HEALTH_LIVE_BODY, HEALTH_READY_BODY } from '../shared/health.js';
import { resolveRequestId } from '../shared/request-id.js';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  "res.headers['set-cookie']",
  '*.password',
  '*.token',
  '*.deviceToken',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.credentialHash',
  '*.lookupToken',
  '*.documentNumber',
  '*.identifier',
  '*.identifiers',
  '*.firstName',
  '*.lastName',
  '*.first_name',
  '*.last_name',
  '*.birthDate',
  '*.birth_date',
  '*.medicalRecordNumber',
  '*.clinicalNotes',
  '*.observations',
  'req.body',
  'res.body',
] as const;

const ALLOWED_CORS_HEADERS = [
  'Authorization',
  'Content-Type',
  'X-Tenant-Id',
  'X-Request-Id',
  'Idempotency-Key',
];

const EXPOSED_CORS_HEADERS = ['X-Request-Id', 'X-Idempotent-Replay', 'Retry-After'];

/** Log only method and route template; never raw URLs, query strings or bodies. */
function serializeRequest(value: unknown): { method: string; route: string } {
  const request = value as {
    method?: unknown;
    routeOptions?: { url?: unknown };
  };
  return {
    method: typeof request.method === 'string' ? request.method : 'UNKNOWN',
    route: typeof request.routeOptions?.url === 'string' ? request.routeOptions.url : 'unknown',
  };
}

function serializeResponse(value: unknown): { statusCode: number } {
  const response = value as { statusCode?: unknown };
  return {
    statusCode: typeof response.statusCode === 'number' ? response.statusCode : 0,
  };
}

export interface CreateApiAppOptions {
  env: ApiEnv;
}

/**
 * Build the API Fastify 5 composition root. E01-T03 registers the health
 * probes, security headers, CORS allowlist and logger redaction; feature
 * routes are added by the owning epics.
 */
export async function createApiApp({ env }: CreateApiAppOptions): Promise<FastifyInstance> {
  const allowedOrigins = [...parseCorsOrigins(env.CORS_ALLOWED_ORIGINS)];

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: { paths: [...REDACT_PATHS], censor: '[Redacted]' },
      serializers: {
        req: serializeRequest,
        res: serializeResponse,
      },
    },
    genReqId: (request) => resolveRequestId(request.headers['x-request-id']),
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
    return payload;
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    xFrameOptions: { action: 'deny' },
    strictTransportSecurity:
      env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  });

  await app.register(cors, {
    origin: allowedOrigins,
    credentials: false,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ALLOWED_CORS_HEADERS,
    exposedHeaders: EXPOSED_CORS_HEADERS,
  });

  app.get('/health/live', async () => HEALTH_LIVE_BODY);
  app.get('/health/ready', async () => HEALTH_READY_BODY);

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'The requested resource was not found.',
        requestId: request.id,
      },
    });
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode =
      typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode <= 599
        ? error.statusCode
        : 500;
    const isValidation = statusCode === 400;
    const code = isValidation ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR';
    request.log.error(
      { event: 'http.unhandled_error', statusCode, errorCode: code },
      'Request failed',
    );
    reply.code(statusCode).send({
      error: {
        code,
        message: isValidation ? 'Request validation failed.' : 'An unexpected error occurred.',
        requestId: request.id,
      },
    });
  });

  return app;
}
