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
- **Dopad:** po otevření souboru chráněného heslem a jeho uložení zmizí název, autor a další popisné údaje dokumentu (Reader je ve Vlastnostech dokumentu neukáže). Obsah stránek ani heslo se nemění.
- **Závažnost:** střední.
- **Návrh:** knihovna pdf-lib při načtení s heslem zahodí odkaz na slovník popisných údajů (/Info); program si ho musí převzít sám a při uložení vrátit.
- **Patří k:** [021](021-vlastnosti-dokumentu.md), dávka 1 (poznámka 2026-12-21).

### Z-002 – Písmo s tabulkou znaků obsahující složené závorky

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** některé programy zapisují do tabulky znaků písma (ToUnicode) i bloky ve složených závorkách `{…}`. Program takovou tabulku nepřečte a s písmem zachází, jako by ji nemělo; řádky v tomto písmu pak většinou nejde přepsat (program to odmítne, dokument nepoškodí). Vzácné. Ověřeno pokusem 2026-12-22.
- **Závažnost:** nízká.
- **Návrh:** při čtení tabulky znaků bloky `{…}` přeskočit a číst jen části se znaky (bfchar, bfrange).
- **Patří k:** [006](006-prepsani-textu.md) (čtení písem).

### Z-003 – Obrázek vložený přímo do obsahu stránky, jehož data obsahují „EI“

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** některé starší programy a skenery vkládají malé obrázky přímo do obsahu stránky. Když data takového obrázku náhodou obsahují znaky „EI“ mezi mezerami (nebo nulovými bajty), program určí konec obrázku špatně a zbytek stránky přečte chybně. Většinou pak přepsání textu na té stránce odmítne; chybný zápis je velmi nepravděpodobný, ale není vyloučený. Vzácné. Ověřeno pokusem 2026-12-22 (stránka se odmítla).
- **Závažnost:** nízká.
- **Návrh:** jako pdf.js — za nalezeným „EI“ ověřit, že obsah stránky dál platně pokračuje, a jinak hledat další výskyt; když obrázek uvádí svou délku (/L z PDF 2.0), použít ji.
- **Patří k:** [006](006-prepsani-textu.md), [007](007-text-ve-vnorenych-objektech.md) (čtení obsahu stránky).

## Údržba kódu

### Z-004 – Paměť pro Zpět u velkých souborů

- **Zjištěno:** 2026-12-21, revize kódu (neověřeno měřením).
- **Dopad:** každý krok Zpět si pamatuje celý dokument a kroků je nejméně 50. U velkého souboru (např. sken o desítkách MB) to může zabrat hodně paměti a program zpomalit nebo shodit.
- **Závažnost:** střední, jen u velkých souborů; zatím se neprojevilo.
- **Návrh revize:** omezit historii velikostí v paměti. To je v rozporu s kritériem [003](003-stranky.md) „nejméně 50 kroků zpět“. Možnosti: limit jen pro velké soubory (u běžných dál 50 kroků), nebo pamatovat si jen změněné části (složité).
- **Stav:** čeká na rozhodnutí vlastníka (změna kritéria 003); před rozhodnutím změřit skutečnou spotřebu paměti.

### Z-005 – Oddělení jádra od rozhraní hlídá jen pravidlo

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. Pravidlo „`src/core/` neimportuje nic z `src/ui/` a nepoužívá `document`/`window`“ dnes nekontroluje žádný nástroj; porušení by se poznalo až při testu jádra v Node.js. Stejně tak nic nehlídá opačný směr: `src/ui/` by omylem mohlo použít funkce Node.js, které v okně programu nejsou.
- **Závažnost:** nízká.
- **Návrh:** rozdělit typovou kontrolu (jádro bez prohlížečových typů i bez Node.js, rozhraní bez Node.js) a přidat test, že `src/core/` neimportuje nic ze `src/ui/` ani `electron/`; spouští se v `npm.cmd run verify`.
- **Patří k:** nic (kvalita kódu).

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).

### Z-007 – Automatické kontroly na GitHubu

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. Kontroly (`npm.cmd run verify`) běží jen na počítači vlastníka; GitHub dnes spouští jen měsíční kontrolu knihoven.
- **Závažnost:** nízká.
- **Návrh:** úloha na GitHubu, která při každém nahrání do `main` spustí kontrolu kódu a jednotkové testy (případně i testy UI ve Windows). Pro veřejné úložiště zdarma; nahraje se až s dalším nahráním po souhlasu vlastníka.
- **Patří k:** nic (kvalita kódu).

## Pokrytí testy

Slepá místa testů, která pojmenovala revize kódu 2026-12-21 (doplněno 2026-12-22). Ostatní její připomínky k testům jsou hotové ve verzi 1.2.3: posouvání a mazání podpisu v náhodném klikání, kombinace podpis + přepsání řádku, otočený sken + rozpoznání textu, klávesy v poli „Přidat text“ a dotaz při zavření po přepnutí jazyka.

### Z-008 – „Zlé“ vstupy pro čtení obsahu stránky

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** čtení obsahu stránky se testuje hlavně na správně zapsaných PDF. Chyby jako Z-002 a Z-003 proto testy nenašly a projeví se až u cizích dokumentů.
- **Závažnost:** nízká.
- **Návrh:** sada schválně podivných, ale platných zápisů (obrázek s „EI“ v datech, tabulka znaků se závorkami, komentáře uvnitř polí a slovníků, stránka z více částí bez uzavřeného `q/Q`) a náhodně poškozené vstupy: program je smí odmítnout, ale nesmí spadnout, zacyklit se ani zapsat něco jiného, než měl.
- **Patří k:** společně se Z-002 a Z-003; hodí se před úpravou odstavce ([018](018-uprava-odstavce.md)), která stejné čtení používá.

### Z-009 – Obrázky a víc souborů najednou ve skutečném programu

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** většina testů běží ve webové verzi s napodobenými soubory. Ve skutečném programu nic nezkouší otevření a vložení obrázku ani přetažení více souborů najednou; chybu v propojení s Windows by našel až ruční test.
- **Závažnost:** nízká.
- **Návrh:** pár testů v `tests/program/`: obrázek přes Otevřít, přes „Otevřít v programu“ a přetažením, vložení obrázku do dokumentu, přetažení více souborů.
- **Patří k:** [019](019-obrazky-do-pdf.md), [014](014-klasicky-instalator.md) (jen testy).

### Z-010 – Rozpoznání textu v náhodném klikání

- **Zjištěno:** 2026-12-22 při procházení revize.
- **Dopad:** náhodné klikání zkouší všechny hlavní funkce kromě rozpoznání textu (OCR), takže jeho kombinace s otáčením, podpisem nebo přepsáním textu hlídají jen jednotlivé testy.
- **Závažnost:** nízká.
- **Návrh:** přidat krok „rozpoznat text“ na stránce se skenem a kontrolu, že hledání slovo najde na správném místě. Rozpoznání trvá několik sekund, proto jen občas.
- **Patří k:** [008](008-rozpoznani-textu-ocr.md) (jen testy).
