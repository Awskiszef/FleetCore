import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { createPaginatedResponse } from '../common/pagination/paginated-response';
import { projectCustomerForRole } from '../common/pii';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';

@Injectable()
export class VehiclesService {
  constructor(private prisma: PrismaService) {}

  async create(data: CreateVehicleDto) {
    const { customerId, ...rest } = data;
    return this.prisma.vehicle.create({
      data: {
        ...rest,
        customer: { connect: { id: customerId } },
      },
    });
  }

  async findAll(
    query?: PaginationQueryDto,
    user?: { sub: string; role: string },
  ) {
    const page = query?.page || 1;
    const limit = query?.limit || 20;
    const skip = (page - 1) * limit;

    const allowedSortFields = [
      'createdAt',
      'make',
      'model',
      'licensePlate',
      'vin',
    ];
    if (query?.sortBy && !allowedSortFields.includes(query.sortBy)) {
      throw new BadRequestException(
        `Niedozwolone pole sortowania: ${query.sortBy}. Dozwolone: ${allowedSortFields.join(', ')}`,
      );
    }

    const where: Prisma.VehicleWhereInput = {};
    if (user?.role === 'MECHANIC') {
      where.repairOrders = {
        some: { assignedMechanicId: user.sub, deletedAt: null },
      };
    }
    if (query?.search) {
      where.OR = [
        { licensePlate: { contains: query.search, mode: 'insensitive' } },
        { vin: { contains: query.search, mode: 'insensitive' } },
        { make: { contains: query.search, mode: 'insensitive' } },
        { model: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        include: { customer: true },
        skip,
        take: limit,
        orderBy: query?.sortBy
          ? { [query.sortBy]: query.sortOrder }
          : { createdAt: 'desc' },
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return createPaginatedResponse(
      data.map((vehicle) => ({
        ...vehicle,
        customer:
          vehicle.customer && !vehicle.customer.deletedAt
            ? projectCustomerForRole(vehicle.customer, user?.role)
            : null,
      })),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        customer: true,
        repairOrders: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!vehicle) {
      return null;
    }
    const activeCustomer =
      vehicle.customer && !vehicle.customer.deletedAt ? vehicle.customer : null;
    if (user?.role === 'MECHANIC') {
      const assignedOrders = vehicle.repairOrders.filter(
        (order) => order.assignedMechanicId === user.sub,
      );
      if (assignedOrders.length === 0) {
        throw new NotFoundException('Nie znaleziono pojazdu.');
      }
      return {
        ...vehicle,
        customer: projectCustomerForRole(activeCustomer, user.role),
        repairOrders: assignedOrders,
      };
    }
    return {
      ...vehicle,
      customer: activeCustomer,
    };
  }

  async update(id: string, data: UpdateVehicleDto) {
    const { customerId, ...rest } = data;
    return this.prisma.vehicle.update({
      where: { id },
      data: {
        ...rest,
        ...(customerId ? { customer: { connect: { id: customerId } } } : {}),
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        repairOrders: {
          where: { deletedAt: null },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Nie znaleziono pojazdu.');
    }
    if (existing.repairOrders && existing.repairOrders.length > 0) {
      throw new ConflictException(
        'Nie można usunąć pojazdu z aktywnymi zleceniami naprawy.',
      );
    }
    return this.prisma.vehicle.delete({
      where: { id },
    });
  }
}
