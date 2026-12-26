import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import { ORG_CREATABLE_ROLES, SELF_SIGNUP_ROLES } from '../app.roles';

const lower = Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));
export class RegisterDto {
  @lower @IsEmail() @MaxLength(200) email: string;
  @IsString() @MinLength(10, { message: 'Password must be at least 10 characters' }) @MaxLength(128) password: string;
  @IsString() @Length(1, 120) name: string;
  @IsIn(Object.keys(SELF_SIGNUP_ROLES)) role: string;
  @IsOptional() @IsString() @Length(2, 160) organizationName?: string;
}
export class LoginDto {
  @lower @IsEmail() email: string;
  @IsString() @MaxLength(128) password: string;
}
export class RefreshDto { @IsOptional() @IsString() @MaxLength(200) refreshToken?: string; }
export class PasswordDto {
  @IsString() @MaxLength(128) currentPassword: string;
  @IsString() @MinLength(10, { message: 'Password must be at least 10 characters' }) @MaxLength(128) newPassword: string;
}
export class ForgotDto { @lower @IsEmail() @MaxLength(200) email: string; }
export class ResetDto {
  @IsString() @MaxLength(200) token: string;
  @IsString() @MinLength(10, { message: 'Password must be at least 10 characters' }) @MaxLength(128) newPassword: string;
}
export class TeamMemberDto {
  @lower @IsEmail() @MaxLength(200) email: string;
  @IsString() @Length(1, 120) name: string;
  @IsIn([...ORG_CREATABLE_ROLES]) role: string;
}
export class TeamStatusDto { @IsBoolean() disabled: boolean; }
