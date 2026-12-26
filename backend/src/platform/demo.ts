import { Body, Controller, Get, HttpCode, NotFoundException, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsString } from 'class-validator';
import type { Request, Response } from 'express';
import { env } from '../app.env';
import { DEMO_ACCOUNTS, Role } from '../app.roles';
import { AuditService } from './audit.service';
import { sendSession } from './auth.controller';
import { AuthService } from './auth.service';
import { Public } from './context';
import { PrismaService } from './prisma.service';

class DemoDto { @IsString() @IsIn(DEMO_ACCOUNTS.map((a) => a.role)) role: string; }

/** Lets a visitor look around without an account. Only the made-up accounts listed in app.roles.ts, and only when DEMO is on. */
@Controller('v1/demo') @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } })
export class DemoController {
  constructor(private db: PrismaService, private auth: AuthService, private audit: AuditService) {}
  @Get() doors() { return { on: env.DEMO, accounts: env.DEMO ? DEMO_ACCOUNTS.map(({ role, label, about }) => ({ role, label, about })) : [] }; }
  @HttpCode(200) @Post() async enter(@Body() dto: DemoDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!env.DEMO) throw new NotFoundException('The demo is not on');
    const { email } = DEMO_ACCOUNTS.find((a) => a.role === dto.role)!;
    // Another visitor may have disabled the account while trying things out.
    const { count } = await this.db.user.updateMany({ where: { email }, data: { disabledAt: null, mustChangePassword: false } });
    if (!count) throw new NotFoundException('The demo data is not loaded yet');
    const u = await this.db.user.findUniqueOrThrow({ where: { email } });
    await this.audit.log({ id: u.id, role: u.role as Role, orgId: u.orgId }, 'user.demo', 'User', u.id);
    return sendSession(req, res, await this.auth.startSession(u.id));
  }
}
