import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { RepairOrdersService } from './repair-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Prisma } from '@prisma/client';

describe('RepairOrdersService', () => {
  let service: RepairOrdersService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RepairOrdersService,
        {
          provide: PrismaService,
          useValue: {
            $transaction: jest.fn(),
            repairOrder: {
              findUnique: jest.fn(),
              update: jest.fn(),
              updateMany: jest.fn(),
            },
            part: { findUnique: jest.fn() },
            repairOrderPart: { findUnique: jest.fn() },
            $executeRaw: jest.fn(),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            sendEmail: jest.fn(),
            sendSms: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<RepairOrdersService>(RepairOrdersService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('addPart', () => {
    it('should prevent race condition using $executeRaw', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) => {
        const txMock = {
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
          $executeRaw: jest.fn().mockResolvedValue(1),
          repairOrder: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'order-1',
              status: 'REPAIRING',
              parts: [],
            }),
            update: jest.fn(),
          },
          part: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'part-1',
              quantity: 10,
              reservedQuantity: 0,
              unitPrice: new Prisma.Decimal(100),
            }),
          },
          repairOrderPart: {
            findUnique: jest.fn().mockResolvedValue(null),
            create: jest.fn(),
          },
          inventoryTransaction: { create: jest.fn() },
        };
        return cb(txMock);
      });

      await service.addPart('order-1', 'part-1', 2, 'user-1');
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  describe('update (idempotent finalize and row lock)', () => {
    it('should be idempotent and not decrement inventory twice if inventoryFinalizedAt is present', async () => {
      let partUpdateCalled = false;

      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const txMock = {
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
          part: {
            update: jest.fn().mockImplementation(() => {
              partUpdateCalled = true;
            }),
          },
          inventoryTransaction: { create: jest.fn() },
          repairOrder: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'order-1',
              status: 'READY',
              inventoryFinalizedAt: new Date(),
              parts: [
                {
                  partId: 'part-1',
                  quantity: 1,
                  priceAtUsage: new Prisma.Decimal(50),
                },
              ],
            }),
            update: jest.fn().mockResolvedValue({ finalCost: 100 }),
          },
          repairOrderHistory: { create: jest.fn() },
        };
        return cb(txMock);
      });

      await service.update('order-1', { status: 'COMPLETED' }, 'user-1');

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(partUpdateCalled).toBe(false);
    });

    it('blokuje równoległe zakończenie zlecenia (kolejne wywołanie widzi status COMPLETED po blokadzie)', async () => {
      let currentStatus: 'READY' | 'COMPLETED' = 'READY';
      let currentFinalizedAt: Date | null = null;
      let stockQty = 10;
      let reservedQty = 2; // 1 szt. dla order-1, 1 szt. dla order-2
      let outTxCount = 0;

      // Prosty mutex symulujący blokadę wiersza SELECT ... FOR UPDATE w PostgreSQL
      let queue: Promise<void> = Promise.resolve();
      const acquireLock = async () => {
        let release!: () => void;
        const next = new Promise<void>((res) => {
          release = res;
        });
        const prev = queue;
        queue = next;
        await prev;
        return release;
      };

      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const release = await acquireLock();
        try {
          const txMock = {
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
            $executeRaw: jest.fn().mockImplementation(async () => {
              stockQty -= 1;
              reservedQty -= 1;
              return 1;
            }),
            inventoryTransaction: {
              create: jest.fn().mockImplementation(async () => {
                outTxCount += 1;
              }),
            },
            repairOrder: {
              findUnique: jest.fn().mockImplementation(async () => ({
                id: 'order-1',
                status: currentStatus,
                inventoryFinalizedAt: currentFinalizedAt,
                laborCost: null,
                marginPercentage: null,
                finalCost: new Prisma.Decimal(100),
                parts: [{ partId: 'part-1', quantity: 1, priceAtUsage: 50 }],
                customer: {},
                vehicle: {},
              })),
              update: jest.fn().mockImplementation(async ({ data }) => {
                currentStatus = data.status;
                currentFinalizedAt = data.inventoryFinalizedAt;
                return {
                  id: 'order-1',
                  status: currentStatus,
                  finalCost: new Prisma.Decimal(100),
                };
              }),
            },
            repairOrderHistory: { create: jest.fn() },
          };
          return await cb(txMock);
        } finally {
          release();
        }
      });

      const results = await Promise.allSettled([
        service.update('order-1', { status: 'COMPLETED' }, 'user-1'),
        service.update('order-1', { status: 'COMPLETED' }, 'user-1'),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);
      expect(stockQty).toBe(9);
      expect(reservedQty).toBe(1);
      expect(outTxCount).toBe(1);
    });

    it('zachowuje kwotę 184.50 PLN z zaakceptowanego kosztorysu przy edycji opisu zlecenia', async () => {
      let updatedPayload: any = null;

      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const txMock = {
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
          repairOrder: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'order-1',
              status: 'REPAIRING',
              reportedIssue: 'Stary opis',
              laborCost: new Prisma.Decimal(123),
              marginPercentage: null,
              estimatedCost: new Prisma.Decimal(184.5),
              finalCost: new Prisma.Decimal(184.5),
              parts: [],
              customer: {},
              vehicle: {},
            }),
            update: jest.fn().mockImplementation(async ({ data }) => {
              updatedPayload = data;
              return {
                id: 'order-1',
                status: 'REPAIRING',
                finalCost: data.finalCost ?? new Prisma.Decimal(184.5),
              };
            }),
          },
          repairOrderHistory: { create: jest.fn() },
        };
        return cb(txMock);
      });

      // Nawet jeśli przesłano niezmienione laborCost + nowy opis, finalCost nie spada do 123 / 100!
      const result = await service.update(
        'order-1',
        {
          reportedIssue: 'Zaktualizowany opis usterki',
          laborCost: 123,
        },
        'user-1',
        'ADMIN',
      );

      expect(updatedPayload.reportedIssue).toBe('Zaktualizowany opis usterki');
      expect(updatedPayload.finalCost).toBeUndefined();
      expect(Number(result.finalCost)).toBe(184.5);
    });

    it('odrzuca niedozwolone pola przesłane przez mechanika (403)', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const txMock = {
          repairOrder: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'order-1',
              status: 'READY',
              assignedMechanicId: 'mech-1',
              parts: [],
            }),
          },
        };
        return cb(txMock);
      });

      await expect(
        service.update(
          'order-1',
          { status: 'COMPLETED', finalCost: 500 },
          'mech-1',
          'MECHANIC',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('invoice claim locking', () => {
    it('blokuje równoległą próbę zablokowania faktury w toku (ConflictException)', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const txMock = {
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
          repairOrder: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'order-1',
              invoiceId: 'PENDING:some-uuid',
            }),
            updateMany: jest.fn(),
          },
        };
        return cb(txMock);
      });

      await expect(service.acquireInvoiceLock('order-1', null)).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
