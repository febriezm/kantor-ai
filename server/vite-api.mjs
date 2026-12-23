import http from 'node:http';

function readRawBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return Promise.resolve('');
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Vite dev middleware: teruskan `/api` ke worker `:3001`, atau jalankan handler in-process saat memakai `npm run dev` saja. */
export function auroraApiPlugin() {
  let loaded = null;
  let schedulerTimer = null;
  let amoraSyncTimer = null;

  const ensureInProcessHandler = (server) => {
    if (!loaded) {
      loaded = server.ssrLoadModule('/server/index.mjs').then((mod) => {
        if (!schedulerTimer && typeof mod.startAuditScheduler === 'function') {
          schedulerTimer = mod.startAuditScheduler();
        }
        if (!amoraSyncTimer && typeof mod.startAmoraSyncScheduler === 'function') {
          amoraSyncTimer = mod.startAmoraSyncScheduler();
        }
        return { handler: mod.createApiHandler() };
      });
    }
    return loaded;
  };

  const clearCached = () => {
    loaded = null;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    if (amoraSyncTimer) {
      clearInterval(amoraSyncTimer);
      amoraSyncTimer = null;
    }
  };

  return {
    name: 'aurora-worker-fallback',
    configureServer(server) {
      server.httpServer?.once('close', clearCached);
      server.watcher.on('change', (file) => {
        if (file.includes('server') || file.endsWith('workflow.ts')) clearCached();
      });

      server.middlewares.use('/api', async (req, res) => {
        const reqUrl = req.originalUrl || `/api${req.url || ''}`;
        const rawBody = await readRawBody(req).catch(() => '');
        const headers = { ...req.headers, host: '127.0.0.1:3001' };
        if (rawBody) headers['content-length'] = String(Buffer.byteLength(rawBody));

        const proxyReq = http.request(
          { hostname: '127.0.0.1', port: 3001, path: reqUrl, method: req.method, headers },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
            proxyRes.pipe(res);
          },
        );
        proxyReq.on('error', async (err) => {
          if (err && err.code === 'ECONNREFUSED') {
            try {
              const { handler } = await ensureInProcessHandler(server);
              req.url = reqUrl;
              req.__rawBody = rawBody;
              await handler(req, res);
            } catch (fallbackErr) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: false, error: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr) }));
            }
            return;
          }
          res.statusCode = 502;
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Proxy error' }));
        });
        proxyReq.end(rawBody || undefined);
      });
    },
  };
}
