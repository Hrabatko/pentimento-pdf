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

### Kontrola oprav po nezávislé revizi

Z-041 až Z-048: zjištěno 2026-12-23 kontrolou stavu `main` po čtyřech dávkách oprav (druhé čtení nezávislé revize), tentýž den ověřeno vlastním pokusem. Podle kontroly byly všechny chyby už ve verzi 1.2.4. Pořadí určí vlastník.

### Z-041 – Skrytá vrstva se po vyjmutí, rozdělení nebo vložení stránky ukáže

- **Dopad:** PDF může mít vypnuté vrstvy (interní poznámka, jiná jazyková verze, vodoznak). Po vyjmutí, rozdělení nebo vložení do jiného PDF je jejich obsah vidět a vytiskne se. Smazání stránek vrstvy nemění.
- **Závažnost:** vysoká (ukáže, co mělo být skryté), ale jen u dokumentů s vypnutými vrstvami.
- **Návrh:** nastavení vrstev použitých na stránce přenést do nového i cílového dokumentu. Text ve vypnuté vrstvě zároveň nenabízet k úpravě; dnes se nabízí, i když není vidět.
- **Patří k:** [003](003-stranky.md), [004](004-slouceni-rozdeleni.md), [006](006-prepsani-textu.md).

### Z-042 – Úprava řádku změní průhlednost a další vlastnosti jeho částí

- **Dopad:** řádek s částí zesvětlenou průhledností (běžné v PDF z webových stránek) se upravuje jako celek a po úpravě má jeden vzhled. Totéž platí pro barvu obrysu písma, horní index stejné velikosti a části s jinými rozestupy nebo zúžením.
- **Závažnost:** střední; jde to vrátit.
- **Návrh:** části s jinou hodnotou upravovat zvlášť, stejně jako u barvy výplně (Z-018). U rozestupů nechat rezervu, Word je mírně mění i v běžném řádku.
- **Patří k:** [006](006-prepsani-textu.md); stejné porovnání bude potřebovat [018](018-uprava-odstavce.md).

### Z-043 – Zavření okna během běžící akce se nezeptá a výsledek je pryč

- **Dopad:** kdo zavře okno během rozpoznávání textu nebo otáčení mnoha stránek, přijde bez dotazu o výsledek; u dlouhého skenu to jsou minuty práce. Rozdělení může skončit jen s částí souborů (to jen průchodem kódem). Původní soubor se nepoškodí.
- **Závažnost:** střední.
- **Návrh:** zeptat se i tehdy, když nějaká akce běží nebo čeká.
- **Patří k:** [003](003-stranky.md), [008](008-rozpoznani-textu-ocr.md), [017](017-neulozene-zmeny.md).

### Z-044 – Dvojitý text rozdělený pokaždé jinak se po úpravě překryje

- **Dopad:** když je tentýž text nakreslený dvakrát a každá vrstva je jinak rozdělená na kusy, upraví se jen jedna a starý text zůstane pod novým.
- **Závažnost:** nízká; skutečný dokument s tímto zápisem není znám.
- **Návrh:** porovnávat i celé řádky, nejen jednotlivé kusy.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-045 – Po změně pořadí stránek nesedí jejich popisky

- **Dopad:** dokument s vlastním číslováním (i, ii, 1, A-1) ukáže po smazání, přesunu nebo vložení stránky v Readeru popisky u jiných stránek. Obsahu se to netýká; náš program popisky nezobrazuje.
- **Závažnost:** nízká.
- **Návrh:** popisky při změně stránek přepočítat.
- **Patří k:** [003](003-stranky.md).

### Z-047 – Svislá čára na stránce neoddělí buňky, když je text ve vnořeném objektu

- **Dopad:** sousední buňky takové tabulky se upravují jako jeden řádek (jako Z-037).
- **Závažnost:** nízká.
- **Návrh:** čáry z nadřazeného obsahu předat i při čtení vnořeného objektu.
- **Patří k:** [006](006-prepsani-textu.md), [007](007-text-ve-vnorenych-objektech.md).

### Z-048 – Vložený odkaz nebo poznámka si nechá číslo ze struktury původního dokumentu

- **Dopad:** v cílovém dokumentu může číslo ukazovat na jinou část struktury. Týká se jen předčítání.
- **Závažnost:** nízká.
- **Návrh:** číslo (`StructParent`) při kopírování vynechat, stejně jako už teď u stránky.
- **Patří k:** [003](003-stranky.md), [004](004-slouceni-rozdeleni.md).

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

### Z-046 – Rychlost čtení stránek s mnoha stejnými texty a hledání skenů

- **Zjištěno:** 2026-12-23 kontrolou oprav po nezávislé revizi, ověřeno měřením.
- **Dopad:** stránka s 8 000 stejnými buňkami se čte asi 0,75 s (2 000 buněk 0,06 s); podle kontroly to ve verzi 1.2.4 bylo 0,07 s. Hledání skenů po každé změně prochází celý dokument najednou: 100 hustých stránek trvá asi 1,6 s a okno mezitím nereaguje.
- **Závažnost:** nízká; běžných dokumentů se to skoro netýká.
- **Návrh:** dvojitý text hledat podle polohy; hledání skenů průběžně přerušovat a výsledky nezměněných stránek si pamatovat.
- **Patří k:** [006](006-prepsani-textu.md), [008](008-rozpoznani-textu-ocr.md).

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).
