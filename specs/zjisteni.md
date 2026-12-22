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

### Z-001 – Soubor s heslem ztratí po otevření popisné údaje

- **Zjištěno:** 2026-12-21 při opravách z revize kódu.
- **Dopad:** jen u souborů s heslem v novějším zápisu (tabulka objektů jako proud, tak ukládá i tento program; starší zápis je v pořádku, ověřeno 2026-12-22): po otevření a uložení zmizí název, autor a další popisné údaje dokumentu (Reader je ve Vlastnostech dokumentu neukáže). Obsah stránek ani heslo se nemění.
- **Závažnost:** střední.
- **Návrh:** knihovna pdf-lib při načtení s heslem zahodí odkaz na slovník popisných údajů (/Info); program si ho musí převzít sám a při uložení vrátit.
- **Upřesnění 2026-12-22** (druhá revize kódu, ověřeno pokusem): pdf-lib čte soubor dvakrát; při prvním čtení odkaz na popisné údaje zná, při druhém (dešifrování) ho ztratí. Údaje samotné v dokumentu zůstanou, stačí vrátit odkaz z prvního čtení v `prepareForEditing`.
- **Patří k:** [021](021-vlastnosti-dokumentu.md), dávka 1 (poznámka 2026-12-21).

### Z-011 – Uložení s heslem nezašifruje některé texty

- **Zjištěno:** 2026-12-22 při ověřování druhé revize kódu (revize sama ho neuvádí).
- **Dopad:** odkaz nebo poznámka zapsané přímo v objektu stránky (ne jako samostatný objekt) po uložení s heslem přestanou fungovat (adresa odkazu je prázdná, i po novém otevření v programu) a jejich text jde ze souboru přečíst bez hesla. Totéž platí pro texty v hlavním objektu dokumentu (např. jazyk) a v objektech s jiným číslem generace než 0 (starší, vícekrát upravované soubory). Text a obrázky na stránkách jsou zašifrované správně.
- **Závažnost:** vysoká (ztráta odkazu, text čitelný bez hesla), ale jen u části dokumentů.
- **Příčina:** pdf-lib 2.11.1 (nejnovější) šifruje jen proudy; texty v objektech, které zapisuje samostatně (stránka, katalog, generace jiná než 0), nechá nezašifrované a čtečka je pak „dešifruje“ na nesmysl.
- **Návrh:** v `encryptDocument` tyto texty před uložením zašifrovat stejným klíčem; test přes pdf.js (odkaz, poznámka, katalog, generace 1) a kontrola, že text v souboru nejde najít.
- **Patří k:** [005](005-heslo.md).

### Z-012 – Vzácné zápisy, které program špatně přečte

- **Zjištěno:** 2026-12-22, druhá revize kódu; ověřeno pokusem.
- **Dopad:** dvě situace:
  - tabulka znaků písma (ToUnicode) má blok `{…}` jako hodnotu ve slovníku: program ji celou odmítne a text tímto písmem nejde upravit;
  - obrázek zapsaný přímo v obsahu stránky má za `ID` dvouznakový konec řádku, uvedenou délku a v datech `EI` s nejméně třemi platnými příkazy za ním: program určí konec obrázku moc brzy a zbytek dat čte jako obsah stránky, takže úpravu většinou odmítne, případně hledá text na jiném místě.
- **Závažnost:** nízká; ve skutečném dokumentu se zatím neobjevilo.
- **Návrh:** ve slovníku blok `{…}` číst jako prázdnou hodnotu; u obrázku zkusit konec podle délky nejdřív za jedním a pak za dvěma znaky (jen pevné přeskočení dvou znaků by rozbilo data začínající znakem LF).
- **Patří k:** [006](006-prepsani-textu.md).

## Údržba kódu

### Z-004 – Paměť pro Zpět u velkých souborů

- **Zjištěno:** 2026-12-21, revize kódu (neověřeno měřením).
- **Dopad:** každý krok Zpět si pamatuje celý dokument a kroků je nejméně 50. U velkého souboru (např. sken o desítkách MB) to může zabrat hodně paměti a program zpomalit nebo shodit.
- **Závažnost:** střední, jen u velkých souborů; zatím se neprojevilo.
- **Návrh revize:** omezit historii velikostí v paměti. To je v rozporu s kritériem [003](003-stranky.md) „nejméně 50 kroků zpět“. Možnosti: limit jen pro velké soubory (u běžných dál 50 kroků), nebo pamatovat si jen změněné části (složité).
- **Stav:** čeká na rozhodnutí vlastníka (změna kritéria 003); před rozhodnutím změřit skutečnou spotřebu paměti.

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).

### Z-013 – Drobnosti v testech a kódu z druhé revize

- **Zjištěno:** 2026-12-22, druhá revize kódu; ověřeno.
- **Dopad:** pro uživatele žádný.
- **Závažnost:** nízká.
- **Návrh:**
  - kontroly na GitHubu při selhání testů uloží `test-results/` (záznam průběhu), jinak se příčina hledá naslepo; nová akce `actions/upload-artifact`, připnutá na konkrétní verzi;
  - `damaged-content.test.ts` projde i úklid před uložením, podpis a přidání textu; kontrolu textu dělat jen u souborů, které otevře pdf.js (jiné se v programu k úpravě nedostanou). Zkouška na 2 000 poškozených souborech 2026-12-22: žádný pád;
  - `isolatePageContent` na stránce bez obsahu nezakládat zbytečné vrstvy (při uložení se už dnes odstraní).
- **Patří k:** nic (kvalita kódu).
