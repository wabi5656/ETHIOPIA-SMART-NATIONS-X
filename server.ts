import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { assertProductionSecretsConfigured } from './server/src/config/secrets.ts';
import { flushPendingPostgresWrites, hydrateDbFromPostgresIfConfigured } from './server/src/db.ts';
import { apiRouter } from './server/src/index.ts';
import { closeDatabase } from './server/src/postgres.ts';
import { attachWebSocketServer } from './server/src/ws/signaling.ts';

async function startServer() {
  assertProductionSecretsConfigured();
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const requestedPort = Number(process.env.PORT) || 3000;
  const nginxPort = Number(process.env.NGINX_PORT) || 0;
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  // In reverse-proxied containers where PORT may equal NGINX_PORT (e.g. 8080),
  // bind to the upstream app port (3000) expected by nginx instead of colliding with EADDRINUSE.
  const PORT = nginxPort > 0 && requestedPort === nginxPort ? defaultAppPort : requestedPort;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(self)');
    if (process.env.NODE_ENV === 'production' && req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    const allowedOrigins = (process.env.CORS_ORIGIN || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    let originAllowed = false;
    if (origin) {
      try {
        const parsed = new URL(origin);
        originAllowed = parsed.host === host || allowedOrigins.includes(parsed.origin);
      } catch {
        // ignore invalid Origin
      }
    }
    if (origin && originAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'Authorization,Content-Type');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );

  // ESN-X v4.0 Ultra-Lightweight Network Engine: gzip JSON responses >= 1KB
  app.use('/api', (req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip')) {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent) return origJson(body);
      try {
        const serialized = Buffer.from(JSON.stringify(body), 'utf8');
        if (serialized.byteLength < 1024) {
          return origJson(body);
        }
        const gz = zlib.gzipSync(serialized, { level: zlib.constants.Z_BEST_SPEED });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(gz.byteLength));
        return res.send(gz);
      } catch {
        return origJson(body);
      }
    }) as typeof res.json;
    next();
  });

  app.use('/api', apiRouter);

  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const defaultViteCacheDir = path.resolve(process.cwd(), 'node_modules', '.vite');
    const nodeModulesDir = path.resolve(process.cwd(), 'node_modules');
    const canWriteDefaultCache = (() => {
      try {
        if (fs.existsSync(defaultViteCacheDir)) {
          fs.accessSync(defaultViteCacheDir, fs.constants.W_OK);
          return true;
        }
        fs.accessSync(nodeModulesDir, fs.constants.W_OK);
        return true;
      } catch {
        return false;
      }
    })();

    const vite = await createViteServer({
      configLoader: 'native',
      ...(canWriteDefaultCache ? {} : { cacheDir: path.join(os.tmpdir(), 'esnx-vite-cache') }),
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const dbInit = await hydrateDbFromPostgresIfConfigured();
  if (dbInit.warning) {
    console.warn(`[DATABASE WARNING] ${dbInit.warning}`);
  }
  console.log(
    `Database initialized in ${dbInit.storageMode.toUpperCase()} mode (${dbInit.studentCount} students${
      dbInit.migratedFromFile ? ', migrated from local JSON store' : ''
    }).`,
  );

  const listenOnPort = (targetPort: number, allowFallback: boolean) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (allowFallback && err.code === 'EADDRINUSE' && targetPort !== defaultAppPort) {
        console.warn(
          `Port ${targetPort} is already in use (likely reverse proxy); falling back to port ${defaultAppPort}.`,
        );
        httpServer.removeListener('error', onError);
        listenOnPort(defaultAppPort, false);
        return;
      }
      console.error(`HTTP server listen error on port ${targetPort}:`, err instanceof Error ? err.message : String(err));
      process.exit(1);
    };
    httpServer.once('error', onError);
    httpServer.listen(targetPort, '0.0.0.0', () => {
      httpServer.removeListener('error', onError);
      console.log(`ESN-X & UEMS X server + WebSocket (/ws) listening on http://0.0.0.0:${targetPort}`);
    });
  };

  listenOnPort(PORT, true);

  const gracefulShutdown = async (signal: string) => {
    console.log(`Received ${signal}; flushing pending database writes...`);
    await flushPendingPostgresWrites().catch(() => undefined);
    await closeDatabase().catch(() => undefined);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
