import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configure } from '../../src/platform/bootstrap';
import { PrismaService } from '../../src/platform/prisma.service';

export async function boot() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configure(mod.createNestApplication<NestExpressApplication>({ rawBody: true }));
  await app.init();
  const db = app.get(PrismaService);
  // The test database is wiped before each file.
  const tables = await db.$queryRaw<{ t: string }[]>`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const [{ d }] = await db.$queryRaw<{ d: string }[]>`SELECT current_database() AS d`;
  if (!d.endsWith('_test')) throw new Error(`Refusing to wipe ${d}`);
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.t}"`).join(',')} RESTART IDENTITY CASCADE`);
  const http = () => request(app.getHttpServer());
  const as = (token: string) => {
    const go = (m: 'get' | 'post' | 'put' | 'patch' | 'delete') => (url: string) => http()[m](url).set('Authorization', `Bearer ${token}`);
    return { get: go('get'), post: go('post'), put: go('put'), patch: go('patch'), delete: go('delete') };
  };
  return { app, db, http, as };
}
export type Ctx = Awaited<ReturnType<typeof boot>>;
export const PASSWORD = 'correct horse battery';
