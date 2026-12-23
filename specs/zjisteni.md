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

### Nezávislá revize verze 1.2.4 – úprava textu

Z-015 až Z-022: zjištěno 2026-12-23 nezávislou revizí kódu a ověřeno pokusem. Doporučení: opravit společně před úpravou odstavce ([018](018-uprava-odstavce.md)), která staví na stejném kódu. Pořadí určí vlastník. Pro 018 z revize také plyne: řádek zarovnaný do bloku po úpravě zarovnání ztratí a delší text se nakreslí přes sousední tučnou část.

### Z-015 – Po úpravě části řádku se zbytek řádku posune přes ni (bod 3)

- **Dopad:** ve větě s tučnou a obyčejnou částí skočí po úpravě první části zbytek na začátek řádku a texty se překryjí; po smazání první části se zbytek posune doleva.
- **Závažnost:** vysoká.
- **Návrh:** na místě odebraného textu nechat posun stejně široký jako původní text.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-016 – V některých PDF zmizí při úpravě mezery mezi slovy (bod 4)

- **Dopad:** programy jako LaTeX zapisují mezery jen jako posun. Pole nabídne slova slepená a bez mezer je i zapíše.
- **Závažnost:** vysoká.
- **Návrh:** větší posun číst jako mezeru; běžné vyrovnání znaků mezeru vytvořit nesmí.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-017 – Sousední buňky tabulky se slepí a část textu může zmizet (bod 5)

- **Dopad:** blízké buňky se nabídnou jako jeden řádek; po úpravě text vyjede z buněk, a když má každá buňka vlastní ořez, část textu není vidět.
- **Závažnost:** vysoká.
- **Návrh:** nespojovat kusy s různým ořezem ani kusy oddělené svislou čárou; slova z PowerPointu se spojovat musí dál.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-018 – Po úpravě se změní barva textu (bod 11)

- **Dopad:** barevná část uprostřed řádku převezme barvu první části; text ve výchozí černé převezme barvu nastavenou až za ním.
- **Závažnost:** střední.
- **Návrh:** barvu částí zachovat a výchozí barvu zapsat výslovně.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-019 – Upravený text se posune u základních písem bez uvedených šířek (bod 12)

- **Dopad:** text, před kterým je ve stejném bloku jiný, se po úpravě zapíše na špatné místo. Poznámka v 006, že odhad šířky nemá na zápis vliv, neplatí.
- **Závažnost:** střední.
- **Návrh:** použít skutečné šířky 14 standardních písem.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-020 – Řádek, který začíná posunem, po úpravě uskočí doleva (bod 13)

- **Dopad:** malý posun upraveného řádku proti původnímu místu.
- **Závažnost:** střední.
- **Návrh:** začátek textu určit až za úvodním posunem.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-021 – Text nakreslený dvakrát se změní jen jednou (bod 14)

- **Dopad:** některé programy napodobují tučné písmo dvojím nakreslením. Starý text zůstane vidět pod novým i v souboru.
- **Závažnost:** střední.
- **Návrh:** poznat překrývající se kopie se stejným textem a měnit je spolu.
- **Patří k:** [006](006-prepsani-textu.md).

### Z-022 – Text písmem Symbol se nabídne jako latinka (bod 28)

- **Dopad:** místo „αβχ“ je v poli „abc“.
- **Závažnost:** nízká.
- **Návrh:** použít správnou tabulku znaků, nebo řádek označit jako neupravitelný.
- **Patří k:** [006](006-prepsani-textu.md).

### Nezávislá revize verze 1.2.4 – drobnější

Z-023 až Z-031: zjištěno 2026-12-23 nezávislou revizí kódu, ověřeno pokusem, pokud není uvedeno jinak. Pořadí určí vlastník.

### Z-023 – Měsíční kontrola knihoven hlásí „vše v pořádku“, i když neproběhla (bod 10)

- **Dopad:** pro uživatele žádný; bez spojení se serverem zpráva tvrdí, že nejsou známé žádné bezpečnostní chyby.
- **Závažnost:** střední (údržba).
- **Návrh:** poznat chybovou odpověď a skončit chybou.
- **Patří k:** údržba knihoven, `scripts/dependency-report.ts`.

### Z-024 – Ctrl+Z funguje i pod otevřeným oknem Rozdělit (bod 17)

- **Dopad:** krok zpět se provede, až když rozdělení skončí.
- **Závažnost:** nízká.
- **Návrh:** zkratky při otevřeném dialogu ignorovat.
- **Patří k:** [004](004-slouceni-rozdeleni.md).

### Z-025 – Dvojí rychlé Delete smaže i další stránky (bod 18)

- **Dopad:** při třech vybraných stránkách smaže rychlý dvojí stisk šest stránek; jde to vrátit.
- **Závažnost:** střední.
- **Návrh:** dokud mazání běží, další Delete se starým výběrem nepřijmout.
- **Patří k:** [003](003-stranky.md).

### Z-026 – Podpis vložený na právě mazanou stránku skončí na následující (bod 19)

- **Dopad:** jen když uživatel klikne podpisem hned po smazání stránky; jde to vrátit.
- **Závažnost:** nízká.
- **Návrh:** počkat na dokončení úprav a místo určit až potom.
- **Patří k:** [012](012-podpis.md).

### Z-027 – Vadné PDF se stejnou stránkou uvedenou dvakrát (bod 20)

- **Dopad:** po smazání nebo přesunu jedné z nich je druhá nečitelná.
- **Závažnost:** nízká.
- **Návrh:** druhý výskyt při otevření zkopírovat.
- **Patří k:** [003](003-stranky.md).

### Z-028 – Záměrně škodlivé malé PDF zamrazí okno (bod 23)

- **Dopad:** soubor o několika kB zablokuje okno na sekundy až desítky sekund.
- **Závažnost:** nízká.
- **Návrh:** omezit celkový počet zpracovaných vnořených objektů na stránce, nejen hloubku.
- **Patří k:** [007](007-text-ve-vnorenych-objektech.md).

### Z-029 – Soubor s názvem od 214 znaků nejde v programu přepsat (bod 24)

- **Dopad:** uložení skončí chybou; Uložit jako pod kratším názvem funguje.
- **Závažnost:** nízká.
- **Návrh:** krátký dočasný název nezávislý na původním.
- **Patří k:** [014](014-klasicky-instalator.md).

### Z-030 – Nečitelný soubor se při otevírání tiše přeskočí (bod 25, jen průchodem kódu)

- **Dopad:** otevření zamčeného souboru z Průzkumníku nic neudělá a neřekne proč.
- **Závažnost:** střední.
- **Návrh:** vypsat, které soubory se nepodařilo načíst.
- **Patří k:** [014](014-klasicky-instalator.md).

### Z-031 – Hláška u obrázku tvrdí, že aplikace neumí rozpoznat text (bod 27, jen průchodem kódu)

- **Dopad:** zavádějící text; od 008 to program umí.
- **Závažnost:** nízká.
- **Návrh:** odkázat na „Rozpoznat text“, česky i anglicky.
- **Patří k:** [006](006-prepsani-textu.md).

### Nalezeno při opravách nezávislé revize

### Z-032 – Obsah jiných stránek může zůstat ve společných seznamech dokumentu

- **Dopad:** některé programy zapisují obrázky a vnořené objekty všech stránek do jednoho společného seznamu. Po smazání stránky i ve vyjmutém PDF v něm zůstane i to, co už žádná stránka nekreslí. Po smazání stránky zůstanou v souboru také její popisky ve struktuře dokumentu a údaje v zastaralém formátu formulářů XFA (XFA jen průchodem kódu).
- **Závažnost:** vysoká (prozradí data), týká se jen části dokumentů.
- **Návrh:** ze seznamu odstranit položky, které zbylé stránky opravdu nepoužívají; když to nejde bezpečně zjistit, nechat je. Ze struktury odstranit části patřící smazané stránce.
- **Patří k:** [003](003-stranky.md), [004](004-slouceni-rozdeleni.md).
- **Zjištěno:** 2026-12-23 při opravě bodů 1 a 7 nezávislé revize, ověřeno pokusem.

### Z-033 – Skrytý popisek kolem celého vnořeného objektu po přepsání textu zůstane

- **Dopad:** starý text zůstane v souboru v popisku; popisky u samotného textu, ve zdrojích stránky a ve struktuře dokumentu už se odstraňují.
- **Závažnost:** nízká, vzácný zápis.
- **Návrh:** upravit i obsah, ve kterém je objekt nakreslený.
- **Patří k:** [006](006-prepsani-textu.md), [007](007-text-ve-vnorenych-objektech.md).
- **Zjištěno:** 2026-12-23 při opravě bodu 16 nezávislé revize, průchodem kódu.

### Nepotvrzená podezření z nezávislé revize

Zbylá dvě podezření (kontrola pravopisu, zápis na disk) jsou v Z-034.

### Z-035 – „Přidat text“ může po nečekané chybě přestat reagovat

- **Zjištěno:** 2026-12-23, nezávislá revize verze 1.2.4; potvrzeno průchodem kódu (`openNewText` v `src/ui/text-edit-mode.ts`), pokusem zatím ne.
- **Dopad:** když příprava pole skončí nečekanou chybou, další kliknutí už pole neotevře, dokud se neotevře jiný dokument. Samotná chyba se od oprav z 2026-12-23 ukáže hláškou.
- **Závažnost:** nízká.
- **Návrh:** po chybě uvolnit místo pro další pole.
- **Patří k:** [020](020-pridani-textu.md).

### Z-036 – U některých vložených písem nemusí sedět kontrola, zda písmo znak má

- **Zjištěno:** 2026-12-23, nezávislá revize verze 1.2.4 (písma CFF s vlastním číslováním znaků, CID); neověřeno.
- **Dopad:** pokud podezření platí, mohl by se po přepsání místo některého znaku nakreslit jiný nebo žádný, bez náhradního písma.
- **Závažnost:** zatím neurčená, nejdřív ověřit pokusem.
- **Návrh:** ověřit společně s opravami úpravy textu (Z-015 až Z-022).
- **Patří k:** [006](006-prepsani-textu.md).

## Údržba kódu

### Z-034 – Návrhy na pojistky z nezávislé revize

- **Zjištěno:** 2026-12-23, nezávislá revize verze 1.2.4 (průchodem kódu).
- **Dopad:** pro uživatele žádný přímý; jde o prevenci.
- **Závažnost:** nízká.
- **Návrh:** kontrola před zveřejněním projde i nahrávané commity a jejich zprávy, nejen aktuální soubory; pojistky Electronu (fuses) u balíčku pro Store; hláška s nabídkou znovu načíst při pádu okna programu; výslovně vypnutá kontrola pravopisu v okně programu; při uložení počkat, až Windows data opravdu zapíšou na disk.
- **Patří k:** [014](014-klasicky-instalator.md), [016](016-zverejneni.md).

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
