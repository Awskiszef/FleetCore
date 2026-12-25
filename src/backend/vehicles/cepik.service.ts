import {
  Injectable,
  BadRequestException,
  BadGatewayException,
  Logger,
} from '@nestjs/common';
import { stringifyUnknown } from '../common/stringify-unknown';

export interface CepikSearchParams {
  make?: string;
  model?: string;
  productionYear?: number;
  voivodeship?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export interface CepikVehicleSpecs {
  id: string;
  make?: string;
  model?: string;
  productionYear?: number;
  engine?: string;
  horsepower?: number;
  fuelType?: string;
  bodyType?: string;
}

interface CepikJsonApiResponse {
  data?: Array<{
    id: string;
    attributes?: Record<string, unknown>;
  }>;
  errors?: Array<{ title?: string; detail?: string }>;
}

const DEFAULT_CEPIK_API_BASE = 'https://api.cepik.gov.pl';
const REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class CepikService {
  private readonly logger = new Logger(CepikService.name);

  private get baseUrl(): string {
    return (process.env.CEPIK_API_URL || DEFAULT_CEPIK_API_BASE).replace(
      /\/$/,
      '',
    );
  }

  private formatDateYYYYMMDD(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
  }

  private getDefaultDateRange(): { dateFrom: string; dateTo: string } {
    const now = new Date();
    const from = new Date(now);
    from.setMonth(from.getMonth() - 18);
    return {
      dateFrom: this.formatDateYYYYMMDD(from),
      dateTo: this.formatDateYYYYMMDD(now),
    };
  }

  private normalizeFuelType(raw?: string): string | undefined {
    if (!raw) return undefined;
    const upper = raw.trim().toUpperCase();
    const map: Record<string, string> = {
      P: 'Benzyna',
      BENZYNA: 'Benzyna',
      ON: 'Diesel',
      'OLEJ NAPĘDOWY': 'Diesel',
      'OLEJ NAPEDOWY': 'Diesel',
      EE: 'Elektryczny',
      'ENERGIA ELEKTRYCZNA': 'Elektryczny',
      LPG: 'LPG',
      CNG: 'CNG',
      H: 'Wodór',
      WODÓR: 'Wodór',
    };
    return map[upper] || raw.trim();
  }

  private mapAttributes(
    id: string,
    attrs: Record<string, unknown>,
  ): CepikVehicleSpecs {
    const str = (key: string): string | undefined => {
      const val = attrs[key];
      if (
        typeof val !== 'string' &&
        typeof val !== 'number' &&
        typeof val !== 'boolean'
      ) {
        return undefined;
      }
      const trimmed = stringifyUnknown(val).trim();
      return trimmed && trimmed !== '-' ? trimmed : undefined;
    };

    const yearRaw = str('rok-produkcji');
    const parsedYear = yearRaw ? parseInt(yearRaw, 10) : NaN;

    const displacementRaw = str('pojemnosc-skokowa-silnika');
    const parsedDisplacement = displacementRaw
      ? Math.round(parseFloat(displacementRaw))
      : NaN;

    const powerKwRaw = str('moc-netto-silnika');
    const parsedPowerKw = powerKwRaw ? parseFloat(powerKwRaw) : NaN;

    return {
      id,
      make: str('marka'),
      model: str('model'),
      productionYear: !Number.isNaN(parsedYear) ? parsedYear : undefined,
      engine:
        !Number.isNaN(parsedDisplacement) && parsedDisplacement > 0
          ? `${parsedDisplacement} ccm`
          : undefined,
      horsepower:
        !Number.isNaN(parsedPowerKw) && parsedPowerKw > 0
          ? Math.round(parsedPowerKw * 1.35962)
          : undefined,
      fuelType: this.normalizeFuelType(str('rodzaj-paliwa')),
      bodyType: str('podrodzaj-pojazdu') || str('rodzaj-pojazdu'),
    };
  }

  async searchVehicles(
    params: CepikSearchParams,
  ): Promise<CepikVehicleSpecs[]> {
    const defaults = this.getDefaultDateRange();
    const voivodeship = (params.voivodeship || '14').trim();
    const dateFrom = (params.dateFrom || defaults.dateFrom).trim();
    const dateTo = (params.dateTo || defaults.dateTo).trim();
    const limit = Math.min(Math.max(params.limit || 10, 1), 50);

    if (!/^\d{2}$/.test(voivodeship)) {
      throw new BadRequestException(
        'Nieprawidłowy kod województwa TERYT (np. 14 dla mazowieckiego).',
      );
    }

    if (!/^\d{8}$/.test(dateFrom) || !/^\d{8}$/.test(dateTo)) {
      throw new BadRequestException(
        'Daty muszą być w formacie RRRRMMDD (np. 20240101).',
      );
    }

    const query = new URLSearchParams({
      wojewodztwo: voivodeship,
      'data-od': dateFrom,
      'data-do': dateTo,
      'typ-daty': '1',
      'tylko-zarejestrowane': 'true',
      'pokaz-wszystkie-pola': 'true',
      limit: String(limit),
    });

    if (params.make?.trim()) {
      query.set('filter[marka]', params.make.trim().toUpperCase());
    }
    if (params.model?.trim()) {
      query.set('filter[model]', params.model.trim().toUpperCase());
    }
    if (params.productionYear) {
      query.set('filter[rok-produkcji]', String(params.productionYear));
    }

    const url = `${this.baseUrl}/pojazdy?${query.toString()}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `CEPiK API request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException(
        'Nie udało się połączyć z publicznym API CEPiK.',
      );
    }

    if (!response.ok) {
      throw new BadGatewayException(
        `Błąd publicznego API CEPiK (HTTP ${response.status}).`,
      );
    }

    const payload = (await response
      .json()
      .catch(() => null)) as CepikJsonApiResponse | null;

    if (!payload || !Array.isArray(payload.data)) {
      return [];
    }

    return payload.data
      .filter((entry) => entry && entry.attributes)
      .map((entry) => this.mapAttributes(entry.id, entry.attributes!));
  }

  async enrichVehicleSpecs(criteria: {
    make?: string;
    model?: string;
    productionYear?: number;
  }): Promise<Partial<CepikVehicleSpecs> | null> {
    if (!criteria.make) {
      return null;
    }

    try {
      const results = await this.searchVehicles({
        make: criteria.make,
        model: criteria.model,
        productionYear: criteria.productionYear,
        limit: 5,
      });

      const match = results.find(
        (item) =>
          item.engine || item.horsepower || item.fuelType || item.bodyType,
      );
      return match || null;
    } catch {
      return null;
    }
  }

  async getDictionary(name: string): Promise<unknown> {
    const cleanName = name?.trim();
    if (!cleanName || !/^[a-z0-9-]+$/i.test(cleanName)) {
      throw new BadRequestException('Nieprawidłowa nazwa słownika CEPiK.');
    }

    const url = `${this.baseUrl}/slowniki/${encodeURIComponent(cleanName)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `CEPiK dictionary request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException(
        'Nie udało się pobrać słownika z API CEPiK.',
      );
    }

    if (!response.ok) {
      throw new BadGatewayException(
        `Błąd pobierania słownika CEPiK (HTTP ${response.status}).`,
      );
    }

    return response.json();
  }
}
