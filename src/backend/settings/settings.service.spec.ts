import { Test, TestingModule } from '@nestjs/testing';
import { SettingsService } from './settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

describe('SettingsService', () => {
  let service: SettingsService;
  let prismaMock: { setting: { findMany: jest.Mock } };

  beforeEach(async () => {
    prismaMock = {
      setting: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    service = module.get<SettingsService>(SettingsService);
  });

  afterEach(() => {
    delete process.env.INFAKT_API_KEY;
    delete process.env.VIN_API_KEY;
    delete process.env.GUS_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_PHONE_NUMBER;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('zwraca connected=false gdy brak kluczy w bazie i .env', async () => {
    const status = await service.getIntegrationStatus();

    expect(status).toEqual({
      infakt: { connected: false, source: 'none' },
      vincario: { connected: false, source: 'none' },
      gus: { connected: false, source: 'none' },
      twilio: { connected: false, source: 'none' },
      resend: { connected: false, source: 'none' },
    });
  });

  it('wykrywa klucze ustawione w .env i wymaga wszystkich 3 pól dla Twilio', async () => {
    process.env.INFAKT_API_KEY = 'real-infakt-key';
    process.env.VIN_API_KEY = 'real-vincario-key';
    process.env.TWILIO_ACCOUNT_SID = 'AC123';
    process.env.TWILIO_AUTH_TOKEN = 'token';
    // brak TWILIO_PHONE_NUMBER -> twilio powinno być niepodłączone

    const status = await service.getIntegrationStatus();

    expect(status.infakt).toEqual({ connected: true, source: 'env' });
    expect(status.vincario).toEqual({ connected: true, source: 'env' });
    expect(status.twilio).toEqual({ connected: false, source: 'none' });
    expect(status.resend).toEqual({ connected: false, source: 'none' });
  });
});
