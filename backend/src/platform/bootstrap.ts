import { Type, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { env } from '../app.env';
import { ErrorFilter, logLine } from './http';

export function configure(app: NestExpressApplication) {
  if (env.TRUST_PROXY) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // Answers hold personal data, so browsers and proxies must not keep copies. No ETags means no 304s either.
  app.set('etag', false);
  app.use('/v1', (_req: Request, res: Response, next: NextFunction) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '2mb' });
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true, exposedHeaders: ['Content-Disposition', 'X-Request-Id'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}
export async function start(module: Type<unknown>) {
  // rawBody lets webhook handlers verify signatures over the exact bytes received.
  const app = configure(await NestFactory.create<NestExpressApplication>(module, { rawBody: true, logger: ['error', 'warn'] }));
  if (env.NODE_ENV !== 'production' || env.DEMO) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle(env.SERVICE_NAME).setVersion('1').addBearerAuth().build());
    SwaggerModule.setup('docs', app, doc);
  }
  await app.listen(env.PORT);
  logLine('info', 'listening', { port: env.PORT, env: env.NODE_ENV });
}
