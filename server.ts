import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app';
import { createDbConnection, resolveDatabaseUrl } from './src/db/client';
import { assertProductionSecurityConfig } from './src/server/security/runtimeConfig';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

async function start() {
  assertProductionSecurityConfig(process.env);
  const dbUrl = resolveDatabaseUrl();
  const dbBundle = dbUrl ? createDbConnection(dbUrl) : null;
  const app = createApp({ db: dbBundle?.db });

  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `BizFlow server listening on http://localhost:${PORT} (DB pool: ${dbBundle ? 'configured' : 'not configured'})`
    );
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
