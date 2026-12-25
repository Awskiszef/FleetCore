import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryTransactionType, Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { createPaginatedResponse } from '../common/pagination/paginated-response';
import { toInputJson } from '../common/prisma-json';

@Injectable()
export class PartsService {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.PartCreateInput) {
    return this.prisma.part.create({ data });
  }

  async findAll(query?: PaginationQueryDto) {
    const page = query?.page || 1;
    const limit = query?.limit || 20;
    const skip = (page - 1) * limit;

    const allowedSortFields = [
      'createdAt',
      'name',
      'oemNumber',
      'aftermarketNumber',
      'barcode',
      'quantity',
      'unitPrice',
    ];
    if (query?.sortBy && !allowedSortFields.includes(query.sortBy)) {
      throw new BadRequestException(
        `Niedozwolone pole sortowania: ${query.sortBy}. Dozwolone: ${allowedSortFields.join(', ')}`,
      );
    }

    const where: Prisma.PartWhereInput = {};
    if (query?.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { oemNumber: { contains: query.search, mode: 'insensitive' } },
        { aftermarketNumber: { contains: query.search, mode: 'insensitive' } },
        { barcode: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.part.findMany({
        where,
        skip,
        take: limit,
        orderBy: query?.sortBy
          ? { [query.sortBy]: query.sortOrder }
          : { createdAt: 'desc' },
        include: { supplier: true },
      }),
      this.prisma.part.count({ where }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async findOne(id: string) {
    return this.prisma.part.findUnique({
      where: { id },
    });
  }

  async update(
    id: string,
    data: Prisma.PartUpdateInput,
    userId?: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const existing = await this.prisma.part.findUnique({ where: { id } });
    const updated = await this.prisma.part.update({
      where: { id },
      data,
    });

    if (
      existing &&
      data.quantity !== undefined &&
      existing.quantity !== data.quantity
    ) {
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'MANUAL_STOCK_UPDATE',
          entity: 'Part',
          entityId: id,
          oldValues: toInputJson({ quantity: existing.quantity }),
          newValues: toInputJson({ quantity: updated.quantity }),
          ipAddress,
          userAgent,
        },
      });
    }

    return updated;
  }

  async remove(id: string) {
    return this.prisma.part.delete({
      where: { id },
    });
  }

  async getLowStock() {
    const parts = await this.prisma.part.findMany({
      include: { supplier: true },
      orderBy: { quantity: 'asc' },
    });
    return parts.filter(
      (part) =>
        part.quantity - part.reservedQuantity <= part.minQuantity &&
        (part.minQuantity > 0 || part.quantity <= 0),
    );
  }

  async getTransactions(query: {
    page?: number;
    limit?: number;
    partId?: string;
    type?: string;
  }) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Prisma.InventoryTransactionWhereInput = {};
    if (query.partId?.trim()) {
      where.partId = query.partId.trim();
    }
    if (
      query.type &&
      Object.values(InventoryTransactionType).includes(
        query.type as InventoryTransactionType,
      )
    ) {
      where.type = query.type as InventoryTransactionType;
    }

    const [data, total] = await Promise.all([
      this.prisma.inventoryTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          part: { select: { id: true, name: true, oemNumber: true } },
          user: { select: { id: true, fullName: true, email: true } },
          repairOrder: { select: { id: true, status: true } },
        },
      }),
      this.prisma.inventoryTransaction.count({ where }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async recordStockMovement(
    partId: string,
    type: 'IN' | 'OUT',
    rawQuantity: number,
    notes?: string,
    userId?: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    if (type !== 'IN' && type !== 'OUT') {
      throw new BadRequestException(
        'Dozwolony typ ruchu magazynowego: IN lub OUT.',
      );
    }
    const quantity = Number(rawQuantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException(
        'Ilość musi być dodatnią liczbą całkowitą.',
      );
    }

    const part = await this.prisma.part.findUnique({ where: { id: partId } });
    if (!part) {
      throw new NotFoundException('Nie znaleziono części.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (type === 'OUT') {
        const available = part.quantity - part.reservedQuantity;
        if (quantity > available) {
          throw new BadRequestException(
            `Nie można wydać ${quantity} szt. (dostępne niezarezerwowane: ${available} szt.).`,
          );
        }

        const updated = await tx.$executeRaw`
          UPDATE "Part"
          SET quantity = quantity - ${quantity}
          WHERE id = ${partId}
          AND "deletedAt" IS NULL
          AND (quantity - "reservedQuantity") >= ${quantity}
        `;
        if (updated === 0) {
          throw new BadRequestException(
            `Nie można wydać ${quantity} szt. (niewystarczający stan magazynowy).`,
          );
        }
      } else {
        await tx.part.update({
          where: { id: partId },
          data: { quantity: { increment: quantity } },
        });
      }

      const updatedPart = await tx.part.findUnique({
        where: { id: partId },
        include: { supplier: true },
      });
      if (!updatedPart) {
        throw new NotFoundException('Nie znaleziono części.');
      }

      const transaction = await tx.inventoryTransaction.create({
        data: {
          partId,
          type,
          quantity,
          userId,
          notes:
            notes?.trim() ||
            (type === 'IN'
              ? 'Przyjęcie na magazyn'
              : 'Ręczne wydanie z magazynu'),
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: type === 'IN' ? 'STOCK_IN' : 'STOCK_OUT',
          entity: 'Part',
          entityId: partId,
          oldValues: toInputJson({ quantity: part.quantity }),
          newValues: toInputJson({
            quantity: updatedPart.quantity,
            delta: quantity,
            notes,
          }),
          ipAddress,
          userAgent,
        },
      });

      return { part: updatedPart, transaction };
    });
  }
}
