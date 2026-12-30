import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EnvValidationError } from '@hmp/config';

export type ProcessService = 'api' | 'websocket' | 'worker';
export type StructuredLogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

type WritableLike = Pick<NodeJS.WriteStream, 'write'>;

/** Write one JSON log line without ever serialising raw request URLs or env values. */
export function writeStructuredLog(
  level: StructuredLogLevel,
  fields: Readonly<Record<string, unknown>>,
  message: string,
  stream: WritableLike = process.stdout,
): void {
  stream.write(
    `${JSON.stringify({ level, time: new Date().toISOString(), ...fields, msg: message })}\n`,
  );
}

/** Log only the failing variable names for an invalid process environment. */
export function logEnvValidationFailure(
  service: ProcessService,
  error: EnvValidationError,
  stream: WritableLike = process.stderr,
): void {
  writeStructuredLog(
    'fatal',
    { service, event: 'process.env_invalid', variables: error.variables },
    'Invalid environment configuration',
    stream,
  );
}

/** Return a short, non-sensitive error description for startup failure logs. */
export function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Unknown error';
}

export interface GracefulShutdownOptions {
  service: ProcessService;
  close: () => Promise<void>;
  timeoutMs?: number;
  processRef?: NodeJS.Process;
  exit?: (code: number) => void;
  allowIpcShutdown?: boolean;
}

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 5_000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Graceful shutdown timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  }) as Promise<T>;
}

/**
 * Install SIGTERM/SIGINT handlers that close resources once and exit cleanly.
 * Tests on Windows cannot deliver POSIX SIGTERM to a child process, so an IPC
 * message `{ type: 'hmp:shutdown' }` triggers the same SIGTERM shutdown path
 * when the process was spawned with an IPC channel.
 */
export function registerGracefulShutdown(options: GracefulShutdownOptions): () => void {
  const proc = options.processRef ?? process;
  const exit = options.exit ?? ((code: number) => proc.exit(code));
  const timeoutMs = options.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const allowIpcShutdown = options.allowIpcShutdown !== false;
  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    writeStructuredLog(
      'info',
      { service: options.service, event: 'process.shutdown', signal },
      'Graceful shutdown started',
    );
    try {
      await withTimeout(options.close(), timeoutMs);
      writeStructuredLog(
        'info',
        { service: options.service, event: 'process.stopped', signal },
        'Graceful shutdown completed',
      );
      exit(0);
    } catch (error) {
      writeStructuredLog(
        'error',
        {
          service: options.service,
          event: 'process.shutdown_failed',
          signal,
          error: safeErrorMessage(error),
        },
        'Graceful shutdown failed',
        process.stderr,
      );
      exit(1);
    }
  }

  const onSigterm = (): void => {
    void shutdown('SIGTERM');
  };
  const onSigint = (): void => {
    void shutdown('SIGINT');
  };
  const onMessage = (message: unknown): void => {
    if (
      typeof message === 'object' &&
      message !== null &&
      (message as { type?: unknown }).type === 'hmp:shutdown'
    ) {
      void shutdown('SIGTERM');
    }
  };

  proc.on('SIGTERM', onSigterm);
  proc.on('SIGINT', onSigint);
  if (allowIpcShutdown && typeof proc.send === 'function') {
    proc.on('message', onMessage);
  }

  return () => {
    proc.off('SIGTERM', onSigterm);
    proc.off('SIGINT', onSigint);
    proc.off('message', onMessage);
  };
}

/** True when the module identified by `metaUrl` is the current Node entrypoint. */
export function isEntryPoint(
  metaUrl: string,
  argv1: string | undefined = process.argv[1],
): boolean {
  if (argv1 === undefined) return false;
  try {
    const modulePath = path.resolve(fileURLToPath(metaUrl));
    const entryPath = path.resolve(argv1);
    return process.platform === 'win32'
      ? modulePath.toLowerCase() === entryPath.toLowerCase()
      : modulePath === entryPath;
  } catch {
    return false;
  }
}
