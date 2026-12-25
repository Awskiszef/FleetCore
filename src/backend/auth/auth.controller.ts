import {
  Controller,
  Post,
  Body,
  UnauthorizedException,
  Get,
  Request,
  Res,
  BadRequestException,
} from '@nestjs/common';
import type { Request as ExpressRequest, Response } from 'express';
import * as bcrypt from 'bcrypt';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { clearAccessTokenCookie, setAccessTokenCookie } from './auth-cookie';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const user = await this.authService.validateUser(
        body.email.trim().toLowerCase(),
        body.password,
      );
      if (!user) {
        throw new UnauthorizedException('Błędne dane logowania');
      }
      const result = await this.authService.login(user);
      setAccessTokenCookie(res, result.access_token);
      return result;
    } catch {
      throw new UnauthorizedException('Błędne dane logowania');
    }
  }

  @Get('me')
  async getProfile(@Request() req: ExpressRequest & { user?: any }) {
    if (!req.user) return null;
    const user = await this.usersService.findSafeById(req.user.sub);
    if (user) {
      return user;
    }
    return req.user;
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    clearAccessTokenCookie(res);
    return { message: 'Wylogowano' };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('change-password')
  async changePassword(
    @Request() req: ExpressRequest & { user?: any },
    @Body() body: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { oldPassword, newPassword } = body;
    if (oldPassword === newPassword) {
      throw new BadRequestException(
        'Nowe hasło musi różnić się od obecnego hasła.',
      );
    }

    const user = await this.usersService.findById(req.user.sub);
    if (!user) throw new UnauthorizedException('Nie znaleziono użytkownika');

    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Konto nie ma ustawionego hasła. Skontaktuj się z administratorem.',
      );
    }

    const isMatch = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Błędne obecne hasło');
    }

    const newHash = await bcrypt.hash(newPassword, 12);

    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });

    const loginResponse = await this.authService.login(updatedUser);
    setAccessTokenCookie(res, loginResponse.access_token);

    return {
      message: 'Hasło zmienione pomyślnie',
      access_token: loginResponse.access_token,
      user: loginResponse.user,
    };
  }
}
