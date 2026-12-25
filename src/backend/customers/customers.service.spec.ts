import { ConflictException } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { GusLookupService } from './gus.service';

describe('CustomersService (filtrowanie usuniętych relacji i blokada usuwania)', () => {
  let service: CustomersService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      customer: {
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    service = new CustomersService(
      prisma as PrismaService,
      {} as GusLookupService,
    );
  });

  it('jawnie filtruje usunięte pojazdy i zlecenia w findOne', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'c1',
      fullName: 'Jan Kowalski',
      vehicles: [],
      repairOrders: [],
    });

    await service.findOne('c1');

    expect(prisma.customer.findUnique).toHaveBeenCalledWith({
      where: { id: 'c1' },
      include: {
        vehicles: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
        repairOrders: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  });

  it('blokuje usunięcie klienta mającego aktywne pojazdy lub zlecenia', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'c1',
      vehicles: [{ id: 'v1' }],
      repairOrders: [],
    });

    await expect(service.remove('c1', 'u1')).rejects.toThrow(ConflictException);
    expect(prisma.customer.delete).not.toHaveBeenCalled();
  });
});
