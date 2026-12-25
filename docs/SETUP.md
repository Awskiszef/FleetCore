# Uruchomienie FleetCore (SETUP)

Ten plik zawiera szczegółowe instrukcje, jak krok po kroku zainstalować i uruchomić środowisko warsztatowe FleetCore na Twojej maszynie lub na serwerze produkcyjnym (VPS). 

Aplikacja składa się z następujących elementów:
- **Bazy danych PostgreSQL**
- **Backendu (API w NestJS)**
- **Frontendu (Interfejs w Next.js)**
- **Nginx Proxy Managera** (Zarządzanie domenami)

---

## 1. Wymagania Wstępne

Przed przystąpieniem do instalacji, upewnij się, że masz zainstalowane w systemie operacyjnym:
- **Docker** oraz **Docker Compose**
- Ewentualnie **Node.js** w wersji 22 (jeśli chcesz uruchamiać kod lokalnie poza Dockerem).

## 2. Przygotowanie Plików Konfiguracyjnych

Hasła i sekrety przechowujemy w pliku środowiskowym. Projekt zawiera szablon `.env.example`.

1. Skopiuj szablon i utwórz plik `.env` w głównym katalogu projektu:
   ```bash
   cp .env.example .env
   ```
2. Otwórz plik `.env` i ustaw bezpieczne hasło do bazy danych:
   ```env
   # .env
   POSTGRES_USER=admin
   POSTGRES_PASSWORD=TwojeSuperTajneHaslo123
   POSTGRES_DB=fleetcore
   DATABASE_URL=postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}?schema=public
   
   # Konfiguracja Aplikacji (jeden port 3000 dla UI i /api)
   PORT=3000
   NEXT_PUBLIC_API_URL=/api
   ```

## 3. Uruchomienie Środowiska (Docker Compose)

Najprostszym i rekomendowanym sposobem uruchomienia całego systemu na produkcji jest użycie kontenerów Dockera, które same zainstalują wszystkie zależności.

Z poziomu terminala w głównym katalogu (tam, gdzie znajduje się `docker-compose.yml`) wpisz:

```bash
docker-compose up -d --build
```

**Co się stanie?**
1. Docker zbuduje zoptymalizowany wspólny obraz aplikacji (`Dockerfile`, `node:22-alpine`, multi-stage build) zawierający backend i frontend.
2. Wstanie baza `fleetcore_db` (bezpiecznie zamknięta na świat).
3. Kontener `fleetcore_app` zaczeka aż baza będzie gotowa (Healthcheck), następnie uruchomi `scripts/docker-entrypoint.sh`, który:
   - Zainicjuje schemat pustej bazy poleceniem `prisma db push --skip-generate`, a przy kolejnych startach wykona idempotentne migracje SQL z `prisma/migrations/` (przerywając start w razie błędu) oraz nałoży ograniczenia `CHECK` (`prisma/add-constraints.js`).
   - Uruchomi jeden serwer aplikacji na porcie `3000` (interfejs Next.js pod `/`, API NestJS pod `/api`).
4. Uruchomi się Nginx Proxy Manager (GUI na porcie `81`).

Aby utworzyć pierwsze konto administratora (`OWNER`) w działającym kontenerze, użyj:
```bash
docker compose exec app npm run bootstrap:admin
```
*(W obrazie produkcyjnym skrypt automatycznie uruchamia skompilowany plik `node dist/cli/bootstrap-admin.js`.)*

## 4. Weryfikacja działania

Po kilku minutach od wydania komendy `docker-compose up`, możesz zweryfikować czy wszystko działa, wpisując w przeglądarkę:

- **Aplikacja FleetCore (UI + API `/api`):** przez Nginx Proxy Manager na porcie `80`/`443` (port aplikacji `3000` nie jest publikowany na hoście)
- **Healthcheck API:** wewnątrz kontenera `app` pod `http://127.0.0.1:3000/api/health`
- **Nginx Proxy Manager:** `http://127.0.0.1:81` (panel administracyjny nasłuchuje wyłącznie na localhost)
  - Domyślne logowanie do NPM:
  - E-mail: `admin@example.com`
  - Hasło: `changeme` — zmień je natychmiast po pierwszym uruchomieniu

## 5. Praca z Domenami (Produkcja)

Aby uruchomić aplikację w sieci Internet (pod docelową domeną), zaloguj się do **Nginx Proxy Managera** pod adresem IP swojego serwera (port `81`) i dodaj jeden host:

- Dodaj *Proxy Host*: `twojadomena.pl` -> Przekierowuje na kontener `app` (w sieci Docker) na port `3000` (obsługuje jednocześnie interfejs `/` i API `/api`).

W ustawieniach Nginx Proxy Managera za pomocą jednego kliknięcia możesz także nałożyć zabezpieczenia SSL/HTTPS (wykorzystując darmowe certyfikaty Let's Encrypt).

## 6. Utrzymanie i Kopie Zapasowe

Wdrożyłem specjalne skrypty zapasowe. Będąc na serwerze, możesz wejść do katalogu `scripts/` i uruchomić zrzut lub przywracanie:
```bash
./scripts/backup.sh
```
Powyższe polecenie zapisze zrzut bazy `.sql.gz` oraz archiwum `uploads/` w folderze `backups/`.
Opcjonalnie ustaw `BACKUP_ENCRYPTION_KEY`, aby zaszyfrować archiwa (`*.enc`).
Aby przywrócić zepsutą bazę danych z kopii zapasowej, uruchom:
```bash
./scripts/restore.sh ścieżka/do/pliku.sql.gz
```
Przywracanie zatrzymuje się przy pierwszym błędzie SQL (`ON_ERROR_STOP=1`).
