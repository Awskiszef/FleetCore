import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, RepairOrderStatus } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { createPaginatedResponse } from '../common/pagination/paginated-response';
import { USER_PUBLIC_SELECT } from '../common/user-select';
import { omitInvoiceForMechanic, projectCustomerForRole } from '../common/pii';
import { escapeHtml } from '../common/html-escape';
import { toInputJson } from '../common/prisma-json';
import { CreateRepairOrderDto } from './dto/create-repair-order.dto';
import { UpdateRepairOrderDto } from './dto/update-repair-order.dto';

const TRANSITIONS: Record<RepairOrderStatus, RepairOrderStatus[]> = {
  NEW: ['WAITING', 'DIAGNOSING', 'CANCELLED'],
  WAITING: ['DIAGNOSING', 'CANCELLED'],
  DIAGNOSING: ['REPAIRING', 'WAITING', 'CANCELLED'],
  REPAIRING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED', 'REPAIRING'],
  COMPLETED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

@Injectable()
export class RepairOrdersService {
  private readonly logger = new Logger(RepairOrdersService.name);

  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  async create(data: CreateRepairOrderDto, userId?: string) {
    const order = await this.prisma.repairOrder.create({ data });
    await this.prisma.repairOrderHistory.create({
      data: {
        repairOrderId: order.id,
        status: order.status,
        userId: userId,
        notes: 'Utworzenie zlecenia',
      },
    });
    return order;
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
      'status',
      'estimatedCost',
      'finalCost',
    ];
    if (query?.sortBy && !allowedSortFields.includes(query.sortBy)) {
      throw new BadRequestException(
        `Niedozwolone pole sortowania: ${query.sortBy}. Dozwolone: ${allowedSortFields.join(', ')}`,
      );
    }

    const where: Prisma.RepairOrderWhereInput = {};
    if (user?.role === 'MECHANIC') {
      where.assignedMechanicId = user.sub;
    }
    if (query?.search) {
      where.OR = [
        {
          vehicle: {
            licensePlate: { contains: query.search, mode: 'insensitive' },
          },
        },
        {
          customer: {
            fullName: { contains: query.search, mode: 'insensitive' },
          },
        },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.repairOrder.findMany({
        where,
        include: {
          vehicle: true,
          customer: true,
          parts: { include: { part: true } },
        },
        skip,
        take: limit,
        orderBy: query?.sortBy
          ? { [query.sortBy]: query.sortOrder }
          : { createdAt: 'desc' },
      }),
      this.prisma.repairOrder.count({ where }),
    ]);

    return createPaginatedResponse(
      data.map((order) => this.projectOrderForRole(order, user?.role)),
      total,
      page,
      limit,
    );
  }

  async findAllInvoiced() {
    return this.prisma.repairOrder.findMany({
      where: {
        invoiceId: { not: null },
      },
      include: {
        vehicle: true,
        customer: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: {
        vehicle: true,
        customer: true,
        assignedMechanic: { select: USER_PUBLIC_SELECT },
        parts: { include: { part: true } },
        history: {
          include: { user: { select: USER_PUBLIC_SELECT } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Zlecenie nie znalezione');
    if (user?.role === 'MECHANIC' && order.assignedMechanicId !== user.sub) {
      throw new ForbiddenException(
        'Mechanik może przeglądać tylko przypisane zlecenia.',
      );
    }
    return this.projectOrderForRole(order, user?.role);
  }

  async update(
    id: string,
    data: UpdateRepairOrderDto & {
      invoiceId?: string | null;
      invoiceUrl?: string | null;
      inventoryFinalizedAt?: Date;
      completedAt?: Date;
    },
    userId?: string,
    userRole?: string,
  ) {
    const existingOrder = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: { customer: true, vehicle: true, parts: true },
    });
    if (!existingOrder) throw new NotFoundException('Zlecenie nie znalezione');

    if (userRole === 'MECHANIC') {
      if (existingOrder.assignedMechanicId !== userId) {
        throw new ForbiddenException(
          'Mechanik może edytować tylko swoje zlecenia.',
        );
      }
      const allowedKeys = ['status', 'diagnosis', 'mechanicNotes'];
      const invalidKeys = Object.keys(data).filter(
        (k) => !allowedKeys.includes(k),
      );
      if (invalidKeys.length > 0) {
        throw new ForbiddenException(
          'Mechanik nie ma uprawnień do edycji tych pól.',
        );
      }
    }

    const isFrozen =
      existingOrder.status === 'COMPLETED' ||
      existingOrder.status === 'DELIVERED';

    if (isFrozen) {
      const allowedKeys = ['status', 'invoiceId', 'invoiceUrl'];
      const attemptToChangeFrozenData = Object.keys(data).some(
        (k) => !allowedKeys.includes(k),
      );
      if (attemptToChangeFrozenData) {
        throw new ForbiddenException(
          'Zlecenie jest zamrożone (zakończone). Edycja zablokowana.',
        );
      }
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const finalData = { ...data };
      let notifyStatusChanged: RepairOrderStatus | null = null;
      let notifyCustomerData: {
        email: string | null;
        phone: string | null;
        fullName: string | null;
        companyName: string | null;
        vehiclePlate: string | null;
        finalCost: number | null;
      } | null = null;

      // State machine logic
      if (finalData.status && finalData.status !== existingOrder.status) {
        const newStatus = finalData.status;

        if (!TRANSITIONS[existingOrder.status].includes(newStatus)) {
          throw new BadRequestException(
            `Niedozwolone przejście ze statusu ${existingOrder.status} do ${newStatus}`,
          );
        }

        // Handle CANCELLED: unreserve everything
        if (newStatus === 'CANCELLED') {
          for (const p of existingOrder.parts) {
            await tx.part.update({
              where: { id: p.partId },
              data: { reservedQuantity: { decrement: p.quantity } },
            });
            await tx.inventoryTransaction.create({
              data: {
                partId: p.partId,
                type: 'UNRESERVE',
                quantity: p.quantity,
                repairOrderId: id,
                userId: userId,
                notes: 'Anulowanie zlecenia - zwolnienie rezerwacji',
              },
            });
          }
        }

        // Handle COMPLETED: finalize inventory
        if (newStatus === 'COMPLETED') {
          const claimed = await tx.repairOrder.updateMany({
            where: { id, inventoryFinalizedAt: null },
            data: { inventoryFinalizedAt: new Date() },
          });
          if (claimed.count === 1) {
            for (const p of existingOrder.parts) {
              await tx.part.update({
                where: { id: p.partId },
                data: {
                  quantity: { decrement: p.quantity },
                  reservedQuantity: { decrement: p.quantity },
                },
              });
              await tx.inventoryTransaction.create({
                data: {
                  partId: p.partId,
                  type: 'OUT',
                  quantity: p.quantity,
                  repairOrderId: id,
                  userId: userId,
                  notes: 'Zakończenie zlecenia - stałe zdjęcie ze stanu',
                },
              });
            }
            finalData.inventoryFinalizedAt = new Date();
          }
          finalData.completedAt = new Date();
        }

        notifyStatusChanged = newStatus;
      }

      // Recalculate cost inside the transaction if laborCost or marginPercentage changed
      if (
        finalData.laborCost !== undefined ||
        finalData.marginPercentage !== undefined
      ) {
        const partsCost = existingOrder.parts.reduce(
          (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
          0,
        );
        const labor = Number(
          finalData.laborCost ?? existingOrder.laborCost ?? 0,
        );
        const margin = Number(
          finalData.marginPercentage ?? existingOrder.marginPercentage ?? 0,
        );

        const newFinal = new Prisma.Decimal(
          labor + partsCost * (1 + margin / 100),
        );
        finalData.finalCost = Number(newFinal);
      }

      // Update Order
      const updated = await tx.repairOrder.update({
        where: { id },
        data: finalData,
        include: {
          customer: true,
          vehicle: true,
          assignedMechanic: { select: USER_PUBLIC_SELECT },
          parts: { include: { part: true } },
        },
      });

      // Insert History
      if (notifyStatusChanged) {
        await tx.repairOrderHistory.create({
          data: {
            repairOrderId: id,
            status: notifyStatusChanged,
            userId: userId,
            notes: `Zmiana statusu na ${notifyStatusChanged}`,
          },
        });

        notifyCustomerData = {
          email: existingOrder.customer?.email ?? null,
          phone: existingOrder.customer?.phone ?? null,
          fullName: existingOrder.customer?.fullName ?? null,
          companyName: existingOrder.customer?.companyName ?? null,
          vehiclePlate: existingOrder.vehicle?.licensePlate ?? null,
          finalCost: updated.finalCost ? Number(updated.finalCost) : null,
        };
      }

      return { updated, notifyStatusChanged, notifyCustomerData };
    });

    const {
      updated: updatedOrder,
      notifyStatusChanged,
      notifyCustomerData,
    } = txResult;

    // Send notifications AFTER transaction is committed
    if (notifyStatusChanged && notifyCustomerData) {
      const customerName = escapeHtml(
        notifyCustomerData.fullName || notifyCustomerData.companyName || '',
      );
      const vehiclePlate = escapeHtml(notifyCustomerData.vehiclePlate || '');
      const statusLabel = escapeHtml(String(notifyStatusChanged));

      let message = `Witaj ${notifyCustomerData.fullName || notifyCustomerData.companyName || ''}! Twoje zlecenie naprawy (Pojazd: ${notifyCustomerData.vehiclePlate || ''}) zmieniło status na: ${notifyStatusChanged}.`;
      let htmlMessage = `Witaj ${customerName}! Twoje zlecenie naprawy (Pojazd: ${vehiclePlate}) zmieniło status na: ${statusLabel}.`;

      if (notifyStatusChanged === 'READY') {
        message = `Dzień dobry! Informujemy, że naprawa pojazdu ${notifyCustomerData.vehiclePlate || ''} została zakończona. Pojazd oczekuje na odbiór w naszym serwisie. Całkowity koszt: ${notifyCustomerData.finalCost !== null ? notifyCustomerData.finalCost : 'do ustalenia'} PLN. Pozdrawiamy, zespół FleetCore.`;
        htmlMessage = `Dzień dobry! Informujemy, że naprawa pojazdu ${vehiclePlate} została zakończona. Pojazd oczekuje na odbiór w naszym serwisie. Całkowity koszt: ${notifyCustomerData.finalCost !== null ? notifyCustomerData.finalCost : 'do ustalenia'} PLN. Pozdrawiamy, zespół FleetCore.`;
      } else if (notifyStatusChanged === 'COMPLETED') {
        message = `Dzień dobry! Informujemy, że zlecenie dla pojazdu ${notifyCustomerData.vehiclePlate || ''} zostało pomyślnie sfinalizowane (rozliczone). Dziękujemy za zaufanie! Pozdrawiamy, zespół FleetCore.`;
        htmlMessage = `Dzień dobry! Informujemy, że zlecenie dla pojazdu ${vehiclePlate} zostało pomyślnie sfinalizowane (rozliczone). Dziękujemy za zaufanie! Pozdrawiamy, zespół FleetCore.`;
      }

      const subject = `Aktualizacja statusu naprawy: ${notifyStatusChanged}`;

      if (notifyCustomerData.email) {
        this.notificationsService
          .sendEmail(notifyCustomerData.email, subject, `<p>${htmlMessage}</p>`)
          .catch((e: unknown) =>
            this.logger.error(e instanceof Error ? e.message : String(e)),
          );
      }
      if (notifyCustomerData.phone) {
        this.notificationsService
          .sendSms(notifyCustomerData.phone, message)
          .catch((e: unknown) =>
            this.logger.error(e instanceof Error ? e.message : String(e)),
          );
      }
    }

    return this.projectOrderForRole(updatedOrder, userRole);
  }

  private projectOrderForRole<
    T extends {
      customer?: Parameters<typeof projectCustomerForRole>[0];
    } & Record<string, unknown>,
  >(order: T, role?: string): T {
    const projected = {
      ...order,
      customer: projectCustomerForRole(order.customer, role),
    };
    return omitInvoiceForMechanic(projected, role);
  }

  async remove(id: string) {
    const existing = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: { parts: true },
    });
    if (!existing) throw new NotFoundException();

    if (existing.status === 'COMPLETED' || existing.status === 'DELIVERED') {
      throw new ForbiddenException(
        'Zakończone zlecenie nie może zostać usunięte.',
      );
    }

    // Unreserve parts if it is not cancelled
    await this.prisma.$transaction(async (tx) => {
      if (existing.status !== 'CANCELLED') {
        for (const p of existing.parts) {
          await tx.part.update({
            where: { id: p.partId },
            data: { reservedQuantity: { decrement: p.quantity } },
          });
          await tx.inventoryTransaction.create({
            data: {
              partId: p.partId,
              type: 'UNRESERVE',
              quantity: p.quantity,
              repairOrderId: id,
              notes: 'Usunięcie zlecenia - zwolnienie rezerwacji',
            },
          });
        }
      }

      await tx.repairOrder.delete({
        where: { id },
      });
    });

    return true;
  }

  async addPart(
    orderId: string,
    partId: string,
    quantity: number,
    userId?: string,
    userRole?: string,
  ) {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException(
        'Ilość części musi być dodatnią liczbą całkowitą.',
      );
    }

    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('Zlecenie nie znalezione');

    if (userRole === 'MECHANIC' && order.assignedMechanicId !== userId) {
      throw new ForbiddenException(
        'Mechanik może rezerwować części tylko do swoich zleceń.',
      );
    }

    if (
      order.status === 'COMPLETED' ||
      order.status === 'DELIVERED' ||
      order.status === 'CANCELLED'
    ) {
      throw new ForbiddenException(
        'Zlecenie jest zamrożone (lub anulowane), nie można dodać części.',
      );
    }

    const existing = await this.prisma.repairOrderPart.findUnique({
      where: {
        repairOrderId_partId: { repairOrderId: orderId, partId: partId },
      },
    });
    if (existing) {
      throw new BadRequestException(
        'Ta część jest już przypisana do tego zlecenia. Usuń ją i dodaj ponownie z inną ilością.',
      );
    }

    const part = await this.prisma.part.findUnique({ where: { id: partId } });
    if (!part) throw new NotFoundException('Część nie znaleziona');

    await this.prisma.$transaction(async (tx) => {
      // Race-condition free reservation
      const updateResult = await tx.$executeRaw`
        UPDATE "Part" 
        SET "reservedQuantity" = "reservedQuantity" + ${quantity} 
        WHERE id = ${partId} 
        AND "deletedAt" IS NULL
        AND ("quantity" - "reservedQuantity") >= ${quantity}
      `;

      if (updateResult === 0) {
        throw new BadRequestException(
          'Brak wystarczającej ilości w magazynie do zrealizowania rezerwacji.',
        );
      }

      await tx.inventoryTransaction.create({
        data: {
          partId: partId,
          type: 'RESERVE',
          quantity: quantity,
          repairOrderId: orderId,
          userId: userId,
          notes: 'Rezerwacja dla zlecenia',
        },
      });

      await tx.repairOrderPart.create({
        data: {
          repairOrderId: orderId,
          partId: partId,
          quantity: quantity,
          priceAtUsage: part.unitPrice,
        },
      });
    });

    await this.recalculateCost(orderId);
    return true;
  }

  async removePart(
    orderId: string,
    partId: string,
    userId?: string,
    userRole?: string,
  ) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('Zlecenie nie znalezione');

    if (userRole === 'MECHANIC' && order.assignedMechanicId !== userId) {
      throw new ForbiddenException(
        'Mechanik może usuwać części tylko ze swoich zleceń.',
      );
    }

    if (
      order.status === 'COMPLETED' ||
      order.status === 'DELIVERED' ||
      order.status === 'CANCELLED'
    ) {
      throw new ForbiddenException(
        'Zlecenie jest zamrożone (lub anulowane), nie można usuwać części.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const link = await tx.repairOrderPart.findUnique({
        where: {
          repairOrderId_partId: { repairOrderId: orderId, partId: partId },
        },
      });
      if (!link) return;

      const deleted = await tx.repairOrderPart.deleteMany({
        where: { id: link.id },
      });
      if (deleted.count !== 1) return;

      await tx.part.update({
        where: { id: partId },
        data: { reservedQuantity: { decrement: link.quantity } },
      });
      await tx.inventoryTransaction.create({
        data: {
          partId: partId,
          type: 'UNRESERVE',
          quantity: link.quantity,
          repairOrderId: orderId,
          userId: userId,
          notes: 'Anulowanie rezerwacji z zlecenia',
        },
      });
    });

    await this.recalculateCost(orderId);
    return true;
  }

  private async recalculateCost(orderId: string) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
      include: { parts: true },
    });
    if (!order) return;

    if (order.laborCost != null || order.marginPercentage != null) {
      const partsCost = order.parts.reduce(
        (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
        0,
      );
      const labor = Number(order.laborCost || 0);
      const margin = Number(order.marginPercentage || 0);

      const newFinal = new Prisma.Decimal(
        labor + partsCost * (1 + margin / 100),
      );

      await this.prisma.repairOrder.update({
        where: { id: orderId },
        data: { finalCost: newFinal },
      });
    }
  }

  async logInvoiceGeneration(
    orderId: string,
    invoiceId: string,
    userId?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action: 'GENERATE_INVOICE',
        entity: 'RepairOrder',
        entityId: orderId,
        userId: userId,
        newValues: toInputJson({ invoiceId }),
      },
    });
  }
}
