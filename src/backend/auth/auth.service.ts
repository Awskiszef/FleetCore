import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);
    if (
      user &&
      user.passwordHash &&
      (await bcrypt.compare(pass, user.passwordHash))
    ) {
      const { passwordHash: _passwordHash, tokenVersion, ...result } = user;
      return { ...result, tokenVersion };
    }
    return null;
  }

  login(user: any) {
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      tokenVersion: user.tokenVersion ?? 0,
    };
    const {
      passwordHash: _passwordHash,
      tokenVersion: _tokenVersion,
      ...userWithoutPassword
    } = user;
    return Promise.resolve({
      access_token: this.jwtService.sign(payload),
      user: userWithoutPassword,
    });
  }
}
