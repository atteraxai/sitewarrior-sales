# SiteWarrior Sales V5 — przekazanie wdrożenia

## Zadanie dla agenta przejmującego

Przejmij istniejące repozytorium i doprowadź SiteWarrior Sales V5 do działania na rzeczywistym Supabase i VPS. Użyj dołączonych plików jako źródła prawdy. Nie buduj kolejnej wersji od zera ani nie przeprojektowuj UI. Kontynuuj autonomicznie wszystko, do czego masz dostęp. Pytaj wyłącznie o brakujące dane lub niezbędny dostęp.

## Kontekst projektu

SiteWarrior to studio web design. CRM ma służyć właścicielce i Adiemu do sprzedaży stron i website fixes, początkowo na rynkach USA i UK, później globalnie. Jest osobny względem Atterax i Aurelius. Design language odziedziczony po Atterax. Zachowaj Today, Flow (interaktywna przestrzeń pipeline i drag and drop), Markets (globalne filtrowanie i lokalne godziny), Scout, Sales Intelligence, lead scoring, follow-up, prototypy, Analytics, import/eksport i historię zmian. Nie dodawaj demo workspace, testowych leadów w danych produkcyjnych ani dekoracyjnego filler contentu.

## Dane wdrożenia

- Supabase project ref: ajoqbydgjhenfbttozeq
- Supabase URL: https://ajoqbydgjhenfbttozeq.supabase.co
- Publishable key: znajduje się w dist/config.js (już skonfigurowany).
- Supabase Dashboard: https://supabase.com/dashboard/project/ajoqbydgjhenfbttozeq
- SQL Editor: https://supabase.com/dashboard/project/ajoqbydgjhenfbttozeq/sql/new
- Docelowa domena: https://sales.sitewarrior.eu
- GitHub: sugerowana nazwa prywatnego repozytorium sitewarrior-sales, możliwy owner atteraxai, do potwierdzenia po sprawdzeniu dostępnych repozytoriów.
- VPS: osobny katalog /opt/sitewarrior-sales-v5, Compose project sitewarrior-sales, port 127.0.0.1:18745, Nginx w kontenerze, Caddy na hoście (sprawdź rzeczywiste środowisko). Nie modyfikuj innych domen/kontenerów.
- Frontend statyczny w dist/; nie potrzebuje lokalnej bazy PostgreSQL ani FastAPI. Supabase obsługuje Auth, PostgreSQL, REST RPC, Realtime i prywatne Storage.

## Stan poprzedniego agenta

Gotowe: migracja SQL, konfiguracja frontendu, logika zapisu per rekord, logowanie, RLS w kodzie, Realtime z pollingiem, prywatny upload, import V3/V4, konfiguracja Compose, Caddy i GitHub Actions.
Potwierdzono: Auth health HTTP 200 na tym projekcie; w chwili weryfikacji RPC sw_snapshot zwracało HTTP 404 przed migracją. Testy składni JS, smoke.cjs i tests/data.cjs oraz parsowanie YAML przeszły. Nie wykonano migracji w Supabase, testów PostgreSQL, pełnych testów przeglądarkowych, Docker ani produkcyjnego deployu.
Próba połączenia Supabase z pierwszym kontem ChatGPT skończyła się błędem Studio: GET /platform/oauth/authorizations/{id}, HTTP 404, OAuth authorization request does not exist. Przyczyna nie została potwierdzona. Drugie konto może mieć działającą integrację. Nie zmieniaj hasła bazy ani klucza publishable tylko z powodu tego błędu.

## Wykonaj w tej kolejności

### 1. Rozpakuj i zweryfikuj źródła

Kod znajduje się w folderze SiteWarrior-Sales. Przeczytaj README.md, supabase/001_init.sql, supabase/002_members.example.sql, dist/config.js, dist/data.js, dist/session.js, dist/storage.js, tests/live.mjs i compose.yml. Zachowaj wszystkie pliki, w tym .github/workflows i .gitignore. Jeśli masz narzędzia Supabase, sprawdź listę projektów i potwierdź dokładny project_ref. Nie używaj projektu Atterax ani Aurelius.

### 2. Wykonaj migrację Supabase

- Sprawdź aktualny schemat, tabele sw_* i historię migracji. Jeśli istnieją dane, nie zastępuj ich bez zabezpieczenia.
- Zastosuj dokładnie repozytoryjną migrację supabase/001_init.sql poprzez dostępne narzędzie apply_migration/execute_sql lub SQL Editor. Nie twórz drugiego, sprzecznego schematu.
- Zweryfikuj tabele sw_profiles, sw_settings, sw_audit, sw_leads, sw_offers, sw_messages, sw_icps, sw_inbox, sw_providers, sw_quality, sw_campaigns, sw_prototypes, sw_rules, sw_logs; widoki sw_markets, sw_deals, sw_follow_ups; RPC sw_role, sw_snapshot, sw_revision, sw_apply; RLS i granty; prywatny bucket sw-evidence i polityki storage.objects; publikację Realtime dla sw_audit.
- Wykonaj audit SQL oraz sprawdź security advisors. Zweryfikuj, że anon i zalogowany użytkownik bez sw_profiles nie mogą czytać ani pisać danych, a authenticated nie omija RPC zapisu bezpośrednim DML. Sprawdź bezpieczeństwo SECURITY DEFINER i search_path.
- Jeśli migracja nie działa na rzeczywistym PostgreSQL, napraw repozytorium i ponownie zweryfikuj. Nie stosuj obejść przez wyłączenie RLS lub użycie service_role w frontendzie.

### 3. Supabase Auth

- Włącz Email/Password, wyłącz publiczne rejestracje, ustaw Site URL https://sales.sitewarrior.eu.
- Uzyskaj od właścicielki faktyczne adresy e-mail kont właścicielki i Adiego, jeśli nie wynikają z dostępnych źródeł. Załóż/potwierdź konta przez Auth w dashboardzie lub dostępne autoryzowane API. Hasła użytkownicy ustawiają prywatnie; nie ujawniaj ich w chacie ani w repozytorium.
- Użyj supabase/002_members.example.sql do przypisania odpowiednich UUID z auth.users. Właścicielka ma rolę admin, Adi sales (ewentualna zmiana roli tylko według jej preferencji); viewer i scout mają odczyt. Wartości przykładowe nie są rzeczywistymi adresami.
- Zaloguj się jako admin w aplikacji, zainicjalizuj workspace bez demo leadów i sprawdź katalog ofert. Następnie przetestuj sales/viewer i użytkownika bez profilu.

### 4. Weryfikacja jakości i bezpieczeństwa

Uruchom:
    for f in dist/*.js; do node --check "$f"; done
    node smoke.cjs
    node tests/data.cjs
    docker compose config -q
    docker compose up -d --build --wait

Przetestuj rzeczywiste logowanie, wylogowanie, odświeżanie tokena, równoległą edycję dwóch różnych leadów przez niezależne sesje, konflikt tego samego leadu, odmowę zapisu viewer i nieuprawnionego usera, blokadę usuwania przez sales, upload i odczyt pliku, aktualizowanie widoków przez Realtime i mechanizm zapasowy. tests/live.mjs może pomóc z rzeczywistym API. Użyj tymczasowych kont i wyraźnie oznaczonych danych testowych, usuń je po próbie. Test pozostawia wpis audytowy. Nie twierdź, że test był wykonany, jeżeli brakowało dostępu lub środowiska. W razie problemów napraw rzeczywistą przyczynę.

### 5. GitHub

Sprawdź, czy repo SiteWarrior Sales już istnieje i czy masz autoryzowany dostęp do jego ownera. Jeżeli nie istnieje, przygotuj/utwórz prywatne repozytorium po ustaleniu ownera. Wgraj pełny kod V5 wraz z ewentualnymi poprawkami i CI. Zweryfikuj wynik CI. Bez sekretów, dumpów danych, hasła bazy i service_role w Git. Publishable key jest przeznaczony do publicznego frontendu.

### 6. VPS i DNS

Jeśli masz dostęp do VPS, sprawdź aktualną konfigurację, port 18745 i istniejące Caddy/Docker. Wdróż izolowanie w /opt/sitewarrior-sales-v5 zgodnie z README. Jeśli V4 już działa, wykonaj backup i wyeksportuj dane przed zmianą jego upstreamu. Nie zatrzymuj cudzych usług. Skonfiguruj DNS do właściwego VPS i tylko domenę sales.sitewarrior.eu. Zweryfikuj konfigurację Caddy przed reloadem. Sprawdź HTTPS, logowanie, synchronizację po ponownym otwarciu strony i faktyczne działanie aplikacji.

Jeżeli nie masz dostępu SSH, przygotuj precyzyjny zestaw komend dostosowany do potwierdzonego repo i poproś o brakujący dostęp lub wykonanie wyłącznie koniecznego kroku. Nie proś o surowe prywatne klucze w wiadomości.

### 7. Dane robocze i backup

Jeśli użytkowniczka ma leady w V3 lub V4, zachowaj pełny eksport JSON i importuj dopiero po weryfikacji uprawnień, w nowym pustym CRM. Zweryfikuj liczby, etapy, waluty i prototypy. Nie importuj wymyślonych leadów. Zaplanuj regularne szyfrowane backupy poza VPS. backup.sh tworzy dump danych tabel sw_*; Auth i obiekty Storage wymagają oddzielnego backupu. Test odtworzenia w oddzielnym projekcie.

## Definition of done

Prawidłowa migracja i RLS; działający Supabase Auth; konta z właściwymi rolami; brak publicznego odczytu danych; testy równoległych zmian; działający prywatny Storage; przechodzące CI; osobne repo; działające HTTPS na sales.sitewarrior.eu; działający workflow tworzenia, filtrowania i aktualizacji leadów; instrukcja backupu i potwierdzona procedura odtworzenia. Raportuj faktyczny stan i każdą pozostałą blokadę, zamiast oznaczać jako ukończone to, czego nie sprawdzono.

## Poziom produktu

To V5 CRM z ręcznym workflow sprzedaży. Scout nie prowadzi jeszcze automatycznego researchu online ani nie wysyła automatycznych wiadomości. Wdrożenie V5 jest priorytetem. Nie obiecuj niezaimplementowanych integracji.
