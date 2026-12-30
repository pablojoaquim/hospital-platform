import { EnvValidationError, loadEnv, workerEnvSchema, type WorkerEnv } from '@hmp/config';
import { startHealthHttpServer } from '../shared/health-server.js';
import {
  isEntryPoint,
  logEnvValidationFailure,
  registerGracefulShutdown,
  safeErrorMessage,
  writeStructuredLog,
} from '../shared/lifecycle.js';

const SERVICE = 'worker' as const;

/**
 * Worker process skeleton: validates env, serves minimal `/health/live` and
 * `/health/ready` on WORKER_PORT (default 3003), and shuts down gracefully.
 * Outbox and notification jobs are added by E03/E16.
 */
export async function runWorkerMain(): Promise<void> {
  let env: WorkerEnv;
  try {
    env = loadEnv(workerEnvSchema);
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

  try {
    const server = await startHealthHttpServer(env.WORKER_PORT);
    writeStructuredLog(
      'info',
      { service: SERVICE, event: 'process.started', port: server.port },
      'Worker process started',
    );
    registerGracefulShutdown({
      service: SERVICE,
      close: async () => {
        await server.close();
      },
    });
  } catch (error) {
    writeStructuredLog(
      'error',
      { service: SERVICE, event: 'process.start_failed', error: safeErrorMessage(error) },
      'Worker process failed to start',
      process.stderr,
    );
    process.exitCode = 1;
  }
}

if (isEntryPoint(import.meta.url)) {
  void runWorkerMain();
}
