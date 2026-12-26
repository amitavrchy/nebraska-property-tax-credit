import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { env } from '../app.env';
import { Role, SELF_SIGNUP_ROLES, sessionDays } from '../app.roles';
import { AuditService } from './audit.service';
import type { RegisterDto, TeamMemberDto } from './auth.dto';
import type { Actor } from './context';
import { hashPassword, randomToken, sha256, verifyPassword } from './crypto';
import { NotificationService } from './notifications';
import { PrismaService } from './prisma.service';

const LOCK_AFTER = 8, LOCK_MINUTES = 15;
export const publicUser = { id: true, email: true, name: true, role: true, orgId: true, disabledAt: true, mustChangePassword: true, org: { select: { id: true, name: true } } } as const;

/** A phone can be out of range for a few days. */
const RETRY_WINDOW = 3 * 86_400_000;

@Injectable()
export class AuthService {
  constructor(private db: PrismaService, private jwt: JwtService, private audit: AuditService, private notes: NotificationService) {}

  async register(dto: RegisterDto) {
    const rule = SELF_SIGNUP_ROLES[dto.role as keyof typeof SELF_SIGNUP_ROLES];
    if (rule.needsOrg && !dto.organizationName) throw new BadRequestException('Organization name is required');
    if (await this.db.user.findUnique({ where: { email: dto.email } })) throw new ConflictException('An account with this email already exists');
    const passwordHash = await hashPassword(dto.password);
    const user = await this.db.$transaction(async (tx) => {
      const org = rule.needsOrg ? await tx.organization.create({ data: { name: dto.organizationName! } }) : null;
      const u = await tx.user.create({ data: { email: dto.email, name: dto.name, role: dto.role, passwordHash, orgId: org?.id } });
      await this.audit.log({ id: u.id, role: dto.role as Actor['role'], orgId: u.orgId }, 'user.registered', 'User', u.id, undefined, tx);
      return u;
    });
    return this.startSession(user.id);
  }

  async login(email: string, password: string) {
    const user = await this.db.user.findUnique({ where: { email } });
    const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
    const ok = await verifyPassword(password, user?.passwordHash);
    if (!user || !ok || locked || user.disabledAt) {
      if (user && !ok && !locked) {
        // Atomic increment: parallel guesses must all count.
        const { failedLogins } = await this.db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
        if (failedLogins >= LOCK_AFTER) await this.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
      }
      throw new UnauthorizedException('Email or password is incorrect');
    }
    await this.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    await this.audit.log({ id: user.id, role: user.role as Actor['role'], orgId: user.orgId }, 'user.login', 'User', user.id);
    return this.startSession(user.id);
  }

  async startSession(userId: string, family: string = randomUUID(), tx: Prisma.TransactionClient = this.db) {
    const refreshToken = randomToken(), user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: publicUser });
    await tx.refreshToken.create({ data: { userId, family, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + sessionDays(user.role as Role) * 86_400_000) } });
    return { accessToken: await this.jwt.signAsync({ sub: userId }), refreshToken, user };
  }

  /**
   * Swaps a refresh token for a new one. A used token that comes back ends the whole chain, because it may be a copy.
   * Phones lose replies in places with bad signal, so a phone may repeat the swap while the replacement was never used.
   * The lost replacement is cancelled then. If it does turn up, someone else holds it, and the chain ends.
   */
  async refresh(token: string | undefined, phone = false) {
    if (!token) throw new UnauthorizedException('Sign in to continue');
    const row = await this.db.refreshToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.expiresAt < new Date() || row.user.disabledAt) throw new UnauthorizedException('Your session has expired');
    const session = await this.db.$transaction(async (tx) => {
      // Conditional updates: only one of two concurrent refreshes can claim the token.
      const claimed = await tx.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
      const retried = !claimed.count && phone && row.replacedById ? await tx.refreshToken.updateMany({ where: { id: row.replacedById, revokedAt: null, createdAt: { gt: new Date(Date.now() - RETRY_WINDOW) } }, data: { revokedAt: new Date() } }) : { count: 0 };
      if (!claimed.count && !retried.count) return null;
      const next = await this.startSession(row.userId, row.family, tx);
      if (phone) await tx.refreshToken.update({ where: { id: row.id }, data: { replacedById: (await tx.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(next.refreshToken) } })).id } });
      return next;
    });
    if (session) return session;
    await this.db.refreshToken.updateMany({ where: { family: row.family, revokedAt: null }, data: { revokedAt: new Date() } });
    throw new UnauthorizedException('Your session has expired');
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const row = await this.db.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (row) await this.db.refreshToken.updateMany({ where: { family: row.family, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** The answer is the same whether or not the account exists. */
  async forgot(email: string) {
    const user = await this.db.user.findUnique({ where: { email } });
    let devLink: string | undefined;
    if (user && !user.disabledAt && (await this.db.passwordReset.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } })) < 5) {
      const token = randomToken();
      const row = await this.db.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) } });
      // After "#" so the token never reaches a server log.
      const link = `${env.PUBLIC_WEB_URL}/reset#${token}`;
      await this.notes.queue({ channel: 'email', to: email, subject: 'Choose a new password', body: `Use this link within 30 minutes to choose a new password:\n${link}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`, template: 'password.reset', dedupeKey: `reset:${row.id}`, subjectId: user.id });
      void this.notes.dispatch(5).catch(() => undefined);
      if (env.NODE_ENV !== 'production' && !env.RESEND_API_KEY) devLink = link;
    }
    return { sent: true, ...(devLink ? { devLink } : {}) };
  }
  async reset(token: string, next: string) {
    const row = await this.db.passwordReset.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    const bad = () => new BadRequestException('This link has expired or was already used. Ask for a new one.');
    if (!row || row.usedAt || row.expiresAt < new Date() || row.user.disabledAt) throw bad();
    const passwordHash = await hashPassword(next);
    await this.db.$transaction(async (tx) => {
      if (!(await tx.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })).count) throw bad();
      await tx.passwordReset.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash, mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ id: row.userId, role: row.user.role as Actor['role'], orgId: row.user.orgId }, 'user.password_reset', 'User', row.userId, undefined, tx);
    });
    return this.startSession(row.userId);
  }

  me(id: string) { return this.db.user.findUniqueOrThrow({ where: { id }, select: publicUser }); }

  async changePassword(actor: Actor, current: string, next: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await verifyPassword(current, user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await hashPassword(next);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: actor.id }, data: { passwordHash, mustChangePassword: false } });
      await tx.refreshToken.updateMany({ where: { userId: actor.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(actor, 'user.password_changed', 'User', actor.id, undefined, tx);
    });
    return this.startSession(actor.id);
  }

  listTeam(actor: Actor) {
    return this.db.user.findMany({ where: { orgId: this.org(actor) }, select: publicUser, orderBy: { name: 'asc' } });
  }
  async addTeamMember(actor: Actor, dto: TeamMemberDto) {
    const orgId = this.org(actor);
    if (await this.db.user.findUnique({ where: { email: dto.email } })) throw new ConflictException('An account with this email already exists');
    const temporaryPassword = randomToken(12);
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await this.db.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { ...dto, orgId, passwordHash, mustChangePassword: true }, select: publicUser });
      await this.audit.log(actor, 'team.added', 'User', u.id, { role: dto.role }, tx);
      return u;
    });
    // Shown once to the admin, who passes it on. Only the hash is stored.
    return { user, temporaryPassword };
  }
  async setTeamStatus(actor: Actor, id: string, disabled: boolean) {
    if (id === actor.id) throw new BadRequestException('You cannot disable your own account');
    const target = await this.db.user.findFirst({ where: { id, orgId: this.org(actor) } });
    if (!target) throw new NotFoundException('Team member not found');
    return this.db.$transaction(async (tx) => {
      if (disabled) await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(actor, disabled ? 'team.disabled' : 'team.enabled', 'User', id, undefined, tx);
      return tx.user.update({ where: { id }, data: { disabledAt: disabled ? new Date() : null }, select: publicUser });
    });
  }
  private org(actor: Actor) {
    if (!actor.orgId) throw new ForbiddenException('You are not part of an organization');
    return actor.orgId;
  }
}
