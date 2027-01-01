# Vývoj

Jak projekt připravit, spustit a otestovat. Technologie viz [specifikace 001](../specs/001-technologie.md), knihovny viz [závislosti](zavislosti.md).

## Potřebné nástroje

| Nástroj       | Verze                 | Odkud                                                        | Poznámka                                                                         |
| ------------- | --------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Node.js (LTS) | 26.15.1 (npm 11.21.3) | `winget install --id OpenJS.NodeJS.LTS -e --version 26.15.1` | nainstalováno 2026-11-05, aktualizováno 2026-12-28, v `C:\Program Files\nodejs\` |
| Git           | 2.56.1                | už nainstalovaný (`C:\Program Files\Git`)                    | místní historie verzí, viz „Verze (git)“ níže                                    |
| Google Chrome | 156                   | už nainstalovaný                                             | cílový prohlížeč; používají ho i testy UI                                        |

Ostatní nástroje (TypeScript, Vite, Biome, Playwright) se instalují do projektu příkazem níže.

**PowerShell a npm:** na Windows Home je ve výchozím nastavení zakázané spouštění skriptů, takže příkaz `npm` v PowerShellu skončí chybou „running scripts is disabled“. Místo něj používej `npm.cmd`, nebo příkazový řádek (cmd). Nastavení zabezpečení Windows kvůli tomu neměň.

Po instalaci Node.js fungují příkazy `node` a `npm.cmd` až v nově otevřeném okně terminálu.

## Příprava (jednou, nebo po smazání `node_modules`)

```
npm.cmd ci
```

Nainstaluje přesně verze z `package-lock.json`.

## Běžné spuštění (pro používání)

Dvojklik na **`spustit.cmd`** v kořeni projektu (od specifikace 014). Skript:

1. sestaví aktuální verzi aplikace (`npm.cmd run build`) a program (`npm.cmd run build:electron` — hlavní proces a most z `electron/` do `dist-electron/`);
2. spustí **program Pentimento PDF** přímo ze složky projektu, bez instalace (Electron z `node_modules`).

Server ani Chrome už potřeba nejsou. **Ukončení:** zavřít okno programu. Během práce ve větvi se spustí rozpracovaná verze (v liště „(rozpracovaná)“). Totéž udělá `npm.cmd run program`.

**Otevírání z Průzkumníku bez instalace** (015): soubory přetažené na `spustit.cmd` se otevřou v záložkách programu, i když už běží. V tom případě se nic nesestavuje, použije se poslední sestavení.

Program (`electron/main.ts`) načítá aplikaci z vlastní adresy `app://pentimento/` (soubory z `dist/`, bezpečný převod adresy na soubor v `electron/app-files.ts`). Okno nemá přístup k Node.js (`contextIsolation`, `sandbox`), nesmí nikam přesměrovat ani otevírat nová okna, nepovolí žádná oprávnění a nic nenačte z internetu. Testy programu jsou v `tests/program/` (Playwright spouští Electron nad `dist-e2e/` přes proměnnou `PENTIMENTO_WEB_DIR`; ta funguje jen u programu spuštěného ze složky, ne v nainstalovaném).

Instalace přes Chrome (013) je ve specifikaci 014 zrušená (service worker, manifest, položka „Nainstalovat jako aplikaci…“ a otevírání přes Chrome jsou odstraněné). Ikony: návrhy `public/icons/*.svg`, PNG se vykreslí `node scripts/generate-icons.ts`; `icon-512.png` je ikona okna programu, `icon.ico` ikona zástupců, instalátoru a Otevřít v programu. Pozůstatky 013 (ikony pro Chrome, oznámení nové verze přes service worker) jsou odstraněné (úklid 2026-11-17).

## Instalátor

Dvojklik na **`sestavit-instalator.cmd`** sestaví aplikaci, program a instalátor **MSI** `release/Pentimento PDF X.Y.Z.msi` (electron-builder s WiX, nastavení v `electron-builder.yml`). Číslo verze je v `package.json` a musí odpovídat `APP_VERSION` v `src/core/app-info.ts` (hlídá test).

- **Zkušební sestavení** má vlastní složku `release-trial/`: ukládají do ní `npm.cmd run installer`, `package` a `store` i ověření `verify` (to je balí příkazem `npm.cmd run trial` bez komprese, aby na ně nečekalo: instalátor 11 s místo 99 s). Ve složce `release/` tak zůstávají jen hotové věci (instalátor ze `sestavit-instalator.cmd`, balíček pro Store ze `store:release`) a zkušební je nepřepíšou.
- Instalátor jedním klikem, jen pro aktuálního uživatele (do `%LOCALAPPDATA%\Programs`), bez práv správce; zástupci v nabídce Start a na ploše. Novou verzi jde nainstalovat přes starou i se stejným číslem verze. Data programu (podpisy, nastavení) jsou v `%APPDATA%\Pentimento PDF` a odinstalace je nemaže.
- **Soubor programu je nezměněný `electron.exe`** (jen přejmenovaný; `asar: false`, `win.signAndEditExecutable: false`). Inteligentní řízení aplikací ve Windows 11 pustí nepodepsaný program, jen když ho zná; upravený soubor by zablokovalo. Hlídá to test (`tests/package/msi.spec.ts`). Proto MSI, ne NSIS: instalátor MSI spouští Instalační služba Windows.
- „Otevřít v programu“ doplní do projektu WiX háček `installer/msi-project.ts` (záznamy z `installer/open-with.ts`, jen `HKCU`); výchozí program pro PDF nemění (vestavěné `fileAssociations` electron-builderu by ho měnily).
- Kontrola projektu MSI (ICE) je vypnutá (`-sval`): bez práv správce ji Windows nedovolí spustit.
- Ikona `public/icons/icon.ico` se vykreslí s ostatními ikonami (`node scripts/generate-icons.ts`).
- Do programu jde jen `dist/`, `dist-electron/` a `package.json` (`files` v `electron-builder.yml`); nikdy zdrojové kódy ani `tests/data`. Hlídá to jednotkový test i test sestaveného programu.
- Při prvním sestavení si electron-builder stáhne z GitHubu balíček Electronu a nástroje pro instalátor (do mezipaměti v `%LOCALAPPDATA%\electron` a `%LOCALAPPDATA%\electron-builder`). Program sám nic nestahuje.
- Instalátor není podepsaný (placený certifikát vlastník nechce), Windows proto může varovat.
- `npm.cmd run package` sestaví jen program bez instalátoru do `release-trial/win-unpacked/`. Testy sestaveného programu a instalátoru (`npm.cmd run test:package`, `tests/package/`, `playwright.package.config.ts`) potřebují `npm.cmd run trial`; obojí spouští i `verify`. Testy instalátoru čtou jeho tabulky (`tests/package/msi-tables.ps1`), nic neinstalují.

Zástupce na plochu: pravým tlačítkem na `spustit.cmd` → Zobrazit další možnosti → Odeslat → Plocha (vytvořit zástupce). Ve vlastnostech zástupce lze nastavit „Spustit: Minimalizováno“ a ikonu.

## Spuštění pro vývoj

```
npm.cmd run dev
```

Pak otevři v Chrome **http://127.0.0.1:5173**. Změny v kódu se v prohlížeči projeví hned. Server se ukončí klávesami Ctrl+C.

Sestavená verze: `npm.cmd run build`, pak `npm.cmd run preview` a adresa **http://127.0.0.1:4173**. Testy UI (`npm.cmd run e2e`) si sestavují vlastní kopii do `dist-e2e/` a běží na portu 4174, takže se nesrazí s aplikací spuštěnou přes `spustit.cmd`.

## Testy

| Příkaz                 | Co dělá                                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run testdata` | připraví data pro testy: testovací PDF do `tests/data/` (`scripts/generate-test-pdfs.ts`) a data knihoven do `public/`      |
| `npm.cmd test`         | jednotkové testy jádra a testovacích dat (`tests/unit/`, test runner Node.js)                                               |
| `npm.cmd run e2e`      | sestaví aplikaci a otestuje UI v Chrome (`tests/e2e/`, Playwright); testy měřící čas (značka `@vykon`) běží až po ostatních |

Testovací soubory v `tests/data/` (heslo k `heslo.pdf`: `testovaci-heslo`, jen testovací): `cesky.pdf` (3 stránky různé velikosti s českým textem), `dlouhy-200-stran.pdf`, `heslo.pdf`, `poskozeny.pdf`, `neni-pdf.pdf`, `podepsany.pdf` (s vyplněným podpisovým polem, podpis není platný), `upravy-textu.pdf` (pro přepsání textu: standardní písma, ručně zapsaný obsah s TJ, otočená stránka), `podivne-zapsane.pdf` (platné, ale neobvykle zapsané stránky: obrázek přímo v obsahu, zapnuté zmenšení, písmo se závorkami v tabulce znaků), `odkaz-ve-strance.pdf` (odkaz zapsaný přímo ve stránce, název a autor; pro uložení s heslem), `obsah-a-formular.pdf` (odkazy ze stránky 1 na stránky 2 a 3 a vyplněné pole na každé stránce; pro vyjmutí, vložení a smazání stránek), `casti-radku.pdf` (řádky z tučných a barevných částí, mezery zapsané posunem, dvojitý nadpis a tabulka; pro přepsání textu), `zalozky-pdfa.pdf` (označený jako PDF/A, záložka pro každou stránku; pro smazání stránky a heslo), `formular-a-komentare.pdf` (vyplněná pole, i skrytá a bez hotového vzhledu, komentáře, poznámka a odkazy, otočená stránka; pro zobrazení polí a komentářů), `formular-k-vyplneni.pdf` (prázdný formulář se všemi druhy polí, i povinným, po znacích, s heslem a jen ke čtení, jedno pole na dvou stránkách; pro vyplňování), `skryte-udaje.pdf` (popisné údaje, tři přílohy a skripty, které v Adobe Readeru ukazují okna; pro vlastnosti dokumentu a odstranění skrytých údajů), `smlouva.pdf` (vymyšlená smlouva se jmény, firmou, adresami a čísly, i v poli, komentáři, záložce a odkazu, poslední stránka bez textu; pro skrytí citlivých údajů), `podpis-a-sken.pdf` (smlouva s logem a kresleným podpisem, stránka se stejným logem a sken se jménem, rodným číslem a telefonem; pro obdélníky a skeny ve skrytí citlivých údajů). Co přesně obsahují, popisuje `tests/data/test-data.ts`.

Testy UI nahrazují dialogy Windows pro výběr souboru a složky (Playwright je neovládá) simulací v paměti: `tests/e2e/fs-mock.ts`. Uložené soubory testy znovu načtou a zkontrolují (`tests/e2e/pdf-inspect.ts`). Skutečné dialogy ověřuje ruční test.

### Systémové testy (od 2026-12-20)

Testy celé aplikace mají tři pojistky, které hlídají i to, na co se jednotlivý test neptá:

- **Nečekané chyby** (`tests/support/error-watch.ts`): test neprojde, když aplikace nebo hlavní proces programu ohlásí jakoukoliv chybu. Testy proto berou `test` z `tests/e2e/test.ts` nebo `tests/program/test.ts`, ne přímo z Playwrightu (hlídá jednotkový test). Chybu, kterou test vyvolá schválně, povolí `errorWatch.allow(/…/)`.
- **Náhodné klikání** (`tests/e2e/random-walk.spec.ts`, `tests/support/walk.ts`): desítky náhodných kroků za sebou – prohlížení, stránky, vložení PDF i obrázků, přepsání a přidání textu, podpis (i jeho pozdější posunutí a smazání), heslo, rozdělení, vyjmutí, rozpoznání textu ve skenu (jen v některých procházkách, trvá několik sekund), uložení a znovuotevření. Test si vede vlastní model dokumentu (`walk-model.ts`; uložené soubory porovnává `walk-files.ts` i se stránkami, texty, obrázky a heslem a hlídá, že v nich nezůstal žádný nepoužitý objekt, třeba starý text – `unused-in-file.ts`) a po každém kroku porovná okno s modelem; na konci uloží, vrátí vše zpět a znovu provede. Druhá varianta kliká bez čekání. Součástí `verify` je 6 pevných procházek.
- **Čtečka PDF ve Windows** (`tests/support/windows-reader.ts`): uložený soubor vykreslí i Windows a stránky musí vypadat stejně jako v aplikaci. Neumí soubory s heslem (AES-256); ty ověřuje ruční test v Adobe Readeru.

| Příkaz                              | Co dělá                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm.cmd run walk`                  | 20 nových náhodných procházek po 50 krocích (10 čísel, každé klidně a uspěchaně); po každé dávce práce |
| `npm.cmd run walk -- 50`            | 100 nových náhodných procházek (50 čísel); před vydáním                                                |
| `npm.cmd run walk -- opakovat 1234` | zopakuje přesně procházku číslo 1234                                                                   |

Když procházka selže, vypíše své číslo a všechny kroky; snímek okna a záznam jsou v `test-results/` (další spuštění testů je smaže). **Záznam průběhu** se nedělá u každého testu, protože stál asi šestinu času (2026-12-26): test, který selže, se hned pustí podruhé a zaznamená se až druhý pokus. Ověření neprojde, ani když druhý pokus vyjde. Záznam takového občasného selhání se získá opakováním: `npx.cmd playwright test --project=ui -g "název testu" --repeat-each=50 --trace=retain-on-failure`. Nalezená chyba dostane vlastní test. **Test, který jednou spadne a podruhé projde, se neodkládá:** hned se prohlédne záznam a hledá příčina (klávesa End, která se v testu 16. 11. jednou ztratila, byla podle všeho skutečná chyba programu opravená až ve verzi 1.2.0).

Před `dev` a `build` se automaticky zkopírují pomocná data pdf.js do `public/pdfjs/` a knihovna pro rozpoznání textu s jazykovými daty do `public/tesseract/` (`npm.cmd run pdfjs-assets`), aby se nic nenačítalo z internetu.

## Kontroly kvality

| Příkaz               | Co dělá                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `npm.cmd run check`  | typová kontrola (`tsc`, strict) a Biome (formát + lint, varování = chyba) |
| `npm.cmd run format` | automaticky opraví formátování a seřadí importy                           |
| `npm.cmd run verify` | **vše najednou:** testovací data, kontroly, jednotkové testy a testy UI   |

Před předáním každé změny musí `npm.cmd run verify` projít.

**Jak dlouho to trvá** (2026-12-26, zrychleno na podnět vlastníka): celá sada po dávce práce včetně 20 nových náhodných procházek 4,5 minuty (dřív se 100 procházkami 11,5 minuty), když instalátory a procházky běží zároveň. Víc testů najednou se nepouští: ušetřilo by to málo a testy citlivé na čas by selhávaly bez důvodu.

Typová kontrola běží třikrát: celý projekt, jádro bez prohlížeče a Node.js (`tsconfig.core.json`) a rozhraní bez Node.js (`tsconfig.ui.json`). Porušení pravidla „jádro nepoužívá rozhraní“ tak vyjde najevo hned; zakázané importy hlídá i `tests/unit/core/layers.test.ts`.

**Poškozené dokumenty** (`tests/unit/text/damaged-content.test.ts`): při každém běhu se zkusí 60 náhodně poškozených verzí každého z vybraných testovacích souborů. Víc jich vyzkouší proměnná `DAMAGED_DOCUMENTS` (v PowerShellu `$env:DAMAGED_DOCUMENTS = "1000"`); hodí se po změně čtení PDF.

**Kontroly na GitHubu** (od 2026-12-22): úloha „Kontroly“ (`.github/workflows/checks.yml`) po každém nahrání do `main` spustí na čistém počítači s Windows kontrolu kódu, jednotkové testy, testy aplikace a testy programu. Nesestavuje instalátor ani balíček pro Store a neměří rychlost (sdílené počítače jsou pomalé). Nic nezveřejňuje. Když neprojde, GitHub pošle e-mail; výsledek je na stránce **Actions**. U neúspěšných testů aplikace a programu je tam 7 dní ke stažení i záznam průběhu (**Artifacts → test-results**; otevře ho `npx.cmd playwright show-trace <soubor trace.zip>`). Nenahrazuje `npm.cmd run verify` před předáním.

## Verze (git)

Projekt má od 2026-11-11 místní git (větev `main`, bez vzdáleného úložiště — nic se nikam neodesílá). Claude Code po každém ověřeném kroku vytvoří commit. Vygenerovaná testovací PDF se neverzují (při každém generování se mírně liší); po obnovení projektu je vytvoří `npm.cmd run testdata`.

| Příkaz                                     | Co dělá                                                    |
| ------------------------------------------ | ---------------------------------------------------------- |
| `git log --oneline`                        | seznam uložených verzí, nejnovější nahoře                  |
| `git status`                               | které soubory se od poslední verze změnily                 |
| `git diff`                                 | co přesně se změnilo                                       |
| `git restore --source=<verze> -- <soubor>` | vrátí jeden soubor do stavu dané verze (číslo z `git log`) |

Návrat celého projektu ke starší verzi raději přes Claude Code („vrať projekt na verzi …“) — zahazuje práci, proto se vždy nejdřív zeptá.

Git není záloha mimo počítač: historie je ve skryté složce `.git` uvnitř projektu. Zálohu celé složky (včetně `.git`) dělej dál jako dosud.

## Vydání verze

Každý dokončený milník (po ručním testu vlastníka a sloučení do `main`) dostane novou verzi. Od 1.0.0 (016) vychází každá verze v Microsoft Storu; uživatelé ji dostanou automaticky přes Store. Kroky označené **(vlastník)** dělá vlastník sám (jeho účet v Partner Center); ostatní dělá Claude Code.

### Číslo verze

Tvar `X.Y.Z` (sémantické verzování):

- **oprava chyby** bez nové funkce → zvýší se poslední číslo (1.0.0 → **1.0.1**);
- **nová funkce** (milník) → zvýší se prostřední číslo a poslední se vynuluje (1.0.1 → **1.1.0**);
- **velká změna**, kvůli které se program chová jinak (např. konec podpory starších dat) → první číslo (→ 2.0.0); jen po rozhodnutí vlastníka.

Plán podle roadmapy: přidání textu (M18) = 1.1.0, obrázky do PDF (M17) = 1.2.0 (obojí vydáno ve Storu jako 1.2.0, 2026-12-20), opravy nalezené systémovými testy = 1.2.1 a 1.2.2 (1.2.1 do Storu nešla), opravy z revizí kódu = 1.2.3 až 1.2.5, zobrazení polí a komentářů, vlastnosti dokumentu a skrytí citlivých údajů (M19 až M21) = 1.3.0, přehlednější skrývání údajů a vyplňování formulářů (M22 a M23) = 1.4.0, úprava odstavce (M5) = 1.5.0, záložky (M16) = 1.6.0. Další milníky dostanou číslo podle pořadí, ve kterém budou hotové. Balíček pro Store má verzi o čtyřech číslech, electron-builder z `X.Y.Z` udělá `X.Y.Z.0` (Store vyžaduje poslední číslo 0). Každá verze nahraná do Storu musí být vyšší než předchozí — stejné číslo dvakrát nejde.

### 1. Příprava (Claude Code)

1. **Změny:** v `CHANGELOG.md` přesunout položky z „Nevydáno“ pod nový nadpis `### X.Y.Z – Název (Mn)`; pod „Nevydáno“ zůstane „Zatím nic.“ Totéž v anglickém `CHANGELOG.en.md`.
2. **Číslo verze** na všech místech: `package.json`, `package-lock.json` (u `pentimento-pdf`, dvakrát nahoře) a `src/core/app-info.ts` (`APP_VERSION`, zobrazuje ho „⋯ → O programu“). Shodu hlídá test.
3. **Kontrola knihoven:** `npm.cmd run deps:check` (viz „Údržba knihoven“); bezpečnostní chyby v knihovnách programu se opraví před vydáním.
4. **Texty pro Store:** do [`docs/microsoft-store.md`](microsoft-store.md) doplnit „Novinky ve verzi X.Y.Z“ česky i anglicky (jedna až tři věty z CHANGELOGu). Když se změnil vzhled nebo přibyla viditelná funkce, nové snímky obrazovky: `npm.cmd run store:screenshots`; jinak se staré nechají.
5. **Ověření:** `npm.cmd run walk -- 50` (100 nových náhodných procházek) a `npm.cmd run verify` — sestaví i instalátor MSI a zkušební balíček pro Store a otestuje je.
6. **Commit** „Vydání X.Y.Z – …“ v `main` a značka `git tag -a vX.Y.Z -m "…"`.
7. **Balíček pro Store:** `npm.cmd run store:release` v `main` bez neuložených změn → `release\store\Pentimento PDF X.Y.Z.appx`. Jinde příkaz sestavení odmítne, aby balíček neukazoval „(rozpracovaná)“ (chyba verze 1.0.0, 2026-11-19). Zkušební balíček z `npm.cmd run store` (součást `verify`, složka `release-trial\store`) se do Storu nenahrává.
8. **GitHub:** `node scripts/public-check.ts` musí projít (kontroluje soubory i commity, zprávy a značky, které na GitHubu ještě nejsou); potom **jen s výslovným souhlasem vlastníka** nahrát `main` i značku (`git push origin main` a `git push origin vX.Y.Z`). Pak na stránce **Actions** počkat, až projde úloha „Kontroly“.

### 2. Odeslání do Storu (vlastník)

Přesné názvy tlačítek v Partner Center se mohou lišit.

1. <https://partner.microsoft.com/dashboard> → **Apps and games** → **Pentimento PDF** → u posledního odeslání **Update** (založí nové odeslání jako kopii předchozího — vyplněné údaje zůstanou).
2. **Packages:** nahrát nový `release\store\Pentimento PDF X.Y.Z.appx` a starý balíček ze seznamu odebrat.
3. **Store listings:** v češtině i angličtině vyplnit **What's new in this version** (text z `docs/microsoft-store.md`); případně vyměnit snímky obrazovky.
4. Ostatní části (cena, vlastnosti, věková kategorie, `runFullTrust`) se nemění — jen zkontrolovat, že u nich svítí „Complete“.
5. **Submit for certification.** Schválení trvá obvykle 1–3 pracovní dny. Když Store balíček odmítne, pošli Claude Code přesný text důvodu.

### 3. Po schválení

1. Store novou verzi uživatelům nabídne a nainstaluje sám (zpravidla do jednoho dne od zveřejnění; ručně: Microsoft Store → Knihovna → Získat aktualizace).
2. **(vlastník) Krátký test aktualizace:** v programu ze Storu „⋯ → O programu“ ukazuje novou verzi, uložené podpisy i nastavení (vzhled, jazyk) zůstaly a nová funkce funguje.
3. Claude Code zapíše výsledek do checklistu milníku v `docs/testovani/` a specifikaci přepne na `hotovo`.

### Oprava chyby ve vydané verzi

Když se ve verzi ze Storu najde chyba: oprava ve vlastní větvi (např. `oprava-…`) s testem, který chybu zachytí, ruční test vlastníka, sloučení do `main` a vydání s vyšším posledním číslem (např. 1.1.1) stejným postupem. Rozpracovaný milník v jiné větvi se tím nezdržuje.

### Značky

K vydané verzi se jde vrátit podle značky (`git tag` je vypíše). V novém gitu (od 2026-11-17, 016) je první značka `v1.0.0`; značky starších verzí (`v0.5.0`–`v0.12.1`) jsou jen v soukromém archivu `D:\pentimento-pdf-archiv`.

## Údržba knihoven

Rozhodnutí vlastníka 2026-11-20. Program otevírá cizí PDF (nedůvěryhodné soubory), proto záleží na bezpečnostních opravách knihoven, které je čtou (pdf.js, pdf-lib), a Electronu (zabudovaný Chromium; opravy dostávají jen poslední tři hlavní verze, nová vychází zhruba každé dva měsíce).

- **Měsíční kontrola na GitHubu:** úloha „Kontrola knihoven“ (`.github/workflows/dependency-check.yml`) běží 1. dne v měsíci, spustí `scripts/dependency-report.ts` (`npm outdated` a `npm audit`) a když něco najde, založí issue „Kontrola knihoven RRRR-MM“ s českým přehledem. GitHub o něm pošle vlastníkovi e-mail. Nic nemění ani neinstaluje. Když se kontrola nepovede (např. výpadek serveru npm), úloha skončí chybou a GitHub pošle e-mail o neúspěšné úloze; pak ji stačí spustit znovu. Ručně: na GitHubu **Actions → Kontrola knihoven → Run workflow**; místně `npm.cmd run deps:check`.
- **Před každým vydáním** (oddíl „Vydání verze“) se kontrola spustí taky.
- **Upozornění GitHubu (Dependabot alerts)** jsou zapnutá: e-mail hned, když se v některé knihovně objeví bezpečnostní chyba. Automatické pull requesty (Dependabot updates) se nezapínají — cizí úpravy se nepřijímají.
- **Opravy Chromia v Electronu** kontrola neukáže: při každé údržbě a před vydáním projít poznámky k novějším verzím Electronu a podle čísla Chromia i <https://chromereleases.googleblog.com/> (od 2026-12-28).
- **Každou aktualizaci schvaluje vlastník** (i drobnou): Claude Code přečte hlášení, navrhne, co aktualizovat a proč (bezpečnost, v programu / jen vývojový nástroj, drobná / hlavní verze), a čeká na souhlas.
- **Postup aktualizace:** vlastní větev (např. `udrzba-2026-12`), přesné verze v `package.json`, `npm.cmd run verify`, aktualizovat `docs/zavislosti.md` (přehled licencí v programu se vytvoří sám), CHANGELOG česky i anglicky, ruční test vlastníka, sloučení do `main`.
- **Vydání:** bezpečnostní oprava knihovny v programu (Electron, pdf.js, pdf-lib…) = hned technická verze se zvýšeným posledním číslem (např. 1.0.2) postupem „Vydání verze“; ostatní aktualizace se přibalí k nejbližší verzi s novou funkcí. Aktualizace jen vývojových nástrojů vydání nepotřebují.
- Naplánované úlohy GitHub vypne po 60 dnech bez změn v repozitáři (pošle e-mail); znovu se zapnou na stránce úlohy tlačítkem **Enable workflow**.
