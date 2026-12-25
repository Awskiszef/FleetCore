import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from './../src/backend/app.module';
import { PrismaService } from '../src/backend/prisma/prisma.service';

describe('RBAC (e2e)', () => {
  const createPrismaMock = (role: string | null) => {
    const mock: any = {
      $connect: jest.fn().mockResolvedValue(undefined),
      $disconnect: jest.fn().mockResolvedValue(undefined),
      $use: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ id: '123' }]),
      $transaction: jest.fn().mockImplementation(async (arg: any) => {
        if (typeof arg === 'function') {
          return arg(mock);
        }
        return [];
      }),
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'log-1' }) },
      customer: {
        create: jest.fn().mockResolvedValue({ id: 'cust-1', fullName: 'Test' }),
        findUnique: jest.fn().mockResolvedValue(null),
        delete: jest.fn().mockResolvedValue({ id: '123' }),
      },
      vehicle: {
        create: jest.fn().mockResolvedValue({ id: 'veh-1' }),
        findUnique: jest.fn().mockResolvedValue(null),
        delete: jest.fn().mockResolvedValue({ id: '123' }),
      },
      part: {
        create: jest.fn().mockResolvedValue({ id: 'part-1', name: 'Part 1' }),
      },
      supplier: {
        findUnique: jest.fn().mockResolvedValue(null),
        delete: jest.fn().mockResolvedValue({ id: '123' }),
      },
      setting: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({ key: 'k', value: 'v' }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue(
          role
            ? {
                id: 'user-1',
                email: 'test@test.com',
                role,
                mustChangePassword: false,
                tokenVersion: 1,
                deletedAt: null,
              }
            : null,
        ),
        findUnique: jest.fn().mockResolvedValue(null),
        delete: jest.fn().mockResolvedValue({ id: '123' }),
      },
      repairOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      repairOrderHistory: {
        create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
      },
    };
    return mock;
  };

  const setupApp = async (
    role: string | null,
  ): Promise<{ app: INestApplication<App>; token: string | null }> => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(createPrismaMock(role))
      .compile();

    const app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    const jwtService = moduleFixture.get(JwtService);
    const token = role
      ? jwtService.sign({
          sub: 'user-1',
          email: 'test@test.com',
          role,
          mustChangePassword: false,
          tokenVersion: 1,
        })
      : null;

    return { app: app as INestApplication<App>, token };
  };

  describe('Customers - POST /customers', () => {
    it.each([
      ['OWNER', 201],
      ['ADMIN', 201],
      ['RECEPTIONIST', 201],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .post('/customers')
        .set('Authorization', `Bearer ${token}`)
        .send({ fullName: 'Test', email: 'test@test.com' });

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Customers - DELETE /customers/:id', () => {
    it.each([
      ['OWNER', 200],
      ['ADMIN', 200],
      ['RECEPTIONIST', 403],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .delete('/customers/123')
        .set('Authorization', `Bearer ${token}`);

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Vehicles - POST /vehicles', () => {
    it.each([
      ['OWNER', 201],
      ['ADMIN', 201],
      ['RECEPTIONIST', 201],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .post('/vehicles')
        .set('Authorization', `Bearer ${token}`)
        .send({ customerId: '123', licensePlate: 'TEST' });

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Parts - POST /parts', () => {
    it.each([
      ['OWNER', 201],
      ['ADMIN', 201],
      ['RECEPTIONIST', 403],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .post('/parts')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Part 1', unitPrice: 100 });

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Suppliers - DELETE /suppliers/:id', () => {
    it.each([
      ['OWNER', 200],
      ['ADMIN', 200],
      ['RECEPTIONIST', 403],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .delete('/suppliers/123')
        .set('Authorization', `Bearer ${token}`);

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Settings - PATCH /settings', () => {
    it.each([
      ['OWNER', 200],
      ['ADMIN', 403],
      ['RECEPTIONIST', 403],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .patch('/settings')
        .set('Authorization', `Bearer ${token}`)
        .send({ companyName: 'Test Workshop' });

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('Users - DELETE /users/:id', () => {
    it.each([
      ['OWNER', 200],
      ['ADMIN', 200],
      ['RECEPTIONIST', 403],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .delete('/users/123')
        .set('Authorization', `Bearer ${token}`);

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });

  describe('RepairOrders - POST /repair-orders/:id/invoice', () => {
    it.each([
      ['OWNER', 201],
      ['ADMIN', 201],
      ['RECEPTIONIST', 201],
      ['MECHANIC', 403],
    ])('Rola %s powinna otrzymać status %s', async (role, expectedStatus) => {
      const { app, token } = await setupApp(role);
      const res = await request(app.getHttpServer())
        .post('/repair-orders/123/invoice')
        .set('Authorization', `Bearer ${token}`)
        .send({});

      if (expectedStatus === 403) {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(401);
      }
      await app.close();
    });
  });
});
