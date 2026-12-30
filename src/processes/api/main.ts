import { apiEnvSchema, EnvValidationError, loadEnv, type ApiEnv } from '@hmp/config';
import type { FastifyInstance } from 'fastify';
import { createApiApp } from './app.js';
import {
  isEntryPoint,
  logEnvValidationFailure,
  registerGracefulShutdown,
  safeErrorMessage,
  writeStructuredLog,
} from '../shared/lifecycle.js';

const SERVICE = 'api' as const;
const LISTEN_HOST = '0.0.0.0';

/**
 * Boot the API process: parse env once, fail fast before listening on invalid
 * configuration, then listen and install SIGTERM/SIGINT graceful shutdown.
 */
export async function runApiMain(): Promise<void> {
  let env: ApiEnv;
  try {
    env = loadEnv(apiEnvSchema);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      logEnvValidationFailure(SERVICE, error);
    } else {
      writeStructuredLog(
        'fatal',
        { service: SERVICE, event: 'process.env_invalid', variables: ['environment'] },
        'Invalid environment configuration',
        process.stderr,
      );
    }
    process.exitCode = 1;
    return;
  }

  let app: FastifyInstance;
  try {
    app = await createApiApp({ env });
  } catch (error) {
    writeStructuredLog(
      'error',
      { service: SERVICE, event: 'process.start_failed', error: safeErrorMessage(error) },
      'API process failed to initialize',
      process.stderr,
    );
    process.exitCode = 1;
    return;
  }

  try {
    await app.listen({ port: env.API_PORT, host: LISTEN_HOST });
  } catch (error) {
    writeStructuredLog(
      'error',
      { service: SERVICE, event: 'process.start_failed', error: safeErrorMessage(error) },
      'API process failed to listen',
      process.stderr,
    );
    await app.close().catch(() => undefined);
    process.exitCode = 1;
    return;
  }

  writeStructuredLog(
    'info',
    { service: SERVICE, event: 'process.started', port: env.API_PORT },
    'API process started',
  );

  registerGracefulShutdown({
    service: SERVICE,
    close: async () => {
      await app.close();
    },
  });
}

if (isEntryPoint(import.meta.url)) {
  void runApiMain();
}
