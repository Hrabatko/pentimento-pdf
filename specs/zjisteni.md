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

### Z-014 – Dokument PDF/A nejde uložit s heslem

- **Zjištěno:** 2026-12-22 při opravě Z-011, ověřeno pokusem.
- **Dopad:** PDF/A je formát pro archivaci (některé faktury a úřední dokumenty). Heslo v dialogu nastavit jde, ale uložení pak skončí obecnou hláškou, že soubor nejde uložit; důvod program neřekne. Dokument se nepoškodí, po Zpět nebo odstranění hesla se uložit dá.
- **Závažnost:** střední.
- **Příčina:** norma PDF/A šifrování zakazuje, a knihovna pdf-lib proto takový dokument zašifrovat odmítne.
- **Návrh:** (a) při nastavení hesla upozornit, že soubor přestane být PDF/A, a po souhlasu označení PDF/A odstranit; nebo (b) heslo u PDF/A nenabídnout a vysvětlit proč. Doporučení: (a).
- **Patří k:** [005](005-heslo.md).
- **Stav:** čeká na rozhodnutí vlastníka (chování není ve specifikaci).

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
