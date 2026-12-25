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

import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { EstimatesService } from './estimates.service';
import { CreateEstimateDto } from './dto/create-estimate.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { EstimateItemType, EstimateStatus } from '@prisma/client';

describe('EstimatesService (PDF i polskie znaki)', () => {
  let service: EstimatesService;
  let prismaMock: {
    estimate: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    repairOrder: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    repairOrderHistory: { create: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let settingsMock: { getPublicSettings: jest.Mock };

  beforeEach(() => {
    mockGetBuffer.mockResolvedValue(
      Buffer.from('%PDF-1.4 mock-roboto-content'),
    );
    prismaMock = {
      estimate: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      repairOrder: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      repairOrderHistory: { create: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(),
    };
    settingsMock = {
      getPublicSettings: jest.fn().mockResolvedValue({
        companyName: 'Warsztat Żółć & Syn Sp. z o.o.',
        companyStreet: 'ul. Świętokrzyska 15/3',
        companyPostalCode: '00-001',
        companyCity: 'Łódź',
        companyNip: '5261040567',
      }),
    };

    service = new EstimatesService(
      prismaMock as unknown as PrismaService,
      settingsMock as unknown as SettingsService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('konfiguruje prawdziwe pliki czcionki Roboto TTF i przekazuje polskie treści do PDF', async () => {
    prismaMock.estimate.findUnique.mockResolvedValue({
      id: '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
      status: EstimateStatus.DRAFT,
      createdAt: new Date('2026-12-25T12:00:00Z'),
      validUntil: new Date('2027-01-08T12:00:00Z'),
      notes: 'Zażółć gęślą jaźń — ąćęłńóśźż ĄĆĘŁŃÓŚŹŻ',
      totalNet: 300,
      totalGross: 354,
      items: [
        {
          id: 'item-1',
          type: EstimateItemType.PART,
          name: 'Część zawieszenia (wahacz prawy — przód)',
          quantity: 1,
          unitPrice: 200,
          taxRate: 23,
          totalNet: 200,
          totalGross: 246,
        },
        {
          id: 'item-2',
          type: EstimateItemType.LABOR,
          name: 'Robocizna — wymiana i geometria kół',
          quantity: 1,
          unitPrice: 100,
          taxRate: 8,
          totalNet: 100,
          totalGross: 108,
        },
      ],
      repairOrder: {
        customer: {
          fullName: 'Kamil Łabudda',
          companyName: 'Śląsk Transport',
          nip: '5261040567',
          address: 'ul. Źródlana 12, 00-001 Warszawa',
          phone: '+48 600 700 800',
          email: 'kamil@example.com',
        },
        vehicle: {
          make: 'Rolls-Royce',
          model: 'Cullinan',
          generation: 'I',
          licensePlate: 'WI 12345',
          vin: 'SCA681S09KU123456',
          productionYear: 2022,
          engine: '6.75 V12',
          mileage: 18500,
        },
      },
    });

    const { buffer, shortId } = await service.buildPdfBuffer(
      '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
    );

    expect(shortId).toBe('48EEB3D9');
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    expect(mockSetFonts).toHaveBeenCalledTimes(1);
    const fontsArg = mockSetFonts.mock.calls[0][0];
    expect(fontsArg.Roboto.normal).toContain('Roboto-Regular.ttf');
    expect(fontsArg.Roboto.bold).toContain('Roboto-Medium.ttf');
    expect(fontsArg.Roboto.italics).toContain('Roboto-Italic.ttf');
    expect(fontsArg.Roboto.bolditalics).toContain('Roboto-MediumItalic.ttf');

    expect(mockCreatePdf).toHaveBeenCalledTimes(1);
    const docDef = mockCreatePdf.mock.calls[0][0];
    const serialized = JSON.stringify(docDef);
    expect(serialized).toContain('Ilość');
    expect(serialized).toContain('Wartość brutto');
    expect(serialized).toContain('Część');
    expect(serialized).toContain('Robocizna');
    expect(serialized).toContain('246,00');
    expect(serialized).toContain('Szkic');
    expect(serialized).toContain('Zażółć gęślą jaźń');
    expect(serialized).toContain('Podsumowanie według stawek VAT');
    expect(serialized).toContain('data:image/png;base64,');
    expect(serialized).toContain('"width":150');
  });

  it('zaokrągla kwoty do 2 miejsc po przecinku przy tworzeniu kosztorysu', async () => {
    prismaMock.repairOrder.findUnique.mockResolvedValue({
      id: 'ro-1',
      status: 'DIAGNOSING',
    });
    prismaMock.estimate.create.mockImplementation(async ({ data }) => data);

    const created = await service.create(
      {
        repairOrderId: 'ro-1',
        items: [
          {
            type: EstimateItemType.PART,
            name: 'Filtr oleju',
            quantity: 3,
            unitPrice: 33.33,
            taxRate: 23,
          },
        ],
      },
      'user-1',
    );

    expect(created.totalNet).toBe(99.99);
    expect(created.totalGross).toBe(122.99);
  });

  it('waliduje CreateEstimateDto (odrzuca puste nazwy i ułamkową ilość, akceptuje pusty validUntil)', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    await expect(
      pipe.transform(
        {
          repairOrderId: 'ro-1',
          validUntil: '',
          items: [
            {
              type: EstimateItemType.PART,
              name: '   ',
              quantity: 1,
              unitPrice: 100,
            },
          ],
        },
        { type: 'body', metatype: CreateEstimateDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        {
          repairOrderId: 'ro-1',
          items: [
            {
              type: EstimateItemType.PART,
              name: 'Klocki',
              quantity: 1.5,
              unitPrice: 100,
            },
          ],
        },
        { type: 'body', metatype: CreateEstimateDto },
      ),
    ).rejects.toThrow();

    const valid = await pipe.transform(
      {
        repairOrderId: 'ro-1',
        validUntil: '',
        notes: '  Test  ',
        items: [
          {
            type: EstimateItemType.PART,
            name: '  Klocki hamulcowe  ',
            quantity: '2',
            unitPrice: '150.5',
            taxRate: '23',
          },
        ],
      },
      { type: 'body', metatype: CreateEstimateDto },
    );

    expect(valid.validUntil).toBeUndefined();
    expect(valid.notes).toBe('Test');
    expect(valid.items[0].name).toBe('Klocki hamulcowe');
    expect(valid.items[0].quantity).toBe(2);
    expect(valid.items[0].unitPrice).toBe(150.5);
  });

  it('przenosi spójne kwoty brutto z kosztorysu do zlecenia i blokuje zmianę na zamkniętym zleceniu', async () => {
    prismaMock.$transaction.mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn(),
        estimate: prismaMock.estimate,
        repairOrder: prismaMock.repairOrder,
        repairOrderHistory: prismaMock.repairOrderHistory,
        auditLog: prismaMock.auditLog,
      }),
    );

    prismaMock.estimate.findUnique.mockResolvedValueOnce({
      id: 'est-1',
      repairOrderId: 'ro-1',
      status: EstimateStatus.DRAFT,
      totalNet: 150,
      totalGross: 184.5,
      items: [
        {
          id: 'i1',
          type: EstimateItemType.LABOR,
          name: 'Robocizna',
          totalNet: 100,
          totalGross: 123,
        },
        {
          id: 'i2',
          type: EstimateItemType.PART,
          name: 'Część',
          totalNet: 50,
          totalGross: 61.5,
        },
      ],
      repairOrder: { id: 'ro-1', status: 'DIAGNOSING' },
    });
    prismaMock.repairOrder.findUnique.mockResolvedValueOnce({
      id: 'ro-1',
      status: 'DIAGNOSING',
    });
    prismaMock.estimate.update.mockResolvedValueOnce({
      id: 'est-1',
      status: EstimateStatus.ACCEPTED,
    });
    prismaMock.repairOrder.update.mockImplementationOnce(
      async ({ data }: any) => ({
        id: 'ro-1',
        status: 'DIAGNOSING',
        ...data,
      }),
    );

    const applied = await service.convertToOrder('est-1', 'user-1');
    expect(applied.order.finalCost).toBe(184.5);
    expect(applied.order.estimatedCost).toBe(184.5);
    expect(applied.order.laborCost).toBe(123);

    prismaMock.estimate.findUnique.mockResolvedValueOnce({
      id: 'est-2',
      repairOrderId: 'ro-closed',
      status: EstimateStatus.DRAFT,
      totalGross: 999,
      items: [],
      repairOrder: { id: 'ro-closed', status: 'COMPLETED' },
    });

    await expect(service.convertToOrder('est-2', 'user-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('ukrywa NIP, adres, telefon i e-mail klienta w PDF dla mechanika', async () => {
    prismaMock.estimate.findUnique.mockResolvedValue({
      id: '48eeb3d9-3ca5-4de6-92a0-46581cb303fb',
      repairOrderId: 'ro-1',
      status: EstimateStatus.DRAFT,
      createdAt: new Date('2026-12-25T12:00:00Z'),
      validUntil: null,
      notes: null,
      totalNet: 100,
      totalGross: 123,
      items: [
        {
          id: 'item-1',
          type: EstimateItemType.LABOR,
          name: 'Diagnostyka',
          quantity: 1,
          unitPrice: 100,
          taxRate: 23,
          totalNet: 100,
          totalGross: 123,
        },
      ],
      repairOrder: {
        status: 'REPAIRING',
        customer: {
          fullName: 'Kamil Łabudda',
          companyName: null,
          nip: '1111111111',
          address: 'ul. Źródlana 12',
          phone: '+48 600 700 800',
          email: 'kamil@example.com',
        },
        vehicle: {
          make: 'BMW',
          model: 'X5',
          licensePlate: 'WI 12345',
        },
      },
    });
    prismaMock.repairOrder.findUnique.mockResolvedValue({
      id: 'ro-1',
      assignedMechanicId: 'mech-1',
    });

    await service.buildPdfBuffer('48eeb3d9-3ca5-4de6-92a0-46581cb303fb', {
      sub: 'mech-1',
      role: 'MECHANIC',
    });

    const serialized = JSON.stringify(mockCreatePdf.mock.calls[0][0]);
    expect(serialized).toContain('Kamil Łabudda');
    expect(serialized).not.toContain('1111111111');
    expect(serialized).not.toContain('Źródlana');
    expect(serialized).not.toContain('600 700 800');
    expect(serialized).not.toContain('kamil@example.com');
  });

  it('odrzuca convertToOrder gdy kosztorys został już zastosowany', async () => {
    prismaMock.estimate.findUnique.mockResolvedValue({
      id: 'est-accepted',
      repairOrderId: 'ro-1',
      status: EstimateStatus.ACCEPTED,
      items: [],
      totalGross: 100,
      repairOrder: { status: 'REPAIRING', customer: {}, vehicle: {} },
    });

    await expect(
      service.convertToOrder('est-accepted', 'user-1'),
    ).rejects.toThrow('Ten kosztorys został już zastosowany do zlecenia.');
  });
});
