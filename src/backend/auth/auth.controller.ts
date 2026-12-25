import {
  Controller,
  Post,
  Body,
  UnauthorizedException,
  Get,
  Request,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import * as bcrypt from 'bcrypt';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';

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
  async login(@Body() body: { email?: string; password?: string }) {
    try {
      if (!body.email || !body.password)
        throw new UnauthorizedException('Błędne dane logowania');
      const user = await this.authService.validateUser(
        body.email.trim().toLowerCase(),
        body.password,
      );
      if (!user) {
        throw new UnauthorizedException('Błędne dane logowania');
      }
      return this.authService.login(user);
    } catch {
      throw new UnauthorizedException('Błędne dane logowania');
    }
  }

  @Get('me')
  async getProfile(@Request() req: ExpressRequest & { user?: any }) {
    if (!req.user) return null;
    const user = await this.usersService.findById(req.user.sub);
    if (user) {
      const { passwordHash, ...result } = user;
      return result;
    }
    return req.user;
  }

  @Post('change-password')
  async changePassword(
    @Request() req: ExpressRequest & { user?: any },
    @Body() body: { oldPassword?: string; newPassword?: string },
  ) {
    const { oldPassword, newPassword } = body;
    if (!newPassword) {
      throw new UnauthorizedException('Nowe hasło jest wymagane');
    }

    const user = await this.usersService.findById(req.user.sub);
    if (!user) throw new UnauthorizedException('Nie znaleziono użytkownika');

    if (user.passwordHash) {
      const isMatch = await bcrypt.compare(
        oldPassword || '',
        user.passwordHash,
      );
      if (!isMatch) {
        throw new UnauthorizedException('Błędne obecne hasło');
      }
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });

    const loginResponse = await this.authService.login(updatedUser);

    return {
      message: 'Hasło zmienione pomyślnie',
      access_token: loginResponse.access_token,
      user: loginResponse.user,
    };
  }
}
