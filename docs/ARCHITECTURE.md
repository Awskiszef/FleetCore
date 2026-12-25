# Architektura FleetCore

## 1. Cel i przeznaczenie aplikacji

**FleetCore** to aplikacja webowa do kompleksowego zarządzania warsztatem samochodowym i flotą pojazdów.

### Kluczowe moduły
- **Flota i Pojazdy (`fleet`, `vehicles`):** Zarządzanie flotą i pojazdami klientów, historia napraw, dzienniki eksploatacji oraz dekodowanie VIN (Vincario API 3.2 z automatycznym fallbackiem na darmowe NHTSA vPIC oraz wzbogaceniem parametrów technicznych z publicznego API CEPiK `api.cepik.gov.pl`).
- **Klienci (`customers`):** Baza klientów indywidualnych i firmowych (pobieranie danych po NIP z API MF / KRS), powiązane pojazdy i zlecenia.
- **Zlecenia Naprawy (`repair-orders`, `intakes`, `estimates`):** Pełny cykl życia zlecenia (maszyna stanów), protokoły przyjęcia pojazdu, kosztorysy (PDF), marże, części i koszty robocizny.
- **Magazyn Części i Dostawcy (`parts`, `suppliers`):** Stany magazynowe, rezerwacje części pod zlecenia, transakcje magazynowe, progi minimalne.
- **Faktury i Powiadomienia (`infakt`, `notifications`):** Integracja z inFakt (generowanie i pobieranie faktur PDF) oraz powiadomienia e-mail (Resend) i SMS (Twilio).
- **Załączniki (`attachments`):** Bezpieczny upload z walidacją magic bytes oraz strumieniowym pobieraniem z autoryzacją.
- **Role, Uprawnienia i Audyt (`auth`, `users`, `settings`):** Kontrola dostępu RBAC (`OWNER`, `ADMIN`, `MECHANIC`, `RECEPTIONIST`), wymuszona zmiana hasła przy pierwszym logowaniu (`mustChangePassword`), szyfrowane ustawienia oraz logi audytowe (`AuditLog`).

## 2. Stos technologiczny i bezpieczeństwo

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4, Lucide Icons, shadcn/ui.
- **Backend:** NestJS 11, TypeScript, Prisma ORM 5, PostgreSQL 15+, REST API (`/api`).
- **Uruchamianie:** Jeden serwer HTTP na porcie `3000` obsługujący interfejs Next.js (`/`) oraz API NestJS (`/api`).
- **Zabezpieczenia:**
  - Hashowanie haseł (`bcrypt`) i uwierzytelnianie JWT.
  - Walidacja DTO (`class-validator`, `class-transformer`).
  - Rate limiting (`@nestjs/throttler`), CORS, szyfrowane ustawienia integracji (`SETTINGS_ENCRYPTION_KEY`) i logowanie audytowe operacji wrażliwych.
  - Częściowe indeksy unikalne w bazie (uwzględniające soft-delete `deletedAt IS NULL`).
