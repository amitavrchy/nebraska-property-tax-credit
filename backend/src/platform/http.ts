import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Injectable, NestMiddleware } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../app.env';

export function logLine(level: 'info' | 'error', msg: string, fields: Record<string, unknown> = {}) {
  if (env.NODE_ENV === 'test') return;
  process.stdout.write(JSON.stringify({ at: new Date().toISOString(), level, msg, ...fields }) + '\n');
}

@Injectable()
export class RequestLogger implements NestMiddleware {
  use(req: Request & { id?: string; user?: { id: string } }, res: Response, next: NextFunction) {
    req.id = randomUUID();
    res.setHeader('X-Request-Id', req.id);
    const start = process.hrtime.bigint();
    res.on('finish', () => logLine('info', 'request', {
      requestId: req.id, method: req.method,
      // The route pattern, not the URL: URLs carry ids and signatures.
      route: req.route?.path ?? 'unmatched', status: res.statusCode,
      ms: Number((process.hrtime.bigint() - start) / 1_000_000n), userId: req.user?.id,
    }));
    next();
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(err: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest(), res = host.switchToHttp().getResponse<Response>();
    let status = 500, message: string | string[] = 'Something went wrong on our side', code = 'internal_error';
    if (err instanceof HttpException) {
      status = err.getStatus();
      const body = err.getResponse() as any;
      message = typeof body === 'string' ? body : body.message ?? err.message;
      code = body?.code ?? (Array.isArray(message) ? 'validation_failed' : `http_${status}`);
    } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      status = 409; message = 'That already exists'; code = 'conflict';
    } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      status = 404; message = 'Not found'; code = 'not_found';
    }
    if (status >= 500) logLine('error', 'unhandled', { requestId: req.id, error: err instanceof Error ? err.name : 'unknown', stack: err instanceof Error ? err.stack?.split('\n').slice(1, 6) : undefined });
    if (res.headersSent) return res.end();
    const list = Array.isArray(message) ? message : undefined;
    res.status(status).json({ error: { code, message: list ? list[0] : message, details: list, requestId: req.id } });
  }
}
