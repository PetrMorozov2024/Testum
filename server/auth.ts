import { Verification } from './verification';
import { IsUUID } from 'class-validator';
import {
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Post,
  Req,
  Res,
  Headers,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches, IsOptional, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { compare, hash } from 'bcryptjs';
import { User } from './models';

import type { Response } from 'express';
const cookieName = 'testum_session';
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/api',
  secure:
    process.env.NODE_ENV === 'production' ||
    process.env.TESTUM_SITE_URL?.startsWith('https://') === true,
});
const demoEmail = (email: string) =>
  process.env.DEMO === 'true' &&
  process.env.NODE_ENV !== 'production' &&
  email.endsWith('@example.test');
class Resend {
  @ApiProperty() @IsUUID('4') challengeId!: string;
}
class Confirm extends Resend {
  @ApiProperty() @Matches(/^[0-9]{6}$/) code!: string;
}
class Login {
  @ApiProperty() @IsEmail() @MaxLength(200) email!: string;
  @ApiProperty() @IsString() @Length(8, 64) password!: string;
}
class Register extends Login {
  @ApiProperty() @IsString() @Length(2, 70) @Matches(/\S.*\S/) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) teacherCode?: string;
}
export interface Session {
  user: User;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private db: DataSource,
    private jwt: JwtService,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const browser = req.headers['x-testum-client'] === 'web';
    const cookie = browser
      ? req.headers.cookie
          ?.split(';')
          .map((part: string) => part.trim())
          .find((part: string) => part.startsWith(cookieName + '='))
          ?.slice(cookieName.length + 1)
      : undefined;
    const token = cookie ?? req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    let id: number;
    try {
      const claims = this.jwt.verify(token);
      if (claims.verified !== true) throw new UnauthorizedException();
      id = claims.sub;
    } catch {
      throw new UnauthorizedException('Войдите в систему заново');
    }

    if (
      !Number.isSafeInteger(id) ||
      (req.headers['x-testum-user'] !== undefined && req.headers['x-testum-user'] !== String(id))
    )
      throw new UnauthorizedException('Сменился пользователь');
    const user = await this.db.getRepository(User).findOneBy({ id, emailVerified: true });
    if (!user) throw new UnauthorizedException('Пользователь не найден');
    req.user = user;
    return true;
  }
}
@Injectable()
export class TeacherGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (ctx.switchToHttp().getRequest<Session>().user.role !== 'teacher')
      throw new ForbiddenException('Только для преподавателей');
    return true;
  }
}

@Controller('auth')
export class AuthController {
  constructor(
    private verification: Verification,
    private db: DataSource,
    private jwt: JwtService,
  ) {}
  private session({ id, email, name, role }: User, client: string, res: Response) {
    const token = this.jwt.sign({ sub: id, verified: true });
    if (client === 'web') {
      res.cookie(cookieName, token, cookieOptions());
      return { user: { id, email, name, role } };
    }
    return { user: { id, email, name, role }, token };
  }
  @Post('register') async register(
    @Body() dto: Register,
    @Headers('x-testum-client') client: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (dto.teacherCode && dto.teacherCode !== process.env.TEACHER_CODE)
      throw new ForbiddenException('Неверный код преподавателя');
    const repo = this.db.getRepository(User);
    const user = repo.create({
      name: dto.name.trim(),
      email: dto.email.toLowerCase(),
      password: await hash(dto.password, 10),
      role: dto.teacherCode ? 'teacher' : 'student',
    });
    if (!demoEmail(user.email)) {
      const { name, role, password } = user;
      return this.verification.issue(user.email, { name, role, password }, null);
    }
    user.emailVerified = true;
    const result = await repo
      .createQueryBuilder()
      .insert()
      .values(user)
      .orIgnore()
      .returning('id')
      .execute();
    if (!result.raw.length) throw new ConflictException('Этот адрес уже зарегистрирован');
    return this.session({ ...user, id: result.raw[0].id }, client, res);
  }
  @Post('login') async login(
    @Body() dto: Login,
    @Headers('x-testum-client') client: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.db
      .getRepository(User)
      .createQueryBuilder('u')
      .addSelect(['u.password', 'u.emailVerified'])
      .where('u.email=:email', { email: dto.email.toLowerCase() })
      .getOne();
    if (!user || !(await compare(dto.password, user.password)))
      throw new UnauthorizedException('Проверьте почту и пароль');
    if (!user.emailVerified) {
      if (!demoEmail(user.email)) return this.verification.issue(user.email, null, user.id);
      await this.db.manager.update(User, user.id, { emailVerified: true });
    }
    return this.session(user, client, res);
  }
  @Post('resend') resend(@Body() dto: Resend) {
    return this.verification.resend(dto.challengeId);
  }
  @Post('verify') async verify(
    @Body() dto: Confirm,
    @Headers('x-testum-client') client: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.session(await this.verification.consume(dto.challengeId, dto.code), client, res);
  }
  @Post('logout') @UseGuards(AuthGuard) logout(
    @Headers('x-testum-client') client: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (client !== 'web') throw new ForbiddenException();
    res.clearCookie(cookieName, cookieOptions());
    return { ok: true };
  }
  @Get('me') @ApiBearerAuth() @UseGuards(AuthGuard) me(@Req() req: Session) {
    return req.user;
  }
  @Get('config') config() {
    return { demo: process.env.DEMO === 'true' };
  }
}
