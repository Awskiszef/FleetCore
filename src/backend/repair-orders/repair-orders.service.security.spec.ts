import { Test, TestingModule } from '@nestjs/testing';
import { RepairOrdersService } from './repair-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { stripSensitiveFields } from '../common/sanitize-response';

describe('RepairOrdersService security', () => {
  let service: RepairOrdersService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      repairOrder: { findUnique: jest.fn() },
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

  it('nie zwraca passwordHash w historii ani przy mechaniku', async () => {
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
    const sanitized = stripSensitiveFields(order);

    expect(JSON.stringify(sanitized)).not.toContain('passwordHash');
    expect(order.customer).not.toHaveProperty('phone');
    expect(order.customer).not.toHaveProperty('email');
    expect(order).not.toHaveProperty('invoiceUrl');
  });
});
