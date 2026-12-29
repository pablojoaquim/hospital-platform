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
  LOG_LEVEL: z.string().min(1),
});

/** Alias used by process bootstraps: `envSchema` is the strict base schema. */
export const envSchema = baseEnvSchema;

export type BaseEnv = z.infer<typeof baseEnvSchema>;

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
