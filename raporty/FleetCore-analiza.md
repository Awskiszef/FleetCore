# FleetCore 2.0.0 • analiza projektu

**25 grudnia 2026 • katalog roboczy na gałęzi `main` • punkt odniesienia `9a59fe1`**

**Rekomendacja — przed wdrożeniem na danych warsztatu poprawić obsługę zleceń, rezerwacji i faktur.** Na testowym PostgreSQL udało się podwójnie rozliczyć tę samą część. Zapis edycji zlecenia zmienił kwotę zaakceptowanej wyceny, a po symulowanej awarii inFakt aplikacja utraciła powiązanie z fakturą.

## Co obejmuje projekt

[Serwer HTTP](/Users/awski/Downloads/FleetCore/src/backend/main.ts#L11) uruchamia Next.js 16 i NestJS 11 na jednym porcie. Next.js obsługuje 20 stron, a NestJS udostępnia API pod `/api`. [Schemat Prisma](/Users/awski/Downloads/FleetCore/prisma/schema.prisma) zawiera 18 modeli. Główna ścieżka prowadzi od klienta i pojazdu przez wizytę, przyjęcie, kosztorys i naprawę do wydania części oraz faktury.

Dobrze sprawdzają się wspólna walidacja żądań, transakcje przy rezerwacji części, walidacja załączników i oddzielenie wysyłki powiadomień od transakcji zlecenia. W teście powstał także rzeczywisty PDF kosztorysu.

## Najważniejsze wyniki prób

| Priorytet | Co się wydarzyło | Zalecana poprawka i warunek zaliczenia |
| --- | --- | --- |
| Krytyczny | [Magazyn](/Users/awski/Downloads/FleetCore/src/backend/repair-orders/repair-orders.service.ts#L133) miał 10 sztuk i 2 rezerwacje po 1 sztuce dla dwóch zleceń. Po dwóch równoczesnych zakończeniach jednego zlecenia pozostało 8 sztuk i 0 rezerwacji. Drugie zlecenie nadal miało status `READY`. | W jednej transakcji uzyskać wyłączne prawo do zmiany statusu i rozliczenia części. Powtórzenie tej operacji powinno zostawić 9 sztuk, 1 rezerwację i jeden ruch `OUT`. |
| Krytyczny | [Sprawdzenie faktury](/Users/awski/Downloads/FleetCore/src/backend/repair-orders/repair-orders.controller.ts#L156) przy otwieraniu zlecenia wyczyściło lokalny identyfikator i URL po symulowanym HTTP 503 z [inFakt](/Users/awski/Downloads/FleetCore/src/backend/infakt/infakt.service.ts#L519). | Rozróżnić potwierdzony brak faktury od braku odpowiedzi. Odczyt nie powinien zmieniać danych. Przy awarii zachować powiązanie i zabezpieczyć ponowne wystawienie przed duplikatem. |
| Krytyczny | [Kosztorys](/Users/awski/Downloads/FleetCore/src/backend/estimates/estimates.service.ts#L148) z robocizną 100 zł netto i częścią 50 zł netto dał 184,50 zł brutto. Po zapisie [formularza](/Users/awski/Downloads/FleetCore/src/app/orders/%5Bid%5D/page.tsx#L328) koszt spadł do 100 zł. Zastosowanie kolejnej wyceny zmieniło również koszt zamkniętego zlecenia. | Ujednolicić rozliczenie netto i brutto, odróżnić pozycje wyceny od rezerwacji. [Przeliczanie](/Users/awski/Downloads/FleetCore/src/backend/repair-orders/repair-orders.service.ts#L244) uruchamiać po rzeczywistej zmianie kosztów. Edycja opisu powinna zachować 184,50 zł. Zablokować zmianę wyceny po zamknięciu. |
| Wysoki | [Dane zlecenia](/Users/awski/Downloads/FleetCore/src/backend/repair-orders/repair-orders.service.ts#L120) zawierają pole `passwordHash` w danych użytkownika historii i [przypisanego mechanika](/Users/awski/Downloads/FleetCore/src/backend/repair-orders/repair-orders.service.ts#L273). Sprawdzono obecność klucza na sztucznych rekordach. | Ograniczyć pola relacji przez `select`. W testach odpowiedzi sprawdzać brak tego klucza również w zagnieżdżonych obiektach. Takie podejście opisuje [OWASP API3](https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/). |
| Wysoki | [Zakończ naprawę](/Users/awski/Downloads/FleetCore/src/app/orders/%5Bid%5D/page.tsx#L359) wysyła `completedAt`, co zwróciło 400. [Lista statusów](/Users/awski/Downloads/FleetCore/src/app/orders/%5Bid%5D/page.tsx#L596) pomija wymagany etap `READY`. Pełny formularz mechanika zwrócił 403 również dla przypisanego zlecenia. | Pokazać dozwolone przejścia i wysyłać tylko pola zmienione i dozwolone dla danej roli. Żądanie z samym statusem `READY → COMPLETED` zakończyło się HTTP 200. |
| Wysoki | [Konwersja wizyty](/Users/awski/Downloads/FleetCore/src/backend/appointments/appointments.service.ts#L192) przy dwóch równoczesnych wywołaniach utworzyła dwa zlecenia. [Zmiana klienta](/Users/awski/Downloads/FleetCore/src/app/calendar/page.tsx#L228) zachowała poprzedni pojazd i notatki po ich wyczyszczeniu. | Zapewnić pojedynczą konwersję w bazie. Przy czyszczeniu wysyłać `null` i weryfikować zgodność klienta z pojazdem. |
| Wysoki | [Kopia zapasowa](/Users/awski/Downloads/FleetCore/scripts/backup.sh#L19) przy zasymulowanym błędzie `pg_dump` zwróciła kod 0 i plik z zerową zawartością po rozpakowaniu. Skrypt pomija wolumen zdjęć. | Włączyć `pipefail`, użyć ustawień bazy z kontenera i publikować zweryfikowaną kopię dopiero po sukcesie. Objąć kopią także `uploads`. W [odtwarzaniu](/Users/awski/Downloads/FleetCore/scripts/restore.sh#L32) zatrzymywać się po błędach SQL. |
| Średni | [Wybór części w kosztorysie](/Users/awski/Downloads/FleetCore/src/app/orders/%5Bid%5D/estimates/page.tsx#L133) pobiera 200 pozycji, a [API](/Users/awski/Downloads/FleetCore/src/backend/common/dto/pagination-query.dto.ts#L15) dopuszcza 100. Potwierdzono odpowiednio HTTP 400 i 200. | Zastosować paginację lub wyszukiwanie i widoczny komunikat po błędzie. |
| Średni | [Filtrowanie usuniętych rekordów](/Users/awski/Downloads/FleetCore/src/backend/prisma/prisma.service.ts#L17) pomija zagnieżdżone relacje. Usunięte zlecenie nadal było na karcie klienta i pojazdu, a usunięty pojazd na karcie klienta. | Rozdzielić archiwum i aktywne rekordy. Jawnie filtrować relacje używane przez formularze i odnośniki. |

## Konta i wdrożenie

- [Sesje](/Users/awski/Downloads/FleetCore/src/backend/auth/auth.module.ts#L18) trwają 7 dni. [Weryfikacja tokena](/Users/awski/Downloads/FleetCore/src/backend/auth/jwt.guard.ts#L37) korzysta z uprawnień zapisanych przy logowaniu. W kodzie brakuje unieważnienia istniejących sesji po usunięciu konta lub resecie hasła. Warto sprawdzać aktualny stan konta oraz wersję sesji. Zagadnienie omawia [OWASP REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html#jwt).
- Przed zmianami Git wskazywał 177 usuniętych, 6 zmodyfikowanych i 176 nieśledzonych plików. Większość wynika z przeniesienia `frontend/` i `backend/` do `src/`. Nowy układ wymaga uwzględnienia plików nieśledzonych w przeglądzie zmian.
- **Przed dodaniem plików do Git wykluczyć `nginx/data/` oraz `nginx/letsencrypt/` w obu plikach ignorowania.** Git widzi `keys.json` i `database.sqlite` jako nieśledzone. [Dockerfile](/Users/awski/Downloads/FleetCore/Dockerfile#L12) kopiuje bieżący katalog do etapu budowania. Nie sprawdzano zawartości tych plików ani nie stwierdzono ich publikacji.
- [CI](/Users/awski/Downloads/FleetCore/.github/workflows/ci.yml#L22) używa `npm ci`. W głównym katalogu brakuje `package-lock.json`. Próba instalacji na sucho zgłosiła `EUSAGE`. Obraz ma własny plik blokady. Należy uzgodnić jeden zestaw zależności i dodać testy E2E do CI.
- [Instrukcja wdrożenia](/Users/awski/Downloads/FleetCore/docs/SETUP.md#L54) opisuje `migrate deploy`. [Skrypt startowy](/Users/awski/Downloads/FleetCore/scripts/docker-entrypoint.sh#L14) inicjuje pustą bazę przez `db push`, a następnie wykonuje wymienione pliki SQL. [Dodawanie ograniczeń](/Users/awski/Downloads/FleetCore/prisma/add-constraints.js#L16) jedynie loguje wyjątek. Warto przerywać start po błędzie migracji.
- W obrazie produkcyjnym `npm run bootstrap:admin` odwołuje się do nieobecnych źródeł TypeScript. Na testowej bazie zadziałała skompilowana wersja `node dist/cli/bootstrap-admin.js`.

## Zmiany wprowadzone przy przeglądzie

[Formularz klienta](/Users/awski/Downloads/FleetCore/src/components/CustomerDialog.tsx) rozpoznaje JDG po pobraniu danych z NIP. Dla osoby fizycznej serwis próbuje pobrać dane właściciela z raportu GUS. Przy braku osobnych pól rozpoznaje typowe imiona i nazwiska w nazwie firmy. Wpisy z KRS, wskazanymi wspólnikami i rozpoznane formy spółek są wyłączane z tej reguły. Wynik można skorygować. Szczególną uwagę warto zwrócić na rzadkie imiona i nazwy handlowe zawierające imię.

Klienci i dostawcy mają [osobne pola adresowe](/Users/awski/Downloads/FleetCore/src/components/AddressInputs.tsx). Stare wartości są rozdzielane przy odczycie, a adres złożony jest zachowany dla dokumentów. Wyszukiwarka korzysta z [obecnego API wykazu MF](https://wykazpodatnikowvat.mf.gov.pl/api). [Migracja](/Users/awski/Downloads/FleetCore/prisma/migrations/20261225200000_contact_fields/migration.sql) dodaje opcjonalne kolumny. Skrypt startowy Dockera wykonuje ją automatycznie po przebudowaniu aplikacji.

Przy drugim budowaniu NestJS usuwał `dist`, a TypeScript zachowywał pamięć kompilacji poza nim. W efekcie brakowało `dist/main.js`. [Konfiguracja kompilacji](/Users/awski/Downloads/FleetCore/tsconfig.backend.build.json#L5) umieszcza teraz pamięć kompilacji wewnątrz katalogu usuwanego przed budowaniem.

## Zakres weryfikacji

Próby wykonano na kopii źródeł i zależnościach lokalnego obrazu FleetCore, z Node.js 22 i tymczasowymi bazami PostgreSQL 15. Dane testowe były fikcyjne. Użyto symulowanych odpowiedzi rejestrów i inFakt. Nie wykonywano rzeczywistych operacji wystawiania faktur, wysyłki wiadomości ani przywracania bazy użytkownika.

| Kontrola | Wynik |
| --- | --- |
| Kompilacja Next.js i NestJS, walidacja Prisma, konfiguracja Compose | Powodzenie |
| Testy jednostkowe | 84 z 84, w tym 21 nowych |
| Testy w przeglądarce | Tworzenie i edycja klienta, zmiana JDG na spółkę, korekta nazwiska, obsługa starszego adresu, dodanie dostawcy, widok mobilny |
| Testy E2E z repozytorium | Oba zestawy zatrzymują się podczas importu `fontkit` przez `pdfmake` w Jest. Żaden przypadek się nie uruchamia. |
| Pełna kontrola typów backendu z testami | 10 wcześniejszych błędów w testach PDF i uprawnień |
| ESLint bez automatycznych zmian | Backend i testy mają 355 błędów i 27 ostrzeżeń. Frontend ma 57 błędów i 80 ostrzeżeń. |

Pozostałe ustalenia opisane powyżej wymagają odrębnych poprawek. Wynik dotyczy lokalnej wersji źródeł. Działająca instalacja użytkownika pozostała bez zmian.
