import {
  Injectable,
  BadRequestException,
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

  async create(data: CreateCustomerDto) {
    return this.prisma.customer.create({
      data: { ...data, ...contactName(data), ...addressForWrite(data) },
    });
  }

  async findAll(query?: PaginationQueryDto) {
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
    if (query?.search) {
      where.OR = [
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
        include: { vehicles: true },
        skip,
        take: limit,
        orderBy: query?.sortBy
          ? { [query.sortBy]: query.sortOrder }
          : { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return createPaginatedResponse(
      data.map((customer) => ({ ...customer, ...readAddress(customer) })),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        vehicles: true,
        repairOrders: true,
      },
    });
    return customer && { ...customer, ...readAddress(customer) };
  }

  async update(id: string, data: UpdateCustomerDto) {
    const previous = await this.prisma.customer.findUnique({ where: { id } });
    if (!previous) throw new NotFoundException('Nie znaleziono klienta.');
    return this.prisma.customer.update({
      where: { id },
      data: {
        ...data,
        ...contactName(data, previous),
        ...addressForWrite(data, previous),
      },
    });
  }

  async remove(id: string) {
    return this.prisma.customer.delete({
      where: { id },
    });
  }

  async fetchNip(nip: string) {
    return this.gusLookupService.lookupByNip(nip);
  }
}
