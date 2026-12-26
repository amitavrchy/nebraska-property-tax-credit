import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { env } from '../app.env';
import { ORG_ADMIN_ROLES } from '../app.roles';
import { ForgotDto, LoginDto, PasswordDto, RefreshDto, RegisterDto, ResetDto, TeamMemberDto, TeamStatusDto } from './auth.dto';
import { AuthService } from './auth.service';
import { Actor, CurrentUser, Public, Roles } from './context';

// Named per app: cookies ignore ports, so apps sharing a host would otherwise sign each other out.
const COOKIE = `${env.SERVICE_NAME}_refresh`;
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: env.NODE_ENV === 'production', path: '/v1/auth' };

/** Browsers keep the refresh token in an httpOnly cookie. Phones ask for it in the body and store it securely. */
export function sendSession(req: Request, res: Response, s: { accessToken: string; refreshToken: string; user: unknown }) {
  if (req.headers['x-client'] === 'mobile') return s;
  res.cookie(COOKIE, s.refreshToken, { ...cookieOptions, maxAge: 30 * 86_400_000 });
  return { accessToken: s.accessToken, user: s.user };
}

@Controller('v1/auth')
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class AuthController {
  constructor(private auth: AuthService) {}
  @Public() @Post('register') async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendSession(req, res, await this.auth.register(dto));
  }
  @Public() @HttpCode(200) @Post('login') async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendSession(req, res, await this.auth.login(dto.email, dto.password));
  }
  @Public() @HttpCode(200) @Post('refresh') async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendSession(req, res, await this.auth.refresh(dto?.refreshToken ?? req.cookies?.[COOKIE], req.headers['x-client'] === 'mobile'));
  }
  @Public() @HttpCode(204) @Post('logout') async logout(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(dto?.refreshToken ?? req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, cookieOptions);
  }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('forgot') forgot(@Body() dto: ForgotDto) { return this.auth.forgot(dto.email); }
  @Public() @HttpCode(200) @Post('reset') async reset(@Body() dto: ResetDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendSession(req, res, await this.auth.reset(dto.token, dto.newPassword));
  }
  @Get('me') me(@CurrentUser() user: Actor) { return this.auth.me(user.id); }
  @HttpCode(200) @Post('password') async password(@CurrentUser() user: Actor, @Body() dto: PasswordDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendSession(req, res, await this.auth.changePassword(user, dto.currentPassword, dto.newPassword));
  }
}

@Controller('v1/team')
@Roles(...ORG_ADMIN_ROLES)
export class TeamController {
  constructor(private auth: AuthService) {}
  @Get() list(@CurrentUser() user: Actor) { return this.auth.listTeam(user); }
  @Post() add(@CurrentUser() user: Actor, @Body() dto: TeamMemberDto) { return this.auth.addTeamMember(user, dto); }
  @Patch(':id') status(@CurrentUser() user: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TeamStatusDto) {
    return this.auth.setTeamStatus(user, id, dto.disabled);
  }
}
