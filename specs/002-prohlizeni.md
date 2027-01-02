# 002 – Prohlížení

- **Stav:** hotovo
- **Priorita:** P1
- **Závisí na:** 001

## Cíl

Bez zobrazení dokumentu nejde nic upravovat. Prohlížení je základ pro všechny ostatní funkce; nemusí se vyrovnat Readeru, stačí, aby bylo spolehlivé a rychlé.

## Popis

Uživatel otevře PDF soubor z disku (dialogem nebo přetažením) a prochází jeho stránky plynulým posouváním. Může dokument přiblížit a oddálit, skočit na stránku a hledat v něm text. V okně je vždy jeden dokument.

## Akceptační kritéria

Kritéria označená **(R)** nejsou z odpovědí vlastníka, ale z chování Adobe Readeru (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Otevření souboru

- [x] Když uživatel klikne na „Otevřít“ nebo stiskne Ctrl+O, otevře se dialog Windows pro výběr souboru s filtrem na soubory PDF.
- [x] Když uživatel přetáhne soubor PDF z Průzkumníku do okna aplikace, dokument se otevře; během tažení okno ukazuje, že soubor lze pustit.
- [x] Když je přetaženo víc souborů najednou, otevře se první a aplikace oznámí, že se otevírá jen jeden soubor.
- [x] Když už je jiný dokument otevřený, nový ho nahradí.
- [x] Po otevření je v titulku okna (karty Chrome) název souboru a název aplikace. **(R)**
- [x] Když soubor není PDF nebo je poškozený, aplikace zobrazí srozumitelnou chybu česky (co se stalo, ne technický výpis) a předchozí stav zůstane zachovaný; aplikace nespadne.
- [x] Když je soubor chráněný heslem pro otevření, aplikace se zeptá na heslo; při špatném hesle to oznámí a nechá zadat znovu; zrušením se soubor neotevře. **(R)**
- [x] Soubor se nikam neodesílá: aplikace během otevírání ani prohlížení nedělá žádné síťové požadavky mimo vlastní stránku (ověřeno testem).

### Zobrazení a pohyb

- [x] Stránky jsou pod sebou s mezerou a posouvají se plynule kolečkem myši, posuvníkem a klávesami (šipky, PageUp/PageDown, Home/End na první/poslední stránku). **(R)**
- [x] Ukazatel ukazuje aktuální stránku a počet stránek („3 / 12“); do pole lze napsat číslo stránky a Enterem na ni skočit; neplatné číslo se ignoruje a pole se vrátí na aktuální stránku. **(R)**
- [x] Stránky s různou velikostí a otočením (na výšku i na šířku) se zobrazí správně.
- [x] Text i obrázky jsou ostré při každém přiblížení (stránky se vykreslují v rozlišení obrazovky, ne zvětšením obrázku).
- [x] Dokument se 200 stránkami se otevře a první stránka je vidět do 2 sekund; vykreslují se jen stránky blízko viditelné oblasti, takže posun zůstává plynulý.

### Přiblížení

- [x] Přiblížit a oddálit jde tlačítky +/−, klávesami Ctrl+plus / Ctrl+minus a Ctrl+kolečkem myši, v rozsahu 10 % až 800 %; aktuální hodnota se zobrazuje v procentech. **(R)**
- [x] K dispozici jsou volby „Celá stránka“, „Na šířku“ a „100 %“ (Ctrl+0 = celá stránka). **(R)**
- [x] Výchozí přiblížení po otevření je „Na šířku“ (tak, aby se stránka vešla na šířku okna). **(R)**
- [x] Při změně přiblížení zůstane uživatel na stejném místě dokumentu.

### Výběr textu a hledání

- [x] Text na stránce jde vybrat myší a zkopírovat (Ctrl+C). **(R)**
- [x] Ctrl+F otevře pole hledání; při psaní se zvýrazní všechny výskyty a první z nich se ukáže; Enter / Shift+Enter přejde na další / předchozí výskyt, zobrazuje se „2 z 15“; Esc hledání zavře. **(R)**
- [x] Hledání nerozlišuje velká a malá písmena; diakritiku rozlišuje („rez“ nenajde „řež“). **(R)**
- [x] Když se nic nenajde, pole to zřetelně ukáže („Nenalezeno“).
- [x] Hledání funguje i s českými znaky (ě, š, č, ř, ž, ý, á, í, é, ů, ú).

## Mimo rozsah

- Anotace, formuláře, podpisy, tisk (umí je Reader).
- Náhledy stránek v postranním panelu (přijdou se stránkami, 003).
- Více dokumentů najednou (karty).
- Otevírání dvojklikem v Průzkumníku a seznam naposledy otevřených souborů.
- Osnova (záložky) dokumentu, otevírání odkazů v dokumentu.
- Soubory ze skenů se zobrazí jako obrázek, ale hledat v nich nejde (bez OCR).

## Nastavení

Žádné. Aplikace si zatím nic nepamatuje mezi spuštěními.

## Otevřené otázky

Žádné.

## Poznámky

2027-01-01: pravidlo „v okně jeden dokument“ nahradily záložky ([015](015-zalozky.md)).

2026-11-05 (odpovědi vlastníka): otevírání dialogem a přetažením; hledání textu ano, už v M1; jeden dokument najednou; plynulý posun bez náhledů (náhledy až s 003).

2026-11-05 (rozhodnutí vlastníka): testovací PDF vytvoří Claude Code generátorem (`@cantoo/fontkit` + písmo Noto Sans, OFL-1.1, obojí schváleno). Akceptační kritéria včetně těch označených (R) **schválena**; stav `pripraveno`.

2026-11-05 (implementace):

- Zobrazení, plynulé posouvání, vykreslování jen viditelných stránek, textová vrstva a hledání stojí na komponentě `PDFViewer` a `PDFFindController` z `pdfjs-dist/web/pdf_viewer.mjs` (součást schváleného pdf.js); vlastní kód je v `src/ui/pdf-view.ts`, logika bez prohlížeče v `src/core/`.
- Písmo Noto Sans je místo `@fontsource/noto-sans` z balíčku `@expo-google-fonts/noto-sans` (stejné písmo a licence; @fontsource má češtinu rozdělenou do dvou souborů).
- Formuláře a odkazy v dokumentu jsou vypnuté (`AnnotationMode.DISABLE`, bez automatických odkazů), aby nic nemohlo otevřít adresu na internetu. Po [023](023-zobrazeni-poli-a-komentaru.md) se pole a komentáře zobrazují (jen ke čtení), odkazy zůstávají nečinné.
- Pomocná data pdf.js (písma, CMapy, WebAssembly) se kopírují do `public/pdfjs/` (`scripts/copy-pdfjs-assets.ts`) a načítají z vlastní adresy.
- Hledání začíná od aktuální stránky (jako Reader): když je uživatel na stránce 3, první nalezený výskyt je ten na stránce 3.
- ~~„Na šířku“ se počítá podle aktuální stránky; u dokumentu, kde je jiná stránka na šířku, je ta stránka širší než okno a objeví se vodorovný posuvník. Stejně se chová Firefox (stejný pdf.js).~~ Změněno 2026-12-20, viz níže.
- „Ostrost“: pdf.js při velkém přiblížení vykreslí celou stránku v nižším rozlišení a viditelnou část navíc v plném rozlišení obrazovky; test ověřuje to ostré plátno.
- Klávesové zkratky Ctrl+plus/minus/0 a Ctrl+kolečko přibližují dokument a zároveň brání přiblížení celé stránky Chrome.
- Ověřeno: `npm.cmd run verify` — 29 jednotkových testů, 28 testů UI v Chrome 156 (každé kritérium má aspoň jeden test v `tests/e2e/`). Ruční test vlastníka (`docs/testovani/002-prohlizeni.md`) prošel.

2026-11-05 (rozhodnutí vlastníka): specifikace 002 je **hotová**; milník M1 dokončen.

2026-11-12 (chyba nalezená vlastníkem, pravidlo 4 — chování podle Adobe Readeru):

- Postup vlastníka: otevřít dokument (výchozí „Na šířku“, 129 %), maximalizovat okno, upravit řádek textu → přiblížení skočilo až po úpravě na 294 %.
- Příčina: „Na šířku“ a „Celá stránka“ jsou režimy, ne pevná čísla. Při změně velikosti okna se aplikace nepřepočítala (zůstalo 129 %), ale po úpravě se dokument znovu načetl a režim se použil pro nové okno.
- Oprava: jako v Adobe Readeru se režimy „Na šířku“ a „Celá stránka“ přepočítají hned při změně velikosti okna nebo zobrazení (např. skrytí panelu náhledů); pevné procento (100 %, 150 %…) zůstává. Po úpravě se pak přiblížení nemění. Kód: `src/ui/pdf-view.ts` (`refitOnResize`).
- Test `tests/e2e/text-edit.spec.ts` („„Na šířku“ po zvětšení okna…“) chybu před opravou zachytil.

2026-12-20 (rozhodnutí vlastníka po chybě z ručního testu 019): **„Na šířku“ se počítá podle nejširší stránky dokumentu**, ne podle aktuální.

- Postup vlastníka: několik fotek na šířku jako nové PDF, jednu stránku otočit na výšku → přiblížení skočilo (71 % → 101 %), stránky na šířku byly širší než okno, pohled se posunul do strany; při maximalizaci a obnovení okna obraz problikával (vodorovný posuvník se objevoval a mizel a přiblížení se počítalo znovu podle aktuální stránky).
- Teď se do okna vejde nejširší stránka, užší jsou vystředěné, vodorovný posuvník nevzniká a přiblížení nezávisí na tom, na které stránce uživatel je (podobně jako SumatraPDF). U dokumentu se stejně širokými stránkami se nic nemění. „Celá stránka“ zůstává podle aktuální stránky.
- Kód: `src/ui/pdf-view.ts` (`applyScale`, `fitWidestPage`; pdf.js přizpůsobí aktuální stránku, přiblížení se z ní přepočítá na nejširší). Testy „výchozí přiblížení je Na šířku – podle nejširší stránky“ a „Na šířku: otočení stránky ani přechod na jinou stránku přiblížení nezmění…“ (`tests/e2e/view.spec.ts`) před opravou selhaly.

2026-12-20 (oprava, nalezeno automatickým testem): klávesa End (nebo skok na stránku) hned po otevření dlouhého dokumentu se občas ztratila a pohled zůstal na stránce 1. Po otevření se přiblížení ještě přepočítá kvůli panelu náhledů a pdf.js se přitom vracel na místo před skokem. Chyba byla starší než dnešní změna „Na šířku“. Kód: `src/ui/pdf-view.ts` (`jumpedTo`); test „End těsně před přepočtem přiblížení se neztratí“ před opravou selhal.

2026-12-20 (ruční test vlastníka 019, oprava): když se do okna vešlo víc stránek najednou (různě velké obrázky, velké oddálení), při posouvání se číslo stránky ani označený náhled neměnily a program se k nim choval jako k jedné stránce; na poslední stránku se posouváním nedalo dostat. pdf.js drží aktuální stránku, dokud je celá vidět.

- Teď aktuální stránku určuje místo, které se při posouvání přesouvá od horního okraje okna (začátek dokumentu) k dolnímu (konec). Na řadu přijde každá stránka a na konci je to vždy poslední. Skok na stránku (číslo, náhled, End) na zvolené stránce zůstane, dokud uživatel nezačne posouvat.
- Kód: `src/core/current-page.ts`, `src/ui/pdf-view.ts`. Testy: `tests/unit/current-page.test.ts` a „malé stránky vedle velké: posouvání projde všechny stránky…“ (`tests/e2e/view.spec.ts`, před opravou selhal).

2026-11-16 (po 014, změna záměru v `CLAUDE.md`): v samostatném programu je název souboru a aplikace v titulku okna programu, ne karty Chrome. Kritérium „soubor se nikam neodesílá“ platí dál; jedinou výjimkou v programu je kontrola aktualizací (jen číslo verze, lze vypnout), která se souborů netýká.

2026-12-20 (nalezeno náhodným klikáním, opravy; chyby byly i ve vydané 1.2.0):

- **„Na šířku“ u různě širokých stránek** někdy zobrazení několikanásobně zvětšilo. Přepočet na nejširší stránku vycházel ze stránky, která byla aktuální až po změně přiblížení, ne z té, na kterou pdf.js přiblížení spočítal. Teď se šířka počítá přímo z nejširší stránky a stránky se kvůli tomu nepřekreslují dvakrát.
- **Číslo stránky** po Zpět a po změně přiblížení někdy neodpovídalo stránce v okně ani označenému náhledu.
- **Skok nebo změna přiblížení těsně po úpravě** (než pdf.js vytvoří stránky) končily chybou nebo návratem na začátek. Teď se provedou, jakmile jsou stránky připravené; přiblížení po úpravě se obnovuje číslem, ne režimem.
- Kód: `src/ui/pdf-view.ts`. Testy: „Na šířku vedle úzkých stránek široká stránka nikdy nepřeteče“ (`tests/e2e/view.spec.ts`) a pevné procházky v `tests/e2e/random-walk.spec.ts`; před opravou selhaly.

2026-12-20 (nalezeno náhodným klikáním před vydáním 1.2.1, oprava; chyba byla i v 1.2.0): po otočení stránky nebo po Zpět v dokumentu s různě velkými stránkami zobrazení skočilo na jinou stránku, nebo ukázalo prázdné šedé okno. pdf.js nejdřív odhadne velikost stránek podle první a upřesní ji až po načtení všech; zobrazení se teď po upřesnění vrátí na stránku nebo místo (jestli uživatel mezitím neposouval, se pozná podle kolečka, kláves a myši, ne podle polohy – tu posouvá i prohlížeč). Úzká stránka, ze které je vidět méně než polovina (pohled posunutý doprava kvůli široké stránce), se posune doprostřed okna. Test: „…po otočení zůstane v okně otočená stránka i mezi různě velkými“ (`tests/e2e/view.spec.ts`, ve 1.2.0 selhal ve všech třech přiblíženích).

2026-12-20 (nalezeno náhodným klikáním, oprava): po zmenšení okna mohlo číslo stránky nahoře ukazovat stránku, která už v okně nebyla (konec dokumentu se schoval pod dolní okraj). Po každé změně velikosti okna se aktuální stránka ověří znovu. Procházka č. 2015 před opravou selhala ve 2 z 8 běhů, po ní v žádném; přímý test se nepodařilo sestavit (záleží na načasování), proto hlídá procházka.

2026-12-20 (nalezeno náhodným klikáním před odesláním 1.2.1 do Storu, opravy):

- **Chyba verze 1.2.1:** posun do strany se vracel zpět, když bylo číslo nahoře u úzké stránky a vedle ní široká stránka. Pojistka proti prázdnému šedému oknu teď zasáhne jen po skoku na stránku nebo po obnovení pohledu (když je ze stránky vidět méně než polovina), a při posouvání jen tehdy, když v okně není vidět žádná stránka. Test: „posun do strany u široké stránky se nevrací zpět…“ (ve 1.2.0 prošel, v 1.2.1 selhal).
- **„Celá stránka“** se přizpůsobovala stránce, kterou za aktuální považuje pdf.js, a ta se může lišit od čísla nahoře (různě velké stránky). Teď nejdřív skočí na stránku z čísla nahoře. Test: „Celá stránka ukáže celou stránku, jejíž číslo je nahoře“, před opravou selhal.

2026-12-22 (oprava, nalezeno testem): po úpravě se dokument načte znovu a program po načtení všech stránek zopakuje původní místo. Když uživatel mezitím skočil na jinou stránku (číslo stránky, náhled, Home, End), vrátilo ho to zpět; čím delší dokument, tím snáz. Skok teď původní místo nahradí. Test „skok na stránku hned po úpravě se po načtení dokumentu nevrátí zpět“ ve `tests/e2e/view.spec.ts` před opravou selhal.

2027-01-01 (oprava Z-059, rozhodnutí vlastníka „Oprav a připrav“): každá úprava dává pdf.js nový dokument, a ten hledání zapomene. Program ho teď po změně zopakuje:

- zvýraznění i počet odpovídají změněnému dokumentu a pohled se nepohne;
- aktuální zůstane stejný výskyt; když ho uživatel právě opravil, je na řadě ten po něm a Enter (Další) na něj přejde, nepřeskočí ho. Po přidání nebo smazání stránek se pokračuje od stránky, kterou uživatel vidí;
- hledání napsané nebo Enter stisknutý přesně při změně se neztratí, jen chvíli počká;
- zavřené hledání se po změně samo neotevře.

Kód: `src/ui/document-search.ts`. Testy: `tests/e2e/find-after-edit.spec.ts` (čtyři ze šesti před opravou selhaly); náhodné procházky mění dokument i při otevřeném hledání.

2027-01-02 (nahlášeno vlastníkem při ručním testu verze 1.6.0, oprava): dvojklik na slovo při čtení označil i mezeru za ním. Dělá to zabudovaný prohlížeč na Windows, stejně jako Chrome. Při opravě se ukázala druhá chyba z téhož místa: dvojklik na pravou půlku posledního písmene neoznačil slovo, ale mezeru nebo tečku za ním, na konci řádku nic.

- **Dvojklik označí jen slovo**, a to v celém programu: na stránce, v polích pro úpravu textu (006, 018, 020), ve formulářích (026), v hledání i v dialozích. Stejné slovo se nabídne při skrývání údajů (027).
- Dvojklik přímo na mezeru nebo interpunkci na stránce označí je, jako dosud. V polích program neví, kde přesně písmena leží, a vezme slovo před nimi.
- Trojklik a výběr tažením se nemění; mezera označená tažením zůstane. Dvojklik a tažení dál vybírá po celých slovech.
- Výběr dvojklikem se ukáže až po puštění tlačítka myši, tedy už opravený. Prohlížeč totiž mezeru označí hned při stisku a ta pak na okamžik problikla (nahlášeno vlastníkem při ručním testu téhož dne). Opravit výběr už při stisku nejde: přestalo by fungovat tažení po slovech.
- Kód: `src/core/selected-word.ts`, `src/ui/word-selection.ts`. Testy: `tests/unit/core/selected-word.test.ts`, `tests/e2e/word-selection.spec.ts` (bez opravy selhaly).
