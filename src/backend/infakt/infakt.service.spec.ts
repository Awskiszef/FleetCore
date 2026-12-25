import { HttpException } from '@nestjs/common';
import { InfaktService } from './infakt.service';
import { SettingsService } from '../settings/settings.service';

describe('InfaktService (stawki VAT, zwolnienie zw i ryczałt)', () => {
  let service: InfaktService;
  let settingsMock: {
    getSecret: jest.Mock;
    getPublicSettings: jest.Mock;
  };
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    settingsMock = {
      getSecret: jest.fn().mockResolvedValue('test-infakt-api-key'),
      getPublicSettings: jest.fn().mockResolvedValue({}),
    };
    service = new InfaktService(settingsMock as unknown as SettingsService);
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('przesyła osobne dane adresowe i używa pełnego nazwiska osoby prywatnej', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ id: 42 }));
    await service.findOrCreateClient({
      fullName: 'Anna Maria Kowalska-Nowak',
      firstName: 'Anna Maria',
      lastName: 'Kowalska-Nowak',
      street: 'Kwiatowa',
      buildingNumber: '10A',
      apartmentNumber: '5',
      postalCode: '01-234',
      city: 'Warszawa',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/clients.json'),
      expect.objectContaining({
        body: JSON.stringify({
          client: {
            business_activity_kind: 'private_person',
            first_name: 'Anna Maria',
            last_name: 'Kowalska-Nowak',
            street: 'Kwiatowa 10A/5',
            city: 'Warszawa',
            postal_code: '01-234',
            phone_number: '',
            email: '',
            country: 'PL',
          },
        }),
      }),
    );
  });

  it('wykrywa ryczałt 8.5% z historii konta i automatycznie przełącza z 23% na zw (art. 113) przy błędzie services.tax', async () => {
    // 1. GET /invoices.json?limit=10 -> poprzednie faktury zagraniczne z flat_rate_tax_symbol: "8.5"
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        entities: [
          {
            client_country: 'US',
            vat_exemption_reason: null,
            services: [{ tax_symbol: 'np', flat_rate_tax_symbol: '8.5' }],
          },
        ],
      }),
    });

    // 2. Pierwsza próba POST /invoices.json ze stawką "23" -> błąd services.tax (konto nievatowca)
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        error: 'Wadliwy zasób. Popraw błędy i spróbuj ponownie.',
        errors: {
          'services.tax': ['Proszę wybrać poprawną stawkę podatkową.'],
        },
      }),
    });

    // 3. Automatyczna druga próba POST /invoices.json ze stawką "zw" + vat_exemption_reason: 1 + flat_rate_tax_symbol: "8.5" -> sukces!
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        id: 102999001,
        uuid: 'uuid-faktura-zw-1',
      }),
    });

    const result = await service.createInvoice(
      {
        finalCost: 246,
        customer: { nip: '6762646672', companyName: 'DOZE SP. Z O.O.' },
        vehicle: {
          make: 'Rolls-Royce',
          model: 'Cullinan',
          licensePlate: 'KR 12345',
        },
      },
      47051145,
    );

    expect(result).toEqual({ id: 102999001, uuid: 'uuid-faktura-zw-1' });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    const secondPostBody = JSON.parse(fetchSpy.mock.calls[2][1].body);
    expect(secondPostBody.invoice.vat_exemption_reason).toBe(1);
    expect(secondPostBody.invoice.services[0]).toMatchObject({
      tax_symbol: 'zw',
      flat_rate_tax_symbol: '8.5',
      unit_net_price: 24600,
    });
  });

  it('wystawia od razu fakturę ze skonfigurowaną stawką z ustawień (zw + ryczałt 8.5%) bez dodatkowych zapytań', async () => {
    settingsMock.getPublicSettings.mockResolvedValue({
      infaktVatRate: 'zw',
      infaktVatExemptionReason: '1',
      infaktFlatRate: '8.5',
    });

    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: 555, uuid: 'uuid-555' }),
    });

    const res = await service.createInvoice(
      {
        estimatedCost: 500,
        customer: { fullName: 'Jan Kowalski' },
        vehicle: { make: 'BMW', model: 'X5', licensePlate: 'WI 99999' },
      },
      123,
    );

    expect(res.id).toBe(555);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(body.invoice.vat_exemption_reason).toBe(1);
    expect(body.invoice.services[0]).toMatchObject({
      tax_symbol: 'zw',
      flat_rate_tax_symbol: '8.5',
      unit_net_price: 50000,
    });
  });

  it('rzuca czytelny błąd gdy zlecenie ma zerowy koszt', async () => {
    await expect(
      service.createInvoice({ finalCost: 0, estimatedCost: 0 }, 123),
    ).rejects.toThrow(HttpException);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('checkInvoiceExists zwraca exists przy HTTP 200', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: true, status: 200 });
    await expect(service.checkInvoiceExists('inv-1')).resolves.toBe('exists');
  });

  it('checkInvoiceExists zwraca not_found tylko przy HTTP 404', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(service.checkInvoiceExists('inv-1')).resolves.toBe(
      'not_found',
    );
  });

  it('checkInvoiceExists zwraca error przy 5xx i błędach sieci', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(service.checkInvoiceExists('inv-1')).resolves.toBe('error');

    fetchSpy.mockRejectedValueOnce(new Error('network'));
    await expect(service.checkInvoiceExists('inv-1')).resolves.toBe('error');
  });
});
