# 015 – Více dokumentů v záložkách

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 002 (prohlížení), 003 (ukládání), 014 (program pro Windows, otevírání z Průzkumníku), 017 (neuložené změny)

## Cíl

Mít otevřených víc PDF v jednom okně jako záložky, jako v Adobe Readeru a Acrobatu. Dnes je v okně vždy jen jeden dokument a každý další soubor se otevře v novém okně (014). Nápad vlastníka 2026-11-15.

## Popis

Nad dokumentem je **lišta záložek**. Každá záložka ukazuje název souboru, hvězdičku u neuložených změn a křížek pro zavření. Každý další otevřený soubor (tlačítko Otevřít, přetažení, otevření z Průzkumníku) se přidá jako nová záložka ve stávajícím okně a přepne se na ni.

Každá záložka má vlastní stav: dokument, historii Zpět/Znovu, přiblížení a místo v dokumentu, výběr stránek, náhledy, heslo, režim úprav textu a hledání. Všechny funkce (úprava textu, podpis, hledání, rozpoznání textu, stránky, rozdělení, heslo, Uložit) se týkají vždy aktivní záložky.

Otevřít jde nejvýš **10 dokumentů** najednou, aby program nezahltil paměť počítače.

## Akceptační kritéria

Kritéria označená **(A)** nejsou přímo z odpovědí vlastníka, ale z chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Lišta záložek

- [x] Jakmile je otevřený aspoň jeden dokument, nad ním je lišta záložek; každá záložka ukazuje název souboru (dlouhý název zkrácený, celý v nápovědě), u neuložených změn hvězdičku a křížek pro zavření. Aktivní záložka je zřetelně odlišená, ve světlém i tmavém režimu (010). **(A)**
- [x] Bez otevřeného dokumentu vypadá okno jako dnes (úvodní obrazovka); lišta záložek není vidět. **(A)**
- [x] Když se záložky do šířky okna nevejdou, zúží se; při velmi úzkém okně jde lištou posouvat. Žádná záložka nezmizí. **(A)**
- [x] Titulek okna ukazuje název aktivního dokumentu (s hvězdičkou podle 003). Tlačítko Uložit (017) ukazuje stav aktivní záložky. **(A)**

### Otevírání

- [x] Otevřít (tlačítko, Ctrl+O) přidá dokument jako novou záložku vpravo a přepne se na ni. **(A)**
- [x] Přetažení jednoho nebo víc souborů do okna otevře každý soubor v samostatné záložce (dnes se otevře jen první). Přetažení na Sloučit se nemění (004).
- [x] Otevření PDF z Průzkumníku, když program už běží, přidá záložku do naposledy použitého okna a okno přenese do popředí (už ne nové okno).
- [x] Když je stejný soubor už otevřený, program se přepne na jeho záložku místo otevření druhé kopie. **(A)**
- [x] Soubor chráněný heslem se zeptá na heslo jako dnes (005); zrušení dotazu záložku neotevře.

### Přepínání a zavírání

- [x] Přepnout jde klikem na záložku, Ctrl+Tab (další) a Ctrl+Shift+Tab (předchozí), dokola. **(A)**
- [x] Ctrl+W, křížek nebo prostřední tlačítko myši zavře záložku. Má-li neuložené změny, zeptá se Uložit / Neukládat / Zrušit jako dnes při zavření okna. **(A)**
- [x] Po zavření záložky se aktivuje záložka vlevo od ní (u první ta vpravo). Po zavření poslední záložky okno zůstane otevřené s úvodní obrazovkou. **(A)**
- [x] Po přepnutí se dokument ukáže přesně tak, jak ho uživatel opustil: stejná stránka a místo, přiblížení, výběr stránek, historie Zpět/Znovu, rozepsané hledání. Přepnutí se projeví do 0,5 s i u dokumentu s 200 stránkami.
- [x] Zavření okna s víc neuloženými dokumenty se ptá postupně po záložkách (Uložit / Neukládat / Zrušit); Zrušit u kterékoli záložky zavírání okna zastaví a nic dalšího nezavře. **(A)**
- [x] Rozepsaná úprava textu nebo odstavce (006, 018) se při přepnutí záložky potvrdí stejně jako klik mimo pole. **(A)**

### Limit

- [x] Otevřených může být nejvýš 10 dokumentů v okně. Pokus o otevření dalšího nic neotevře a ohlásí, že je otevřeno nejvíc 10 dokumentů a ať uživatel nějaký zavře.
- [x] Přetažení víc souborů, než se vejde, otevře soubory do limitu a ohlásí, které se neotevřely.

### Návaznost

- [x] Funkce, které pracují se soubory (Uložit, Uložit jako, Rozdělit, Sloučit), pracují s aktivní záložkou; Uložit jako změní název záložky. **(A)**
- [x] S jednou záložkou se program chová stejně jako dnes (kromě viditelné lišty); stávající automatické testy dál platí.
- [x] Funguje česky i anglicky (011), v programu i ve webové verzi pro vývoj.

## Mimo rozsah

- Přetažení záložky ven do nového okna nebo mezi okny (rozhodnutí vlastníka 2026-11-18, případně později).
- Zapamatování otevřených záložek po zavření programu (program začíná prázdně jako Reader).
- Nastavení „otevírat z Průzkumníku do nového okna“.
- Zobrazení dvou dokumentů vedle sebe.
- Přeřazení záložek tažením v liště (rozhodnutí vlastníka 2026-11-18).

## Nastavení

Žádné.

## Otevřené otázky

Žádné.

## Poznámky

2026-11-15 (nápad vlastníka): otevírat další PDF jako záložky. Zapsáno jen jako nápad bez milníku.

2026-11-18 (odpovědi vlastníka): záložky nahrazují otevírání dalšího souboru v novém okně (mění pravidlo „v okně jeden dokument“ z 002 a „další soubor v novém okně“ z 013/014); z Průzkumníku vždy do záložky v posledním okně; přetažení záložky ven mimo rozsah; po spuštění začít prázdně; počet záložek omezit pevným limitem (ne jen podle paměti); zavření okna se ptá postupně po záložkách; přetažení víc souborů otevře každý v záložce; staví se po úpravě odstavce (M5, 018).

2026-11-18 (odpovědi vlastníka, doplnění): limit 10 dokumentů; přeřazení záložek tažením se neřeší.

2026-11-18 (rozhodnutí vlastníka): specifikace včetně kritérií označených (A) **schválena**, stav `pripraveno`, milník M16; staví se po úpravě odstavce (M5, 018).

2026-11-18 (technické poznámky Claude Code):

- Jádro (`src/core/`) se nemění. Řídicí část rozhraní (`src/ui/editor.ts`, `src/ui/main.ts`) se rozdělí na „okno“ (lišta, nabídky, klávesy) a „dokument v záložce“ (dnešní stav editoru).
- V programu se mění `electron/main.ts`: druhé spuštění (`second-instance`) nepošle soubor do nového okna, ale do naposledy použitého okna. Zavírání okna řeší dotazy po záložkách.
- Paměť: neaktivní záložka uvolní vykreslené stránky a nechá si jen dokument a náhledy; proto je limit spíš opatrnost, ne nutnost. Doporučení 10: běžný uživatel víc najednou nepotřebuje a velká PDF (stovky MB) mohou zabrat hodně paměti.
- Odhad: 3–4 dávky — (1) rozdělení na okno a záložku bez viditelné změny, (2) lišta záložek a otevírání, (3) zavírání, klávesy a limit, (4) program (Průzkumník, zavření okna).

2027-01-01 (začátek stavby, Claude Code):

- **Dvě dávky k ručnímu testu** místo čtyř; samotné rozdělení kódu by nebylo co zkoušet:
  1. rozdělení na okno a záložku, lišta záložek, otevírání (tlačítko, přetažení), přepínání, zavírání záložek, klávesy a limit;
  2. otevírání z Průzkumníku do záložky, zavření okna s dotazy po záložkách, rychlost přepnutí u 200 stránek, paměť.
- **Každá záložka má všechno vlastní:** stránky, náhledy, úpravy, rozepsaná pole, podpisy i panel Skrýt citlivé údaje s označenými místy. Společná je jen lišta, nabídky, dialogy a lišta hledání; ukazují vždy aktivní záložku. Neaktivní záložka je z okna vyjmutá.
- **Přepnutí** nejdřív potvrdí rozepsaný text a počká, až doběhne rozdělaná úprava. Neaktivní záložka se proto nemění.
- Spolu s tím se dělí `editor.ts` (Z-006).

2027-01-01 (dávka 1, chování, které kritéria neříkají; pravidlo 4 v `CLAUDE.md`, vlastník o prvních dvou ví):

- **Uložit jako přes soubor otevřený v jiné záložce** program odmítne a nabídne jiný název (jako Acrobat): jinak by se změny v té záložce ztratily. Totéž platí pro kopii bez údajů (027) a uzamčenou kopii (026).
- **Přetažené obrázky a PDF dohromady:** každé PDF má vlastní záložku, obrázky dohromady jsou jeden nový dokument jako dosud (019).
- **Během delší práce** (rozpoznávání textu, kopie bez údajů…) přepnout ani zavřít záložku nejde; program řekne proč. Práce jde dál zrušit.
- **Text, který program neumí zapsat** (Z-062), od dokumentu nepustí: pole se vrátí i s textem, jako při uložení.
- **Zavření neaktivní záložky** beze změn nechá uživatele, kde je. Má-li změny, program ji ukáže, zeptá se a vrátí se na předchozí dokument.
- **Zprávy** v rohu patří k dokumentu: informace po přepnutí zmizí, chyba počká na návrat.
- **Zobrazení panelu náhledů** si pamatuje každá záložka; podbarvení polí (026) platí pro celý program.
- **Ve webové verzi pro vývoj** si Ctrl+W, Ctrl+Tab a Ctrl+Shift+Tab bere Chrome pro svoje karty; v programu fungují.

Testy, které popisovaly „v okně jeden dokument“ (002, 003, 019, 026, 027), teď ověřují totéž při zavření záložky. Kritéria starších specifikací zůstávají v původním znění.

2027-01-01 (ruční test vlastníka): dávka 1 (kroky 1–19 v `docs/testovani/015-zalozky.md`) prošla.

2027-01-01 (dávka 2, chování, které kritéria neříkají; pravidlo 4 v `CLAUDE.md`):

- **Okno je jen jedno.** Další soubor z Průzkumníku, i spuštění programu bez souboru, ukáže okno, které už je otevřené; „naposledy použité okno“ je tedy vždy to jediné. Minimalizované okno se obnoví.
- **Soubor z Průzkumníku během delší práce** (rozpoznávání textu, kopie bez údajů…) se neodmítne jako soubor otevřený v okně, ale počká a otevře se, až práce skončí; program to řekne. Stejně počká, dokud uživatel neodpoví na otevřený dialog.
- **Víc souborů vybraných v Průzkumníku** předává Windows po jednom. Zpráva o souboru, který nejde otevřít, proto zůstane, i když se další otevřou.
- **Zavření okna** se ptá zleva a každý dokument, na který se ptá, ukáže. Nic se nezavře, dokud nejsou zodpovězené všechny: po Zrušit zůstanou otevřené i dokumenty s odpovědí Neukládat, včetně změn. Co uživatel uložil, zůstane uložené. Program skončí na dokumentu, u kterého uživatel dal Zrušit.
- **Zavření okna během delší práce** nebo když se ukládání zasekne (víc než 5 sekund bez otázky) nabídne jako dosud jedním dialogem „Zavřít bez uložení“. Okno tak jde zavřít vždycky.
- **Zavření okna s otevřeným dialogem** a neuloženými změnami nechá dialog být; uživatel na něj nejdřív odpoví.

2027-01-01 (paměť a rychlost, měřeno s deseti dokumenty po 200 stránkách):

- Neaktivní záložka uvolní stránky nakreslené okolo; ty, které uživatel viděl, si nechá, aby byl dokument po návratu vidět hned.
- Po projití všech dokumentů zabere okno asi 640 MB místo 1 730 MB. Opakované přepínání paměť trvale nepřidává.
- Přepnutí trvá kolem 15 ms (limit je 0,5 s), i při zvětšení 800 %.
- Testy: `tests/program/files.spec.ts`, `tests/program/images.spec.ts` a `tests/e2e/tabs.spec.ts` (rychlost a uvolnění stránek).

2027-01-01 (nález náhodných procházek, opraveno): po návratu do záložky se režim „Celá stránka“ přepočítal, i když se okno nezměnilo. Když uživatel mezitím přešel na stránku jiného rozměru, změnilo se přiblížení i místo. Teď se přepočítá jen po skutečné změně velikosti okna (`src/ui/pdf-view.ts`).

2027-01-01 (ruční test vlastníka): dávka 2 (kroky 20–26) prošla; všechna kritéria splněna, stav `hotovo`. Otevření víc souborů z Průzkumníku přes „Otevřít v programu“ (krok 27) se vyzkouší s nainstalovanou další verzí.
