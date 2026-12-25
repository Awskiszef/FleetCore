import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GusLookupService } from './gus.service';
import { SettingsService } from '../settings/settings.service';

describe('GusLookupService', () => {
  const originalFetch = global.fetch;
  let service: GusLookupService;
  let settingsService: { getSecret: jest.Mock };

  beforeEach(() => {
    settingsService = { getSecret: jest.fn().mockResolvedValue(null) };
    service = new GusLookupService(
      settingsService as unknown as SettingsService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = originalFetch;
  });

  it('odrzuca nieprawidłowy NIP (zła długość lub suma kontrolna)', async () => {
    await expect(service.lookupByNip('12345')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.lookupByNip('1234567890')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('pobiera dane z GUS BIR1 SOAP 1.2 gdy ustawiony jest GUS_API_KEY', async () => {
    settingsService.getSecret.mockResolvedValue('real-gus-key');

    const fetchMock = jest
      .fn()
      // 1. Zaloguj
      .mockResolvedValueOnce({
        ok: true,
        text: jest
          .fn()
          .mockResolvedValue('<ZalogujResult>sid-12345</ZalogujResult>'),
      })
      // 2. DaneSzukajPodmioty
      .mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue(
          `<DaneSzukajPodmiotyResult>&lt;root&gt;&lt;dane&gt;
            &lt;Regon&gt;012100784&lt;/Regon&gt;
            &lt;Nazwa&gt;ORANGE POLSKA SPÓŁKA AKCYJNA&lt;/Nazwa&gt;
            &lt;Ulica&gt;al. Aleje Jerozolimskie&lt;/Ulica&gt;
            &lt;NrNieruchomosci&gt;160&lt;/NrNieruchomosci&gt;
            &lt;NrLokalu&gt;&lt;/NrLokalu&gt;
            &lt;KodPocztowy&gt;02-326&lt;/KodPocztowy&gt;
            &lt;Miejscowosc&gt;Warszawa&lt;/Miejscowosc&gt;
          &lt;/dane&gt;&lt;/root&gt;</DaneSzukajPodmiotyResult>`,
        ),
      })
      // 3. Wyloguj
      .mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue(''),
      });

    global.fetch = fetchMock;

    const result = await service.lookupByNip('PL 526-104-05-67');

    expect(result).toEqual({
      name: 'ORANGE POLSKA SPÓŁKA AKCYJNA',
      address: 'al. Aleje Jerozolimskie 160, 02-326 Warszawa',
      street: 'al. Aleje Jerozolimskie',
      buildingNumber: '160',
      apartmentNumber: null,
      postalCode: '02-326',
      city: 'Warszawa',
      regon: '012100784',
      source: 'gus',
    });
  });

  it('pomija publiczny klucz testowy GUS i pobiera prawdziwe dane z MF', async () => {
    settingsService.getSecret.mockResolvedValue('abcde12345abcde12345');

    const fetchMock = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({
        result: {
          subject: {
            name: 'JAN KOWALSKI USŁUGI',
            workingAddress: 'PRAWDZIWA 7, 00-950 WARSZAWA',
          },
        },
      }),
    });
    global.fetch = fetchMock;

    const result = await service.lookupByNip('5261040567');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('wykazpodatnikowvat.mf.gov.pl/api/search/nip/'),
      expect.any(Object),
    );
    expect(result.name).toBe('JAN KOWALSKI USŁUGI');
    expect(result.address).not.toContain('Test-');
    expect(result).toMatchObject({
      isJdg: true,
      firstName: 'Jan',
      lastName: 'Kowalski',
      street: 'PRAWDZIWA',
      buildingNumber: '7',
      city: 'WARSZAWA',
    });
    expect(result.source).toBe('mf');
  });

  it('odrzuca zanonimizowane dane testowe z GUS (XXXX / ul. Test-...) i przełącza na MF', async () => {
    settingsService.getSecret.mockResolvedValue('some-other-key');

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: jest
          .fn()
          .mockResolvedValue('<ZalogujResult>sid-1</ZalogujResult>'),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue(
          `<DaneSzukajPodmiotyResult>&lt;root&gt;&lt;dane&gt;
            &lt;Nazwa&gt;JAN XXXXXXXX&lt;/Nazwa&gt;
            &lt;Ulica&gt;ul. Test-Wilcza&lt;/Ulica&gt;
            &lt;Miejscowosc&gt;Warszawa&lt;/Miejscowosc&gt;
          &lt;/dane&gt;&lt;/root&gt;</DaneSzukajPodmiotyResult>`,
        ),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue(''),
      })
      .mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          result: {
            subject: {
              name: 'JAN KOWALSKI USŁUGI',
              workingAddress: 'PRAWDZIWA 7, 00-950 WARSZAWA',
            },
          },
        }),
      });
    global.fetch = fetchMock;

    const result = await service.lookupByNip('5261040567');

    expect(result.name).toBe('JAN KOWALSKI USŁUGI');
    expect(result.source).toBe('mf');
  });

  it('korzysta z MF Biała Lista + KRS gdy brak klucza GUS', async () => {
    const fetchMock = jest
      .fn()
      // MF White List
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          result: {
            subject: {
              name: 'TEST SP. Z O.O.',
              workingAddress: 'ul. Stara 1, 00-001 Warszawa',
              krs: '0000123456',
              regon: '123456789',
            },
          },
        }),
      })
      // KRS P
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          odpis: {
            dane: {
              dzial1: {
                siedzibaIAdres: {
                  adres: {
                    ulica: 'Marszałkowska',
                    nrDomu: '10',
                    nrLokalu: '2',
                    kodPocztowy: '00-001',
                    miejscowosc: 'Warszawa',
                  },
                },
              },
            },
          },
        }),
      });

    global.fetch = fetchMock;

    const result = await service.lookupByNip('5261040567');

    expect(result).toEqual({
      name: 'TEST SP. Z O.O.',
      address: 'ul. Marszałkowska 10/2, 00-001 Warszawa',
      street: 'ul. Marszałkowska',
      buildingNumber: '10',
      apartmentNumber: '2',
      postalCode: '00-001',
      city: 'Warszawa',
      regon: '123456789',
      krs: '0000123456',
      source: 'mf',
    });
  });

  it('przełącza na EU VIES gdy MF Biała Lista zwróci błąd lub brak wyniku', async () => {
    const fetchMock = jest
      .fn()
      // MF fails
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: jest.fn().mockResolvedValue('Bad date'),
      })
      // VIES succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          isValid: true,
          name: 'FIRMA TEST SP. Z O.O.',
          address: 'UL. POLNA 5\n00-001 WARSZAWA',
        }),
      });

    global.fetch = fetchMock;

    const result = await service.lookupByNip('5261040567');

    expect(result).toEqual({
      name: 'FIRMA TEST SP. Z O.O.',
      address: 'UL. POLNA 5, 00-001 WARSZAWA',
      street: 'UL. POLNA',
      buildingNumber: '5',
      apartmentNumber: null,
      postalCode: '00-001',
      city: 'WARSZAWA',
      source: 'vies',
    });
  });

  it('pobiera dane właściciela z raportu GUS przed wylogowaniem', async () => {
    settingsService.getSecret.mockResolvedValue('test-local');
    const requests = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<ZalogujResult>sid</ZalogujResult>'))
      .mockResolvedValueOnce(
        new Response(
          '<DaneSzukajPodmiotyResult>&lt;dane&gt;&lt;Nazwa&gt;SERWIS JAN KOWALSKI&lt;/Nazwa&gt;' +
            '&lt;Typ&gt;F&lt;/Typ&gt;&lt;SilosID&gt;1&lt;/SilosID&gt;&lt;Regon&gt;123456789&lt;/Regon&gt;' +
            '&lt;NrNieruchomosci&gt;10A&lt;/NrNieruchomosci&gt;&lt;NrLokalu&gt;2&lt;/NrLokalu&gt;' +
            '&lt;Miejscowosc&gt;Łódź&lt;/Miejscowosc&gt;&lt;/dane&gt;</DaneSzukajPodmiotyResult>',
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          '<DanePobierzPelnyRaportResult>&lt;fiz_imie1&gt;ŁUCJA&lt;/fiz_imie1&gt;&lt;fiz_nazwisko&gt;ŻAK-GÓRSKA&lt;/fiz_nazwisko&gt;</DanePobierzPelnyRaportResult>',
        ),
      )
      .mockResolvedValueOnce(new Response(''));
    const result = await service.lookupByNip('5261040567');
    expect(requests.mock.calls[2][1]?.body).toContain(
      'BIR11OsFizycznaDaneOgolne',
    );
    expect(requests.mock.calls[3][1]?.body).toContain('Wyloguj');
    expect(result).toMatchObject({
      name: 'SERWIS JAN KOWALSKI',
      isJdg: true,
      firstName: 'Łucja',
      lastName: 'Żak-Górska',
      street: null,
      city: 'Łódź',
      buildingNumber: '10A',
      apartmentNumber: '2',
    });
  });

  it('zachowuje dane firmy, gdy dodatkowy raport GUS jest niedostępny', async () => {
    settingsService.getSecret.mockResolvedValue('test-local');
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<ZalogujResult>sid</ZalogujResult>'))
      .mockResolvedValueOnce(
        new Response(
          '<DaneSzukajPodmiotyResult><dane><Typ>F</Typ><Regon>123456789</Regon><Nazwa>Auto Serwis Anna Król</Nazwa></dane></DaneSzukajPodmiotyResult>',
        ),
      )
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(new Response(''));
    expect(await service.lookupByNip('5261040567')).toMatchObject({
      source: 'gus',
      isJdg: true,
      firstName: 'Anna',
      lastName: 'Król',
    });
  });

  it('nie pobiera nazwisk reprezentantów spółki jako właściciela JDG', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      Response.json({
        result: {
          subject: {
            name: 'JAN KOWALSKI SP. Z O.O.',
            workingAddress: 'Polna 1, 00-001 Warszawa',
            representatives: [{ firstName: 'Jan', lastName: 'Kowalski' }],
          },
        },
      }),
    );
    const result = await service.lookupByNip('5261040567');
    expect(result.firstName).toBeUndefined();
    expect(result.lastName).toBeUndefined();
  });

  it('uzupełnia brakujące pola adresowe z VIES dla JDG z wykazu MF', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          result: { subject: { name: 'SERVIS ŁUKASZ GÓRSKI' } },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          valid: true,
          name: 'ŁUKASZ GÓRSKI',
          address: 'Wiosenna 4B/3\n01-234 Warszawa',
        }),
      );
    expect(await service.lookupByNip('5261040567')).toMatchObject({
      firstName: 'Łukasz',
      lastName: 'Górski',
      street: 'Wiosenna',
      buildingNumber: '4B',
      apartmentNumber: '3',
      postalCode: '01-234',
      city: 'Warszawa',
    });
  });

  it('rzuca NotFoundException gdy żadne źródło nie znajdzie NIP', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ result: { subject: null } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ isValid: false }),
      });

    await expect(service.lookupByNip('5261040567')).rejects.toThrow(
      NotFoundException,
    );
  });
});
