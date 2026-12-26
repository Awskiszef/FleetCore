# Changelog

Wszystkie istotne zmiany w projekcie **FleetCore** są dokumentowane w tym pliku.

Format oparty na [Keep a Changelog](https://keepachangelog.com/pl/1.0.0/),
a projekt stosuje [Semantic Versioning](https://semver.org/lang/pl/).

## [Unreleased]

### Added
- Nowe logo FleetCore: favicon i ikona aplikacji, jasny lockup w PDF kosztorysów i protokołów przyjęcia oraz w e-mailach, ciemny lockup w sidebarze, logowaniu i zmianie hasła.
- Jawny endpoint odpinania nieistniejącej faktury (`DELETE /api/repair-orders/:id/invoice-link`) dostępny wyłącznie po potwierdzonym `HTTP 404` z inFakt.
- Migracja `prisma/migrations/20261225220000_appointment_unique_order/migration.sql` dodająca częściowy indeks unikalny `Appointment_repairOrderId_active_idx` zabezpieczający przed podwójną konwersją wizyty na zlecenie.
- Rozszerzone testy współbieżności, blokad faktur, kosztorysów, bezpieczeństwa zagnieżdżonych relacji (`passwordHash`), dekodera VIN/CEPiK oraz pełne E2E (`test/app.e2e-spec.ts`, `test/rbac.e2e-spec.ts`).

### Changed
- Utwardzono proces edycji i zamykania zleceń (`RepairOrdersService` + `/orders/[id]`): blokady wierszy `FOR UPDATE`, atomowe rozliczanie stanów magazynowych `Part`, dozwolone przejścia statusów (z etapem `READY`) oraz wysyłanie wyłącznie zmienionych pól dozwolonych dla roli (m.in. `MECHANIC`).
- Rozszerzono formularz kosztorysów (`/orders/[id]/estimates`) o stronicowane pobieranie magazynu (`limit=100` w pętli), wyszukiwarkę części oraz jawną sygnalizację błędów pobierania.
- Przebudowano `scripts/backup.sh` i `scripts/restore.sh`: użycie ustawień bazy z kontenera/środowiska, katalog roboczy z weryfikacją sum `gzip`/`tar`/odszyfrowania przed publikacją, backup i odtwarzanie wolumenu `/app/uploads` oraz przerywanie przy błędach SQL (`ON_ERROR_STOP=1`).
- Dostosowano `npm run bootstrap:admin` do działania także w produkcyjnym obrazie Dockera (`dist/cli/bootstrap-admin.js`), poprawiono kody wyjścia `prisma/add-constraints.js`, zaktualizowano `docs/SETUP.md` oraz pipeline CI (`.github/workflows/ci.yml`).

### Fixed
- **Brak utraty powiązania z fakturą przy awarii inFakt:** `GET /api/repair-orders/:id/invoice-check` jest operacją tylko do odczytu i zachowuje lokalne powiązanie przy `HTTP 5xx`/timeoutach; dodano blokadę `PENDING:<uuid>` w bazie chroniącą przed duplikacją faktur przy równoczesnym wystawianiu.
- **Spójność kosztorysów brutto/netto i ochrona zamkniętych zleceń:** `EstimatesService.convertToOrder` przelicza robociznę brutto zgodnie z `totalGross`, blokuje zmiany kosztorysu po zamknięciu zlecenia, a edycja opisu zlecenia nie nadpisuje kwoty zaakceptowanego kosztorysu.
- **Wyciek `passwordHash` w relacjach zagnieżdżonych i miękkie usuwanie:** ograniczono pola `assignedMechanic` i `history.user` do `USER_PUBLIC_SELECT`, wymuszono filtrowanie `deletedAt: null` dla zagnieżdżonych relacji w `PrismaService`/serwisach oraz zablokowano usuwanie klientów/pojazdów z aktywnymi powiązaniami.
- **Konwersja wizyt i czyszczenie pól w terminarzu:** zabezpieczono konwersję wizyt w transakcji i weryfikacją relacji klient–pojazd, a formularz `/calendar` wysyła `null` przy czyszczeniu opcjonalnych pól.
- **Jakość kodu i testy E2E:** rozwiązano problem ładowania ESM `fontkit`/`pdfmake` w testach E2E Jest, wyeliminowano wszystkie błędy `tsc` i ESLint na backendzie oraz frontendzie.
- **Kadrowanie i układ mobilny na telefonach:** dodano konfigurację `Viewport` (`device-width`, `viewport-fit=cover`), zmieniono wysokość głównego układu w `AppShell` na `h-dvh` z blokadą poziomego przepełnienia (`overflow-x-hidden` / `overflow-x: clip`), dodano `max-h-[90dvh] overflow-y-auto overflow-x-hidden` w `DialogContent`, przewijane pełnoekranowe widoki `/login` i `/change-password`, wyeliminowano podwójne paddingi stron oraz dostosowano siatki formularzy (`datetime-local`, VIN, adresy, zakładki ustawień, lightbox zdjęć i przyciski nagłówków) do ekranów smartfonów.

## [2.0.0] - 2026-12-25

### Added
- **Protokół przyjęcia pojazdu ze zdjęciami i wydrukiem PDF (`VehicleIntake`):**
  - Możliwość dodania do **12 zdjęć stanu pojazdu (JPG/PNG, do 10 MB każde)** bezpośrednio podczas sporządzania protokołu (`/orders/[id]/intake`, `POST /api/intakes`) z obsługą *przeciągnij i upuść*, podglądem miniatur przed zapisem oraz walidacją sygnatur plików (*magic bytes*).
  - Galeria zdjęć w zapisanym protokole z pełnoekranowym podglądem (lightbox) i możliwością pobrania oryginału.
  - Generowanie dokumentu **Protokół przyjęcia pojazdu PDF** (`GET /api/intakes/:id/pdf`) z pełnymi polskimi znakami, wizualnym wskaźnikiem poziomu paliwa, danymi serwisu, klienta i pojazdu, polami podpisów oraz automatycznie osadzoną dwukolumnową sekcją **`DOKUMENTACJA ZDJĘCIOWA PRZYJĘCIA`**.
  - Rozszerzenie enuma `AttachmentEntityType` o `VEHICLE_INTAKE` wraz z idempotentną migracją SQL (`prisma/migrations/20261225190000_intake_attachments/migration.sql`).
- **Rozbudowany moduł Kosztorysów (`Estimates`):**
  - Pełny cykl życia kosztorysu (`DRAFT`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`), zmiana statusów (`PATCH /api/estimates/:id/status`), usuwanie (`DELETE /api/estimates/:id`) oraz przenoszenie zaakceptowanej wyceny bezpośrednio do kosztów i historii zlecenia naprawy (`POST /api/estimates/:id/convert-to-order`).
  - Nowy formularz tworzenia kosztorysu (`/orders/[id]/estimates`) z szybkim wstawianiem części z magazynu (automatyczne uzupełnianie nazwy, numeru OEM i ceny netto), przeliczaniem kwot netto/VAT/brutto na żywo oraz tabelą pozycji na karcie kosztorysu.
  - Przebudowany wydruk **Kosztorys naprawy PDF** (`GET /api/estimates/:id/pdf`) z nagłówkiem firmowym, danymi klienta i pojazdu, wyszczególnieniem części i robocizny oraz podsumowaniem stawek VAT.
- **Kalendarz wizyt i stanowisk warsztatowych (`Appointments`):**
  - Model `Appointment` oraz migracja `prisma/migrations/20261225180000_appointments/migration.sql` obsługująca rezerwacje terminów ze statusami (`SCHEDULED`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW`), przypisaniem mechanika i stanowiska (`bayName`).
  - Widok kalendarza (`/calendar`) z nawigacją po tygodniach, filtrowaniem oraz konwersją umówionej wizyty jednym kliknięciem w zlecenie naprawy (`POST /api/appointments/:id/convert-to-order`).
- **Moduł Dostawców (`Suppliers`) i rozbudowa Magazynu (`Inventory`):**
  - Pełny moduł CRUD dostawców (`/suppliers`, `/api/suppliers`) z automatycznym pobieraniem danych firmy po numerze NIP.
  - Obsługa stanów minimalnych i alertów braków magazynowych (`GET /api/parts/low-stock`), ruchów magazynowych PZ/WZ (`POST /api/parts/:id/stock-movement`) oraz historii operacji magazynowych (`InventoryTransaction`, `GET /api/parts/transactions`) w widoku `/inventory`.
- **Dziennik audytu (`Audit Logs`):**
  - Panel przeglądania logów systemowych dla ról `OWNER` i `ADMIN` (`/audit-logs`, `GET /api/audit-logs`) z filtrowaniem po encji, akcji i użytkowniku oraz inspekcją zmian JSON.
- **Globalna wyszukiwarka `⌘K` / `Ctrl+K` (`Search`):**
  - Błyskawiczne przeszukiwanie klientów, pojazdów (VIN, nr rejestracyjny), zleceń naprawy i części z poziomu nagłówka aplikacji (`GET /api/search`).
- **Integracje zewnętrzne — Vincario 3.2, CEPiK, GUS BIR1 / Biała Lista MF / KRS / VIES:**
  - Serwis `VincarioService` zgodny z **Vincario API 3.2** (`https://api.vincario.com/3.2`) z autoryzacją Bearer Token oraz wsteczną zgodnością SHA-1 Control Sum, sprawdzaniem salda (`GET /api/vehicles/vincario/balance`) i mapowaniem rozszerzonych parametrów pojazdu (`generation`, `engineCode`, `transmission`, `driveType`, `bodyType`, `color`).
  - Kaskadowy dekoder VIN (`VinDecoderService`): **Vincario 3.2 → darmowe NHTSA vPIC → wzbogacenie parametrów z CEPiK API (`https://api.cepik.gov.pl`)** wraz z wyszukiwarką pojazdów w bazie CEPiK w widoku `/vehicles`.
  - Wieloźródłowe pobieranie danych firm po NIP (`GusService`): **GUS BIR1.1 (SOAP 1.2) → Biała Lista Podatników VAT MF (`wl-api.mf.gov.pl`) → Rejestr KRS → EU VIES**, działające również bez klucza `GUS_API_KEY`.
  - Dynamiczny wskaźnik statusu integracji w `/settings` (`GET /api/settings/integrations-status`) prezentujący rzeczywisty stan konfiguracji kluczy z `.env` i bazy danych (`Podłączone`, `Tryb zapasowy`, `Niepodłączone`).
- **Rozbudowany Dashboard i responsywny interfejs mobilny:**
  - Rozszerzone statystyki na stronie głównej (`/`): przychód miesięczny, aktywne zlecenia, dzisiejsze wizyty, alerty magazynowe, rozkład statusów napraw oraz lista ostatnich zleceń.
  - Mobilna szuflada nawigacyjna (`Sidebar` + `AppShell`).
- **Dokumentacja i testy jednostkowe:**
  - Dokumentacja architektury i wdrożenia w `docs/ARCHITECTURE.md` oraz `docs/SETUP.md`.
  - Rozbudowany zestaw testów jednostkowych Jest obejmujący dekodowanie VIN (Vincario, NHTSA, CEPiK), integrację GUS/MF, generowanie PDF z polskimi znakami, nieedytowalne protokoły ze zdjęciami oraz walidację kosztorysów.

### Changed
- **Ujednolicenie projektu do jednego katalogu, jednego portu `3000` i jednego pliku `Dockerfile`:**
  - Połączono oddzielne foldery `backend/` i `frontend/` w jedną spójną strukturę w katalogu głównym (`src/` dla Next.js 16, `src/backend/` dla NestJS 11, `prisma/`, `public/`, `test/`, wspólny `package.json`).
  - Zintegrowano serwer API NestJS (`/api/*`) oraz aplikację Next.js (`/*`) w jednym procesie HTTP na wspólnym porcie `3000` (wyeliminowano rozdzielenie portów `3000`/`3001`).
  - Zastąpiono osobne kontenery backendu i frontendu jednym wieloetapowym `Dockerfile`, skryptem startowym `scripts/docker-entrypoint.sh` oraz pojedynczą usługą `app` w `docker-compose.yml`.
- **Trwała nieedytowalność protokołu przyjęcia pojazdu:**
  - Protokół przyjęcia (`VehicleIntake`) wraz z dokumentacją zdjęciową po zatwierdzeniu przechodzi trwale w tryb tylko do odczytu i nie może być edytowany ani usuwany.
- Przeniesiono skrypt ograniczeń bazodanowych `CHECK` do `prisma/add-constraints.js` oraz zaktualizowano `README.md`, `.env.example`, `.gitignore` i `.dockerignore`.

### Fixed
- **Zanonimizowane dane z GUS (`ul. Test-Wilcza`, nazwiska `XXXXXXXX`):** `GusLookupService` pomija publiczny klucz testowy GUS BIR1 (`abcde12345abcde12345`) oraz odrzuca zanonimizowane odpowiedzi środowiska testowego, przełączając się na prawdziwe dane z MF Biała Lista / KRS / VIES. Klucz testowy nie jest już raportowany w Ustawieniach jako „Połączono”.
- **Wystawianie faktur w inFakt (`services.tax`):** Dodano w `InfaktService` automatyczne wykrywanie profilu podatkowego konta inFakt (czynny podatnik VAT `23%`/`8%`/`5%`/`0%`, zwolnienie podmiotowe `zw` z podstawą prawną `vat_exemption_reason: 1` wg art. 113 ust. 1 i 9 oraz stawki ryczałtu ewidencjonowanego `flat_rate_tax_symbol`, np. `8.5%`), automatyczny fallback przy odrzuceniu stawki `23%` na koncie nievatowca, wsparcie dla faktur imiennych (`private_person`) oraz konfigurację domyślnych stawek w **Ustawienia → Integracje → inFakt**.
- **Polskie znaki w PDF:** Zastąpiono domyślne mapowanie `Helvetica` wbudowanymi czcionkami TrueType **Roboto** (`src/backend/common/pdf/pdf-helpers.ts`), naprawiając błędne kodowanie polskich znaków diakrytycznych (`ą, ć, ę, ł, ń, ó, ś, ź, ż`) w kosztorysach i protokołach przyjęcia.
- **Dodawanie kosztorysu:** Usunięto wymuszone ograniczenie szerokości `sm:max-w-sm` (`384px`) w komponencie `DialogContent` (`src/components/ui/dialog.tsx`), które ściskało pola pozycji kosztorysu, poprawiono edycję pól liczbowych (`Ilość`, `Cena netto` z obsługą przecinka i kropki, `VAT`) oraz uszczelniono walidację `CreateEstimateDto`.
- **Autoryzowane pobieranie plików PDF:** Wprowadzono helper `downloadAuthenticatedFile` (`src/lib/download-auth-file.ts`) pobierający PDF przez `fetch` z nagłówkiem `Authorization: Bearer`, naprawiając błąd `401 Unauthorized` przy pobieraniu dokumentów w nowej karcie.
- **Uruchamianie w Dockerze (`node:22-alpine` + PostgreSQL 15):**
  - Dodano pakiet `openssl` wymagany przez silnik Prisma na obrazie Alpine Linux.
  - Naprawiono pętlę restartów przy ponownym starcie kontenera wynikającą z konfliktu `prisma db push` z częściowymi indeksami unikalnymi (`partial_unique`), zastępując ją warunkową inicjalizacją schematu i idempotentnymi migracjami `prisma db execute`.
  - Wymuszono `NODE_ENV=production` w `docker-compose.yml` (rozwiązując błąd Next.js przy starcie produkcyjnego buildu) oraz przełączono healthcheck kontenera na IPv4 (`http://127.0.0.1:3000/api/health`).
- **Komunikacja z GUS BIR1:** Naprawiono obsługę odpowiedzi SOAP 1.2 MTOM/XOP w `GusService` oraz poprawiono obsługę wyjątków HTTP w dekoderze VIN (czytelne kody `400`/`404`/`502` i timeouty 8 s zamiast `500 Internal Server Error`).

### Security
- Zablokowano edycję i usuwanie zapisanych protokołów przyjęcia (`PATCH /api/intakes/:id`, `DELETE /api/intakes/:id` → `403 Forbidden`) oraz zablokowano dodawanie i usuwanie załączników `VEHICLE_INTAKE` poza momentem tworzenia protokołu.
- Dodano egzekwowanie ról `RolesGuard` w `IntakesController` i `EstimatesController` oraz weryfikację binarnych nagłówków (*magic bytes*) dla zdjęć dodawanych do protokołu przyjęcia.

### Removed
- Usunięto integrację **AWS SSO (Cognito)** z całego systemu (endpointy backendu, widoki `/auth/aws/callback`, `/login`, `/settings`, testy, zmienne `.env` oraz pakiety `jsonwebtoken`, `jwks-rsa`, `@types/jsonwebtoken`).
- Usunięto możliwość edycji zapisanego protokołu przyjęcia pojazdu w interfejsie użytkownika i API.
- Usunięto nieużywane zależności (`bir1`, `node-regon`, `@nestjs/serve-static`) oraz zbędne pliki robocze i duplikaty konfiguracji (`sens.MD`, `CLAUDE.md`, `orders/page.tsx.bak`, `test-bir.js`, `test-node-regon.js`, `test-soap.js`, `card.tsx`, `table.tsx`, `compose.yaml`, `compose.debug.yaml`, `src/app/api/health/route.ts`).

## [1.0.0] - 2026-07-14

### Added
- Chroniona strona i formularz `/change-password` wymuszający zmianę hasła przy pierwszym logowaniu.
- Scentralizowane modele typów po stronie frontendu (`src/types/models.ts`).
- Atrybuty `autocomplete` w formularzach logowania i zmiany hasła dla menedżerów haseł.
- Testy autoryzacji z użyciem rzeczywistego modułu `JwtModule`.

### Changed
- Silne typowanie `apiClient` z obsługą generycznego interfejsu `PaginatedResponse<T>`.
- Automatyczna podmiana tokena JWT w `localStorage` po zmianie wymuszonego hasła.

### Fixed
- Zlikwidowano pętlę przekierowań `mustChangePassword` przy wygasającym tokenie tymczasowym.
- Zaktualizowano `JwtAuthGuard`, dopuszczając dla kont z flagą `mustChangePassword` wyłącznie endpointy `GET /api/auth/me` oraz `POST /api/auth/change-password`.

### Security
- Usunięto pole `passwordHash` ze zwracanego obiektu użytkownika w `AuthService.login`.
- Wymuszono generowanie nowego tokena JWT po zmianie hasła pierwszego logowania.
