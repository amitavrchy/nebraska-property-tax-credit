import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '../app.roles';

export interface Actor { id: string; role: Role; orgId: string | null }

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
/** Opts a route out of authentication. Everything else requires a signed-in user. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest().user);
