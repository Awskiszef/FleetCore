import {
  Injectable,
  BadRequestException,
  NotFoundException,
  BadGatewayException,
  Logger,
} from '@nestjs/common';
import {
  type AddressFields,
  formatAddress,
  splitAddress,
} from '../common/address';
import { soleTrader } from './sole-trader';
import { SettingsService } from '../settings/settings.service';

export type NipLookupSource = 'gus' | 'mf' | 'vies';

export interface CompanyLookupResult extends AddressFields {
  isJdg?: boolean;
  firstName?: string;
  lastName?: string;
  name: string;
  address: string;
  regon?: string;
  krs?: string;
  source: NipLookupSource;
}

const GUS_PROD_URL =
  'https://wyszukiwarkaregon.stat.gov.pl/wsBIR/UslugaBIRzewnPubl.svc';
const GUS_TEST_URL =
  'https://wyszukiwarkaregontest.stat.gov.pl/wsBIR/UslugaBIRzewnPubl.svc';
const GUS_TEST_KEY = 'abcde12345abcde12345';
const REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class GusLookupService {
  private readonly logger = new Logger(GusLookupService.name);

  constructor(private readonly settingsService: SettingsService) {}

  normalizeAndValidateNip(rawNip: string): string {
    const cleaned = (rawNip || '')
      .trim()
      .toUpperCase()
      .replace(/^PL/, '')
      .replace(/\D/g, '');

    if (!/^\d{10}$/.test(cleaned)) {
      throw new BadRequestException(
        'Nieprawidłowy numer NIP (wymagane dokładnie 10 cyfr).',
      );
    }

    const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    const digits = cleaned.split('').map(Number);
    const sum = weights.reduce((acc, w, idx) => acc + w * digits[idx], 0);
    const checksum = sum % 11;

    if (checksum === 10 || checksum !== digits[9]) {
      throw new BadRequestException(
        'Nieprawidłowy numer NIP (błędna suma kontrolna).',
      );
    }

    return cleaned;
  }

  private getWarsawDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Warsaw',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  private unescapeXml(xml: string): string {
    return xml
      .replace(/&#xD;|&#13;/gi, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  private extractXmlTag(xml: string, tag: string): string {
    const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return match ? match[1].trim() : '';
  }

  private registryAddress(
    street?: string,
    building?: string,
    apartment?: string,
    postalCode?: string,
    city?: string,
  ): AddressFields {
    const raw = street?.trim();
    return {
      street:
        raw && !/^(ul\.|al\.|pl\.|os\.|rondo|skwer|alej[ae])/i.test(raw)
          ? `ul. ${raw}`
          : raw || null,
      buildingNumber: building?.trim() || null,
      apartmentNumber: apartment?.trim() || null,
      postalCode: postalCode?.trim() || null,
      city: city?.trim() || null,
    };
  }

  private async ownerReport(url: string, sid: string, regon: string) {
    if (!/^\d{9}$/.test(regon)) return '';
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8', sid },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:ns="http://CIS/BIR/PUBL/2014/07">
  <soap:Header xmlns:wsa="http://www.w3.org/2005/08/addressing">
    <wsa:To>${url}</wsa:To>
    <wsa:Action>http://CIS/BIR/PUBL/2014/07/IUslugaBIRzewnPubl/DanePobierzPelnyRaport</wsa:Action>
  </soap:Header>
  <soap:Body>
    <ns:DanePobierzPelnyRaport>
      <ns:pRegon>${regon}</ns:pRegon>
      <ns:pNazwaRaportu>BIR11OsFizycznaDaneOgolne</ns:pNazwaRaportu>
    </ns:DanePobierzPelnyRaport>
  </soap:Body>
</soap:Envelope>`,
      });
      if (!response.ok) return '';
      return this.unescapeXml(
        this.extractXmlTag(
          await response.text(),
          'DanePobierzPelnyRaportResult',
        ),
      );
    } catch {
      // The basic company and address lookup remains useful without the report.
      return '';
    }
  }

  private looksLikeAnonymizedTestData(name: string, street: string): boolean {
    return /X{4,}/.test(name) || /^(ul\.\s*)?Test-/i.test(street.trim());
  }

  private async lookupViaGusBir1(
    nip: string,
  ): Promise<CompanyLookupResult | null> {
    const rawKey = await this.settingsService.getSecret('gusApiKey');
    const apiKey = rawKey?.trim();
    if (!apiKey) {
      return null;
    }

    const explicitUrl = process.env.GUS_API_URL?.trim();
    if (apiKey === GUS_TEST_KEY && !explicitUrl) {
      // Publiczny klucz testowy GUS zwraca wyłącznie zanonimizowane dane
      // (np. "ul. Test-Wilcza", nazwiska "XXXXXXXX") — pomijamy go i
      // korzystamy z prawdziwych danych z MF Biała Lista / KRS / VIES.
      this.logger.warn(
        'GUS_API_KEY to publiczny klucz testowy GUS (dane zanonimizowane). Pomijam GUS BIR1 — użyj produkcyjnego klucza z regon_bir@stat.gov.pl.',
      );
      return null;
    }

    const url =
      explicitUrl || (apiKey === GUS_TEST_KEY ? GUS_TEST_URL : GUS_PROD_URL);

    let sid = '';
    try {
      const loginBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:ns="http://CIS/BIR/PUBL/2014/07">
  <soap:Header xmlns:wsa="http://www.w3.org/2005/08/addressing">
    <wsa:To>${url}</wsa:To>
    <wsa:Action>http://CIS/BIR/PUBL/2014/07/IUslugaBIRzewnPubl/Zaloguj</wsa:Action>
  </soap:Header>
  <soap:Body>
    <ns:Zaloguj>
      <ns:pKluczUzytkownika>${apiKey}</ns:pKluczUzytkownika>
    </ns:Zaloguj>
  </soap:Body>
</soap:Envelope>`;

      const loginRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        body: loginBody,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!loginRes.ok) {
        this.logger.warn(`GUS BIR1 login failed with HTTP ${loginRes.status}`);
        return null;
      }

      const loginText = await loginRes.text();
      sid = this.extractXmlTag(loginText, 'ZalogujResult');
      if (!sid) {
        this.logger.warn(
          'GUS BIR1 login returned empty session ID (check GUS_API_KEY)',
        );
        return null;
      }

      const searchBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:ns="http://CIS/BIR/PUBL/2014/07" xmlns:dat="http://CIS/BIR/PUBL/2014/07/DataContract">
  <soap:Header xmlns:wsa="http://www.w3.org/2005/08/addressing">
    <wsa:To>${url}</wsa:To>
    <wsa:Action>http://CIS/BIR/PUBL/2014/07/IUslugaBIRzewnPubl/DaneSzukajPodmioty</wsa:Action>
  </soap:Header>
  <soap:Body>
    <ns:DaneSzukajPodmioty>
      <ns:pParametryWyszukiwania>
        <dat:Nip>${nip}</dat:Nip>
      </ns:pParametryWyszukiwania>
    </ns:DaneSzukajPodmioty>
  </soap:Body>
</soap:Envelope>`;

      const searchRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/soap+xml; charset=utf-8',
          sid,
        },
        body: searchBody,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!searchRes.ok) {
        this.logger.warn(
          `GUS BIR1 search failed with HTTP ${searchRes.status}`,
        );
        return null;
      }

      const searchText = await searchRes.text();
      const rawResult = this.extractXmlTag(
        searchText,
        'DaneSzukajPodmiotyResult',
      );
      if (!rawResult) {
        return null;
      }

      const xml = this.unescapeXml(rawResult);
      const rows = xml.match(/<dane>[\s\S]*?<\/dane>/gi);
      const unescaped =
        rows?.find((row) => this.extractXmlTag(row, 'SilosID') === '1') ??
        rows?.[0] ??
        xml;
      const name = this.extractXmlTag(unescaped, 'Nazwa');
      if (!name) {
        return null;
      }

      const rawStreet = this.extractXmlTag(unescaped, 'Ulica');
      if (this.looksLikeAnonymizedTestData(name, rawStreet)) {
        this.logger.warn(
          'GUS BIR1 zwrócił zanonimizowane dane testowe — przełączam na MF Biała Lista / KRS / VIES.',
        );
        return null;
      }

      const fields = this.registryAddress(
        rawStreet,
        this.extractXmlTag(unescaped, 'NrNieruchomosci'),
        this.extractXmlTag(unescaped, 'NrLokalu'),
        this.extractXmlTag(unescaped, 'KodPocztowy'),
        this.extractXmlTag(unescaped, 'Miejscowosc'),
      );
      const regon = this.extractXmlTag(unescaped, 'Regon') || undefined;
      const type = this.extractXmlTag(unescaped, 'Typ').toUpperCase();
      const silos = this.extractXmlTag(unescaped, 'SilosID');
      const individual = type === 'F' && (!silos || silos === '1');
      let first =
        this.extractXmlTag(unescaped, 'Imie') ||
        this.extractXmlTag(unescaped, 'Imie1');
      let last = this.extractXmlTag(unescaped, 'Nazwisko');
      if (individual && regon && (!first || !last)) {
        const report = await this.ownerReport(url, sid, regon);
        first = this.extractXmlTag(report, 'fiz_imie1') || first;
        last = this.extractXmlTag(report, 'fiz_nazwisko') || last;
      }

      return {
        name,
        address: formatAddress(fields),
        ...fields,
        ...(individual || !type
          ? soleTrader(name, first, last, individual)
          : {}),
        regon,
        source: 'gus',
      };
    } catch (error) {
      this.logger.warn(
        `GUS BIR1 lookup error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    } finally {
      if (sid) {
        const logoutBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:ns="http://CIS/BIR/PUBL/2014/07">
  <soap:Header xmlns:wsa="http://www.w3.org/2005/08/addressing">
    <wsa:To>${url}</wsa:To>
    <wsa:Action>http://CIS/BIR/PUBL/2014/07/IUslugaBIRzewnPubl/Wyloguj</wsa:Action>
  </soap:Header>
  <soap:Body>
    <ns:Wyloguj>
      <ns:pIdentyfikatorSesji>${sid}</ns:pIdentyfikatorSesji>
    </ns:Wyloguj>
  </soap:Body>
</soap:Envelope>`;
        void fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
          body: logoutBody,
          signal: AbortSignal.timeout(3000),
        }).catch(() => undefined);
      }
    }
  }

  private async fetchKrsAddress(krs: string): Promise<AddressFields | null> {
    for (const rejestr of ['P', 'S']) {
      try {
        const krsUrl = `https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/${encodeURIComponent(krs)}?rejestr=${rejestr}&format=json`;
        const krsResponse = await fetch(krsUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!krsResponse.ok) continue;

        const krsData = (await krsResponse.json()) as {
          odpis?: {
            dane?: {
              dzial1?: { siedzibaIAdres?: { adres?: Record<string, string> } };
            };
          };
        };
        const adr = krsData?.odpis?.dane?.dzial1?.siedzibaIAdres?.adres;
        if (adr) {
          const fields = this.registryAddress(
            adr.ulica,
            adr.nrDomu,
            adr.nrLokalu,
            adr.kodPocztowy,
            adr.miejscowosc,
          );
          if (formatAddress(fields)) return fields;
        }
      } catch {
        // try next registry or skip
      }
    }
    return null;
  }

  private async lookupViaMfAndKrs(
    nip: string,
  ): Promise<{ result: CompanyLookupResult | null; hadError: boolean }> {
    const today = this.getWarsawDate();
    const kasUrl = `https://wykazpodatnikowvat.mf.gov.pl/api/search/nip/${nip}?date=${today}`;

    try {
      const kasResponse = await fetch(kasUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!kasResponse.ok) {
        const errBody = await kasResponse.text().catch(() => '');
        this.logger.warn(
          `MF White List returned HTTP ${kasResponse.status}: ${errBody.slice(0, 200)}`,
        );
        return {
          result: null,
          hadError: kasResponse.status >= 500 || kasResponse.status === 429,
        };
      }

      const kasData = (await kasResponse.json().catch(() => null)) as {
        result?: {
          subject?: {
            name?: string;
            regon?: string;
            krs?: string;
            workingAddress?: string;
            residenceAddress?: string;
            firstName?: string;
            lastName?: string;
            partners?: unknown[];
          };
        };
      } | null;
      const subject = kasData?.result?.subject;
      if (!subject?.name) {
        return { result: null, hadError: false };
      }

      const name = subject.name.trim();
      const krs = subject.krs ? String(subject.krs).trim() : undefined;
      const owner =
        krs || subject.partners?.length
          ? {}
          : soleTrader(name, subject.firstName, subject.lastName);
      const registered = subject.residenceAddress?.trim();
      const working = subject.workingAddress?.trim();
      const rawAddress =
        ('isJdg' in owner ? registered || working : working || registered) ||
        '';
      const krsFields = krs ? await this.fetchKrsAddress(krs) : null;

      return {
        result: {
          name,
          ...owner,
          address: krsFields ? formatAddress(krsFields) : rawAddress,
          ...(krsFields ?? splitAddress(rawAddress)),
          regon: subject.regon ? String(subject.regon).trim() : undefined,
          krs,
          source: 'mf',
        },
        hadError: false,
      };
    } catch (error) {
      this.logger.warn(
        `MF White List lookup error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { result: null, hadError: true };
    }
  }

  private async lookupViaVies(
    nip: string,
  ): Promise<{ result: CompanyLookupResult | null; hadError: boolean }> {
    const url = `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/PL/vat/${nip}`;

    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        return { result: null, hadError: response.status >= 500 };
      }

      const data = (await response.json().catch(() => null)) as {
        isValid?: boolean;
        valid?: boolean;
        name?: string;
        address?: string;
      } | null;

      const isValid = Boolean(data?.isValid ?? data?.valid);
      const rawName = (data?.name || '').trim();
      if (!isValid || !rawName || rawName === '---') {
        return { result: null, hadError: false };
      }

      const rawAddress = (data?.address || '').trim();
      const address =
        rawAddress && rawAddress !== '---'
          ? rawAddress
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
              .join(', ')
          : '';

      return {
        result: {
          name: rawName,
          ...soleTrader(rawName),
          address,
          ...splitAddress(address),
          source: 'vies',
        },
        hadError: false,
      };
    } catch (error) {
      this.logger.warn(
        `EU VIES lookup error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { result: null, hadError: true };
    }
  }

  async lookupByNip(rawNip: string): Promise<CompanyLookupResult> {
    const nip = this.normalizeAndValidateNip(rawNip);

    // 1. Primary: Official GUS BIR1 (REGON SOAP 1.2) if GUS_API_KEY is configured
    const gusResult = await this.lookupViaGusBir1(nip);
    if (gusResult) {
      return gusResult;
    }

    // 2. Fallback 1: Polish MF White List + KRS (no key needed)
    const mf = await this.lookupViaMfAndKrs(nip);
    if (mf.result) {
      // Enrich missing address (common for JDG in MF) via VIES if possible
      if (!mf.result.address) {
        const vies = await this.lookupViaVies(nip);
        if (vies.result?.address) {
          Object.assign(mf.result, splitAddress(vies.result.address), {
            address: vies.result.address,
          });
        }
      }
      return mf.result;
    }

    // 3. Fallback 2: EU VIES REST API (free, no key needed)
    const vies = await this.lookupViaVies(nip);
    if (vies.result) {
      return vies.result;
    }

    if (mf.hadError && vies.hadError) {
      throw new BadGatewayException(
        'Brak połączenia z bazami urzędowymi (GUS / MF / VIES). Spróbuj ponownie za chwilę.',
      );
    }

    throw new NotFoundException(
      'Nie znaleziono firmy o podanym NIP w bazach GUS, MF i VIES. Jeśli to JDG zwolniona z VAT, skonfiguruj klucz GUS_API_KEY w Ustawieniach lub .env.',
    );
  }
}
