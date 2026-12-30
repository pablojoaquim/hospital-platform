import { EnvValidationError, loadEnv, websocketEnvSchema, type WebsocketEnv } from '@hmp/config';
import { startHealthHttpServer } from '../shared/health-server.js';
import {
  isEntryPoint,
  logEnvValidationFailure,
  registerGracefulShutdown,
  safeErrorMessage,
  writeStructuredLog,
} from '../shared/lifecycle.js';

const SERVICE = 'websocket' as const;

/**
 * WebSocket process skeleton: validates env, serves minimal `/health/live` and
 * `/health/ready` on WS_PORT (default 3002), and shuts down gracefully.
 * Socket.IO and Redis fan-out are added by E13.
 */
export async function runWebsocketMain(): Promise<void> {
  let env: WebsocketEnv;
  try {
    env = loadEnv(websocketEnvSchema);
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
    const server = await startHealthHttpServer(env.WS_PORT);
    writeStructuredLog(
      'info',
      { service: SERVICE, event: 'process.started', port: server.port },
      'WebSocket process started',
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
      'WebSocket process failed to start',
      process.stderr,
    );
    process.exitCode = 1;
  }
}

if (isEntryPoint(import.meta.url)) {
  void runWebsocketMain();
}
