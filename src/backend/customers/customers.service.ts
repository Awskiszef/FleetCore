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
import { GusLookupService } from './gus.service';
import { addressForWrite, readAddress } from '../common/address';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { omitInvoiceForMechanic, projectCustomerForRole } from '../common/pii';
import { toInputJson } from '../common/prisma-json';

function contactName(
  data: UpdateCustomerDto,
  previous?: {
    fullName: string;
    firstName: string | null;
    lastName: string | null;
  } | null,
) {
  if (data.firstName === undefined && data.lastName === undefined) {
    return data.fullName === undefined
      ? {}
      : { firstName: null, lastName: null };
  }
  const [first, ...rest] = (previous?.fullName || data.fullName || '')
    .trim()
    .split(/\s+/);
  const firstName = (data.firstName ?? previous?.firstName ?? first).trim();
  const lastName = (
    data.lastName ??
    previous?.lastName ??
    rest.join(' ')
  ).trim();
  return {
    firstName,
    lastName,
    fullName: [firstName, lastName].filter(Boolean).join(' '),
  };
}

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private gusLookupService: GusLookupService,
  ) {}

  async create(data: CreateCustomerDto, userId?: string) {
    const created = await this.prisma.customer.create({
      data: { ...data, ...contactName(data), ...addressForWrite(data) },
    });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE_CUSTOMER',
        entity: 'Customer',
        entityId: created.id,
        newValues: toInputJson({ fullName: created.fullName }),
      },
    });
    return created;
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
      'fullName',
      'companyName',
      'email',
      'nip',
    ];
    if (query?.sortBy && !allowedSortFields.includes(query.sortBy)) {
      throw new BadRequestException(
        `Niedozwolone pole sortowania: ${query.sortBy}. Dozwolone: ${allowedSortFields.join(', ')}`,
      );
    }

    const where: Prisma.CustomerWhereInput = {};
    if (user?.role === 'MECHANIC') {
      where.repairOrders = {
        some: { assignedMechanicId: user.sub, deletedAt: null },
      };
    }
    if (query?.search) {
      where.OR =
        user?.role === 'MECHANIC'
          ? [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { companyName: { contains: query.search, mode: 'insensitive' } },
            ]
          : [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { nip: { contains: query.search, mode: 'insensitive' } },
              { companyName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ];
    }

    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: {
          vehicles: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
          },
        },
        skip,
        take: limit,
        orderBy: query?.sortBy
          ? { [query.sortBy]: query.sortOrder }
          : { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return createPaginatedResponse(
      data.map((customer) =>
        projectCustomerForRole(
          { ...customer, ...readAddress(customer) },
          user?.role,
        ),
      ),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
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
    if (!customer) {
      return null;
    }
    if (user?.role === 'MECHANIC') {
      const assigned = customer.repairOrders.some(
        (order) => order.assignedMechanicId === user.sub,
      );
      if (!assigned) {
        throw new NotFoundException('Nie znaleziono klienta.');
      }
    }
    const withAddress = { ...customer, ...readAddress(customer) };
    if (user?.role === 'MECHANIC') {
      return {
        ...projectCustomerForRole(withAddress, user.role),
        vehicles: customer.vehicles,
        repairOrders: customer.repairOrders
          .filter((order) => order.assignedMechanicId === user.sub)
          .map((order) => omitInvoiceForMechanic(order, user.role)),
      };
    }
    return withAddress;
  }

  async update(id: string, data: UpdateCustomerDto, userId?: string) {
    const previous = await this.prisma.customer.findUnique({ where: { id } });
    if (!previous) throw new NotFoundException('Nie znaleziono klienta.');
    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        ...data,
        ...contactName(data, previous),
        ...addressForWrite(data, previous),
      },
    });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE_CUSTOMER',
        entity: 'Customer',
        entityId: id,
        oldValues: toInputJson({ fullName: previous.fullName }),
        newValues: toInputJson({ fullName: updated.fullName }),
      },
    });
    return updated;
  }

  async remove(id: string, userId?: string) {
    const existing = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        vehicles: { where: { deletedAt: null }, select: { id: true }, take: 1 },
        repairOrders: {
          where: { deletedAt: null },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Nie znaleziono klienta.');
    }
    if (
      (existing.vehicles && existing.vehicles.length > 0) ||
      (existing.repairOrders && existing.repairOrders.length > 0)
    ) {
      throw new ConflictException(
        'Nie można usunąć klienta, który ma przypisane aktywne pojazdy lub zlecenia.',
      );
    }

    const deleted = await this.prisma.customer.delete({
      where: { id },
    });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE_CUSTOMER',
        entity: 'Customer',
        entityId: id,
      },
    });
    return deleted;
  }

  async fetchNip(nip: string) {
    return this.gusLookupService.lookupByNip(nip);
  }
}
