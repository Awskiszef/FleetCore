import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { VincarioService, DecodedVinData } from './vincario.service';
import { CepikService } from './cepik.service';

export type VinDecodeSource = 'vincario' | 'nhtsa' | 'nhtsa+cepik';

export interface DecodedVinResponse extends DecodedVinData {
  source: VinDecodeSource;
}

interface NhtsaDecodeResponse {
  Results?: Array<Record<string, string | null | undefined>>;
}

const NHTSA_API_BASE = 'https://vpic.nhtsa.dot.gov/api/vehicles';
const REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class VinDecoderService {
  private readonly logger = new Logger(VinDecoderService.name);

  constructor(
    private readonly vincarioService: VincarioService,
    private readonly cepikService: CepikService,
  ) {}

  private cleanNhtsaValue(val?: string | null): string {
    if (!val) return '';
    const trimmed = val.trim();
    if (
      !trimmed ||
      trimmed.toLowerCase() === 'not applicable' ||
      trimmed === '-'
    ) {
      return '';
    }
    return trimmed;
  }

  private async decodeViaNhtsa(vin: string): Promise<DecodedVinData | null> {
    const url = `${NHTSA_API_BASE}/DecodeVinValuesExtended/${vin}?format=json`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        return null;
      }

      const payload = (await response
        .json()
        .catch(() => null)) as NhtsaDecodeResponse | null;
      const row = payload?.Results?.[0];
      if (!row) {
        return null;
      }

      const make = this.cleanNhtsaValue(row.Make);
      if (!make) {
        return null;
      }

      const model = this.cleanNhtsaValue(row.Model);
      const series =
        this.cleanNhtsaValue(row.Series) || this.cleanNhtsaValue(row.Series2);
      const generation = series && series !== model ? series : undefined;

      const yearRaw = this.cleanNhtsaValue(row.ModelYear);
      const parsedYear = yearRaw ? parseInt(yearRaw, 10) : NaN;
      const productionYear = !Number.isNaN(parsedYear) ? parsedYear : undefined;

      const engineModel = this.cleanNhtsaValue(row.EngineModel);
      const displacementL = this.cleanNhtsaValue(row.DisplacementL);
      const displacementCC = this.cleanNhtsaValue(row.DisplacementCC);

      let engine: string | undefined;
      if (engineModel) {
        engine = engineModel;
      } else if (displacementL) {
        engine = `${parseFloat(displacementL).toFixed(1)}L`;
      } else if (displacementCC) {
        engine = `${Math.round(parseFloat(displacementCC))} ccm`;
      }

      const hpRaw = this.cleanNhtsaValue(row.EngineHP);
      const kwRaw = this.cleanNhtsaValue(row.EngineKW);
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
        engineCode: engineModel || undefined,
        fuelType: this.cleanNhtsaValue(row.FuelTypePrimary) || undefined,
        horsepower,
        transmission: this.cleanNhtsaValue(row.TransmissionStyle) || undefined,
        driveType: this.cleanNhtsaValue(row.DriveType) || undefined,
        bodyType: this.cleanNhtsaValue(row.BodyClass) || undefined,
      };
    } catch (error) {
      this.logger.warn(
        `NHTSA vPIC fallback failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  async decodeVin(rawVin: string): Promise<DecodedVinResponse> {
    const vin = rawVin?.trim().toUpperCase();
    if (!vin || !/^[A-Z0-9]{17}$/.test(vin)) {
      throw new BadRequestException(
        'Nieprawidłowy numer VIN (wymagane 17 znaków alfanumerycznych).',
      );
    }

    // 1. Primary: Vincario API 3.2
    try {
      const vincarioData = await this.vincarioService.decodeVin(vin);
      if (vincarioData.make) {
        return { ...vincarioData, source: 'vincario' };
      }
    } catch (error) {
      this.logger.warn(
        `Vincario API 3.2 unavailable or failed for VIN ${vin}, falling back to NHTSA + CEPiK: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    // 2. Fallback 1: Free NHTSA vPIC API (VIN decode)
    const nhtsaData = await this.decodeViaNhtsa(vin);
    if (!nhtsaData) {
      throw new NotFoundException(
        'Nie znaleziono danych pojazdu dla podanego numeru VIN (sprawdzono Vincario i NHTSA vPIC).',
      );
    }

    // 3. Fallback 2 / Enrichment: Polish CEPiK API for missing technical specs
    const needsEnrichment =
      !nhtsaData.engine ||
      !nhtsaData.horsepower ||
      !nhtsaData.fuelType ||
      !nhtsaData.bodyType;

    if (needsEnrichment) {
      const cepikSpecs = await this.cepikService.enrichVehicleSpecs({
        make: nhtsaData.make,
        model: nhtsaData.model || undefined,
        productionYear: nhtsaData.productionYear,
      });

      if (cepikSpecs) {
        const enriched: DecodedVinData = {
          ...nhtsaData,
          engine: nhtsaData.engine || cepikSpecs.engine,
          horsepower: nhtsaData.horsepower || cepikSpecs.horsepower,
          fuelType: nhtsaData.fuelType || cepikSpecs.fuelType,
          bodyType: nhtsaData.bodyType || cepikSpecs.bodyType,
        };

        const wasEnriched =
          enriched.engine !== nhtsaData.engine ||
          enriched.horsepower !== nhtsaData.horsepower ||
          enriched.fuelType !== nhtsaData.fuelType ||
          enriched.bodyType !== nhtsaData.bodyType;

        return {
          ...enriched,
          source: wasEnriched ? 'nhtsa+cepik' : 'nhtsa',
        };
      }
    }

    return { ...nhtsaData, source: 'nhtsa' };
  }
}
