import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { projectCustomerForRole } from '../common/pii';
import { CreateEstimateDto } from './dto/create-estimate.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  EstimateItemType,
  EstimateStatus,
  RepairOrderStatus,
} from '@prisma/client';
import pdfMake from 'pdfmake';
import type {
  Content,
  TableCell,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';
import type { Response } from 'express';
import {
  ensurePdfFonts,
  roundCurrency,
  formatPlCurrency,
  formatPlDate,
  buildPdfBrandHeader,
} from '../common/pdf/pdf-helpers';
import { toInputJson } from '../common/prisma-json';

const ESTIMATE_STATUS_LABELS: Record<EstimateStatus, string> = {
  DRAFT: 'Szkic',
  SENT: 'Wysłano',
  ACCEPTED: 'Zaakceptowano',
  REJECTED: 'Odrzucono',
  EXPIRED: 'Wygasł',
};

const ESTIMATE_ITEM_TYPE_LABELS: Record<EstimateItemType, string> = {
  PART: 'Część',
  LABOR: 'Robocizna',
};

@Injectable()
export class EstimatesService {
  private readonly logger = new Logger(EstimatesService.name);

  constructor(
    private prisma: PrismaService,
    private settingsService: SettingsService,
  ) {}

  private assertOrderMutableForEstimate(status?: RepairOrderStatus | null) {
    if (
      status === 'COMPLETED' ||
      status === 'DELIVERED' ||
      status === 'CANCELLED'
    ) {
      throw new ForbiddenException(
        'Nie można dodawać, zmieniać ani stosować kosztorysu dla zamkniętego lub anulowanego zlecenia.',
      );
    }
  }

  async create(createEstimateDto: CreateEstimateDto, userId: string) {
    const { repairOrderId, validUntil, notes, items } = createEstimateDto;

    const order = await this.prisma.repairOrder.findUnique({
      where: { id: repairOrderId },
      select: { id: true, status: true },
    });
    if (!order) {
      throw new NotFoundException('Nie znaleziono zlecenia naprawy.');
    }
    this.assertOrderMutableForEstimate(order.status);

    let totalNet = 0;
    let totalGross = 0;

    const formattedItems = items.map((item) => {
      const taxRate = item.taxRate ?? 23;
      const net = roundCurrency(item.quantity * item.unitPrice);
      const gross = roundCurrency(net * (1 + taxRate / 100));

      totalNet = roundCurrency(totalNet + net);
      totalGross = roundCurrency(totalGross + gross);

      return {
        type: item.type,
        name: item.name.trim(),
        quantity: item.quantity,
        unitPrice: roundCurrency(item.unitPrice),
        taxRate,
        totalNet: net,
        totalGross: gross,
      };
    });

    const created = await this.prisma.estimate.create({
      data: {
        repairOrderId,
        validUntil: validUntil ? new Date(validUntil) : null,
        notes: notes?.trim() || null,
        totalNet,
        totalGross,
        createdByUserId: userId,
        items: {
          create: formattedItems,
        },
      },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        createdByUser: { select: { fullName: true } },
      },
    });

    await this.prisma.auditLog?.create({
      data: {
        userId,
        action: 'CREATE_ESTIMATE',
        entity: 'Estimate',
        entityId: created.id,
        newValues: toInputJson({
          repairOrderId,
          itemsCount: formattedItems.length,
          totalNet,
          totalGross,
        }),
      },
    });

    return created;
  }

  async findAllByRepairOrder(
    repairOrderId: string,
    user?: { sub: string; role: string },
  ) {
    await this.assertMechanicOrderAccess(repairOrderId, user);
    return this.prisma.estimate.findMany({
      where: { repairOrderId },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        createdByUser: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const estimate = await this.prisma.estimate.findUnique({
      where: { id },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        repairOrder: { include: { customer: true, vehicle: true } },
      },
    });
    if (!estimate) throw new NotFoundException('Nie znaleziono kosztorysu.');
    await this.assertMechanicOrderAccess(estimate.repairOrderId, user);
    return {
      ...estimate,
      repairOrder: estimate.repairOrder
        ? {
            ...estimate.repairOrder,
            customer: projectCustomerForRole(
              estimate.repairOrder.customer,
              user?.role,
            ),
          }
        : estimate.repairOrder,
    };
  }

  private async assertMechanicOrderAccess(
    repairOrderId: string,
    user?: { sub: string; role: string },
  ) {
    if (user?.role !== 'MECHANIC') {
      return;
    }
    const order = await this.prisma.repairOrder.findUnique({
      where: { id: repairOrderId },
    });
    if (!order || order.assignedMechanicId !== user.sub) {
      throw new ForbiddenException(
        'Mechanik może przeglądać kosztorysy tylko przypisanych zleceń.',
      );
    }
  }

  async updateStatus(id: string, status: EstimateStatus, userId?: string) {
    const existing = await this.findOne(id);
    this.assertOrderMutableForEstimate(existing.repairOrder?.status);

    const updated = await this.prisma.estimate.update({
      where: { id },
      data: { status },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE_ESTIMATE_STATUS',
        entity: 'Estimate',
        entityId: id,
        oldValues: toInputJson({ status: existing.status }),
        newValues: toInputJson({ status }),
      },
    });

    return updated;
  }

  async convertToOrder(id: string, userId?: string) {
    const estimate = await this.findOne(id);
    this.assertOrderMutableForEstimate(estimate.repairOrder?.status);

    if (estimate.status === EstimateStatus.ACCEPTED) {
      throw new BadRequestException(
        'Ten kosztorys został już zastosowany do zlecenia.',
      );
    }

    // Ujednolicamy rozliczenie do wartości brutto na poziomie zlecenia naprawy,
    // aby robocizna i koszt całkowity nie mieszały kwot netto z brutto.
    const laborGross = roundCurrency(
      estimate.items
        .filter((i) => i.type === EstimateItemType.LABOR)
        .reduce((sum, i) => sum + Number(i.totalGross), 0),
    );
    const totalGross = roundCurrency(Number(estimate.totalGross));

    return this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${estimate.repairOrderId} AND "deletedAt" IS NULL FOR UPDATE`;
      }

      const orderRepo = tx.repairOrder ?? this.prisma.repairOrder;
      const lockedOrder = await orderRepo.findUnique({
        where: { id: estimate.repairOrderId },
        select: { id: true, status: true },
      });
      if (!lockedOrder) {
        throw new NotFoundException('Nie znaleziono zlecenia naprawy.');
      }
      this.assertOrderMutableForEstimate(lockedOrder.status);

      if (typeof tx.estimate.updateMany === 'function') {
        await tx.estimate.updateMany({
          where: {
            repairOrderId: estimate.repairOrderId,
            id: { not: id },
            status: EstimateStatus.ACCEPTED,
          },
          data: { status: EstimateStatus.EXPIRED },
        });
      }

      const updatedEstimate = await tx.estimate.update({
        where: { id },
        data: { status: EstimateStatus.ACCEPTED },
      });

      const updatedOrder = await tx.repairOrder.update({
        where: { id: estimate.repairOrderId },
        data: {
          estimatedCost: totalGross,
          finalCost: totalGross,
          laborCost: laborGross,
        },
      });

      await tx.repairOrderHistory.create({
        data: {
          repairOrderId: estimate.repairOrderId,
          status: updatedOrder.status,
          userId,
          notes: `Zaakceptowano kosztorys #${id.substring(0, 8).toUpperCase()} (${formatPlCurrency(totalGross)} brutto)`,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'APPLY_ESTIMATE_TO_ORDER',
          entity: 'Estimate',
          entityId: id,
          newValues: toInputJson({
            repairOrderId: estimate.repairOrderId,
            estimatedCost: totalGross,
            laborCost: laborGross,
          }),
        },
      });

      return { estimate: updatedEstimate, order: updatedOrder };
    });
  }

  async remove(id: string, userId?: string) {
    const existing = await this.findOne(id);
    this.assertOrderMutableForEstimate(existing.repairOrder?.status);
    const deleted = await this.prisma.estimate.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE_ESTIMATE',
        entity: 'Estimate',
        entityId: id,
      },
    });

    return deleted;
  }

  async buildPdfBuffer(
    id: string,
    user?: { sub: string; role: string },
  ): Promise<{ buffer: Buffer; shortId: string }> {
    const estimate = await this.findOne(id, user);
    const redactCustomerPii = user?.role === 'MECHANIC';

    let companySettings: Record<string, string> = {};
    try {
      companySettings = await this.settingsService.getPublicSettings();
    } catch {
      companySettings = {};
    }

    ensurePdfFonts();

    const shortId = estimate.id.substring(0, 8).toUpperCase();
    const customer = estimate.repairOrder.customer;
    const vehicle = estimate.repairOrder.vehicle;

    const companyLines: Content[] = [];
    if (companySettings.companyName) {
      companyLines.push({
        text: companySettings.companyName,
        bold: true,
        fontSize: 11,
        color: '#0f172a',
        margin: [0, 0, 0, 2],
      });
    }
    const companyCityLine = [
      companySettings.companyPostalCode,
      companySettings.companyCity,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (companySettings.companyStreet) {
      companyLines.push({
        text: companySettings.companyStreet,
        color: '#475569',
        fontSize: 9,
      });
    }
    if (companyCityLine) {
      companyLines.push({
        text: companyCityLine,
        color: '#475569',
        fontSize: 9,
      });
    }
    if (companySettings.companyNip) {
      companyLines.push({
        text: `NIP: ${companySettings.companyNip}`,
        color: '#475569',
        fontSize: 9,
      });
    }
    if (companySettings.companyPhone) {
      companyLines.push({
        text: `Tel.: ${companySettings.companyPhone}`,
        color: '#475569',
        fontSize: 9,
      });
    }
    if (companySettings.companyEmail) {
      companyLines.push({
        text: `E-mail: ${companySettings.companyEmail}`,
        color: '#475569',
        fontSize: 9,
      });
    }

    const customerLines: Content[] = [
      { text: 'KLIENT', style: 'sectionLabel' },
      {
        text: customer?.companyName || customer?.fullName || 'Brak danych',
        bold: true,
        fontSize: 10,
        margin: [0, 0, 0, 2],
      },
    ];
    if (customer?.companyName && customer.fullName) {
      customerLines.push({ text: customer.fullName, color: '#334155' });
    }
    if (!redactCustomerPii && customer?.nip) {
      customerLines.push({
        text: `NIP: ${customer.nip}`,
        color: '#334155',
      });
    }
    if (!redactCustomerPii && customer?.address) {
      customerLines.push({ text: customer.address, color: '#334155' });
    }
    if (!redactCustomerPii && customer?.phone) {
      customerLines.push({
        text: `Tel.: ${customer.phone}`,
        color: '#334155',
      });
    }
    if (!redactCustomerPii && customer?.email) {
      customerLines.push({
        text: `E-mail: ${customer.email}`,
        color: '#334155',
      });
    }

    const vehicleTitle = vehicle
      ? [vehicle.make, vehicle.model, vehicle.generation]
          .filter(Boolean)
          .join(' ')
          .trim() || 'Brak danych'
      : 'Brak danych';

    const vehicleLines: Content[] = [
      { text: 'POJAZD', style: 'sectionLabel' },
      {
        text: vehicleTitle,
        bold: true,
        fontSize: 10,
        margin: [0, 0, 0, 2],
      },
    ];
    if (vehicle?.licensePlate) {
      vehicleLines.push({
        text: `Nr rej.: ${vehicle.licensePlate}`,
        color: '#334155',
      });
    }
    if (vehicle?.vin) {
      vehicleLines.push({ text: `VIN: ${vehicle.vin}`, color: '#334155' });
    }
    const vehicleMeta = [
      vehicle?.productionYear ? `Rok prod.: ${vehicle.productionYear}` : '',
      vehicle?.engine ? `Silnik: ${vehicle.engine}` : '',
    ]
      .filter(Boolean)
      .join('  •  ');
    if (vehicleMeta) {
      vehicleLines.push({ text: vehicleMeta, color: '#334155' });
    }
    if (vehicle?.mileage) {
      vehicleLines.push({
        text: `Przebieg: ${new Intl.NumberFormat('pl-PL').format(vehicle.mileage).replace(/\u202f/g, '\u00a0')} km`,
        color: '#334155',
      });
    }

    const totalNet = roundCurrency(
      estimate.items.reduce((sum, item) => sum + Number(item.totalNet), 0),
    );
    const totalGross = roundCurrency(
      estimate.items.reduce((sum, item) => sum + Number(item.totalGross), 0),
    );
    const totalVat = roundCurrency(totalGross - totalNet);

    const vatByRate = new Map<
      string,
      { net: number; vat: number; gross: number }
    >();
    for (const item of estimate.items) {
      const rateKey = `${Number(item.taxRate).toFixed(0)}%`;
      const net = Number(item.totalNet);
      const gross = Number(item.totalGross);
      const current = vatByRate.get(rateKey) || { net: 0, vat: 0, gross: 0 };
      vatByRate.set(rateKey, {
        net: roundCurrency(current.net + net),
        vat: roundCurrency(current.vat + (gross - net)),
        gross: roundCurrency(current.gross + gross),
      });
    }

    const metaLines: Content[] = [
      {
        text: `Numer kosztorysu: #${shortId}`,
        color: '#334155',
        margin: [0, 0, 0, 2],
      },
      {
        text: `Data utworzenia: ${formatPlDate(estimate.createdAt)}`,
        color: '#334155',
        margin: [0, 0, 0, 2],
      },
      {
        text: `Status: ${ESTIMATE_STATUS_LABELS[estimate.status] || estimate.status}`,
        color: '#334155',
        margin: [0, 0, 0, 2],
      },
    ];
    if (estimate.validUntil) {
      metaLines.push({
        text: `Ważny do: ${formatPlDate(estimate.validUntil)}`,
        color: '#334155',
        margin: [0, 0, 0, 2],
      });
    }

    const tableBody: TableCell[][] = [
      [
        { text: 'Lp.', style: 'tableHeader', alignment: 'center' },
        { text: 'Nazwa', style: 'tableHeader' },
        { text: 'Typ', style: 'tableHeader', alignment: 'center' },
        { text: 'Ilość', style: 'tableHeader', alignment: 'right' },
        { text: 'Cena netto', style: 'tableHeader', alignment: 'right' },
        { text: 'Wartość netto', style: 'tableHeader', alignment: 'right' },
        { text: 'VAT', style: 'tableHeader', alignment: 'right' },
        { text: 'Wartość brutto', style: 'tableHeader', alignment: 'right' },
      ],
      ...estimate.items.map<TableCell[]>((item, index) => [
        { text: `${index + 1}`, alignment: 'center', color: '#64748b' },
        { text: item.name },
        {
          text: ESTIMATE_ITEM_TYPE_LABELS[item.type] || item.type,
          alignment: 'center',
          color: '#475569',
        },
        { text: `${item.quantity}`, alignment: 'right' },
        {
          text: formatPlCurrency(Number(item.unitPrice)),
          alignment: 'right',
        },
        {
          text: formatPlCurrency(Number(item.totalNet)),
          alignment: 'right',
        },
        {
          text: `${Number(item.taxRate).toFixed(0)}%`,
          alignment: 'right',
        },
        {
          text: formatPlCurrency(Number(item.totalGross)),
          alignment: 'right',
          bold: true,
        },
      ]),
    ];

    const summaryBody: TableCell[][] = [
      [
        { text: 'Razem netto:', color: '#475569', alignment: 'right' },
        { text: formatPlCurrency(totalNet), alignment: 'right' },
      ],
      [
        { text: 'Kwota VAT:', color: '#475569', alignment: 'right' },
        { text: formatPlCurrency(totalVat), alignment: 'right' },
      ],
      [
        {
          text: 'Razem brutto:',
          bold: true,
          fontSize: 11,
          color: '#0f172a',
          alignment: 'right',
          fillColor: '#f1f5f9',
        },
        {
          text: formatPlCurrency(totalGross),
          bold: true,
          fontSize: 11,
          color: '#0f172a',
          alignment: 'right',
          fillColor: '#f1f5f9',
        },
      ],
    ];

    const content: Content[] = [
      buildPdfBrandHeader({
        titleStack: [
          { text: 'Kosztorys naprawy', style: 'header' },
          ...metaLines,
        ],
        companyLines,
      }),
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: 523,
            y2: 0,
            lineWidth: 1,
            lineColor: '#e2e8f0',
          },
        ],
        margin: [0, 0, 0, 14],
      },
      {
        columns: [
          { width: '*', stack: customerLines },
          { width: 20, text: '' },
          { width: '*', stack: vehicleLines },
        ],
        margin: [0, 0, 0, 18],
      },
      {
        table: {
          headerRows: 1,
          widths: [22, '*', 54, 34, 68, 68, 34, 72],
          body: tableBody,
        },
        layout: {
          fillColor: (rowIndex: number) => (rowIndex === 0 ? '#f1f5f9' : null),
          hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
            i === 0 || i === 1 || i === node.table.body.length ? 1 : 0.5,
          vLineWidth: () => 0,
          hLineColor: (i: number, node: { table: { body: unknown[] } }) =>
            i === 1 || i === node.table.body.length ? '#0f172a' : '#e2e8f0',
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        margin: [0, 0, 0, 14],
      },
      {
        columns: [
          {
            width: '*',
            stack:
              vatByRate.size > 1
                ? [
                    {
                      text: 'Podsumowanie według stawek VAT',
                      style: 'sectionLabel',
                    },
                    {
                      table: {
                        headerRows: 1,
                        widths: [40, 68, 68, 68],
                        body: [
                          [
                            {
                              text: 'Stawka',
                              fontSize: 8,
                              bold: true,
                              color: '#475569',
                            },
                            {
                              text: 'Netto',
                              fontSize: 8,
                              bold: true,
                              color: '#475569',
                              alignment: 'right',
                            },
                            {
                              text: 'VAT',
                              fontSize: 8,
                              bold: true,
                              color: '#475569',
                              alignment: 'right',
                            },
                            {
                              text: 'Brutto',
                              fontSize: 8,
                              bold: true,
                              color: '#475569',
                              alignment: 'right',
                            },
                          ],
                          ...Array.from(vatByRate.entries()).map<TableCell[]>(
                            ([rate, sums]) => [
                              { text: rate, fontSize: 8, color: '#334155' },
                              {
                                text: formatPlCurrency(sums.net),
                                fontSize: 8,
                                color: '#334155',
                                alignment: 'right',
                              },
                              {
                                text: formatPlCurrency(sums.vat),
                                fontSize: 8,
                                color: '#334155',
                                alignment: 'right',
                              },
                              {
                                text: formatPlCurrency(sums.gross),
                                fontSize: 8,
                                color: '#334155',
                                alignment: 'right',
                              },
                            ],
                          ),
                        ],
                      },
                      layout: 'lightHorizontalLines',
                    },
                  ]
                : [],
          },
          {
            width: 210,
            table: {
              widths: ['*', 95],
              body: summaryBody,
            },
            layout: {
              hLineWidth: (i: number) => (i === 2 ? 1 : 0),
              vLineWidth: () => 0,
              hLineColor: () => '#cbd5e1',
              paddingLeft: () => 6,
              paddingRight: () => 6,
              paddingTop: () => 5,
              paddingBottom: () => 5,
            },
          },
        ],
        margin: [0, 0, 0, 18],
      },
    ];

    if (estimate.notes?.trim()) {
      content.push({
        stack: [
          { text: 'UWAGI', style: 'sectionLabel' },
          { text: estimate.notes.trim(), color: '#334155' },
        ],
        margin: [0, 0, 0, 12],
      });
    }

    const generatedAt = formatPlDate(new Date());

    const docDefinition: TDocumentDefinitions = {
      pageSize: 'A4',
      pageMargins: [36, 40, 36, 45],
      info: {
        title: `Kosztorys naprawy #${shortId}`,
        author: companySettings.companyName || 'FleetCore',
      },
      content,
      footer: (currentPage: number, pageCount: number) => ({
        columns: [
          {
            text: `ID: ${estimate.id}  •  Wygenerowano: ${generatedAt}`,
            fontSize: 7.5,
            color: '#94a3b8',
          },
          {
            text: `Strona ${currentPage} z ${pageCount}`,
            alignment: 'right',
            fontSize: 7.5,
            color: '#94a3b8',
          },
        ],
        margin: [36, 12, 36, 0],
      }),
      styles: {
        header: {
          fontSize: 20,
          bold: true,
          color: '#0f172a',
          margin: [0, 0, 0, 8],
        },
        sectionLabel: {
          fontSize: 8,
          bold: true,
          color: '#64748b',
          margin: [0, 0, 0, 4],
        },
        tableHeader: {
          fontSize: 8.5,
          bold: true,
          color: '#0f172a',
        },
      },
      defaultStyle: {
        font: 'Roboto',
        fontSize: 9,
        color: '#1e293b',
        lineHeight: 1.25,
      },
    };

    const pdf = pdfMake.createPdf(docDefinition);
    const buffer = await pdf.getBuffer();

    return { buffer: Buffer.from(buffer), shortId };
  }

  async generatePdf(
    id: string,
    res: Response,
    user?: { sub: string; role: string },
  ) {
    try {
      const { buffer, shortId } = await this.buildPdfBuffer(id, user);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kosztorys_${shortId}.pdf"`,
      );
      res.setHeader('Content-Length', buffer.length);

      return res.send(buffer);
    } catch (error) {
      if (error instanceof NotFoundException) {
        if (!res.headersSent) {
          return res.status(404).json({
            message: error.message,
            statusCode: 404,
          });
        }
        return;
      }

      this.logger.error('Błąd generowania kosztorysu PDF:', error);

      if (!res.headersSent) {
        return res.status(500).json({
          message:
            error instanceof Error
              ? error.message
              : 'Nie udało się wygenerować kosztorysu PDF',
          statusCode: 500,
        });
      }
    }
  }
}
