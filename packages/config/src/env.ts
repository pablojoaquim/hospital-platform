import { z } from 'zod';

/**
 * Base environment schema shared by every process (API, WebSocket, Worker).
 * Validation messages list variable names only and never include values, so
 * secrets cannot leak through boot diagnostics.
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  DATABASE_URL: z.string().url(),
  DATABASE_RUNTIME_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
});

/** Alias used by process bootstraps: `envSchema` is the strict base schema. */
export const envSchema = baseEnvSchema;

export type BaseEnv = z.infer<typeof baseEnvSchema>;

const portSchema = z.coerce.number().int().min(1).max(65535);

const DEFAULT_CORS_ALLOWED_ORIGINS = 'http://localhost:5173,http://localhost:5174';

function isExplicitOrigin(entry: string): boolean {
  if (entry.length === 0 || entry === '*') return false;
  try {
    const parsed = new URL(entry);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === entry;
  } catch {
    return false;
  }
}

/** Parse a comma-separated CORS allowlist, rejecting wildcards and non-origin URLs. */
export function parseCorsOrigins(value: string): readonly string[] {
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (origins.length === 0 || !origins.every(isExplicitOrigin)) {
    throw new TypeError('CORS_ALLOWED_ORIGINS must be a comma-separated list of explicit origins.');
  }
  return Object.freeze(origins);
}

const corsAllowedOriginsSchema = z
  .string()
  .default(DEFAULT_CORS_ALLOWED_ORIGINS)
  .refine(
    (value) => {
      try {
        parseCorsOrigins(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Expected comma-separated explicit http(s) origins.' },
  );

/** API process environment: base variables plus HTTP port and CORS allowlist. */
export const apiEnvSchema = baseEnvSchema.extend({
  API_PORT: portSchema.default(3001),
  CORS_ALLOWED_ORIGINS: corsAllowedOriginsSchema,
});

/** WebSocket process environment: base variables plus its health HTTP port. */
export const websocketEnvSchema = baseEnvSchema.extend({
  WS_PORT: portSchema.default(3002),
});

/** Worker process environment: base variables plus its internal health HTTP port. */
export const workerEnvSchema = baseEnvSchema.extend({
  WORKER_PORT: portSchema.default(3003),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;
export type WebsocketEnv = z.infer<typeof websocketEnvSchema>;
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/** Raised when environment validation fails; carries only variable names. */
export class EnvValidationError extends Error {
  readonly variables: readonly string[];

  constructor(variables: readonly string[]) {
    const list = variables.length > 0 ? variables.join(', ') : 'environment';
    super(`Invalid environment configuration: ${list}`);
    this.name = 'EnvValidationError';
    this.variables = Object.freeze([...variables]);
  }
}

/**
 * Parse `source` with a Zod schema. On failure, throws EnvValidationError
 * whose message lists only the failing variable paths (never values).
 */
export function loadEnv<T extends z.ZodTypeAny>(
  schema: T,
  source: NodeJS.ProcessEnv = process.env,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const variables = Array.from(
    new Set(
      result.error.issues.map((issue) => {
        const variablePath = issue.path.map(String).join('.');
        return variablePath.length > 0 ? variablePath : 'environment';
      }),
    ),
  ).sort();

  throw new EnvValidationError(variables);
}
