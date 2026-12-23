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

### Z-049 – Přepsaný řádek může přesáhnout okraj stránky bez upozornění

- **Dopad:** když se řádek na stránce (původní i přidaný) dvojklikem přepíše na text, který se do šířky stránky nevejde, jeho konec není vidět a program nic neřekne. V dokumentu je text celý, jde ho zkrátit nebo vrátit Zpět. U vložení a přetažení přidaného textu a u buněk tabulky program upozorní.
- **Závažnost:** nízká.
- **Návrh:** ukázat stejné upozornění jako u buňky tabulky, když řádek přesáhne okraj víc než před úpravou.
- **Patří k:** [006](006-prepsani-textu.md), [020](020-pridani-textu.md).
- **Zjištěno:** 2026-12-23 při opravě Z-040.
- **Stav:** čeká na rozhodnutí vlastníka (007 upozornění popisuje jen u hranice vnořeného objektu a test u běžného řádku hlídá, že žádné není).

## Údržba kódu

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).
