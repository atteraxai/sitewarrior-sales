# SiteWarrior Sales V5 — Supabase

Osobne CRM SiteWarrior. Zachowuje interfejs V4 i funkcje Today, Flow, Markets, Scout, Analytics, prototypy, import i eksport. Projekt jest połączony konfiguracyjnie z Supabase `ajoqbydgjhenfbttozeq`.

## 1. Konfiguracja bazy (jednorazowo)

1. Otwórz https://supabase.com/dashboard/project/ajoqbydgjhenfbttozeq/sql/new.
2. Wklej całość `supabase/001_init.sql` i wybierz **Run**. Migracja tworzy tabele, funkcje, polityki RLS, prywatny bucket i publikację Realtime. Nie usuwa tabel innych projektów.
3. Authentication → Providers → Email: włącz logowanie e-mail i hasło. Wyłącz publiczne rejestracje (Allow new users to sign up). W Authentication → Users utwórz użytkowników (potwierdzonych), np. właścicielkę i Adiego.
4. W SQL Editor użyj `supabase/002_members.example.sql`, zmieniając przykładowe adresy na faktyczne. Role: admin, sales, viewer, scout. Każdy użytkownik musi mieć wpis w sw_profiles. Sam e-mail z Auth nie daje dostępu. Wycofanie dostępu: usuń odpowiedni wpis w sw_profiles.
5. Application → Auth URL configuration: Site URL = https://sales.sitewarrior.eu. Jeżeli używasz także Pages, dodaj właściwy URL do listy dozwolonych przekierowań. Aktualna aplikacja używa logowania e-mail/hasło bez publicznego signup i resetu w UI; reset konta prowadź przez dashboard.
6. Zaloguj się jako admin w aplikacji. Pierwsze otwarcie inicjalizuje ustawienia oraz katalogi ofert i wiadomości, bez przykładowych leadów. Dopiero potem logują się pozostali członkowie. Sprawdź ceny i ofertę.

Klucz publishable i adres projektu są w dist/config.js. Ten klucz może być publiczny, a dostęp do danych wymaga sesji użytkownika i członkostwa. Żaden klucz service_role, secret key ani hasło DB nie powinny trafić do GitHuba. Przy zmianie domeny Supabase zaktualizuj też CSP w dist/index.html.

## 2. Repozytorium i deployment

Rozpakuj ZIP. W GitHub utwórz nowe prywatne repozytorium (np. atteraxai/sitewarrior-sales) bez dodatkowego README. W folderze z tym README wykonaj:

```sh
git init -b main
git add .
git commit -m "SiteWarrior Sales V5 Supabase"
git remote add origin https://github.com/TWOJ-OWNER/sitewarrior-sales.git
git push -u origin main
```

GitHub Actions weryfikuje składnię JavaScript, logikę, renderowanie symulowane i buduje kontener. Repozytorium jest źródłem aplikacji, nie bazy.

### VPS (zalecane)

Osobny Compose, Nginx (serwer statyczny) i Supabase jako zewnętrzna baza/API/Auth. Nie potrzebujesz lokalnego PostgreSQL ani FastAPI dla obecnych funkcji. Zostaw osobno Atterax, Aurelius i ich bazy. Przed startem sprawdź, czy port 18745 jest wolny lub obsługuje poprzedni SiteWarrior Sales; nie zatrzymuj cudzych usług. Jeśli zastępujesz V4, wyeksportuj jej dane i zrób backup przed zatrzymaniem.

```sh
git clone https://github.com/TWOJ-OWNER/sitewarrior-sales.git /opt/sitewarrior-sales-v5
cd /opt/sitewarrior-sales-v5
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:18745/ > /dev/null
```

Dodaj rekord DNS A/AAAA dla sales.sitewarrior.eu zgodny z adresem VPS. Dodaj blok z Caddyfile.sales do istniejącego Caddyfile, jeśli domena nie istnieje; jeśli istnieje, zmień tylko jej upstream. Nie zastępuj całego pliku.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Jeżeli Caddy działa w kontenerze, dostosuj połączenie sieciowe do jego topologii. Na kolejnych wdrożeniach:

```sh
git pull --ff-only
docker compose up -d --build --wait
```

### GitHub Pages (opcjonalne)

Settings → Pages → Source → GitHub Actions, potem Actions → Deploy static CRM to GitHub Pages → Run workflow. W zależności od planu GitHub Pages może wymagać publicznego repozytorium. Publiczny hosting ujawnia statyczny kod, bez danych CRM; dostęp do danych kontroluje Supabase. VPS jest zalecanym docelowym hostingiem. Nie włączaj Pages dla tej samej domeny DNS, jeśli korzystasz z VPS.

## 3. Dane i synchronizacja

- Każdy lead, szablon wiadomości, prototyp, oferta, ICP, kampania, element skrzynki i log jest niezależnym rekordem. Pola leadu pozostają w JSONB z indeksami na rynku, etapie, właścicielu i follow-upie, aby zachować zgodność z układem V4.
- Rynki, transakcje i follow-upy są dodatkowo dostępne jako widoki SQL. Aktywności w leadzie pozostają listą; nie ma osobnych transakcji dla kilku równoległych deali tej samej firmy.
- RLS ogranicza odczyt do aktywnych członków. Zapis odbywa się przez funkcję sw_apply z autoryzacją i atomowym porównaniem poprzedniej wartości pojedynczego rekordu. Różne rekordy można edytować równolegle. Konflikt w tym samym rekordzie wymaga pojednania zmian. Zapis w pełnej transakcji, bez cichego nadpisania.
- Supabase Realtime nasłuchuje wpisów audytowych, a odpytywanie rewizji co 8 sekund jest rozwiązaniem zapasowym. Synchronizacja jest wstrzymywana podczas edycji formularza. Sesja Supabase w sessionStorage (oddzielna dla karty). Nie zapisujemy bazy klientów w localStorage.
- Prywatne załączniki w Screenshots: PNG, JPEG, WebP i PDF do 10 MB. Dostęp dla członków zespołu. Plik i rekord są zapisywane osobno, więc przerwany zapis może pozostawić plik bez odnośnika. Admin może uporządkować takie pliki w Storage.
- Admin: pełny zapis. Sales: leady, skrzynka, prototypy, quality i dopisywanie logów, bez usuwania leadów. Viewer i Scout: odczyt. Wszyscy członkowie widzą wspólne dane; część ograniczeń jest egzekwowana przy zapisie. Brak podziału danych na osobne organizacje, brak dostępu publicznego.
- Scout działa na importach i dostarczonym HTML. Brak automatycznego researchu, wysyłki, poczty i generowania prototypów. Przyszły backend automatyzacji można dołączyć jako niezależną usługę.

## 4. Migracja V3/V4

W poprzedniej aplikacji: Settings → Export workspace backup. W nowej, po inicjalizacji przez admina i przy pustej bazie leadów: Settings → Migrate V3 JSON (obsługuje też V4). Wskaż eksport. Porównaj liczbę leadów, statusy, wartości i prototypy. Import CSV jest przeznaczony dla nowych kontaktów, bez zachowania etapu sprzedaży. Przechowuj kopię pierwotnego eksportu. W razie konfliktu zapisu aplikacja pozwala pobrać oczekującą kopię; nie używaj starego backupu do zastąpienia działającej bazy bez uzgodnienia z zespołem.

## 5. Backup

Supabase Free nie ma automatycznych dziennych backupów. Regularnie wykonuj prywatny eksport JSON i kopię bazy. `backup.sh` korzysta z pg_dump i zmiennej SUPABASE_DB_URL (Session pooler z panelu Connect, SSL wymagany). Wymaga klienta PostgreSQL zgodnego z wersją serwera. Skrypt tworzy zrzut danych tabel sw_* bez Auth i obiektów Storage. Przechowuj kopię szyfrowaną poza VPS; osobno archiwizuj pliki Storage i konta Auth (procedury Supabase). Nie commituj backupów, nie przechowuj ich w publicznych artefaktach GitHub Actions. Pełne odtworzenie testuj w innym projekcie; UUID profili zależą od identyfikatorów Auth.

## 6. Testy przed przeniesieniem danych

```sh
for f in dist/*.js; do node --check "$f"; done
node smoke.cjs
node tests/data.cjs
docker compose config -q
docker compose up -d --build --wait
```

Node 24. Testy lokalne sprawdzają logikę, symulowane widoki i delty pojedynczych rekordów. Do rzeczywistej weryfikacji utwórz testowe konta admin, sales i viewer oraz zainicjalizuj CRM. Uruchom `node tests/live.mjs` przy ustawionych zmiennych SW_ADMIN_EMAIL/PASSWORD, SW_SALES_EMAIL/PASSWORD, SW_VIEWER_EMAIL/PASSWORD i SW_RUN_LIVE=yes. Test tworzy oraz usuwa dwa oznaczone rekordy i pozostawia ślad audytowy. Nie umieszczaj haseł w repozytorium. Sprawdź także dwa okna przeglądarki, wygaśnięcie sesji, uprawnienia, upload i backup/restore. Sama migracja SQL oraz integracja wymagają dostępu administracyjnego do Supabase.

Stan podczas przygotowania: odpowiedź Auth health 200, klucz publishable aktywny; sw_snapshot nie istniało jeszcze w docelowej bazie (404). Brak uprawnień administracyjnych do zastosowania migracji oraz brak lokalnego Docker/PostgreSQL/Chromium. Nie oznacza to ukończonego wdrożenia produkcyjnego.

## Myco research integration

See [Myco runner setup](integrations/myco/README.md). Apply the additive `supabase/003_myco.sql` migration, run the rollback-only `supabase/004_myco_checks.sql`, and use the Myco console to issue an intake-only credential. Research is queued until a team member reviews it. No external messaging is enabled.
