import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as http from 'http';
import next from 'next';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const port = Number(process.env.PORT ?? 3000);
  const dev = process.env.NODE_ENV !== 'production';

  const nextApp = next({ dev, hostname: '0.0.0.0', port });
  await nextApp.prepare();
  const nextHandler = nextApp.getRequestHandler();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: dev
        ? false
        : { maxAge: 15552000, includeSubDomains: true, preload: false },
    }),
  );

  let corsOrigins: string | string[] = `http://localhost:${port}`;
  if (process.env.CORS_ORIGINS) {
    corsOrigins = process.env.CORS_ORIGINS.split(',').map((o) => o.trim());
  } else if (process.env.FRONTEND_URL) {
    corsOrigins = process.env.FRONTEND_URL;
  }

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();
  await app.init();

  const expressApp = app.getHttpAdapter().getInstance() as (
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ) => void;

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/api' || urlPath.startsWith('/api/')) {
      expressApp(req, res);
    } else {
      void nextHandler(req, res);
    }
  });

  if (dev) {
    const upgradeHandler = nextApp.getUpgradeHandler();
    server.on('upgrade', (req, socket, head) => {
      void upgradeHandler(req, socket, head);
    });
  }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    await app.close();
    await nextApp.close();
  };
  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(
      `FleetCore running on http://0.0.0.0:${port} (UI: /, API: /api)`,
    );
  });
}
void bootstrap();
