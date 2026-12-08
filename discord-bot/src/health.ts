import { createServer, type Server } from 'node:http';
import { renderMetrics, type GaugeSnapshot } from './metrics.js';

export type HealthSnapshot = GaugeSnapshot & {
  /** Present when preflight or the gateway is not healthy. */
  error?: string;
};

export type HealthOptions = {
  port: number;
  host?: string;
  snapshot: () => HealthSnapshot;
  /** Optional hook so the caller can log requests without importing config. */
  onRequest?: (path: string, status: number) => void;
};

const noStore = { 'cache-control': 'no-store' };

/**
 * `/health` is a readiness probe: 503 until the catalog, ffmpeg, and gateway
 * are all up. `/metrics` is a Prometheus text scrape and is always available.
 */
export function startHealthServer(options: HealthOptions): Server {
  const { port, host = '0.0.0.0', snapshot, onRequest } = options;

  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    const current = snapshot();

    if (path === '/health' || path === '/ready') {
      const status = current.ready ? 200 : 503;
      const body = JSON.stringify({
        ok: current.ready,
        ready: current.ready,
        gateway: current.gateway,
        preflight: current.preflight,
        uptime: current.uptimeSeconds,
        guilds: current.guilds,
        sessions: current.sessions,
        rss: current.rssBytes,
        error: current.error,
      });
      response.writeHead(status, { ...noStore, 'content-type': 'application/json' });
      response.end(body);
      onRequest?.(path, status);
      return;
    }

    if (path === '/metrics') {
      response.writeHead(200, {
        ...noStore,
        'content-type': 'text/plain; version=0.0.4; charset=utf-8',
      });
      response.end(renderMetrics(current));
      onRequest?.(path, 200);
      return;
    }

    response.writeHead(404, { ...noStore, 'content-type': 'text/plain' });
    response.end('not found');
    onRequest?.(path, 404);
  });

  server.listen(port, host);
  return server;
}
