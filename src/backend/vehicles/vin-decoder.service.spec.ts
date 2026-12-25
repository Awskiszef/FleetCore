import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VinDecoderService } from './vin-decoder.service';
import { VincarioService } from './vincario.service';
import { CepikService } from './cepik.service';

describe('VinDecoderService (Vincario → NHTSA → CEPiK)', () => {
  let service: VinDecoderService;
  let vincarioService: { decodeVin: jest.Mock };
  let cepikService: { enrichVehicleSpecs: jest.Mock };

  beforeEach(() => {
    vincarioService = { decodeVin: jest.fn() };
    cepikService = { enrichVehicleSpecs: jest.fn() };

    service = new VinDecoderService(
      vincarioService as unknown as VincarioService,
      cepikService as unknown as CepikService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('zwraca dane z Vincario bez odpytywania fallbacków gdy Vincario zadziała', async () => {
    vincarioService.decodeVin.mockResolvedValue({
      make: 'BMW',
      model: '320i',
      productionYear: 2019,
      engine: '1998 ccm',
      horsepower: 184,
      fuelType: 'Petrol',
    });

    const result = await service.decodeVin('WBA3A5G59DNP26082');

    expect(result.source).toBe('vincario');
    expect(result.make).toBe('BMW');
    expect(cepikService.enrichVehicleSpecs).not.toHaveBeenCalled();
  });

  it('przełącza na NHTSA vPIC i wzbogaca brakujące pola z CEPiK gdy Vincario zawiedzie', async () => {
    vincarioService.decodeVin.mockRejectedValue(
      new BadRequestException('BRAK_KLUCZA_API'),
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        Results: [
          {
            Make: 'AUDI',
            Model: 'A4',
            ModelYear: '2020',
            EngineHP: '',
            DisplacementL: '',
            FuelTypePrimary: '',
            BodyClass: '',
          },
        ],
      }),
    }) as any;

    cepikService.enrichVehicleSpecs.mockResolvedValue({
      engine: '1968 ccm',
      horsepower: 150,
      fuelType: 'Diesel',
      bodyType: 'KOMBI',
    });

    const result = await service.decodeVin('WAUZZZF40LA000001');

    expect(result).toEqual(
      expect.objectContaining({
        source: 'nhtsa+cepik',
        make: 'AUDI',
        model: 'A4',
        productionYear: 2020,
        engine: '1968 ccm',
        horsepower: 150,
        fuelType: 'Diesel',
        bodyType: 'KOMBI',
      }),
    );
    expect(cepikService.enrichVehicleSpecs).toHaveBeenCalledWith({
      make: 'AUDI',
      model: 'A4',
      productionYear: 2020,
    });
  });

  it('zwraca samo NHTSA gdy NHTSA ma już komplet podstawowych pól', async () => {
    vincarioService.decodeVin.mockRejectedValue(new Error('API down'));

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        Results: [
          {
            Make: 'TOYOTA',
            Model: 'Corolla',
            ModelYear: '2021',
            DisplacementL: '1.8',
            EngineHP: '122',
            FuelTypePrimary: 'Hybrid',
            BodyClass: 'Sedan',
          },
        ],
      }),
    }) as any;

    const result = await service.decodeVin('JTDKB20E900000001');

    expect(result.source).toBe('nhtsa');
    expect(result.engine).toBe('1.8L');
    expect(result.horsepower).toBe(122);
    expect(cepikService.enrichVehicleSpecs).not.toHaveBeenCalled();
  });

  it('rzuca NotFoundException gdy zarówno Vincario jak i NHTSA nie znajdą pojazdu', async () => {
    vincarioService.decodeVin.mockRejectedValue(
      new BadRequestException('BRAK_KLUCZA_API'),
    );
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ Results: [{ Make: '' }] }),
    }) as any;

    await expect(service.decodeVin('WBA3A5G59DNP26082')).rejects.toThrow(
      NotFoundException,
    );
  });
});
