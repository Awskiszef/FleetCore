import {
  BadRequestException,
  ConflictException,
  ValidationPipe,
} from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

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
      customer: { findUnique: jest.fn().mockResolvedValue({ id: 'cust-1' }) },
      vehicle: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'veh-1', customerId: 'cust-1' }),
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

  it('odrzuca wizytę gdy wybrany pojazd należy do innego klienta', async () => {
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-other',
      customerId: 'cust-other',
    });

    await expect(
      service.create({
        title: 'Przegląd',
        customerId: 'cust-1',
        vehicleId: 'veh-other',
        startTime: '2026-12-26T10:00:00Z',
        endTime: '2026-12-26T11:00:00Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('akceptuje wartości null przy czyszczeniu pól w UpdateAppointmentDto', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const parsed = await pipe.transform(
      {
        customerId: null,
        vehicleId: null,
        notes: null,
      },
      { type: 'body', metatype: UpdateAppointmentDto },
    );

    expect(parsed.customerId).toBeNull();
    expect(parsed.vehicleId).toBeNull();
    expect(parsed.notes).toBeNull();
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

  it('zapobiega podwójnej konwersji wizyty przy równoległym wywołaniu', async () => {
    prisma.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      title: 'Wymiana oleju',
      customerId: 'cust-1',
      vehicleId: 'veh-1',
      repairOrderId: null,
    });
    prisma.appointment.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    prisma.repairOrder.create.mockResolvedValue({
      id: 'order-1',
      status: 'NEW',
    });

    const first = await service.convertToRepairOrder('appt-1', 'user-1');
    expect(first.id).toBe('order-1');

    await expect(
      service.convertToRepairOrder('appt-1', 'user-2'),
    ).rejects.toThrow(ConflictException);
    expect(prisma.repairOrder.create).toHaveBeenCalledTimes(1);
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
