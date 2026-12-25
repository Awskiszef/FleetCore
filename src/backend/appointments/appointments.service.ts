import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';
import { projectCustomerForRole } from '../common/pii';
import { toInputJson } from '../common/prisma-json';

const APPOINTMENTS_INCLUDE = {
  customer: true,
  vehicle: true,
  assignedMechanic: { select: { id: true, fullName: true, email: true } },
  repairOrder: { select: { id: true, status: true, deletedAt: true } },
} as const;

type AppointmentCustomer = {
  deletedAt?: Date | null;
  id?: string;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  street?: string | null;
  buildingNumber?: string | null;
  apartmentNumber?: string | null;
  postalCode?: string | null;
  city?: string | null;
  nip?: string | null;
  notes?: string | null;
};

function sanitizeAppointmentRelations<
  T extends {
    customer?: AppointmentCustomer | null;
    vehicle?: { deletedAt?: Date | null } | null;
    repairOrder?: {
      id: string;
      status: string;
      deletedAt?: Date | null;
    } | null;
  },
>(appointment: T, role?: string) {
  const activeVehicle =
    appointment.vehicle && !appointment.vehicle.deletedAt
      ? appointment.vehicle
      : null;
  const activeCustomer =
    appointment.customer && !appointment.customer.deletedAt
      ? projectCustomerForRole(appointment.customer, role)
      : null;
  const activeOrder =
    appointment.repairOrder && !appointment.repairOrder.deletedAt
      ? {
          id: appointment.repairOrder.id,
          status: appointment.repairOrder.status,
        }
      : null;

  return {
    ...appointment,
    customer: activeCustomer,
    vehicle: activeVehicle,
    repairOrder: activeOrder,
  };
}

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateTimeRange(start: Date, end: Date) {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('Nieprawidłowy format daty lub godziny.');
    }
    if (end <= start) {
      throw new BadRequestException(
        'Czas zakończenia wizyty musi być późniejszy niż czas rozpoczęcia.',
      );
    }
  }

  private async validateCustomerVehicleRelation(
    customerId: string | null | undefined,
    vehicleId: string | null | undefined,
  ) {
    if (customerId && this.prisma.customer?.findUnique) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: customerId },
        select: { id: true },
      });
      if (!customer) {
        throw new BadRequestException('Wybrany klient nie istnieje.');
      }
    }

    if (vehicleId && this.prisma.vehicle?.findUnique) {
      const vehicle = await this.prisma.vehicle.findUnique({
        where: { id: vehicleId },
        select: { id: true, customerId: true },
      });
      if (!vehicle) {
        throw new BadRequestException('Wybrany pojazd nie istnieje.');
      }
      if (customerId && vehicle.customerId !== customerId) {
        throw new BadRequestException(
          'Wybrany pojazd nie należy do wskazanego klienta.',
        );
      }
    }
  }

  async create(dto: CreateAppointmentDto, userId?: string) {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    this.validateTimeRange(startTime, endTime);

    const customerId = dto.customerId || null;
    const vehicleId = dto.vehicleId || null;
    await this.validateCustomerVehicleRelation(customerId, vehicleId);

    const appointment = await this.prisma.appointment.create({
      data: {
        title: dto.title.trim(),
        customerId,
        vehicleId,
        assignedMechanicId: dto.assignedMechanicId || null,
        bayName: dto.bayName?.trim() || null,
        startTime,
        endTime,
        status: dto.status || AppointmentStatus.SCHEDULED,
        notes: dto.notes?.trim() || null,
      },
      include: APPOINTMENTS_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE_APPOINTMENT',
        entity: 'Appointment',
        entityId: appointment.id,
        newValues: toInputJson({
          title: appointment.title,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          bayName: appointment.bayName,
        }),
      },
    });

    return sanitizeAppointmentRelations(appointment);
  }

  async findAll(
    filters?: {
      from?: string;
      to?: string;
      status?: string;
      mechanicId?: string;
    },
    user?: { sub: string; role: string },
  ) {
    const where: Prisma.AppointmentWhereInput = {};

    if (filters?.from || filters?.to) {
      where.startTime = {};
      if (filters.from) {
        const fromDate = new Date(filters.from);
        if (!Number.isNaN(fromDate.getTime())) {
          where.startTime.gte = fromDate;
        }
      }
      if (filters.to) {
        const toDate = new Date(filters.to);
        if (!Number.isNaN(toDate.getTime())) {
          where.startTime.lte = toDate;
        }
      }
    }

    if (
      filters?.status &&
      Object.values(AppointmentStatus).includes(
        filters.status as AppointmentStatus,
      )
    ) {
      where.status = filters.status as AppointmentStatus;
    }

    if (filters?.mechanicId) {
      where.assignedMechanicId = filters.mechanicId;
    }

    if (user?.role === 'MECHANIC') {
      where.assignedMechanicId = user.sub;
    }

    const appointments = await this.prisma.appointment.findMany({
      where,
      include: APPOINTMENTS_INCLUDE,
      orderBy: { startTime: 'asc' },
    });

    return appointments.map((appointment) =>
      sanitizeAppointmentRelations(appointment, user?.role),
    );
  }

  async getMechanics() {
    return this.prisma.user.findMany({
      where: { role: 'MECHANIC' },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id },
      include: APPOINTMENTS_INCLUDE,
    });
    if (!appointment) {
      throw new NotFoundException('Nie znaleziono wizyty.');
    }
    if (
      user?.role === 'MECHANIC' &&
      appointment.assignedMechanicId !== user.sub
    ) {
      throw new NotFoundException('Nie znaleziono wizyty.');
    }
    return sanitizeAppointmentRelations(appointment, user?.role);
  }

  async update(id: string, dto: UpdateAppointmentDto, userId?: string) {
    const existing = await this.findOne(id);

    const startTime = dto.startTime
      ? new Date(dto.startTime)
      : existing.startTime;
    const endTime = dto.endTime ? new Date(dto.endTime) : existing.endTime;
    this.validateTimeRange(startTime, endTime);

    const nextCustomerId =
      dto.customerId !== undefined
        ? dto.customerId || null
        : existing.customerId;
    let nextVehicleId =
      dto.vehicleId !== undefined ? dto.vehicleId || null : existing.vehicleId;

    // Gdy zmieniono klienta bez podania pojazdu — nie zostawiamy pojazdu poprzedniego klienta
    if (
      dto.customerId !== undefined &&
      nextCustomerId !== existing.customerId &&
      dto.vehicleId === undefined
    ) {
      nextVehicleId = null;
    }

    await this.validateCustomerVehicleRelation(nextCustomerId, nextVehicleId);

    const updated = await this.prisma.appointment.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.customerId !== undefined ? { customerId: nextCustomerId } : {}),
        ...(dto.vehicleId !== undefined || nextVehicleId !== existing.vehicleId
          ? { vehicleId: nextVehicleId }
          : {}),
        ...(dto.assignedMechanicId !== undefined
          ? { assignedMechanicId: dto.assignedMechanicId || null }
          : {}),
        ...(dto.bayName !== undefined
          ? { bayName: dto.bayName?.trim() || null }
          : {}),
        ...(dto.startTime !== undefined ? { startTime } : {}),
        ...(dto.endTime !== undefined ? { endTime } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
      },
      include: APPOINTMENTS_INCLUDE,
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE_APPOINTMENT',
        entity: 'Appointment',
        entityId: id,
        oldValues: toInputJson({
          status: existing.status,
          startTime: existing.startTime,
        }),
        newValues: toInputJson({
          status: updated.status,
          startTime: updated.startTime,
        }),
      },
    });

    return sanitizeAppointmentRelations(updated);
  }

  async convertToRepairOrder(id: string, userId?: string) {
    return this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
      }

      const apptRepo = tx.appointment ?? this.prisma.appointment;
      const appointment = await apptRepo.findUnique({ where: { id } });

      if (!appointment) {
        throw new NotFoundException('Nie znaleziono wizyty.');
      }
      if (appointment.repairOrderId) {
        throw new ConflictException(
          'Do tej wizyty zostało już utworzone zlecenie naprawy.',
        );
      }
      if (!appointment.customerId || !appointment.vehicleId) {
        throw new BadRequestException(
          'Aby utworzyć zlecenie, wizyta musi mieć przypisanego klienta oraz pojazd.',
        );
      }

      // Atomowe przejęcie prawa konwersji w bazie danych (chroni przed równoczesnymi wywołaniami)
      if (typeof tx.appointment?.updateMany === 'function') {
        const claimed = await tx.appointment.updateMany({
          where: {
            id: appointment.id,
            repairOrderId: null,
            deletedAt: null,
          },
          data: {
            status: AppointmentStatus.IN_PROGRESS,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'Do tej wizyty zostało już utworzone zlecenie naprawy.',
          );
        }
      }

      const order = await tx.repairOrder.create({
        data: {
          customerId: appointment.customerId,
          vehicleId: appointment.vehicleId,
          assignedMechanicId: appointment.assignedMechanicId,
          reportedIssue: appointment.notes
            ? `${appointment.title}\n${appointment.notes}`
            : appointment.title,
          status: 'NEW',
        },
      });

      await tx.repairOrderHistory.create({
        data: {
          repairOrderId: order.id,
          status: 'NEW',
          userId,
          notes: `Utworzono z wizyty w terminarzu: ${appointment.title}`,
        },
      });

      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          repairOrderId: order.id,
          status: AppointmentStatus.IN_PROGRESS,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'CONVERT_APPOINTMENT_TO_ORDER',
          entity: 'Appointment',
          entityId: appointment.id,
          newValues: toInputJson({ repairOrderId: order.id }),
        },
      });

      return order;
    });
  }

  async remove(id: string, userId?: string) {
    await this.findOne(id);
    const deleted = await this.prisma.appointment.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE_APPOINTMENT',
        entity: 'Appointment',
        entityId: id,
      },
    });

    return deleted;
  }
}
