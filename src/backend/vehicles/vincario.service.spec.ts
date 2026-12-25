import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { VincarioService } from './vincario.service';
import { SettingsService } from '../settings/settings.service';

describe('VincarioService (API 3.2)', () => {
  let service: VincarioService;
  let settingsService: { getSecret: jest.Mock };

  beforeEach(async () => {
    settingsService = {
      getSecret: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VincarioService,
        { provide: SettingsService, useValue: settingsService },
      ],
    }).compile();

    service = module.get<VincarioService>(VincarioService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rzuca BadRequestException BRAK_KLUCZA_API gdy brak klucza API', async () => {
    settingsService.getSecret.mockResolvedValue(null);

    await expect(service.decodeVin('WBA3A5G59DNP26082')).rejects.toThrow(
      new BadRequestException('BRAK_KLUCZA_API'),
    );
  });

  it('rzuca BadRequestException dla nieprawidłowego numeru VIN', async () => {
    await expect(service.decodeVin('SHORT')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('używa autoryzacji Bearer Token w API 3.2 gdy podano tylko API Key', async () => {
    settingsService.getSecret.mockImplementation(async (key: string) => {
      if (key === 'vincarioApiKey') return 'test-bearer-key';
      return null;
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        decode: [
          { label: 'Make', value: 'BMW' },
          { label: 'Model', value: '320i' },
          { label: 'Model Year', value: '2018' },
          { label: 'Engine Displacement (ccm)', value: '1998' },
          { label: 'Engine Code', value: 'B48B20A' },
          { label: 'Engine Power (kW)', value: '135' },
          { label: 'Fuel Type - Primary', value: 'Petrol' },
          { label: 'Transmission', value: 'Automatic' },
          { label: 'Drive', value: 'Rear-wheel drive' },
          { label: 'Body', value: 'Sedan' },
        ],
      }),
    });
    global.fetch = fetchMock as any;

    const result = await service.decodeVin('wba3a5g59dnp26082');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.vincario.com/3.2/decode/WBA3A5G59DNP26082.json',
      expect.objectContaining({
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer test-bearer-key',
        },
      }),
    );
    expect(result).toEqual({
      make: 'BMW',
      model: '320i',
      generation: undefined,
      productionYear: 2018,
      engine: '1998 ccm',
      engineCode: 'B48B20A',
      fuelType: 'Petrol',
      horsepower: 184,
      transmission: 'Automatic',
      driveType: 'Rear-wheel drive',
      bodyType: 'Sedan',
      color: undefined,
    });
  });

  it('używa podpisu SHA-1 control sum gdy podano API Key oraz API Secret', async () => {
    const apiKey = 'pub-key';
    const apiSecret = 'sec-key';
    const vin = 'WBA3A5G59DNP26082';
    const expectedControlSum = crypto
      .createHash('sha1')
      .update(`${vin}|decode|${apiKey}|${apiSecret}`)
      .digest('hex')
      .substring(0, 10);

    settingsService.getSecret.mockImplementation(async (key: string) => {
      if (key === 'vincarioApiKey') return apiKey;
      if (key === 'vincarioApiSecret') return apiSecret;
      return null;
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        decode: [
          { label: 'Make', value: 'Ford' },
          { label: 'Model', value: 'Galaxy' },
          { label: 'Engine Power (HP)', value: '150' },
        ],
      }),
    });
    global.fetch = fetchMock as any;

    const result = await service.decodeVin(vin);

    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.vincario.com/3.2/${apiKey}/${expectedControlSum}/decode/${vin}.json`,
      expect.objectContaining({
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      }),
    );
    expect(result.make).toBe('Ford');
    expect(result.horsepower).toBe(150);
  });

  it('rzuca NotFoundException gdy Vincario nie zwróci danych', async () => {
    settingsService.getSecret.mockImplementation(async (key: string) =>
      key === 'vincarioApiKey' ? 'test-key' : null,
    );
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ decode: [] }),
    }) as any;

    await expect(service.decodeVin('WBA3A5G59DNP26082')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('obsługuje błąd zwrócony w JSON z Vincario', async () => {
    settingsService.getSecret.mockImplementation(async (key: string) =>
      key === 'vincarioApiKey' ? 'test-key' : null,
    );
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        error: true,
        message: 'Invalid Control sum',
      }),
    }) as any;

    await expect(service.decodeVin('WBA3A5G59DNP26082')).rejects.toThrow(
      new BadRequestException('Invalid Control sum'),
    );
  });
});
