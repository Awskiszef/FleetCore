import { Test, TestingModule } from '@nestjs/testing';
import { RepairOrdersService } from './repair-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { stripSensitiveFields } from '../common/sanitize-response';
import { USER_PUBLIC_SELECT } from '../common/user-select';

describe('RepairOrdersService security', () => {
  let service: RepairOrdersService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      repairOrder: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RepairOrdersService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: NotificationsService,
          useValue: { sendEmail: jest.fn(), sendSms: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<RepairOrdersService>(RepairOrdersService);
  });

  it('nie pobiera passwordHash w relacjach assignedMechanic oraz history.user w findOne', async () => {
    expect(
      (USER_PUBLIC_SELECT as Record<string, unknown>).passwordHash,
    ).toBeUndefined();

    prisma.repairOrder.findUnique.mockResolvedValue({
      id: 'order-1',
      assignedMechanicId: 'mech-1',
      invoiceUrl: 'https://example.com/invoice',
      customer: {
        id: 'c1',
        fullName: 'Jan Kowalski',
        phone: '600700800',
        email: 'jan@example.com',
        nip: '123',
      },
      assignedMechanic: {
        id: 'mech-1',
        fullName: 'Mechanik',
        email: 'm@example.com',
        role: 'MECHANIC',
      },
      history: [
        {
          id: 'h1',
          user: {
            id: 'u1',
            fullName: 'Admin',
            email: 'a@example.com',
            role: 'ADMIN',
          },
        },
      ],
    });

    const order = await service.findOne('order-1', {
      sub: 'mech-1',
      role: 'MECHANIC',
    });

    expect(prisma.repairOrder.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          assignedMechanic: { select: USER_PUBLIC_SELECT },
          history: expect.objectContaining({
            include: { user: { select: USER_PUBLIC_SELECT } },
          }),
        }),
      }),
    );

    const sanitized = stripSensitiveFields(order);
    expect(JSON.stringify(sanitized)).not.toContain('passwordHash');
    expect(order.customer).not.toHaveProperty('phone');
    expect(order.customer).not.toHaveProperty('email');
    expect(order).not.toHaveProperty('invoiceUrl');
  });

  it('nie zawiera passwordHash również przy findAll oraz po aktualizacji update', async () => {
    prisma.repairOrder.findMany.mockResolvedValue([
      {
        id: 'order-1',
        assignedMechanic: { id: 'mech-1', fullName: 'Mech', role: 'MECHANIC' },
        customer: { id: 'c1', fullName: 'Klient', phone: '123' },
        vehicle: { id: 'v1', make: 'BMW', model: 'X5' },
        parts: [],
      },
    ]);
    prisma.repairOrder.count.mockResolvedValue(1);

    const list = await service.findAll(
      { page: 1, limit: 20 },
      { sub: 'admin-1', role: 'ADMIN' },
    );
    expect(prisma.repairOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          assignedMechanic: { select: USER_PUBLIC_SELECT },
        }),
      }),
    );
    expect(JSON.stringify(list)).not.toContain('passwordHash');

    prisma.$transaction.mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn(),
        repairOrder: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'order-1',
            status: 'NEW',
            parts: [],
            customer: {},
            vehicle: {},
          }),
          update: jest.fn().mockResolvedValue({
            id: 'order-1',
            status: 'DIAGNOSING',
            assignedMechanic: {
              id: 'mech-1',
              fullName: 'Mech',
              email: 'm@example.com',
              role: 'MECHANIC',
            },
            history: [
              {
                id: 'h1',
                user: {
                  id: 'u1',
                  fullName: 'Admin',
                  email: 'a@example.com',
                  role: 'ADMIN',
                },
              },
            ],
            customer: {},
            vehicle: {},
            parts: [],
          }),
        },
        repairOrderHistory: { create: jest.fn() },
      }),
    );

    const updated = await service.update(
      'order-1',
      { status: 'DIAGNOSING' },
      'u1',
      'ADMIN',
    );
    expect(JSON.stringify(updated)).not.toContain('passwordHash');
  });
});
