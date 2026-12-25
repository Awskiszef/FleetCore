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

  beforeEach(async () => {
    authService = {
      validateUser: jest.fn(),
      login: jest.fn().mockResolvedValue({ access_token: 'fake-token' }),
    };
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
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

  it('Odrzuca logowanie bez emaila lub hasła', async () => {
    await expect(controller.login({ email: 'a@b.pl' })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('Normalizuje adres e-mail podczas logowania', async () => {
    const mockUser = { id: 'u-1', email: 'admin@test.pl' };
    authService.validateUser.mockResolvedValue(mockUser);

    await controller.login({ email: '  Admin@Test.PL ', password: 'secret' });

    expect(authService.validateUser).toHaveBeenCalledWith(
      'admin@test.pl',
      'secret',
    );
  });

  it('Zmiana hasła zwraca nowy token i usuwa flagę mustChangePassword', async () => {
    const mockUser = {
      id: 'user-1',
      passwordHash: 'hash',
      mustChangePassword: true,
    };
    usersService.findById.mockResolvedValue(mockUser);
    prismaService.user.update.mockResolvedValue({
      ...mockUser,
      mustChangePassword: false,
    });

    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('newHash');

    authService.login.mockResolvedValue({
      access_token: 'new-token',
      user: { id: 'user-1', mustChangePassword: false },
    });

    const result = await controller.changePassword(
      { user: { sub: 'user-1' } } as any,
      { oldPassword: 'old', newPassword: 'new' },
    );

    expect(prismaService.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { passwordHash: 'newHash', mustChangePassword: false },
    });
    expect(authService.login).toHaveBeenCalledWith({
      ...mockUser,
      mustChangePassword: false,
    });
    expect(result).toEqual({
      message: 'Hasło zmienione pomyślnie',
      access_token: 'new-token',
      user: { id: 'user-1', mustChangePassword: false },
    });
    expect(result.user).not.toHaveProperty('passwordHash');
  });
});
