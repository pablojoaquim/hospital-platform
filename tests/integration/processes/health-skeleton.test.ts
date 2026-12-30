import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ENTRYPOINTS = {
  api: 'apps/api/src/index.ts',
  websocket: 'src/processes/websocket/main.ts',
  worker: 'src/processes/worker/main.ts',
} as const;

type ServiceName = keyof typeof ENTRYPOINTS;

const VALID_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://migration_owner:OWNER_SECRET_CANARY@127.0.0.1:5432/hmp',
  DATABASE_RUNTIME_URL: 'postgresql://app_runtime:RUNTIME_SECRET_CANARY@127.0.0.1:5432/hmp',
  REDIS_URL: 'redis://:REDIS_SECRET_CANARY@127.0.0.1:6379/0',
  LOG_LEVEL: 'info',
} as const;

interface ExitResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

interface RunningProcess {
  readonly service: ServiceName;
  readonly child: ChildProcess;
  readonly exit: Promise<ExitResult>;
  output(): string;
  waitForExit(timeoutMs: number): Promise<ExitResult>;
}

const activeChildren = new Set<ChildProcess>();

afterEach(() => {
  for (const child of activeChildren) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
    }
  }
  activeChildren.clear();
});

function buildEnv(overrides: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.API_PORT;
  delete env.WS_PORT;
  delete env.WORKER_PORT;
  delete env.CORS_ALLOWED_ORIGINS;
  for (const key of ['DATABASE_URL', 'DATABASE_RUNTIME_URL', 'REDIS_URL'] as const) {
    delete env[key];
  }
  Object.assign(env, VALID_ENV, overrides);
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
  }
  return env;
}

function spawnService(
  service: ServiceName,
  overrides: Readonly<Record<string, string | undefined>> = {},
): RunningProcess {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', path.join(REPO_ROOT, ENTRYPOINTS[service])],
    {
      cwd: REPO_ROOT,
      env: buildEnv(overrides),
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  );
  activeChildren.add(child);
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString('utf8');
  });

  const exit = new Promise<ExitResult>((resolve) => {
    child.once('exit', (code, signal) => {
      activeChildren.delete(child);
      resolve({ code, signal });
    });
  });

  return {
    service,
    child,
    exit,
    output: () => output,
    waitForExit: (timeoutMs: number) =>
      new Promise<ExitResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`${service} did not exit within ${timeoutMs} ms\n${output}`));
        }, timeoutMs);
        void exit.then((result) => {
          clearTimeout(timer);
          resolve(result);
        });
      }),
  };
}

async function waitForHealth(
  running: RunningProcess,
  port: number,
  pathname = '/health/live',
  timeoutMs = 15_000,
): Promise<Response> {
  const deadline = Date.now() + timeoutMs;
  const url = `http://127.0.0.1:${port}${pathname}`;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (running.child.exitCode !== null || running.child.signalCode !== null) {
      throw new Error(
        `${running.service} exited before ${url} became ready (code=${String(running.child.exitCode)})\n${running.output()}`,
      );
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      return response;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(
    `${running.service} did not serve ${url} within ${timeoutMs} ms: ${String(lastError)}\n${running.output()}`,
  );
}

async function requestGracefulShutdown(
  running: RunningProcess,
  timeoutMs = 5_000,
): Promise<{ result: ExitResult; elapsedMs: number }> {
  const startedAt = Date.now();
  if (process.platform === 'win32') {
    // Windows cannot deliver POSIX SIGTERM to a child process; the same
    // shutdown handler is triggered through the IPC test hook instead.
    if (!running.child.connected) {
      throw new Error(`${running.service} IPC channel is not connected`);
    }
    running.child.send({ type: 'hmp:shutdown' });
  } else {
    running.child.kill('SIGTERM');
  }
  const result = await running.waitForExit(timeoutMs);
  return { result, elapsedMs: Date.now() - startedAt };
}

function parseJsonLines(output: string): Array<Record<string, unknown>> {
  const records: Array<Record<string, unknown>> = [];
  for (const line of output.split(/\r?\n/u)) {
    if (!line.trim().startsWith('{')) continue;
    try {
      records.push(JSON.parse(line) as Record<string, unknown>);
    } catch {
      // Ignore non-JSON lines from the runtime/loader.
    }
  }
  return records;
}

describe('process health skeletons (E01-T03 / E01-FR-02)', () => {
  it('API /health/live returns 200 JSON with security and no-store headers; /health/ready responds', async () => {
    const api = spawnService('api');
    const live = await waitForHealth(api, 3001);
    expect(live.status).toBe(200);
    expect(live.headers.get('content-type')).toContain('application/json');
    expect(live.headers.get('cache-control')).toBe('no-store');

    const liveBody = (await live.json()) as { status: string };
    expect(liveBody).toEqual({ status: 'ok' });

    const ready = await waitForHealth(api, 3001, '/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.headers.get('cache-control')).toBe('no-store');
    const readyBody = (await ready.json()) as {
      status: string;
      checks: { postgres: string; redis: string };
    };
    expect(readyBody).toEqual({ status: 'ok', checks: { postgres: 'ok', redis: 'ok' } });

    const securityResponse = await fetch('http://127.0.0.1:3001/health/live?q=CANARY_QUERY_987', {
      headers: {
        'x-request-id': 'req_test-123',
        authorization: 'Bearer CANARY_AUTH_TOKEN_456',
        origin: 'http://localhost:5173',
      },
    });
    expect(securityResponse.status).toBe(200);
    expect(securityResponse.headers.get('x-request-id')).toBe('req_test-123');
    expect(securityResponse.headers.get('cache-control')).toBe('no-store');
    expect(securityResponse.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(securityResponse.headers.get('content-security-policy')).toContain(
      "frame-ancestors 'none'",
    );
    expect(securityResponse.headers.get('x-content-type-options')).toBe('nosniff');
    expect(securityResponse.headers.get('referrer-policy')).toBe('no-referrer');
    expect(securityResponse.headers.get('x-frame-options')).toBe('DENY');
    expect(securityResponse.headers.get('cross-origin-resource-policy')).toBe('same-site');
    expect(securityResponse.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:5173',
    );
    expect(securityResponse.headers.get('strict-transport-security')).toBeNull();

    const disallowedOrigin = await fetch('http://127.0.0.1:3001/health/live', {
      headers: { origin: 'https://evil.example' },
    });
    expect(disallowedOrigin.headers.get('access-control-allow-origin')).toBeNull();

    const generatedRequestId = await fetch('http://127.0.0.1:3001/health/live', {
      headers: { 'x-request-id': 'invalid request id' },
    });
    expect(generatedRequestId.headers.get('x-request-id')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u,
    );

    const notFound = await fetch('http://127.0.0.1:3001/api/v1/missing', {
      headers: { 'x-request-id': 'req_missing-1' },
    });
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('cache-control')).toBe('no-store');
    expect(notFound.headers.get('x-request-id')).toBe('req_missing-1');
    const notFoundBody = (await notFound.json()) as {
      error: { code: string; message: string; requestId: string };
    };
    expect(notFoundBody).toEqual({
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'The requested resource was not found.',
        requestId: 'req_missing-1',
      },
    });

    const { result, elapsedMs } = await requestGracefulShutdown(api);
    expect(result).toEqual({ code: 0, signal: null });
    expect(elapsedMs).toBeLessThan(5_000);

    const logs = parseJsonLines(api.output());
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service: 'api', event: 'process.started', port: 3001 }),
        expect.objectContaining({ service: 'api', event: 'process.stopped', signal: 'SIGTERM' }),
      ]),
    );
    const combinedOutput = api.output();
    expect(combinedOutput).not.toContain('CANARY_QUERY_987');
    expect(combinedOutput).not.toContain('CANARY_AUTH_TOKEN_456');
    expect(combinedOutput).not.toContain('OWNER_SECRET_CANARY');
    expect(combinedOutput).not.toContain('RUNTIME_SECRET_CANARY');
    expect(combinedOutput).not.toContain('REDIS_SECRET_CANARY');
  }, 30_000);

  it('boot with missing required env exits non-zero before listening and logs only the variable name', async () => {
    const api = spawnService('api', { DATABASE_RUNTIME_URL: undefined });
    const result = await api.waitForExit(10_000);
    expect(result.code).not.toBe(0);
    expect(result.code).not.toBeNull();

    const output = api.output();
    expect(output).toContain('DATABASE_RUNTIME_URL');
    expect(output).not.toContain('OWNER_SECRET_CANARY');
    expect(output).not.toContain('RUNTIME_SECRET_CANARY');
    expect(output).not.toContain('REDIS_SECRET_CANARY');
    expect(output).not.toContain('process.started');

    const logs = parseJsonLines(output);
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: 'fatal',
          service: 'api',
          event: 'process.env_invalid',
          variables: ['DATABASE_RUNTIME_URL'],
        }),
      ]),
    );

    await expect(fetch('http://127.0.0.1:3001/health/live')).rejects.toThrow();
  }, 20_000);

  it('invalid env value logs the variable name without echoing the rejected value', async () => {
    const sentinel = 'redis://:INVALID_VALUE_SENTINEL_321@not a valid url';
    const api = spawnService('api', { REDIS_URL: sentinel });
    const result = await api.waitForExit(10_000);
    expect(result.code).not.toBe(0);

    const output = api.output();
    expect(output).toContain('REDIS_URL');
    expect(output).not.toContain('INVALID_VALUE_SENTINEL_321');
    expect(output).not.toContain('not a valid url');
    expect(output).not.toContain('process.started');
  }, 20_000);

  it('WebSocket process exposes /health/live on default port 3002 and shuts down cleanly within 5 s', async () => {
    const websocket = spawnService('websocket');
    const response = await waitForHealth(websocket, 3002);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok' });

    const { result, elapsedMs } = await requestGracefulShutdown(websocket);
    expect(result).toEqual({ code: 0, signal: null });
    expect(elapsedMs).toBeLessThan(5_000);

    const logs = parseJsonLines(websocket.output());
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service: 'websocket', event: 'process.started', port: 3002 }),
        expect.objectContaining({ service: 'websocket', event: 'process.stopped' }),
      ]),
    );
  }, 30_000);

  it('Worker process exposes /health/live on default port 3003 and shuts down cleanly within 5 s', async () => {
    const worker = spawnService('worker');
    const response = await waitForHealth(worker, 3003);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok' });

    const { result, elapsedMs } = await requestGracefulShutdown(worker);
    expect(result).toEqual({ code: 0, signal: null });
    expect(elapsedMs).toBeLessThan(5_000);

    const logs = parseJsonLines(worker.output());
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service: 'worker', event: 'process.started', port: 3003 }),
        expect.objectContaining({ service: 'worker', event: 'process.stopped' }),
      ]),
    );
  }, 30_000);
});
