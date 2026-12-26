# Brydż dla seniora

Statyczna aplikacja webowa (Vite + React + TypeScript, bez backendu) do gry w brydża kontraktowego.
Senior gra na Południu (S) z trzema botami (Północ, Wschód, Zachód). Cały silnik działa w przeglądarce
(w Web Workerze), więc interfejs nigdy się nie zacina.

## Funkcje

- Jeden ekran stołu, duża typografia, wysoki kontrast, polskie nazwy i opisy.
- Pełne zasady brydża kontraktowego: legalność odzywek, wist, atut, liczenie lew,
  klasyczna punktacja (partia, kontra, rekontra, szlemy).
- Licytacja w systemie SAYC z opisami po polsku (najedź na odzywkę lub kliknij w historii).
- Dziadek wykładany po wiście; przy kontrakcie pary NS senior prowadzi obie ręce
  (swoją na dole i dziadka u góry). Przy kontrakcie przeciwników senior gra tylko swoją ręką,
  a odkryty dziadek przeciwnika jest widoczny z boku stołu.
- Boty: próbkowanie rozkładów (PIMC) + minimax w końcówce + heurystyki (limit ~400 ms na ruch).
- Przyciski „Podpowiedź” (sugeruje odzywkę lub kartę z uzasadnieniem) i „Cofnij” (kartę/lewę).
- Podgląd ostatniej lewy oraz pełna historia licytacji z boku stołu.

## Uruchomienie lokalne

Wymagany Node.js 20 lub nowszy.

```bash
npm install
npm run dev      # http://localhost:5173
npm run test     # testy jednostkowe (Vitest)
npm run build    # produkcja do katalogu dist/
npm run preview  # podgląd zbudowanej wersji
```

## Wdrożenie na GitHub Pages

1. Utwórz repozytorium na GitHubie i wypchnij kod na gałąź `main`:

   ```bash
   git init
   git add .
   git commit -m "Brydż dla seniora"
   git branch -M main
   git remote add origin https://github.com/TWOJ-LOGIN/brydz.git
   git push -u origin main
   ```

2. Upewnij się, że plik `package-lock.json` jest w repozytorium (workflow używa `npm ci`).
3. W repozytorium wejdź w **Settings → Pages** i ustaw **Source: GitHub Actions**.
4. Workflow `.github/workflows/deploy.yml` sam zbuduje projekt i opublikuje go pod adresem:

   ```
   https://TWOJ-LOGIN.github.io/brydz/
   ```

Workflow ustawia zmienną `VITE_BASE` na `/<nazwa-repozytorium>/`, którą `vite.config.ts`
przekazuje jako `base`. Lokalnie (`npm run dev`) działa `base = '/'`.

## Struktura projektu

- `src/engine/` – czysta logika gry (karty, zasady, punktacja, licytacja SAYC, AI, stan rozdania).
- `src/worker/` – Web Worker liczący ruchy botów i podpowiedzi.
- `src/components/` – komponenty interfejsu (stół, karty SVG, panele).
- `tests/` – testy jednostkowe (Vitest).

## Uwagi

- Aplikacja nie wymaga serwera ani konta – wszystko działa lokalnie w przeglądarce.
- Jeśli przeglądarka nie obsłuży Web Workera, silnik automatycznie przełączy się na tryb awaryjny
  (obliczenia w wątku głównym).
