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
- **Opraví se:** s [018](018-uprava-odstavce.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-23 při opravě Z-040.
- **Stav:** čeká na rozhodnutí vlastníka (007 upozornění popisuje jen u hranice vnořeného objektu a test u běžného řádku hlídá, že žádné není).

### Z-050 – Kapitálky a číslice jiného tvaru se po úpravě řádku pomíchají

- **Dopad:** když má řádek pro stejný znak dva tvary (malé „a“ a kapitálku, zarovnané a „skákavé“ číslice), po úpravě dostane celý řádek jen jeden z nich. Změní se tak i slova, kterých se uživatel nedotkl.
- **Závažnost:** střední, jen u dokumentů s kapitálkami nebo dvojími číslicemi v jednom řádku; text zůstane správný a jde to vrátit.
- **Návrh:** nezměněnému začátku a konci řádku nechat původní kódy znaků a posuny (`encodeLine` v `line-rewrite.ts`), tvar vybírat jen pro změněný prostředek. Vyřeší to i Z-051 a řádek pak kvůli jednomu chybějícímu znaku nedostane celý náhradní písmo. Udělat na začátku [018](018-uprava-odstavce.md).
- **Patří k:** [006](006-prepsani-textu.md), [018](018-uprava-odstavce.md).
- **Opraví se:** s [018](018-uprava-odstavce.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav; ověřeno pokusem. Stejně se chová 1.2.4.

### Z-051 – Roztažené slovo uprostřed řádku ztratí rozestupy

- **Dopad:** slovo s roztaženými písmeny (např. „R O Z T A Ž E N Ě“ z prohlížeče) se po úpravě jiného slova ve stejném řádku stáhne a text za ním se posune. Rozestupy zapsané jiným způsobem (`Tc`) zůstanou.
- **Závažnost:** nízká.
- **Návrh:** společně se Z-050.
- **Patří k:** [006](006-prepsani-textu.md), [018](018-uprava-odstavce.md).
- **Opraví se:** s [018](018-uprava-odstavce.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav; ověřeno pokusem. Stejně se chová 1.2.4.

### Z-052 – Řádek, který začíná jinak velkou mezerou, se přepíše velikostí té mezery

- **Dopad:** když před textem stojí samostatná mezera jiné velikosti, nový text se zvětší nebo zmenší podle ní (v pokusu z 12 na 30 bodů) a stejně velké je i pole pro úpravu.
- **Závažnost:** nízká; skutečný dokument s tímto zápisem není známý a změna je hned vidět.
- **Návrh:** velikost a tvar brát z prvního písmene, z první mezery jen místo (`rewriteLine` v `line-rewrite.ts`).
- **Patří k:** [006](006-prepsani-textu.md).
- **Opraví se:** s [018](018-uprava-odstavce.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav; ověřeno pokusem.

### Z-053 – Text z vypnuté vrstvy jde najít a zkopírovat

- **Dopad:** Ctrl+F najde i text ve vrstvě, která je vypnutá a na stránce není vidět; jde ho i označit.
- **Závažnost:** nízká.
- **Návrh:** vynechat ho z hledání i označování, nebo nechat být.
- **Patří k:** [002](002-prohlizeni.md).
- **Opraví se:** s [021](021-vlastnosti-dokumentu.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav (vlastním pokusem zatím neověřeno).
- **Stav:** čeká na rozhodnutí vlastníka.

### Z-054 – Název vrstvy smazané stránky zůstane v souboru

- **Dopad:** po smazání stránky zmizí její obsah, ale v seznamu vrstev zůstane název vrstvy, kterou používala jen ona.
- **Závažnost:** nízká; název může něco prozradit, obsah vrstvy ne.
- **Návrh:** při uložení vynechat vrstvy, které žádná stránka nepoužívá.
- **Patří k:** [003](003-stranky.md).
- **Opraví se:** s [021](021-vlastnosti-dokumentu.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav (vlastním pokusem zatím neověřeno).

### Z-055 – Pomalé čtení textu v uměle krajních případech

- **Dopad:** stránka s tisíci kusy textu nulové velikosti na jednom místě se čte asi 3 s, stejně tak řádek s 20 000 samostatnými mezerami. U běžných dokumentů se to neprojeví.
- **Závažnost:** nízká.
- **Návrh:** text nulové velikosti nehledat jako dvojitý (`DrawnTexts`).
- **Patří k:** [006](006-prepsani-textu.md).
- **Opraví se:** s [018](018-uprava-odstavce.md) (rozhodnutí vlastníka 2026-12-24).
- **Zjištěno:** 2026-12-24, druhá kontrola oprav (vlastním měřením zatím neověřeno).

### Z-056 – Vyplněná pole formuláře a komentáře nejsou na stránce vidět

- **Dopad:** v dokumentu s vyplněným formulářem, zaškrtnutými políčky nebo komentáři (zvýraznění, textové poznámky) ukáže program velkou stránku bez nich. Náhled v panelu je přitom ukazuje. Uživatel si může myslet, že je formulář prázdný, nebo přidat text přes vyplněný údaj.
- **Závažnost:** střední; jen zobrazení.
- **Návrh:** pole a komentáře na stránce nakreslit stejně jako v náhledu, ale nedovolit je měnit ani otevírat odkazy (`annotationMode` v `src/ui/pdf-view.ts` je vypnutý celý, protože vyplňování a odkazy jsou mimo rozsah 002).
- **Patří k:** [002](002-prohlizeni.md), [023](023-zobrazeni-poli-a-komentaru.md).
- **Zjištěno:** 2026-12-24 při porovnání s jinými programy; ověřeno pokusem na umělém dokumentu.
- **Stav:** čeká na schválení návrhu [023](023-zobrazeni-poli-a-komentaru.md) (002 má anotace a formuláře mimo rozsah a neříká, zda se mají aspoň zobrazit).

## Údržba kódu

### Z-006 – Rozdělit `src/ui/editor.ts` před záložkami

- **Zjištěno:** 2026-12-21, revize kódu.
- **Dopad:** pro uživatele žádný přímý. `editor.ts` je největší soubor rozhraní (asi 1 500 řádků): napojuje jeden otevřený dokument (stav drží jádro, `DocumentSession`) na stránky, dialogy, ukládání a soubory. Záložky (015) potřebují víc dokumentů najednou.
- **Závažnost:** nízká.
- **Návrh:** na začátku 015 rozdělit `editor.ts` na menší části (ukládání a soubory, práce se stránkami, úpravy textu) bez změny chování, ověřit stávajícími testy.
- **Patří k:** [015](015-zalozky.md).
