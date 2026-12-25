import { JwtAuthGuard } from './jwt.guard';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: JwtService;
  let prisma: { user: { findFirst: jest.Mock } };

  const createContext = (request: Record<string, unknown>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: jest.fn(),
      getClass: jest.fn(),
    }) as unknown as ExecutionContext;

  beforeEach(async () => {
    prisma = {
      user: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: Reflector,
          useValue: {
            getAllAndOverride: jest.fn().mockReturnValue(false),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('test-secret'),
          },
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    guard = module.get<JwtAuthGuard>(JwtAuthGuard);
    jwtService = module.get<JwtService>(JwtService);
  });

  it('should throw UnauthorizedException when token has bad signature', async () => {
    const mockContext = createContext({
      headers: {
        authorization: 'Bearer bad.token.signature',
      },
    });

    jest
      .spyOn(jwtService, 'verifyAsync')
      .mockRejectedValue(new Error('invalid signature'));

    await expect(guard.canActivate(mockContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('odrzuca token usuniętego użytkownika', async () => {
    jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
      sub: 'user-1',
      tokenVersion: 0,
    });
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(
      guard.canActivate(
        createContext({
          headers: { authorization: 'Bearer valid.token' },
          method: 'GET',
          path: '/api/auth/me',
        }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('odrzuca token po zmianie tokenVersion', async () => {
    jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
      sub: 'user-1',
      tokenVersion: 0,
    });
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.pl',
      role: 'MECHANIC',
      mustChangePassword: false,
      tokenVersion: 2,
      deletedAt: null,
    });

    await expect(
      guard.canActivate(
        createContext({
          headers: { authorization: 'Bearer valid.token' },
          method: 'GET',
          path: '/api/repair-orders',
        }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('ustawia aktualną rolę z bazy zamiast roli z tokena', async () => {
    jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
      sub: 'user-1',
      role: 'OWNER',
      tokenVersion: 1,
    });
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.pl',
      role: 'MECHANIC',
      mustChangePassword: false,
      tokenVersion: 1,
      deletedAt: null,
    });

    const request: any = {
      headers: { authorization: 'Bearer valid.token' },
      method: 'GET',
      path: '/api/repair-orders',
    };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.user.role).toBe('MECHANIC');
  });
});
