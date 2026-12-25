const mockSetFonts = jest.fn();
const mockGetBuffer = jest.fn();
const mockCreatePdf = jest.fn((_docDef: any) => ({ getBuffer: mockGetBuffer }));

jest.mock('pdfmake', () => ({
  __esModule: true,
  default: {
    setFonts: mockSetFonts,
    createPdf: mockCreatePdf,
  },
}));

import { Readable } from 'stream';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AttachmentEntityType } from '@prisma/client';
import { IntakesService } from './intakes.service';
import { IntakesController } from './intakes.controller';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AttachmentsService } from '../attachments/attachments.service';
import type { FileStorage } from '../attachments/storage.service';

// Minimal valid PNG header (magic bytes: 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BUFFER = Buffer.from('89504E470D0A1A0A0000000D49484452', 'hex');

describe('IntakesService & IntakesController (Nieedytowalny protokół + zdjęcia)', () => {
  let service: IntakesService;
  let controller: IntakesController;
  let prisma: any;
  let settings: any;
  let attachmentsService: any;
  let storage: jest.Mocked<FileStorage>;

  beforeEach(() => {
    mockGetBuffer.mockResolvedValue(Buffer.from('%PDF-1.4 intake-mock'));
    prisma = {
      vehicleIntake: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      repairOrder: {
        findUnique: jest.fn(),
      },
      attachment: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    settings = {
      getPublicSettings: jest.fn().mockResolvedValue({
        companyName: 'FleetCore Serwis',
      }),
    };
    attachmentsService = {
      create: jest.fn(),
    };
    storage = {
      save: jest.fn().mockResolvedValue(undefined),
      open: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
      exists: jest.fn().mockResolvedValue(true),
    };
    service = new IntakesService(
      prisma as PrismaService,
      settings as SettingsService,
      attachmentsService as AttachmentsService,
      storage,
    );
    controller = new IntakesController(service);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('zwraca null gdy brak protokołu dla zlecenia', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue(null);
    const res = await service.findByRepairOrder('ro-1');
    expect(res).toBeNull();
  });

  it('blokuje edycję oraz usuwanie zapisanego protokołu w kontrolerze', () => {
    expect(() => controller.forbidUpdate()).toThrow(ForbiddenException);
    expect(() => controller.forbidDelete()).toThrow(ForbiddenException);
  });

  it('blokuje ponowne utworzenie protokołu dla tego samego zlecenia', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue({
      id: 'intake-existing',
    });

    await expect(
      service.create({ repairOrderId: 'ro-1', mileage: 10000 }, 'user-1', []),
    ).rejects.toThrow(ConflictException);
  });

  it('zapisuje protokół przyjęcia wraz ze zdjęciami PNG/JPG', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue(null);
    prisma.vehicleIntake.create.mockResolvedValue({
      id: 'intake-new',
      repairOrderId: 'ro-1',
      mileage: 120500,
      fuelLevel: 60,
      damages: 'Rysa na drzwiach',
      equipment: 'Dowód rejestracyjny',
      createdByUser: { fullName: 'Anna Kowalska' },
    });
    attachmentsService.create.mockImplementation(async (data: any) => ({
      id: 'att-1',
      ...data,
      createdAt: new Date(),
    }));

    const photoFile = {
      originalname: 'przod.png',
      mimetype: 'image/png',
      size: VALID_PNG_BUFFER.length,
      buffer: VALID_PNG_BUFFER,
    } as Express.Multer.File;

    const result = await service.create(
      {
        repairOrderId: 'ro-1',
        mileage: 120500,
        fuelLevel: 60,
        damages: 'Rysa na drzwiach',
        equipment: 'Dowód rejestracyjny',
      },
      'user-1',
      [photoFile],
    );

    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(attachmentsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: AttachmentEntityType.VEHICLE_INTAKE,
        entityId: 'intake-new',
        originalFileName: 'przod.png',
        mimeType: 'image/png',
      }),
    );
    expect(result.attachments).toHaveLength(1);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'CREATE_INTAKE',
          entityId: 'intake-new',
        }),
      }),
    );
  });

  it('odrzuca plik o nieprawidłowych magic bytes przed zapisem protokołu', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue(null);

    const fakePhoto = {
      originalname: 'fake.png',
      mimetype: 'image/png',
      size: 16,
      buffer: Buffer.from('not-a-real-png-file'),
    } as Express.Multer.File;

    await expect(
      service.create({ repairOrderId: 'ro-1' }, 'user-1', [fakePhoto]),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.vehicleIntake.create).not.toHaveBeenCalled();
  });

  it('generuje protokół przyjęcia PDF z polskimi znakami i osadzonymi zdjęciami', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue({
      id: 'intake-1',
      repairOrderId: '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
      createdAt: new Date('2026-12-25T10:00:00Z'),
      mileage: 45200,
      fuelLevel: 75,
      damages: 'Rysa na prawym błotniku',
      equipment: 'Dowód rejestracyjny, trójkąt',
      createdByUser: { fullName: 'Jan Nowak' },
      repairOrder: {
        reportedIssue: 'Stuki w zawieszeniu',
        customer: { fullName: 'Kamil Łabudda' },
        vehicle: { make: 'BMW', model: 'X5', licensePlate: 'WI 12345' },
      },
    });
    prisma.attachment.findMany.mockResolvedValue([
      {
        id: 'att-photo-1',
        entityType: AttachmentEntityType.VEHICLE_INTAKE,
        entityId: 'intake-1',
        originalFileName: 'blotnik_prawy.png',
        storedFileName: 'vehicle_intake_intake-1_1.png',
        mimeType: 'image/png',
        size: VALID_PNG_BUFFER.length,
        createdAt: new Date(),
      },
    ]);
    storage.exists.mockResolvedValue(true);
    storage.open.mockResolvedValue(Readable.from([VALID_PNG_BUFFER]));

    const { buffer, shortId } = await service.buildPdfBuffer('intake-1');
    expect(shortId).toBe('48EEB3D9');
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(mockSetFonts).toHaveBeenCalled();

    const docDef = mockCreatePdf.mock.calls[0][0];
    const serialized = JSON.stringify(docDef);
    expect(serialized).toContain('Protokół przyjęcia pojazdu');
    expect(serialized).toContain('POZIOM PALIWA (75%)');
    expect(serialized).toContain('Rysa na prawym błotniku');
    expect(serialized).toContain('DOKUMENTACJA ZDJĘCIOWA PRZYJĘCIA (1)');
    expect(serialized).toContain('blotnik_prawy.png');
    expect(serialized).toContain('data:image/png;base64,');
    expect(serialized).toContain('"width":150');
    expect(serialized).toContain('Podpis klienta');
  });

  it('ukrywa NIP, telefon i e-mail klienta w PDF protokołu dla mechanika', async () => {
    prisma.vehicleIntake.findUnique.mockResolvedValue({
      id: 'intake-1',
      repairOrderId: '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
      createdAt: new Date('2026-12-25T10:00:00Z'),
      mileage: 45200,
      fuelLevel: 75,
      damages: 'Rysa',
      equipment: 'Lewarek',
      createdByUser: { fullName: 'Jan Nowak' },
      repairOrder: {
        reportedIssue: 'Stuki',
        customer: {
          fullName: 'Kamil Łabudda',
          nip: '5261040567',
          phone: '+48 600 700 800',
          email: 'kamil@example.com',
        },
        vehicle: { make: 'BMW', model: 'X5', licensePlate: 'WI 12345' },
      },
    });
    prisma.repairOrder.findUnique.mockResolvedValue({
      id: '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
      assignedMechanicId: 'mech-1',
    });
    prisma.attachment.findMany.mockResolvedValue([]);

    await service.buildPdfBuffer('intake-1', {
      sub: 'mech-1',
      role: 'MECHANIC',
    });

    const serialized = JSON.stringify(mockCreatePdf.mock.calls[0][0]);
    expect(serialized).toContain('Kamil Łabudda');
    expect(serialized).not.toContain('5261040567');
    expect(serialized).not.toContain('600 700 800');
    expect(serialized).not.toContain('kamil@example.com');
  });
});
