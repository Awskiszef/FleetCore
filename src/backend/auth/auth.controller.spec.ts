import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

describe('AuthController', () => {
  let controller: AuthController;
  let authService: any;
  let usersService: any;
  let prismaService: any;
  const mockRes = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  };

  beforeEach(async () => {
    authService = {
      validateUser: jest.fn(),
      login: jest.fn().mockResolvedValue({ access_token: 'fake-token' }),
    };
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      findSafeById: jest.fn(),
      bumpTokenVersion: jest
        .fn()
        .mockResolvedValue({ id: 'user-1', tokenVersion: 1 }),
    };
    prismaService = {
      user: {
        update: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: UsersService, useValue: usersService },
        { provide: PrismaService, useValue: prismaService },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('Odrzuca logowanie bez poprawnych danych', async () => {
    authService.validateUser.mockResolvedValue(null);
    await expect(
      controller.login({ email: 'a@b.pl', password: 'x' }, mockRes as any),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('Normalizuje adres e-mail podczas logowania', async () => {
    const mockUser = { id: 'u-1', email: 'admin@test.pl' };
    authService.validateUser.mockResolvedValue(mockUser);
    authService.login.mockReturnValue({
      access_token: 'fake-token',
      user: mockUser,
    });

    await controller.login(
      { email: '  Admin@Test.PL ', password: 'secret' },
      mockRes as any,
    );

    expect(authService.validateUser).toHaveBeenCalledWith(
      'admin@test.pl',
      'secret',
    );
    expect(mockRes.cookie).toHaveBeenCalled();
  });

  it('Zmiana hasła zwraca nowy token i usuwa flagę mustChangePassword', async () => {
    const mockUser = {
      id: 'user-1',
      passwordHash: 'hash',
      mustChangePassword: true,
      tokenVersion: 0,
    };
    usersService.findById.mockResolvedValue(mockUser);
    prismaService.user.update.mockResolvedValue({
      ...mockUser,
      mustChangePassword: false,
      tokenVersion: 1,
    });

    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('newHash');

    authService.login.mockReturnValue({
      access_token: 'new-token',
      user: { id: 'user-1', mustChangePassword: false },
    });

    const result = await controller.changePassword(
      { user: { sub: 'user-1' } } as any,
      { oldPassword: 'old-password-1', newPassword: 'new-password-12' },
      mockRes as any,
    );

    expect(prismaService.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        passwordHash: 'newHash',
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });
    expect(authService.login).toHaveBeenCalledWith({
      ...mockUser,
      mustChangePassword: false,
      tokenVersion: 1,
    });
    expect(result).toEqual({
      message: 'Hasło zmienione pomyślnie',
      user: { id: 'user-1', mustChangePassword: false },
    });
    expect(result).not.toHaveProperty('access_token');
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('logowanie zwraca tylko użytkownika i ustawia cookie', async () => {
    const mockUser = { id: 'u-1', email: 'admin@test.pl' };
    authService.validateUser.mockResolvedValue(mockUser);
    authService.login.mockReturnValue({
      access_token: 'fake-token',
      user: mockUser,
    });

    const result = await controller.login(
      { email: 'admin@test.pl', password: 'secret' },
      mockRes as any,
    );

    expect(result).toEqual({ user: mockUser });
    expect(result).not.toHaveProperty('access_token');
    expect(mockRes.cookie).toHaveBeenCalled();
  });

  it('wylogowanie unieważnia token i czyści cookie', async () => {
    const result = await controller.logout(
      { user: { sub: 'user-1' } } as any,
      mockRes as any,
    );

    expect(usersService.bumpTokenVersion).toHaveBeenCalledWith('user-1');
    expect(mockRes.clearCookie).toHaveBeenCalled();
    expect(result).toEqual({ message: 'Wylogowano' });
  });

  it('logowanie nie maskuje błędów bazy jako 401', async () => {
    authService.validateUser.mockRejectedValue(new Error('db down'));
    await expect(
      controller.login({ email: 'a@b.pl', password: 'x' }, mockRes as any),
    ).rejects.toThrow('db down');
  });
});
