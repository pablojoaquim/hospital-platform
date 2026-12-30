import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { HEALTH_LIVE_BODY, HEALTH_READY_BODY } from './health.js';
import { resolveRequestId } from './request-id.js';

export interface RunningHealthServer {
  readonly server: Server;
  readonly port: number;
  close(): Promise<void>;
}

function sendJson(
  response: ServerResponse,
  statusCode: number,
  requestId: string,
  body: unknown,
): void {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-request-id': requestId,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'cross-origin-resource-policy': 'same-site',
  });
  response.end(JSON.stringify(body));
}

function createHealthRequestHandler() {
  return (request: IncomingMessage, response: ServerResponse): void => {
    const requestId = resolveRequestId(request.headers['x-request-id']);
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }
    const method = request.method ?? 'GET';

    if (method === 'GET' && pathname === '/health/live') {
      sendJson(response, 200, requestId, HEALTH_LIVE_BODY);
      return;
    }
    if (method === 'GET' && pathname === '/health/ready') {
      sendJson(response, 200, requestId, HEALTH_READY_BODY);
      return;
    }

    sendJson(response, 404, requestId, {
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'The requested resource was not found.',
        requestId,
      },
    });
  };
}

/** Minimal health HTTP listener for WebSocket and Worker process skeletons. */
export function startHealthHttpServer(port: number): Promise<RunningHealthServer> {
  const server = createServer(createHealthRequestHandler());
  return new Promise<RunningHealthServer>((resolve, reject) => {
    const onError = (error: Error): void => {
      reject(error);
    };
    server.once('error', onError);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', onError);
      const address = server.address();
      const actualPort = typeof address === 'object' && address !== null ? address.port : port;
      resolve({
        server,
        port: actualPort,
        close: () =>
          new Promise<void>((resolveClose, rejectClose) => {
            server.close((error) => {
              if (error) rejectClose(error);
              else resolveClose();
            });
          }),
      });
    });
  });
}
