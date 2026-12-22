import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { WebSocketServer } from 'ws';
import { attachOptionalAuth, verifyCsrfForCookieMutations } from './server/auth';
import { db, runMigrations, seedDatabaseIfEmpty } from './server/db';
import { adminRouter } from './server/routes/adminRoutes';
import { paymentsAndQuranRouter } from './server/routes/paymentsAndQuran';
import { publicAndAuthRouter } from './server/routes/publicAndAuth';
import { studentRouter } from './server/routes/studentRoutes';
import { teacherRouter } from './server/routes/teacherRoutes';
import { attachClassroomWebSocket } from './server/wsClassroom';

export function createApiApp() {
  const app = express();
  // Trust reverse-proxy X-Forwarded-* headers so HTTPS iframe cookies and IPs resolve accurately
  app.set('trust proxy', 1);
  // Capture rawBody for Safepay HMAC-SHA256 webhook verification
  app.use(
    express.json({
      limit: '15mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(cookieParser());
  app.use(attachOptionalAuth);
  app.use('/api', verifyCsrfForCookieMutations);

  app.use('/api', publicAndAuthRouter);
  app.use('/api/student', studentRouter);
  app.use('/api/teacher', teacherRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', paymentsAndQuranRouter);

  // Serve generated /src/assets/images files safely in both dev and production
  app.use(
    '/src/assets/images',
    express.static(path.resolve(process.cwd(), 'src/assets/images'))
  );
  return app;
}

async function startServer() {
  runMigrations();
  seedDatabaseIfEmpty();

  const app = createApiApp();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/classroom' });
  attachClassroomWebSocket(wss);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/javascript');
      res.sendFile(path.join(distDir, 'sw.js'));
    });
    app.get('/manifest.json', (_req, res) => {
      res.type('application/manifest+json');
      res.sendFile(path.join(distDir, 'manifest.json'));
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Ishaat Al Quran Academy server running on http://0.0.0.0:${port}`);
    db.prepare('SELECT 1').get();
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('server.ts') &&
  process.env.NO_AUTO_START !== '1'
) {
  void startServer();
}

