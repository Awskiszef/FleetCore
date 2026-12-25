import type { Request } from 'express';
import type { Role } from '@prisma/client';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  role: Role;
  mustChangePassword: boolean;
  tokenVersion: number;
}

export type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser;
  cookies?: Record<string, string>;
};
