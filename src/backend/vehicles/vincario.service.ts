import {
  Injectable,
  BadRequestException,
  BadGatewayException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { SettingsService } from '../settings/settings.service';
import { stringifyUnknown } from '../common/stringify-unknown';

export interface DecodedVinData {
  make: string;
  model: string;
  generation?: string;
  productionYear?: number;
  engine?: string;
  engineCode?: string;
  fuelType?: string;
  horsepower?: number;
  transmission?: string;
  driveType?: string;
  bodyType?: string;
  color?: string;
}

interface VincarioDecodeItem {
  id?: string;
  label?: string;
  value?: unknown;
}

interface VincarioResponse {
  decode?: VincarioDecodeItem[];
  error?: boolean | string;
  message?: string;
  code?: number;
}

const VINCARIO_API_BASE = 'https://api.vincario.com/3.2';

@Injectable()
export class VincarioService {
  private readonly logger = new Logger(VincarioService.name);

  constructor(private readonly settingsService: SettingsService) {}

  private async getCredentials(): Promise<{
    apiKey: string;
    apiSecret: string | null;
  }> {
    const rawKey = await this.settingsService.getSecret('vincarioApiKey');
    const rawSecret = await this.settingsService.getSecret('vincarioApiSecret');

    const apiKey = rawKey?.trim() || '';
    const apiSecret = rawSecret?.trim() || null;

    if (!apiKey || apiKey === 'twoj_klucz_api') {
      throw new BadRequestException('BRAK_KLUCZA_API');
    }

    return { apiKey, apiSecret };
  }

  private buildControlSum(
    subject: string,
    operation: string,
    apiKey: string,
    apiSecret: string,
  ): string {
    return crypto
      .createHash('sha1')
      .update(`${subject}|${operation}|${apiKey}|${apiSecret}`)
      .digest('hex')
      .substring(0, 10);
  }

  private async request<T>(operation: string, vin?: string): Promise<T> {
    const { apiKey, apiSecret } = await this.getCredentials();

    let url: string;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (apiSecret) {
      // Legacy Vincario 3.2 SHA-1 control sum authentication (API Key + Secret Key)
      const subject = vin ? vin : apiKey;
      const controlSum = this.buildControlSum(
        subject,
        operation,
        apiKey,
        apiSecret,
      );
      url = vin
        ? `${VINCARIO_API_BASE}/${apiKey}/${controlSum}/${operation}/${vin}.json`
        : `${VINCARIO_API_BASE}/${apiKey}/${controlSum}/${operation}.json`;
    } else {
      // Modern Vincario 3.2 Bearer token authentication (API Key only)
      url = vin
        ? `${VINCARIO_API_BASE}/${operation}/${vin}.json`
        : `${VINCARIO_API_BASE}/${operation}.json`;
      headers.Authorization = `Bearer ${apiKey}`;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      this.logger.error('Failed to connect to Vincario API 3.2', error);
      throw new BadGatewayException(
        'Nie udało się połączyć z API Vincario (v3.2).',
      );
    }

    const data = (await response.json().catch(() => null)) as
      (T & VincarioResponse) | null;

    if (!response.ok) {
      const apiMessage =
        data?.message || `Błąd API Vincario (HTTP ${response.status}).`;
      if (response.status === 404) {
        throw new NotFoundException(apiMessage);
      }
      if (
        response.status === 400 ||
        response.status === 401 ||
        response.status === 403
      ) {
        throw new BadRequestException(apiMessage);
      }
      throw new BadGatewayException(apiMessage);
    }

    if (!data) {
      throw new BadGatewayException('Nieprawidłowa odpowiedź z API Vincario.');
    }

    if (data.error) {
      const errorMsg =
        data.message ||
        (typeof data.error === 'string'
          ? data.error
          : 'Błąd dekodowania w API Vincario.');
      throw new BadRequestException(errorMsg);
    }

    return data;
  }

  async decodeVin(rawVin: string): Promise<DecodedVinData> {
    const vin = rawVin?.trim().toUpperCase();
    if (!vin || !/^[A-Z0-9]{17}$/.test(vin)) {
      throw new BadRequestException(
        'Nieprawidłowy numer VIN (wymagane 17 znaków alfanumerycznych).',
      );
    }

    const data = await this.request<VincarioResponse>('decode', vin);

    if (!Array.isArray(data.decode) || data.decode.length === 0) {
      throw new NotFoundException('Brak danych dla podanego numeru VIN.');
    }

    const items = data.decode;

    const getField = (labels: string[]): string => {
      const normalizedTargets = labels.map((l) => l.toLowerCase());
      for (const target of normalizedTargets) {
        const found = items.find(
          (item) => item.label?.toLowerCase() === target,
        );
        if (found && found.value !== null && found.value !== undefined) {
          const val = found.value;
          const strVal =
            typeof val === 'string' ||
            typeof val === 'number' ||
            typeof val === 'boolean'
              ? stringifyUnknown(val).trim()
              : '';
          if (strVal && strVal !== '-' && strVal.toLowerCase() !== 'unknown') {
            return strVal;
          }
        }
      }
      return '';
    };

    const make = getField(['Make']);
    const model = getField(['Model', 'Series']);
    const series = getField(['Generation', 'Model Generation', 'Series']);
    const generation = series && series !== model ? series : undefined;

    const yearRaw = getField(['Model Year', 'Production Year', 'Year']);
    const parsedYear = yearRaw ? parseInt(yearRaw, 10) : NaN;
    const productionYear = !Number.isNaN(parsedYear) ? parsedYear : undefined;

    const engineType = getField([
      'Engine Type',
      'Engine Model',
      'Engine (full)',
      'Displacement (L)',
    ]);
    const displacementCcm = getField([
      'Engine Displacement (ccm)',
      'Engine displacement (cm3)',
    ]);
    const engine = engineType
      ? engineType
      : displacementCcm
        ? `${displacementCcm} ccm`
        : undefined;

    const engineCode = getField(['Engine Code']) || undefined;
    const fuelType =
      getField(['Fuel Type - Primary', 'Fuel Type']) || undefined;
    const transmission = getField(['Transmission', 'Gearbox']) || undefined;
    const driveType = getField(['Drive', 'Drive Type']) || undefined;
    const bodyType =
      getField(['Body', 'Body Style', 'Product Type']) || undefined;
    const color = getField(['Color', 'Exterior Color']) || undefined;

    const hpRaw = getField(['Engine Power (HP)', 'Horsepower']);
    const kwRaw = getField(['Engine Power (kW)', 'Engine Power', 'Power (kW)']);
    let horsepower: number | undefined;
    if (hpRaw && !Number.isNaN(parseFloat(hpRaw))) {
      horsepower = Math.round(parseFloat(hpRaw));
    } else if (kwRaw && !Number.isNaN(parseFloat(kwRaw))) {
      horsepower = Math.round(parseFloat(kwRaw) * 1.35962);
    }

    return {
      make,
      model,
      generation,
      productionYear,
      engine,
      engineCode,
      fuelType,
      horsepower,
      transmission,
      driveType,
      bodyType,
      color,
    };
  }

  async getBalance(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('balance');
  }
}
