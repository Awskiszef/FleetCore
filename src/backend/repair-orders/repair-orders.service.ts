import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, RepairOrderStatus } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { createPaginatedResponse } from '../common/pagination/paginated-response';
import { USER_PUBLIC_SELECT } from '../common/user-select';
import { omitInvoiceForMechanic, projectCustomerForRole } from '../common/pii';
import { escapeHtml } from '../common/html-escape';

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

const roundMoney = (val: number): number =>
  Math.round((val + Number.EPSILON) * 100) / 100;

@Injectable()
export class RepairOrdersService {
  private readonly logger = new Logger(RepairOrdersService.name);

  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  private async lockRepairOrderRow(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<void> {
    const rawFn = (tx as { $queryRaw?: (...args: any[]) => Promise<unknown> })
      .$queryRaw;
    if (typeof rawFn === 'function') {
      await (tx as any)
        .$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    }
  }

  private async findOrderInTx(tx: Prisma.TransactionClient, id: string) {
    const repo = tx.repairOrder ?? this.prisma.repairOrder;
    return repo.findUnique({
      where: { id },
      include: { customer: true, vehicle: true, parts: true },
    });
  }

  async create(data: Prisma.RepairOrderUncheckedCreateInput, userId?: string) {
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
          assignedMechanic: { select: USER_PUBLIC_SELECT },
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
        assignedMechanic: { select: USER_PUBLIC_SELECT },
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
        estimates: {
          where: { deletedAt: null },
          include: { items: { orderBy: { createdAt: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        },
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
    data: Prisma.RepairOrderUncheckedUpdateInput,
    userId?: string,
    userRole?: string,
  ) {
    const txResult = await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, id);
      const existingOrder = await this.findOrderInTx(tx, id);
      if (!existingOrder) {
        throw new NotFoundException('Zlecenie nie znalezione');
      }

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
        existingOrder.status === 'DELIVERED' ||
        existingOrder.status === 'CANCELLED';

      if (isFrozen) {
        const allowedKeys = ['status', 'invoiceId', 'invoiceUrl'];
        const attemptToChangeFrozenData = Object.keys(data).some(
          (k) => !allowedKeys.includes(k),
        );
        if (attemptToChangeFrozenData) {
          throw new ForbiddenException(
            'Zlecenie jest zamrożone (zakończone lub anulowane). Edycja zablokowana.',
          );
        }
      }

      const finalData: Record<string, any> = { ...data };
      let notifyStatusChanged: RepairOrderStatus | null = null;
      let notifyCustomerData: {
        email: string | null;
        phone: string | null;
        fullName: string | null;
        companyName: string | null;
        vehiclePlate: string | null;
        finalCost: number | null;
      } | null = null;

      // State machine logic under row lock
      if (
        finalData.status === 'COMPLETED' &&
        (existingOrder.status === 'COMPLETED' ||
          existingOrder.status === 'DELIVERED')
      ) {
        throw new ConflictException('Zlecenie zostało już zakończone.');
      }

      if (finalData.status && finalData.status !== existingOrder.status) {
        const newStatus = finalData.status as RepairOrderStatus;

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

        // Handle COMPLETED: finalize inventory strictly once under lock
        if (newStatus === 'COMPLETED') {
          if (!existingOrder.inventoryFinalizedAt) {
            for (const p of existingOrder.parts) {
              const partExec = (
                tx as { $executeRaw?: (...args: any[]) => Promise<number> }
              ).$executeRaw;
              if (typeof partExec === 'function') {
                const updatedRows = await (tx as any).$executeRaw`
                  UPDATE "Part"
                  SET "quantity" = "quantity" - ${p.quantity},
                      "reservedQuantity" = "reservedQuantity" - ${p.quantity}
                  WHERE id = ${p.partId}
                    AND "quantity" >= ${p.quantity}
                    AND "reservedQuantity" >= ${p.quantity}
                `;
                if (updatedRows === 0) {
                  throw new BadRequestException(
                    'Niespójność stanu magazynowego przy rozliczaniu zarezerwowanych części.',
                  );
                }
              } else {
                await tx.part.update({
                  where: { id: p.partId },
                  data: {
                    quantity: { decrement: p.quantity },
                    reservedQuantity: { decrement: p.quantity },
                  },
                });
              }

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

      // Recalculate finalCost ONLY when laborCost or marginPercentage actually changed
      // AND caller didn't explicitly set a custom finalCost override.
      const prevLabor =
        existingOrder.laborCost !== null &&
        existingOrder.laborCost !== undefined
          ? Number(existingOrder.laborCost)
          : null;
      const nextLabor =
        finalData.laborCost !== undefined
          ? finalData.laborCost !== null
            ? Number(finalData.laborCost)
            : null
          : prevLabor;
      const laborChanged =
        finalData.laborCost !== undefined && nextLabor !== prevLabor;

      const prevMargin =
        existingOrder.marginPercentage !== null &&
        existingOrder.marginPercentage !== undefined
          ? Number(existingOrder.marginPercentage)
          : null;
      const nextMargin =
        finalData.marginPercentage !== undefined
          ? finalData.marginPercentage !== null
            ? Number(finalData.marginPercentage)
            : null
          : prevMargin;
      const marginChanged =
        finalData.marginPercentage !== undefined && nextMargin !== prevMargin;

      const prevFinal =
        existingOrder.finalCost !== null &&
        existingOrder.finalCost !== undefined
          ? Number(existingOrder.finalCost)
          : null;
      const nextFinal =
        finalData.finalCost !== undefined
          ? finalData.finalCost !== null
            ? Number(finalData.finalCost)
            : null
          : prevFinal;
      const finalExplicitlyChanged =
        finalData.finalCost !== undefined && nextFinal !== prevFinal;

      if ((laborChanged || marginChanged) && !finalExplicitlyChanged) {
        const partsCost = existingOrder.parts.reduce(
          (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
          0,
        );
        const labor = Number(nextLabor ?? 0);
        const margin = Number(nextMargin ?? 0);
        finalData.finalCost = new Prisma.Decimal(
          roundMoney(labor + partsCost * (1 + margin / 100)),
        );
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
          estimates: {
            where: { deletedAt: null },
            include: { items: { orderBy: { createdAt: 'asc' } } },
            orderBy: { createdAt: 'desc' },
          },
          history: {
            include: { user: { select: USER_PUBLIC_SELECT } },
            orderBy: { createdAt: 'desc' },
          },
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

  private projectOrderForRole<T extends Record<string, any>>(
    order: T,
    role?: string,
  ): T {
    const projected = {
      ...order,
      customer: projectCustomerForRole(order.customer, role),
    };
    return omitInvoiceForMechanic(projected, role);
  }

  async remove(id: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, id);
      const existing = await this.findOrderInTx(tx, id);
      if (!existing) throw new NotFoundException();

      if (existing.status === 'COMPLETED' || existing.status === 'DELIVERED') {
        throw new ForbiddenException(
          'Zakończone zlecenie nie może zostać usunięte.',
        );
      }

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

    await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, orderId);
      const order = await this.findOrderInTx(tx, orderId);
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

      const linkRepo = tx.repairOrderPart ?? this.prisma.repairOrderPart;
      const existing = await linkRepo.findUnique({
        where: {
          repairOrderId_partId: { repairOrderId: orderId, partId: partId },
        },
      });
      if (existing) {
        throw new BadRequestException(
          'Ta część jest już przypisana do tego zlecenia. Usuń ją i dodaj ponownie z inną ilością.',
        );
      }

      const partRepo = tx.part ?? this.prisma.part;
      const part = await partRepo.findUnique({ where: { id: partId } });
      if (!part) throw new NotFoundException('Część nie znaleziona');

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

      await this.recalculateCostInTx(tx, orderId);
    });

    return true;
  }

  async removePart(
    orderId: string,
    partId: string,
    userId?: string,
    userRole?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, orderId);
      const order = await this.findOrderInTx(tx, orderId);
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

      const linkRepo = tx.repairOrderPart ?? this.prisma.repairOrderPart;
      const link = await linkRepo.findUnique({
        where: {
          repairOrderId_partId: { repairOrderId: orderId, partId: partId },
        },
      });
      if (!link) return;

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
      await tx.repairOrderPart.delete({
        where: { id: link.id },
      });

      await this.recalculateCostInTx(tx, orderId);
    });

    return true;
  }

  private async recalculateCostInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    const orderRepo = tx.repairOrder ?? this.prisma.repairOrder;
    const order = await orderRepo.findUnique({
      where: { id: orderId },
      include: { parts: true },
    });
    if (!order || typeof tx.repairOrder?.update !== 'function') return;

    // Oddzielamy pozycje zaakceptowanego kosztorysu od rezerwacji magazynowych:
    // jeśli istnieje aktywny zaakceptowany kosztorys, rezerwacja/zdjęcie części
    // magazynowych nie nadpisuje wyliczonego kosztu końcowego z wyceny.
    if (tx.estimate && typeof tx.estimate.findFirst === 'function') {
      const acceptedEstimate = await tx.estimate.findFirst({
        where: {
          repairOrderId: orderId,
          status: 'ACCEPTED',
          deletedAt: null,
        },
        select: { id: true },
      });
      if (acceptedEstimate) {
        return;
      }
    }

    if (order.laborCost != null || order.marginPercentage != null) {
      const partsCost = order.parts.reduce(
        (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
        0,
      );
      const labor = Number(order.laborCost || 0);
      const margin = Number(order.marginPercentage || 0);

      const newFinal = new Prisma.Decimal(
        roundMoney(labor + partsCost * (1 + margin / 100)),
      );

      await tx.repairOrder.update({
        where: { id: orderId },
        data: { finalCost: newFinal },
      });
    }
  }

  async acquireInvoiceLock(
    orderId: string,
    expectedInvoiceId: string | null,
  ): Promise<string> {
    const pendingToken = `PENDING:${randomUUID()}`;

    await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, orderId);
      const order = await tx.repairOrder.findUnique({
        where: { id: orderId },
        select: { id: true, invoiceId: true },
      });
      if (!order) {
        throw new NotFoundException('Nie znaleziono zlecenia');
      }
      if (order.invoiceId?.startsWith('PENDING:')) {
        throw new ConflictException(
          'Wystawianie faktury dla tego zlecenia jest już w toku.',
        );
      }
      if (order.invoiceId !== expectedInvoiceId) {
        throw new ConflictException(
          'Faktura dla tego zlecenia została już wystawiona.',
        );
      }

      const claimed = await tx.repairOrder.updateMany({
        where: {
          id: orderId,
          invoiceId: expectedInvoiceId,
        },
        data: { invoiceId: pendingToken },
      });
      if (claimed.count === 0) {
        throw new ConflictException(
          'Wystawianie faktury dla tego zlecenia jest już w toku.',
        );
      }
    });

    return pendingToken;
  }

  async finalizeInvoiceClaim(
    orderId: string,
    pendingToken: string,
    invoiceId: string,
    invoiceUrl: string,
    userId?: string,
  ) {
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      await tx.repairOrder.updateMany({
        where: { id: orderId, invoiceId: pendingToken },
        data: { invoiceId, invoiceUrl },
      });

      await tx.auditLog.create({
        data: {
          action: 'GENERATE_INVOICE',
          entity: 'RepairOrder',
          entityId: orderId,
          userId: userId,
          newValues: { invoiceId } as any,
        },
      });

      return tx.repairOrder.findUnique({
        where: { id: orderId },
        include: {
          vehicle: true,
          customer: true,
          assignedMechanic: { select: USER_PUBLIC_SELECT },
          parts: { include: { part: true } },
          estimates: {
            where: { deletedAt: null },
            include: { items: { orderBy: { createdAt: 'asc' } } },
            orderBy: { createdAt: 'desc' },
          },
          history: {
            include: { user: { select: USER_PUBLIC_SELECT } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });
    });

    return updatedOrder;
  }

  async releaseInvoiceClaim(
    orderId: string,
    pendingToken: string,
    restoreInvoiceId: string | null,
  ) {
    await this.prisma.repairOrder.updateMany({
      where: { id: orderId, invoiceId: pendingToken },
      data: { invoiceId: restoreInvoiceId },
    });
  }

  async unlinkMissingInvoice(
    orderId: string,
    expectedInvoiceId: string,
    userId?: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockRepairOrderRow(tx, orderId);
      const order = await tx.repairOrder.findUnique({
        where: { id: orderId },
        select: { id: true, invoiceId: true },
      });
      if (!order) {
        throw new NotFoundException('Nie znaleziono zlecenia');
      }
      if (order.invoiceId !== expectedInvoiceId) {
        throw new ConflictException(
          'Powiązanie faktury zmieniło się w międzyczasie.',
        );
      }

      const result = await tx.repairOrder.update({
        where: { id: orderId },
        data: { invoiceId: null, invoiceUrl: null },
      });

      await tx.auditLog.create({
        data: {
          action: 'UNLINK_MISSING_INVOICE',
          entity: 'RepairOrder',
          entityId: orderId,
          userId,
          oldValues: { invoiceId: expectedInvoiceId } as any,
        },
      });

      return result;
    });

    return updated;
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
        newValues: { invoiceId } as any,
      },
    });
  }
}
