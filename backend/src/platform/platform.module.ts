import { Controller, Get, Global, MiddlewareConsumer, Module, NestModule, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { env } from '../app.env';
import { AuditService } from './audit.service';
import { AuthController, TeamController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { Public } from './context';
import { DemoController } from './demo';
import { FileController, FileService } from './files';
import { RequestLogger } from './http';
import { NotificationService } from './notifications';
import { PrismaService } from './prisma.service';
import { storageProvider } from './storage';

@Controller()
class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get('health') health() { return { ok: true, service: env.SERVICE_NAME }; }
  @Public() @Get('ready') async ready() {
    try { await this.db.$queryRaw`SELECT 1`; } catch { throw new ServiceUnavailableException('Database is not reachable'); }
    return { ok: true };
  }
}

@Global()
@Module({
  imports: [
    JwtModule.register({ secret: env.JWT_SECRET, signOptions: { expiresIn: '15m', issuer: env.SERVICE_NAME, algorithm: 'HS256' }, verifyOptions: { issuer: env.SERVICE_NAME, algorithms: ['HS256'] } }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({ throttlers: [{ limit: 240, ttl: 60_000 }], skipIf: () => env.NODE_ENV === 'test' }),
  ],
  controllers: [HealthController, AuthController, TeamController, FileController, DemoController],
  providers: [PrismaService, AuditService, AuthService, FileService, storageProvider, NotificationService,
    { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [PrismaService, AuditService, AuthService, FileService, NotificationService, JwtModule],
})
export class PlatformModule implements NestModule {
  configure(c: MiddlewareConsumer) { c.apply(RequestLogger).forRoutes('{*path}'); }
}
