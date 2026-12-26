import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '../app.roles';
import { Actor, IS_PUBLIC, ROLES } from './context';
import { PrismaService } from './prisma.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService, private db: PrismaService) {}

  async canActivate(ctx: ExecutionContext) {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = String(req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Sign in to continue');
    let sub: string;
    try { sub = (await this.jwt.verifyAsync(token)).sub; } catch { throw new UnauthorizedException('Your session has expired'); }
    // Role and status come from the database, so disabling an account takes effect immediately.
    const user = await this.db.user.findUnique({ where: { id: sub }, select: { id: true, role: true, orgId: true, disabledAt: true } });
    if (!user || user.disabledAt) throw new UnauthorizedException('This account is not active');
    req.user = { id: user.id, role: user.role as Role, orgId: user.orgId } satisfies Actor;
    const allowed = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (allowed && !allowed.includes(req.user.role)) throw new ForbiddenException('Your role cannot do this');
    return true;
  }
}
