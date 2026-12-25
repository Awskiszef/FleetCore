import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { readAddress, streetLine } from '../common/address';
import type { Customer } from '@prisma/client';
import { SettingsService } from '../settings/settings.service';

export interface InfaktInvoiceVerificationResult {
  status: 'exists' | 'not_found' | 'unavailable';
  httpStatus?: number;
  message?: string;
}

interface DetectedTaxProfile {
  domesticTaxSymbol: string | null;
  vatExemptionReason: number | null;
  flatRateSymbol: string | null;
}

interface InvoiceAttemptOptions {
  taxSymbol: string;
  vatExemptionReason?: number;
  flatRateSymbol?: string | null;
}

const VAT_DIVISORS: Record<string, number> = {
  '23': 1.23,
  '8': 1.08,
  '7': 1.07,
  '5': 1.05,
  '0': 1,
  zw: 1,
  np: 1,
};

interface InfaktServiceItem {
  tax_symbol?: string | number | null;
  flat_rate_tax_symbol?: string | number | null;
}

export interface InfaktInvoiceEntity {
  id: number;
  uuid?: string;
  client_country?: string | null;
  vat_exemption_reason?: number | string | null;
  services?: InfaktServiceItem[];
}

interface InfaktListResponse {
  entities?: InfaktInvoiceEntity[];
}

export interface InfaktInvoiceOrderInput {
  finalCost?: unknown;
  estimatedCost?: unknown;
  laborCost?: unknown;
  invoiceStatus?: string;
  parts?: Array<{ priceAtUsage?: unknown; quantity?: unknown }>;
  vehicle?: {
    make?: string | null;
    model?: string | null;
    licensePlate?: string | null;
  } | null;
  customer?: {
    nip?: string | null;
    companyName?: string | null;
    fullName?: string | null;
  } | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const INFAKT_TIMEOUT_MS = 10000;

@Injectable()
export class InfaktService {
  private readonly logger = new Logger(InfaktService.name);
  private readonly apiUrl = 'https://api.infakt.pl/api/v3';

  constructor(private settingsService: SettingsService) {}

  private async getHeaders() {
    const apiKey = await this.settingsService.getSecret('infaktApiKey');

    if (
      !apiKey ||
      apiKey === 'wprowadz_tutaj_swoj_klucz_api_infakt' ||
      apiKey === 'twoj-klucz-api-z-ustawien-konta-infakt'
    ) {
      throw new HttpException(
        'Brak ważnego klucza API inFakt w ustawieniach lub pliku .env',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return {
      'Content-Type': 'application/json',
      'X-inFakt-ApiKey': apiKey,
    };
  }

  private async detectAccountTaxProfile(
    headers: Record<string, string>,
  ): Promise<DetectedTaxProfile> {
    try {
      const response = await fetch(`${this.apiUrl}/invoices.json?limit=10`, {
        headers,
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      });
      if (!response.ok) {
        return {
          domesticTaxSymbol: null,
          vatExemptionReason: null,
          flatRateSymbol: null,
        };
      }

      const data = (await response.json()) as InfaktListResponse;
      const entities = Array.isArray(data.entities) ? data.entities : [];

      let domesticTaxSymbol: string | null = null;
      let vatExemptionReason: number | null = null;
      let flatRateSymbol: string | null = null;

      for (const inv of entities) {
        const firstService = Array.isArray(inv?.services)
          ? inv.services[0]
          : null;

        if (!flatRateSymbol && firstService?.flat_rate_tax_symbol) {
          flatRateSymbol = String(firstService.flat_rate_tax_symbol);
        }

        const isDomestic = !inv?.client_country || inv.client_country === 'PL';
        if (isDomestic && !domesticTaxSymbol && firstService?.tax_symbol) {
          domesticTaxSymbol = String(firstService.tax_symbol);
          if (
            inv?.vat_exemption_reason !== null &&
            inv?.vat_exemption_reason !== undefined
          ) {
            const parsedReason = Number(inv.vat_exemption_reason);
            if (Number.isInteger(parsedReason) && parsedReason > 0) {
              vatExemptionReason = parsedReason;
            }
          }
        }
      }

      return { domesticTaxSymbol, vatExemptionReason, flatRateSymbol };
    } catch (error) {
      this.logger.warn(
        `Nie udało się wykryć profilu podatkowego z poprzednich faktur inFakt: ${String(error)}`,
      );
      return {
        domesticTaxSymbol: null,
        vatExemptionReason: null,
        flatRateSymbol: null,
      };
    }
  }

  // 1. Znajdź lub utwórz klienta
  async findOrCreateClient(customerData: Partial<Customer>): Promise<number> {
    const address = readAddress(customerData);
    const rawNip = String(customerData.nip || '')
      .replace(/[\s-]/g, '')
      .trim();
    let country = 'PL';
    let cleanNip = rawNip;
    if (/^[A-Z]{2}/i.test(rawNip)) {
      country = rawNip.substring(0, 2).toUpperCase();
      if (country === 'PL') {
        cleanNip = rawNip.substring(2);
      }
    }

    const isBusiness = Boolean(cleanNip || customerData.companyName?.trim());
    const fullName = String(customerData.fullName || '').trim();
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    const firstName = customerData.firstName || nameParts[0] || 'Klient';
    const lastName =
      customerData.lastName || nameParts.slice(1).join(' ') || '-';

    const clientPayload = {
      client: {
        business_activity_kind: isBusiness
          ? 'other_business'
          : 'private_person',
        ...(isBusiness
          ? {
              company_name:
                customerData.companyName?.trim() || fullName || 'Klient',
              nip: cleanNip,
            }
          : {
              first_name: firstName,
              last_name: lastName,
            }),
        street: streetLine(address) || '-',
        city: address.city || '-',
        postal_code: address.postalCode || '',
        phone_number: customerData.phone || '',
        email: customerData.email || '',
        country,
      },
    };

    const headers = await this.getHeaders();
    let clientId: number | null = null;

    if (cleanNip) {
      try {
        const response = await fetch(
          `${this.apiUrl}/clients.json?q[company_name_or_nip_eq]=${encodeURIComponent(cleanNip)}`,
          { headers, signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS) },
        );
        const data = (await response.json()) as {
          entities?: Array<{ id: number }>;
        };
        if (data?.entities && data.entities.length > 0) {
          clientId = data.entities[0].id;
        }
      } catch (e) {
        this.logger.warn(`Błąd wyszukiwania klienta w inFakt: ${String(e)}`);
      }
    }

    if (clientId) {
      await fetch(`${this.apiUrl}/clients/${clientId}.json`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(clientPayload),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      });
    } else {
      const response = await fetch(`${this.apiUrl}/clients.json`, {
        method: 'POST',
        headers,
        body: JSON.stringify(clientPayload),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      });

      if (!response.ok) {
        const err: unknown = await response.json().catch(() => ({}));
        throw new HttpException(
          `Błąd podczas tworzenia klienta w inFakt: ${this.formatInfaktError(err)}`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const data = (await response.json()) as { id: number };
      clientId = data.id;
    }

    if (!clientId) {
      throw new HttpException(
        'Nie udało się uzyskać ID klienta z inFakt',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return clientId;
  }

  private resolveOrderTotalGross(orderData: InfaktInvoiceOrderInput): number {
    if (orderData.finalCost !== null && orderData.finalCost !== undefined) {
      const val = Number(orderData.finalCost);
      if (Number.isFinite(val) && val > 0) return val;
    }
    if (
      orderData.estimatedCost !== null &&
      orderData.estimatedCost !== undefined
    ) {
      const val = Number(orderData.estimatedCost);
      if (Number.isFinite(val) && val > 0) return val;
    }

    const partsTotal = Array.isArray(orderData.parts)
      ? orderData.parts.reduce(
          (sum: number, p) =>
            sum + Number(p.priceAtUsage || 0) * Number(p.quantity || 1),
          0,
        )
      : 0;
    const combined = partsTotal + Number(orderData.laborCost || 0);
    return Number.isFinite(combined) ? combined : 0;
  }

  private isTaxValidationError(err: unknown): boolean {
    if (!isRecord(err) || !isRecord(err.errors)) return false;
    return Object.keys(err.errors).some(
      (key) =>
        key.includes('tax') ||
        key.includes('vat_exemption') ||
        key.includes('flat_rate'),
    );
  }

  private formatInfaktError(err: unknown): string {
    if (!err || typeof err !== 'object') {
      return 'Nieznany błąd API inFakt';
    }
    const body = err as {
      error?: string;
      errors?: Record<string, unknown>;
    };
    if (body.errors && typeof body.errors === 'object') {
      const details = Object.entries(body.errors)
        .map(([field, msgs]) => {
          const text = Array.isArray(msgs)
            ? msgs.map((m) => String(m)).join(', ')
            : String(msgs);
          return `${field}: ${text}`;
        })
        .join('; ');
      if (details) {
        return `${body.error || 'Błąd walidacji'} (${details})`;
      }
    }
    return body.error || JSON.stringify(err);
  }

  private buildInvoicePayload(
    baseFields: {
      clientId: number;
      today: string;
      status: string;
      serviceName: string;
      finalCost: number;
    },
    attempt: InvoiceAttemptOptions,
  ) {
    const divisor = VAT_DIVISORS[attempt.taxSymbol] ?? 1;
    const unitNetGrosze = Math.round((baseFields.finalCost / divisor) * 100);

    const serviceItem: Record<string, string | number> = {
      name: baseFields.serviceName,
      tax_symbol: attempt.taxSymbol,
      unit_net_price: unitNetGrosze,
      quantity: 1,
      unit: 'usł.',
    };

    if (attempt.flatRateSymbol) {
      serviceItem.flat_rate_tax_symbol = attempt.flatRateSymbol;
    }

    const invoice: Record<string, unknown> = {
      kind: 'vat',
      payment_method: 'transfer',
      client_id: baseFields.clientId,
      invoice_date: baseFields.today,
      sale_date: baseFields.today,
      sale_type: 'service',
      status: baseFields.status,
      services: [serviceItem],
    };

    if (attempt.taxSymbol === 'zw') {
      invoice.vat_exemption_reason = attempt.vatExemptionReason || 1;
    }

    return { invoice };
  }

  // 2. Wystaw fakturę
  async createInvoice(
    orderData: InfaktInvoiceOrderInput,
    clientId: number,
  ): Promise<{ id: number; uuid: string }> {
    const finalCost = this.resolveOrderTotalGross(orderData);
    if (finalCost <= 0) {
      throw new HttpException(
        'Zlecenie nie posiada uzupełnionej kwoty do zafakturowania. Wprowadź koszt naprawy lub zastosuj kosztorys przed wystawieniem faktury.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const today = new Date().toISOString().split('T')[0];
    const vehicleInfo = orderData.vehicle
      ? `${orderData.vehicle.make} ${orderData.vehicle.model} rej. ${orderData.vehicle.licensePlate}`
      : 'Pojazd nieznany';

    const rawNip = String(orderData.customer?.nip || '')
      .replace(/[\s-]/g, '')
      .trim();
    let isForeign = false;
    let serviceNamePrefix = 'Usługa naprawy pojazdu:';

    if (/^[A-Z]{2}/i.test(rawNip)) {
      const countryCode = rawNip.substring(0, 2).toUpperCase();
      if (countryCode !== 'PL') {
        isForeign = true;
        switch (countryCode) {
          case 'DE':
          case 'AT':
            serviceNamePrefix = 'Fahrzeugreparaturservice:';
            break;
          case 'CZ':
            serviceNamePrefix = 'Služba opravy vozidla:';
            break;
          case 'SK':
            serviceNamePrefix = 'Služba opravy vozidiel:';
            break;
          case 'FR':
            serviceNamePrefix = 'Service de réparation de véhicules:';
            break;
          case 'ES':
            serviceNamePrefix = 'Servicio de reparación de vehículos:';
            break;
          case 'IT':
            serviceNamePrefix = 'Servizio di riparazione veicoli:';
            break;
          case 'UA':
            serviceNamePrefix = 'Послуга з ремонту транспортного засобу:';
            break;
          default:
            serviceNamePrefix = 'Vehicle repair service:';
        }
      }
    }

    const headers = await this.getHeaders();
    const publicSettings = await this.settingsService
      .getPublicSettings()
      .catch((): Record<string, string> => ({}));

    const configuredVatRate = (publicSettings.infaktVatRate || 'auto').trim();
    const configuredFlatRate = (publicSettings.infaktFlatRate || 'auto').trim();
    const configuredExemptionReason =
      parseInt(publicSettings.infaktVatExemptionReason || '1', 10) || 1;

    const needsAutoDetect =
      configuredVatRate === 'auto' || configuredFlatRate === 'auto';
    const detected: DetectedTaxProfile = needsAutoDetect
      ? await this.detectAccountTaxProfile(headers)
      : {
          domesticTaxSymbol: null,
          vatExemptionReason: null,
          flatRateSymbol: null,
        };

    const resolvedFlatRate: string | null =
      configuredFlatRate === 'none' || configuredFlatRate === ''
        ? null
        : configuredFlatRate === 'auto'
          ? detected.flatRateSymbol
          : configuredFlatRate;

    const resolvedExemptionReason =
      detected.vatExemptionReason || configuredExemptionReason;

    const attempts: InvoiceAttemptOptions[] = [];

    if (isForeign) {
      attempts.push({
        taxSymbol: 'np',
        flatRateSymbol: resolvedFlatRate,
      });
      if (!resolvedFlatRate && configuredFlatRate === 'auto') {
        attempts.push({
          taxSymbol: 'np',
          flatRateSymbol: '8.5',
        });
      }
    } else if (configuredVatRate !== 'auto') {
      attempts.push({
        taxSymbol: configuredVatRate,
        vatExemptionReason: resolvedExemptionReason,
        flatRateSymbol: resolvedFlatRate,
      });
      if (!resolvedFlatRate && configuredFlatRate === 'auto') {
        attempts.push({
          taxSymbol: configuredVatRate,
          vatExemptionReason: resolvedExemptionReason,
          flatRateSymbol: '8.5',
        });
      }
    } else {
      const primaryDomesticTax = detected.domesticTaxSymbol || '23';
      attempts.push({
        taxSymbol: primaryDomesticTax,
        vatExemptionReason: resolvedExemptionReason,
        flatRateSymbol: resolvedFlatRate,
      });

      if (primaryDomesticTax !== 'zw') {
        attempts.push({
          taxSymbol: 'zw',
          vatExemptionReason: resolvedExemptionReason,
          flatRateSymbol: resolvedFlatRate,
        });
      }

      if (!resolvedFlatRate && configuredFlatRate === 'auto') {
        attempts.push({
          taxSymbol: primaryDomesticTax,
          vatExemptionReason: resolvedExemptionReason,
          flatRateSymbol: '8.5',
        });
        if (primaryDomesticTax !== 'zw') {
          attempts.push({
            taxSymbol: 'zw',
            vatExemptionReason: resolvedExemptionReason,
            flatRateSymbol: '8.5',
          });
        }
      }
    }

    const baseFields = {
      clientId,
      today,
      status: orderData.invoiceStatus || 'draft',
      serviceName: `${serviceNamePrefix} ${vehicleInfo}`,
      finalCost,
    };

    let lastError: unknown = null;

    for (let idx = 0; idx < attempts.length; idx++) {
      const attempt = attempts[idx];
      const payload = this.buildInvoicePayload(baseFields, attempt);

      const response = await fetch(`${this.apiUrl}/invoices.json`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      });

      if (response.ok) {
        const data = (await response.json()) as { id: number; uuid: string };
        return {
          id: data.id,
          uuid: data.uuid,
        };
      }

      const err: unknown = await response.json().catch(() => ({}));
      lastError = err;

      const hasMoreAttempts = idx < attempts.length - 1;
      if (!hasMoreAttempts || !this.isTaxValidationError(err)) {
        break;
      }

      this.logger.warn(
        `Próba wystawienia faktury w inFakt ze stawką VAT="${attempt.taxSymbol}" / ryczałt="${attempt.flatRateSymbol ?? 'brak'}" odrzucona (${isRecord(err) ? JSON.stringify(err.errors) : ''}). Próbuję kolejnego wariantu podatkowego...`,
      );
    }

    throw new HttpException(
      `Błąd podczas wystawiania faktury w inFakt: ${this.formatInfaktError(lastError)}`,
      HttpStatus.BAD_REQUEST,
    );
  }

  // Zmień status faktury
  async updateInvoiceStatus(invoiceId: string, status: string): Promise<void> {
    const response = await fetch(
      `${this.apiUrl}/invoices/${encodeURIComponent(invoiceId)}.json`,
      {
        method: 'PUT',
        headers: await this.getHeaders(),
        body: JSON.stringify({ invoice: { status } }),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      const err: unknown = await response.json().catch(() => ({}));
      throw new HttpException(
        `Błąd podczas zmiany statusu faktury: ${this.formatInfaktError(err)}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  // 3. Zweryfikuj stan faktury w inFakt (rozróżnia potwierdzone 404 od awarii sieci / 5xx)
  async verifyInvoiceStatus(
    invoiceId: string,
  ): Promise<InfaktInvoiceVerificationResult> {
    if (!invoiceId || invoiceId.startsWith('PENDING:')) {
      return {
        status: 'unavailable',
        message: 'Faktura jest w trakcie wystawiania.',
      };
    }

    try {
      const headers = await this.getHeaders();
      const response = await fetch(
        `${this.apiUrl}/invoices/${encodeURIComponent(invoiceId)}.json`,
        {
          headers,
          signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
        },
      );

      if (response.ok) {
        return { status: 'exists', httpStatus: response.status };
      }

      if (response.status === 404) {
        return { status: 'not_found', httpStatus: 404 };
      }

      this.logger.warn(
        `inFakt zwrócił HTTP ${response.status} przy weryfikacji faktury ${invoiceId}.`,
      );
      return {
        status: 'unavailable',
        httpStatus: response.status,
        message: `Usługa inFakt zwróciła HTTP ${response.status} — nie można teraz potwierdzić stanu faktury.`,
      };
    } catch (error) {
      this.logger.warn(
        `Błąd połączenia z inFakt podczas sprawdzania faktury ${invoiceId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        status: 'unavailable',
        message:
          error instanceof HttpException
            ? error.message
            : 'Brak połączenia z inFakt podczas weryfikacji faktury.',
      };
    }
  }

  async checkInvoiceExists(invoiceId: string): Promise<boolean> {
    const verification = await this.verifyInvoiceStatus(invoiceId);
    return verification.status === 'exists';
  }

  // 4. Pobierz PDF
  async downloadInvoicePdf(invoiceId: string): Promise<ArrayBuffer> {
    const response = await fetch(
      `${this.apiUrl}/invoices/${encodeURIComponent(invoiceId)}/pdf.json?document_type=original`,
      {
        headers: await this.getHeaders(),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      throw new HttpException(
        'Nie można pobrać pliku PDF z inFakt',
        HttpStatus.NOT_FOUND,
      );
    }
    return await response.arrayBuffer();
  }

  // 5. Pobierz listę faktur z danego miesiąca
  async getInvoicesByMonth(
    year: number,
    month: number,
  ): Promise<InfaktInvoiceEntity[]> {
    const startDate = new Date(year, month - 1, 1).toISOString().split('T')[0];
    const endDate = new Date(year, month, 0).toISOString().split('T')[0];

    const response = await fetch(
      `${this.apiUrl}/invoices.json?q[invoice_date_gteq]=${startDate}&q[invoice_date_lteq]=${endDate}&limit=100`,
      {
        headers: await this.getHeaders(),
        signal: AbortSignal.timeout(INFAKT_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      throw new HttpException(
        'Nie można pobrać faktur z inFakt',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    const data = (await response.json()) as InfaktListResponse;
    return data.entities || [];
  }
}
