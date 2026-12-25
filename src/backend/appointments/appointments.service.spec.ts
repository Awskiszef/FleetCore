import { BadRequestException } from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AppointmentsService', () => {
  let service: AppointmentsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      appointment: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn(),
        findMany: jest.fn(),
      },
      repairOrder: { create: jest.fn() },
      repairOrderHistory: { create: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    service = new AppointmentsService(prisma as PrismaService);
  });

  it('odrzuca wizytę, gdy koniec jest wcześniej niż początek', async () => {
    await expect(
      service.create({
        title: 'Test',
        startTime: '2026-12-26T12:00:00Z',
        endTime: '2026-12-26T10:00:00Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('przekształca wizytę z klientem i pojazdem w zlecenie naprawy', async () => {
    prisma.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      title: 'Wymiana rozrządu',
      customerId: 'cust-1',
      vehicleId: 'veh-1',
      assignedMechanicId: 'mech-1',
      repairOrderId: null,
      notes: 'Części klienta',
      status: AppointmentStatus.CONFIRMED,
    });
    prisma.repairOrder.create.mockResolvedValue({
      id: 'order-1',
      status: 'NEW',
    });

    const result = await service.convertToRepairOrder('appt-1', 'user-1');

    expect(result.id).toBe('order-1');
    expect(prisma.repairOrder.create).toHaveBeenCalled();
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: {
        repairOrderId: 'order-1',
        status: AppointmentStatus.IN_PROGRESS,
      },
    });
  });

  it('blokuje konwersję wizyty bez klienta lub pojazdu', async () => {
    prisma.appointment.findUnique.mockResolvedValue({
      id: 'appt-2',
      title: 'Konsultacja',
      customerId: null,
      vehicleId: null,
      repairOrderId: null,
    });

    await expect(service.convertToRepairOrder('appt-2')).rejects.toThrow(
      BadRequestException,
    );
  });
});
