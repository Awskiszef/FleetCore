import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { extname } from 'path';
import { AttachmentEntityType, type Attachment } from '@prisma/client';
import pdfMake from 'pdfmake';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { Response } from 'express';
import { CreateIntakeDto } from './dto/create-intake.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { FILE_STORAGE, type FileStorage } from '../attachments/storage.service';
import { checkMagicBytes } from '../attachments/attachments.controller';
import {
  ensurePdfFonts,
  formatPlDate,
  formatPlDateTime,
} from '../common/pdf/pdf-helpers';
import { projectCustomerForRole } from '../common/pii';

const ALLOWED_INTAKE_IMAGE_TYPES = ['image/jpeg', 'image/png'] as const;
const MAX_INTAKE_PHOTOS = 12;

@Injectable()
export class IntakesService {
  private readonly logger = new Logger(IntakesService.name);

  constructor(
    private prisma: PrismaService,
    private settingsService: SettingsService,
    private attachmentsService: AttachmentsService,
    @Inject(FILE_STORAGE) private storage: FileStorage,
  ) {}

  private validatePhotos(files: Express.Multer.File[]) {
    if (files.length > MAX_INTAKE_PHOTOS) {
      throw new BadRequestException(
        `Można załączyć maksymalnie ${MAX_INTAKE_PHOTOS} zdjęć do protokołu przyjęcia.`,
      );
    }

    for (const file of files) {
      if (
        !ALLOWED_INTAKE_IMAGE_TYPES.includes(
          file.mimetype as (typeof ALLOWED_INTAKE_IMAGE_TYPES)[number],
        )
      ) {
        throw new BadRequestException(
          `Niedozwolony format pliku "${file.originalname}". Dozwolone są wyłącznie obrazy JPG i PNG.`,
        );
      }

      if (!file.buffer || !checkMagicBytes(file.buffer, file.mimetype)) {
        throw new BadRequestException(
          `Plik "${file.originalname}" nie jest prawidłowym obrazem JPG/PNG.`,
        );
      }
    }
  }

  private async getIntakeAttachments(intakeId: string): Promise<Attachment[]> {
    return this.prisma.attachment.findMany({
      where: {
        entityType: AttachmentEntityType.VEHICLE_INTAKE,
        entityId: intakeId,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(
    createIntakeDto: CreateIntakeDto,
    userId: string,
    files: Express.Multer.File[] = [],
  ) {
    const existing = await this.prisma.vehicleIntake.findUnique({
      where: { repairOrderId: createIntakeDto.repairOrderId },
    });
    if (existing) {
      throw new ConflictException(
        'Protokół przyjęcia dla tego zlecenia już istnieje i nie podlega edycji.',
      );
    }

    this.validatePhotos(files);

    const intake = await this.prisma.vehicleIntake.create({
      data: {
        ...createIntakeDto,
        createdByUserId: userId,
      },
      include: {
        createdByUser: { select: { fullName: true } },
      },
    });

    const savedStoredNames: string[] = [];
    const savedAttachments: Attachment[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fallbackExt = file.mimetype === 'image/png' ? '.png' : '.jpg';
        const rawExt = extname(file.originalname).toLowerCase();
        const safeExt =
          rawExt === '.jpg' || rawExt === '.jpeg' || rawExt === '.png'
            ? rawExt
            : fallbackExt;
        const uniqueSuffix = `${Date.now()}-${i}-${Math.round(Math.random() * 1e9)}`;
        const storedFileName = `vehicle_intake_${intake.id}_${uniqueSuffix}${safeExt}`;

        await this.storage.save(file, storedFileName);
        savedStoredNames.push(storedFileName);

        const attachment = await this.attachmentsService.create({
          entityType: AttachmentEntityType.VEHICLE_INTAKE,
          entityId: intake.id,
          originalFileName: file.originalname,
          storedFileName,
          mimeType: file.mimetype,
          size: file.size,
        });
        savedAttachments.push(attachment);
      }
    } catch (error) {
      for (const storedName of savedStoredNames) {
        await this.storage.delete(storedName).catch(() => undefined);
      }
      if (savedAttachments.length > 0) {
        await this.prisma.attachment
          .deleteMany({
            where: { id: { in: savedAttachments.map((a) => a.id) } },
          })
          .catch(() => undefined);
      }
      await this.prisma.vehicleIntake
        .delete({ where: { id: intake.id } })
        .catch(() => undefined);
      throw error;
    }

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE_INTAKE',
        entity: 'VehicleIntake',
        entityId: intake.id,
        newValues: {
          repairOrderId: intake.repairOrderId,
          mileage: intake.mileage,
          fuelLevel: intake.fuelLevel,
          photosCount: savedAttachments.length,
        } as any,
      },
    });

    return {
      ...intake,
      attachments: savedAttachments,
    };
  }

  async findByRepairOrder(
    repairOrderId: string,
    user?: { sub: string; role: string },
  ) {
    await this.assertMechanicOrderAccess(repairOrderId, user);
    const intake = await this.prisma.vehicleIntake.findUnique({
      where: { repairOrderId },
      include: {
        createdByUser: { select: { fullName: true } },
      },
    });

    if (!intake) {
      return null;
    }

    const attachments = await this.getIntakeAttachments(intake.id);
    return {
      ...intake,
      attachments,
    };
  }

  async findOne(id: string, user?: { sub: string; role: string }) {
    const intake = await this.prisma.vehicleIntake.findUnique({
      where: { id },
      include: {
        repairOrder: {
          include: {
            customer: true,
            vehicle: true,
          },
        },
        createdByUser: { select: { fullName: true } },
      },
    });
    if (!intake) {
      throw new NotFoundException('Nie znaleziono protokołu przyjęcia.');
    }

    await this.assertMechanicOrderAccess(intake.repairOrderId, user);

    const attachments = await this.getIntakeAttachments(intake.id);
    return {
      ...intake,
      repairOrder: intake.repairOrder
        ? {
            ...intake.repairOrder,
            customer: projectCustomerForRole(
              intake.repairOrder.customer,
              user?.role,
            ),
          }
        : intake.repairOrder,
      attachments,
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
        'Mechanik może przeglądać protokoły tylko przypisanych zleceń.',
      );
    }
  }

  private async readAttachmentDataUrl(
    storedFileName: string,
    mimeType: string,
  ): Promise<string | null> {
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png') {
      return null;
    }
    try {
      const exists = await this.storage.exists(storedFileName);
      if (!exists) return null;
      const stream = await this.storage.open(storedFileName);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const buf = Buffer.concat(chunks);
      if (buf.length === 0) return null;
      return `data:${mimeType};base64,${buf.toString('base64')}`;
    } catch (error) {
      this.logger.warn(
        `Nie udało się odczytać zdjęcia ${storedFileName} do PDF: ${String(error)}`,
      );
      return null;
    }
  }

  async buildPdfBuffer(
    id: string,
  ): Promise<{ buffer: Buffer; shortId: string }> {
    const intake = await this.findOne(id);

    let companySettings: Record<string, string> = {};
    try {
      companySettings = await this.settingsService.getPublicSettings();
    } catch {
      companySettings = {};
    }

    const photoEntries: { name: string; dataUrl: string }[] = [];
    for (const att of intake.attachments ?? []) {
      const dataUrl = await this.readAttachmentDataUrl(
        att.storedFileName,
        att.mimeType,
      );
      if (dataUrl) {
        photoEntries.push({
          name: att.originalFileName,
          dataUrl,
        });
      }
    }

    ensurePdfFonts();

    const shortId = intake.repairOrderId.substring(0, 8).toUpperCase();
    const customer = intake.repairOrder?.customer;
    const vehicle = intake.repairOrder?.vehicle;
    const fuelLevel = Math.min(Math.max(intake.fuelLevel ?? 0, 0), 100);
    const fuelBarWidth = 220;
    const filledWidth = Math.round((fuelLevel / 100) * fuelBarWidth);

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
    const companyCity = [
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
    if (companyCity) {
      companyLines.push({
        text: companyCity,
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

    const photoRows: Content[] = [];
    for (let i = 0; i < photoEntries.length; i += 2) {
      const left = photoEntries[i];
      const right = photoEntries[i + 1];
      photoRows.push({
        unbreakable: true,
        columns: [
          {
            width: '*',
            stack: [
              {
                image: left.dataUrl,
                fit: [240, 165],
                alignment: 'center',
              },
              {
                text: `Zdjęcie #${i + 1}: ${left.name}`,
                fontSize: 7.5,
                color: '#64748b',
                alignment: 'center',
                margin: [0, 4, 0, 0],
              },
            ],
          },
          { width: 16, text: '' },
          right
            ? {
                width: '*',
                stack: [
                  {
                    image: right.dataUrl,
                    fit: [240, 165],
                    alignment: 'center',
                  },
                  {
                    text: `Zdjęcie #${i + 2}: ${right.name}`,
                    fontSize: 7.5,
                    color: '#64748b',
                    alignment: 'center',
                    margin: [0, 4, 0, 0],
                  },
                ],
              }
            : { width: '*', text: '' },
        ],
        margin: [0, 0, 0, 12],
      });
    }

    const docDefinition: TDocumentDefinitions = {
      pageSize: 'A4',
      pageMargins: [36, 40, 36, 45],
      info: {
        title: `Protokół przyjęcia pojazdu #${shortId}`,
        author: companySettings.companyName || 'FleetCore',
      },
      content: [
        {
          columns: [
            {
              width: '*',
              stack: [
                { text: 'Protokół przyjęcia pojazdu', style: 'header' },
                {
                  text: `Zlecenie: #${shortId}`,
                  color: '#334155',
                  margin: [0, 0, 0, 2],
                },
                {
                  text: `Data przyjęcia: ${formatPlDateTime(intake.createdAt)}`,
                  color: '#334155',
                  margin: [0, 0, 0, 2],
                },
                ...(intake.createdByUser?.fullName
                  ? [
                      {
                        text: `Przyjął: ${intake.createdByUser.fullName}`,
                        color: '#334155',
                      },
                    ]
                  : []),
              ],
            },
            ...(companyLines.length > 0
              ? [
                  {
                    width: 190,
                    alignment: 'right' as const,
                    stack: companyLines,
                  },
                ]
              : []),
          ],
          margin: [0, 0, 0, 14],
        },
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
            {
              width: '*',
              stack: [
                { text: 'KLIENT', style: 'sectionLabel' },
                {
                  text:
                    customer?.companyName ||
                    customer?.fullName ||
                    'Brak danych',
                  bold: true,
                  fontSize: 10,
                },
                ...(customer?.companyName && customer.fullName
                  ? [{ text: customer.fullName, color: '#334155' }]
                  : []),
                ...(customer?.nip
                  ? [{ text: `NIP: ${customer.nip}`, color: '#334155' }]
                  : []),
                ...(customer?.phone
                  ? [{ text: `Tel.: ${customer.phone}`, color: '#334155' }]
                  : []),
                ...(customer?.email
                  ? [{ text: `E-mail: ${customer.email}`, color: '#334155' }]
                  : []),
              ],
            },
            { width: 20, text: '' },
            {
              width: '*',
              stack: [
                { text: 'POJAZD', style: 'sectionLabel' },
                {
                  text: vehicle
                    ? [vehicle.make, vehicle.model, vehicle.generation]
                        .filter(Boolean)
                        .join(' ') || 'Brak danych'
                    : 'Brak danych',
                  bold: true,
                  fontSize: 10,
                },
                ...(vehicle?.licensePlate
                  ? [
                      {
                        text: `Nr rej.: ${vehicle.licensePlate}`,
                        color: '#334155',
                      },
                    ]
                  : []),
                ...(vehicle?.vin
                  ? [{ text: `VIN: ${vehicle.vin}`, color: '#334155' }]
                  : []),
                ...(vehicle?.color
                  ? [{ text: `Kolor: ${vehicle.color}`, color: '#334155' }]
                  : []),
              ],
            },
          ],
          margin: [0, 0, 0, 18],
        },
        {
          table: {
            widths: ['*', '*'],
            body: [
              [
                {
                  stack: [
                    { text: 'PRZEBIEG PRZY PRZYJĘCIU', style: 'sectionLabel' },
                    {
                      text:
                        intake.mileage !== null && intake.mileage !== undefined
                          ? `${new Intl.NumberFormat('pl-PL').format(intake.mileage).replace(/\u202f/g, '\u00a0')} km`
                          : 'Nie podano',
                      bold: true,
                      fontSize: 12,
                    },
                  ],
                  margin: [6, 6, 6, 6],
                },
                {
                  stack: [
                    {
                      text: `POZIOM PALIWA (${fuelLevel}%)`,
                      style: 'sectionLabel',
                    },
                    {
                      canvas: [
                        {
                          type: 'rect',
                          x: 0,
                          y: 2,
                          w: fuelBarWidth,
                          h: 10,
                          r: 4,
                          color: '#e2e8f0',
                        },
                        ...(filledWidth > 0
                          ? [
                              {
                                type: 'rect' as const,
                                x: 0,
                                y: 2,
                                w: filledWidth,
                                h: 10,
                                r: 4,
                                color:
                                  fuelLevel <= 20
                                    ? '#ef4444'
                                    : fuelLevel <= 50
                                      ? '#f59e0b'
                                      : '#10b981',
                              },
                            ]
                          : []),
                      ],
                      margin: [0, 2, 0, 2],
                    },
                  ],
                  margin: [6, 6, 6, 6],
                },
              ],
            ],
          },
          layout: {
            hLineColor: () => '#e2e8f0',
            vLineColor: () => '#e2e8f0',
          },
          margin: [0, 0, 0, 16],
        },
        {
          stack: [
            { text: 'ZGŁOSZONA USTERKA / ZAKRES PRAC', style: 'sectionLabel' },
            {
              text: intake.repairOrder?.reportedIssue || 'Brak opisu',
              color: '#1e293b',
            },
          ],
          margin: [0, 0, 0, 14],
        },
        {
          stack: [
            {
              text: 'USZKODZENIA ZEWNĘTRZNE (RYSY, WGNIECENIA, UWAGI)',
              style: 'sectionLabel',
            },
            {
              text: intake.damages?.trim() || 'Brak odnotowanych uszkodzeń.',
              color: '#1e293b',
            },
          ],
          margin: [0, 0, 0, 14],
        },
        {
          stack: [
            { text: 'POZOSTAWIONE WYPOSAŻENIE', style: 'sectionLabel' },
            {
              text:
                intake.equipment?.trim() ||
                'Brak odnotowanego dodatkowego wyposażenia.',
              color: '#1e293b',
            },
          ],
          margin: [0, 0, 0, 16],
        },
        {
          stack: [
            {
              text: `DOKUMENTACJA ZDJĘCIOWA PRZYJĘCIA (${photoEntries.length})`,
              style: 'sectionLabel',
            },
            ...(photoRows.length > 0
              ? photoRows
              : [
                  {
                    text: 'Brak załączonych zdjęć przy przyjęciu pojazdu.',
                    color: '#64748b',
                    fontSize: 8.5,
                  },
                ]),
          ],
          margin: [0, 0, 0, 28],
        },
        {
          unbreakable: true,
          columns: [
            {
              width: '*',
              stack: [
                {
                  canvas: [
                    {
                      type: 'line',
                      x1: 0,
                      y1: 0,
                      x2: 200,
                      y2: 0,
                      lineWidth: 0.8,
                      lineColor: '#64748b',
                    },
                  ],
                  margin: [0, 24, 0, 6],
                },
                {
                  text: 'Podpis klienta (potwierdzenie stanu pojazdu)',
                  fontSize: 8,
                  color: '#64748b',
                },
              ],
            },
            { width: 40, text: '' },
            {
              width: '*',
              stack: [
                {
                  canvas: [
                    {
                      type: 'line',
                      x1: 0,
                      y1: 0,
                      x2: 200,
                      y2: 0,
                      lineWidth: 0.8,
                      lineColor: '#64748b',
                    },
                  ],
                  margin: [0, 24, 0, 6],
                },
                {
                  text: 'Podpis pracownika serwisu',
                  fontSize: 8,
                  color: '#64748b',
                },
              ],
            },
          ],
        },
      ],
      footer: (currentPage: number, pageCount: number) => ({
        columns: [
          {
            text: `Protokół ID: ${intake.id}  •  Dokument nieedytowalny  •  Wygenerowano: ${formatPlDate(new Date())}`,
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
          fontSize: 19,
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
      },
      defaultStyle: {
        font: 'Roboto',
        fontSize: 9.5,
        color: '#1e293b',
        lineHeight: 1.25,
      },
    };

    const pdf = pdfMake.createPdf(docDefinition);
    const buffer = await pdf.getBuffer();
    return { buffer: Buffer.from(buffer), shortId };
  }

  async generatePdf(id: string, res: Response) {
    try {
      const { buffer, shortId } = await this.buildPdfBuffer(id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="protokol_przyjecia_${shortId}.pdf"`,
      );
      res.setHeader('Content-Length', buffer.length);
      return res.send(buffer);
    } catch (error) {
      if (error instanceof NotFoundException) {
        if (!res.headersSent) {
          return res
            .status(404)
            .json({ message: error.message, statusCode: 404 });
        }
        return;
      }
      this.logger.error('Błąd generowania protokołu PDF:', error);
      if (!res.headersSent) {
        return res.status(500).json({
          message: 'Nie udało się wygenerować protokołu PDF',
          statusCode: 500,
        });
      }
    }
  }
}
