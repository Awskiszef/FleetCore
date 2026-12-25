import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from './public.decorator';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { ACCESS_TOKEN_COOKIE } from './auth-cookie';

type AuthenticatedRequest = Request & {
  user?: {
    sub: string;
    email: string;
    role: string;
    mustChangePassword: boolean;
    tokenVersion: number;
  };
  cookies?: Record<string, string>;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException();
    }
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email?: string;
        role?: string;
        mustChangePassword?: boolean;
        tokenVersion?: number;
      }>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });

      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, deletedAt: null },
        select: {
          id: true,
          email: true,
          role: true,
          mustChangePassword: true,
          tokenVersion: true,
          deletedAt: true,
        },
      });

      if (!user || user.deletedAt) {
        throw new UnauthorizedException();
      }

      if (
        typeof payload.tokenVersion !== 'number' ||
        payload.tokenVersion !== user.tokenVersion
      ) {
        throw new UnauthorizedException();
      }

      request.user = {
        sub: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        tokenVersion: user.tokenVersion,
      };

      if (user.mustChangePassword) {
        const isAuthMe =
          (request.path === '/api/auth/me' || request.path === '/auth/me') &&
          request.method === 'GET';
        const isChangePassword =
          (request.path === '/api/auth/change-password' ||
            request.path === '/auth/change-password') &&
          request.method === 'POST';
        const isLogout =
          (request.path === '/api/auth/logout' ||
            request.path === '/auth/logout') &&
          request.method === 'POST';

        if (!isAuthMe && !isChangePassword && !isLogout) {
          throw new ForbiddenException('Musisz zmienić hasło.');
        }
      }
    } catch (e) {
      if (e instanceof ForbiddenException) throw e;
      throw new UnauthorizedException();
    }
    return true;
  }

  private extractToken(request: AuthenticatedRequest): string | undefined {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const cookieToken = cookies?.[ACCESS_TOKEN_COOKIE];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
