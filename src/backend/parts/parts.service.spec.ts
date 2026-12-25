import { BadRequestException } from '@nestjs/common';
import { PartsService } from './parts.service';
import { PrismaService } from '../prisma/prisma.service';

describe('PartsService (ruchy magazynowe i alerty)', () => {
  let service: PartsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      part: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      inventoryTransaction: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      auditLog: { create: jest.fn() },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    service = new PartsService(prisma as PrismaService);
  });

  it('wykrywa części poniżej progu minimalnego z uwzględnieniem rezerwacji', async () => {
    prisma.part.findMany.mockResolvedValue([
      {
        id: '1',
        name: 'Filtr',
        quantity: 5,
        reservedQuantity: 4,
        minQuantity: 2,
      },
      {
        id: '2',
        name: 'Olej',
        quantity: 10,
        reservedQuantity: 0,
        minQuantity: 2,
      },
    ]);

    const low = await service.getLowStock();
    expect(low).toHaveLength(1);
    expect(low[0].id).toBe('1');
  });

  it('blokuje wydanie większej ilości niż niezarezerwowana dostępna', async () => {
    prisma.part.findUnique.mockResolvedValue({
      id: 'p-1',
      quantity: 5,
      reservedQuantity: 4,
    });

    await expect(service.recordStockMovement('p-1', 'OUT', 2)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejestruje przyjęcie na magazyn i wpis w historii oraz audycie', async () => {
    prisma.part.findUnique
      .mockResolvedValueOnce({
        id: 'p-1',
        quantity: 5,
        reservedQuantity: 0,
      })
      .mockResolvedValueOnce({
        id: 'p-1',
        quantity: 10,
        reservedQuantity: 0,
      });
    prisma.part.update.mockResolvedValue({
      id: 'p-1',
      quantity: 10,
      reservedQuantity: 0,
    });
    prisma.inventoryTransaction.create.mockResolvedValue({ id: 'tx-1' });

    const result = await service.recordStockMovement(
      'p-1',
      'IN',
      5,
      'Dostawa',
      'user-1',
    );

    expect(result.part.quantity).toBe(10);
    expect(prisma.inventoryTransaction.create).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
