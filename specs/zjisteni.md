# Nevyřešená zjištění

Chyby a slabiny, které se našly (revize kódu, ruční test, náhodné klikání, práce na jiné funkci), ale ještě nejsou opravené a nemají vlastní specifikaci. Seznam založen 2026-12-22 (rozhodnutí vlastníka).

## Pravidla

- Každé zjištění má číslo `Z-NNN` (čísla se znovu nepoužívají), datum a zdroj, dopad na uživatele, závažnost, návrh řešení a kam patří.
- **Závažnost:**
  - `vysoká` – poškodí nebo prozradí data, nebo se ztratí práce;
  - `střední` – funkce nefunguje u části dokumentů nebo v určité situaci;
  - `nízká` – vzácný případ, kdy program úpravu poctivě odmítne, nebo údržba kódu bez přímého dopadu na uživatele.
- **Pořadí oprav určuje vlastník** a zapisuje se do roadmapy v [`README.md`](README.md) jako ostatní rozhodnutí o pořadí.
- Zjištění, jehož oprava by změnila akceptační kritérium nebo chování popsané ve specifikaci, má stav **čeká na rozhodnutí vlastníka**; bez jeho souhlasu se neopravuje.
- Oprava jde ve vlastní větvi (drobné opravy společně, např. `oprava-revize`) a přidá test, který před opravou selhal. Po sloučení do `main` se zjištění odsud **odstraní**; opravu popisuje `CHANGELOG.md`, případně poznámka v dotčené specifikaci.
- Zjištění, které patří k rozpracované nebo připravené specifikaci, je i v jejích „Poznámkách“; tady zůstává kvůli přehledu, dokud není opravené.

## Chyby

### Z-037 – Sousední buňky tabulky bez čar se dál nabídnou jako jeden řádek

- **Dopad:** v tabulce, která nemá svislé čáry ani ořez buněk, se blízké buňky upravují společně (např. „1500 Kč ks“). Když je mezera mezi nimi menší než mezera mezi slovy, jsou v poli slepené.
- **Závažnost:** střední, jen u části tabulek; text nezmizí a jde to vrátit.
- **Návrh:** poznat sloupce podle více řádků pod sebou. Souvisí s rozpoznáním odstavce, proto řešit až v [018](018-uprava-odstavce.md).
- **Patří k:** [006](006-prepsani-textu.md), [018](018-uprava-odstavce.md).
- **Zjištěno:** 2026-12-23 při opravě bodu 5 nezávislé revize, ověřeno pokusem.

### Z-040 – Text přidaný u pravého okraje může přečnívat ze stránky bez upozornění

- **Dopad:** když se text napíše blízko pravého okraje (hlavně velkým písmem), jeho konec skončí mimo stránku. V programu ani v tisku není vidět a hledání takový text nenajde. Text v dokumentu je celý; jde ho přetáhnout zpět na stránku nebo vrátit Zpět.
- **Závažnost:** nízká.
- **Návrh:** po vložení upozornit, že část textu je mimo stránku, podobně jako u přepsání řádku ve vnořeném objektu (006, 007). Druhá možnost: text posunout doleva, aby se vešel.
- **Patří k:** [020](020-pridani-textu.md).
- **Zjištěno:** 2026-12-23 náhodným klikáním po sloučení čtvrté dávky (opakovat: `npm.cmd run walk -- opakovat 652389007`), ověřeno na uloženém souboru. Do opravy může náhodné klikání občas skončit chybou „Nenalezeno“ ze stejného důvodu.
- **Stav:** čeká na rozhodnutí vlastníka (chování není ve specifikaci).

## Údržba kódu

### Z-039 – Zkušební sestavení přepíše hotový balíček pro Store i instalátor

- **Zjištěno:** 2026-12-23 při ověřování Z-034.
- **Dopad:** pro uživatele žádný přímý. Kontrola `verify` ukládá zkušební balíček do `release\store` pod stejným názvem jako `store:release` (a instalátor MSI do `release`). Kdo by balíček nahrával do Storu až po další práci, nahrál by rozpracovanou verzi s „(rozpracovaná)“ u čísla verze.
- **Závažnost:** nízká; stačí balíček před nahráním znovu sestavit příkazem `npm.cmd run store:release`.
- **Návrh:** zkušební sestavení ukládat do vlastní složky.
- **Patří k:** [016](016-zverejneni.md).

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).
