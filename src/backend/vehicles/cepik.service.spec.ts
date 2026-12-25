import { BadRequestException } from '@nestjs/common';
import { CepikService } from './cepik.service';

describe('CepikService (api.cepik.gov.pl)', () => {
  let service: CepikService;

  beforeEach(() => {
    service = new CepikService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('buduje poprawne zapytanie /pojazdy i mapuje atrybuty techniczne', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        data: [
          {
            id: '12345',
            attributes: {
              marka: 'AUDI',
              model: 'A4',
              'rok-produkcji': '2020',
              'pojemnosc-skokowa-silnika': 1968,
              'moc-netto-silnika': 110,
              'rodzaj-paliwa': 'OLEJ NAPĘDOWY',
              'podrodzaj-pojazdu': 'KOMBI',
            },
          },
        ],
      }),
    });
    global.fetch = fetchMock as any;

    const results = await service.searchVehicles({
      make: 'Audi',
      model: 'A4',
      productionYear: 2020,
      voivodeship: '14',
      dateFrom: '20240101',
      dateTo: '20241231',
      limit: 5,
    });

    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('https://api.cepik.gov.pl/pojazdy?');
    expect(calledUrl).toContain('wojewodztwo=14');
    expect(calledUrl).toContain('data-od=20240101');
    expect(calledUrl).toContain('data-do=20241231');
    expect(calledUrl).toContain('pokaz-wszystkie-pola=true');
    expect(calledUrl).toContain('filter%5Bmarka%5D=AUDI');
    expect(calledUrl).toContain('filter%5Bmodel%5D=A4');
    expect(calledUrl).toContain('filter%5Brok-produkcji%5D=2020');

    expect(results).toEqual([
      {
        id: '12345',
        make: 'AUDI',
        model: 'A4',
        productionYear: 2020,
        engine: '1968 ccm',
        horsepower: 150,
        fuelType: 'Diesel',
        bodyType: 'KOMBI',
      },
    ]);
  });

  it('odrzuca nieprawidłowy kod województwa lub format daty', async () => {
    await expect(
      service.searchVehicles({ voivodeship: 'ABC' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.searchVehicles({ dateFrom: '2024-01-01' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('waliduje nazwę słownika przed zapytaniem', async () => {
    await expect(service.getDictionary('../etc/passwd')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('enrichVehicleSpecs zwraca null zamiast rzucać wyjątkiem przy błędzie sieci', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('timeout')) as any;
    const res = await service.enrichVehicleSpecs({
      make: 'TOYOTA',
      model: 'COROLLA',
    });
    expect(res).toBeNull();
  });
});
