# 019 – Obrázky do PDF

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 003 (práce se stránkami, Vložit), 004 (sloučení), 012 (načtení obrázku podpisu), 014 (otevírání z Průzkumníku)

## Cíl

Udělat z fotek a skenů PDF: například z účtenek, dokladů nebo papírů vyfocených mobilem. Bezplatný Adobe Reader to neumí. Nápad z 2026-11-18.

## Popis

Dvě cesty:

1. **Vložit obrázky do otevřeného dokumentu:** tlačítko Vložit v práci se stránkami (003) nabídne vedle „z PDF…“ i **„z obrázku…“**. Každý vybraný obrázek se vloží jako nová stránka na zvolené místo (stejný dialog „Kam vložit“ jako u PDF).
2. **Nové PDF z obrázků:** Otevřít (tlačítko, Ctrl+O, přetažení, „Otevřít v programu“ v Průzkumníku) přijme i obrázky. Z vybraných obrázků vznikne nový neuložený dokument, kde je každý obrázek na jedné stránce. Uloží se přes Uložit jako.

Před vložením se dialog zeptá na **velikost stránky**: **A4** (výchozí; obrázek se vejde s okraji a stránka se natočí na výšku nebo na šířku podle obrázku), nebo **podle obrázku** (stránka má přesně velikost obrázku). Velké fotky se zmenší na kvalitu vhodnou pro tisk, pokud uživatel nezaškrtne „zachovat původní kvalitu“.

## Akceptační kritéria

Kritéria označená **(A)** nejsou přímo z odpovědí vlastníka, ale z chování Adobe Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Formáty

- [x] Program přijme obrázky JPG (`.jpg`, `.jpeg`) a PNG (`.png`), včetně průhledných PNG (průhledné místo je na stránce bílé). **(A)**
- [x] Soubor, který není podporovaný obrázek (nebo je poškozený), program odmítne s hláškou s názvem souboru; ostatní vybrané obrázky se vloží. **(A)**
- [x] U fotky HEIC (`.heic`, `.heif` — iPhone) hláška navíc poradí, jak ji získat jako JPG (např. v iPhonu Nastavení → Fotoaparát → Formáty → „Nejvíce kompatibilní“).

### Vložení do otevřeného dokumentu

- [x] V nabídce Vložit je vedle „z PDF…“ položka „z obrázku…“; výběr souborů umožní vybrat víc obrázků najednou.
- [x] Dialog nabídne místo („Před vybranou stránku“, „Za vybranou stránku“, „Na začátek“, „Na konec“ jako u PDF, 003), velikost stránky a „zachovat původní kvalitu“.
- [x] Každý obrázek je jedna nová stránka, v pořadí, v jakém je uživatel vybral (při výběru najednou podle názvu souboru); přeřadit jde potom náhledy (003). **(A)**
- [x] Vložení je neuložená změna (hvězdička, zvýrazněné Uložit, 017) a jde vrátit jedním Zpět; Znovu ho provede znovu (009 ukáže místo).

### Nové PDF z obrázků

- [x] Otevření jednoho nebo víc obrázků (tlačítko Otevřít, Ctrl+O, přetažení do okna, „Otevřít v programu“ u obrázku v Průzkumníku) vytvoří nový dokument s jednou stránkou na obrázek, po stejném dialogu velikosti stránky. **(A)**
- [x] Nový dokument je neuložený (hvězdička); název v titulku je podle prvního obrázku (např. „uctenka.pdf“). Ctrl+S i Uložit nabídnou dialog Uložit jako s tímto názvem; původní obrázky se nemění. **(A)**
- [x] Program se v Průzkumníku nabízí v „Otevřít v programu“ i u JPG a PNG; výchozí program pro obrázky se nemění (jako u PDF, 014).
- [x] Když je otevřený jiný dokument s neuloženými změnami, platí stejný dotaz jako dnes při otevření jiného souboru (po záložkách 015: nová záložka).

### Velikost stránky

- [x] **A4** (výchozí): stránka 210 × 297 mm, natočená na výšku nebo na šířku podle tvaru obrázku; obrázek je zmenšený (nikdy zvětšený nad původní rozlišení), aby se vešel s okrajem 10 mm, a vystředěný; poměr stran se nezmění. **(A)**
- [x] **Podle obrázku:** stránka má velikost obrázku při jeho rozlišení (DPI ze souboru, jinak 96 DPI, jako Acrobat); bez okrajů. **(A)**
- [x] Volba velikosti stránky platí pro všechny obrázky v jednom vložení; poslední volbu si program pamatuje.

### Kvalita a velikost souboru

- [x] Bez zaškrtnutí „zachovat původní kvalitu“ se obrázek, který by na stránce měl víc než 300 DPI, zmenší na 300 DPI (kvalita pro tisk) a uloží jako JPG; obrázky s průhledností a PNG s malým počtem barev (např. naskenovaný text) zůstanou PNG. Fotka z mobilu (12 Mpx, A4) tak zabere v PDF řádově stovky kB až jednotky MB, ne desítky MB.
- [x] Se zaškrtnutím se obrázek vloží beze změny rozlišení (JPG bez nového překódování).

### Otočení fotek

- [x] Fotka z mobilu se na stránce zobrazí správně natočená podle údaje o orientaci v souboru (EXIF), stejně jako v Prohlížeči fotek Windows. **(A)**

### Návaznost

- [x] Rozpoznání textu (008) se nespouští samo; vložené stránky jsou skeny bez textu a jde na ně použít stávající „Rozpoznat text“.
- [x] Vložení 20 fotek z mobilu (každá 3–5 MB) trvá nejvýš 10 s a program během něj ukazuje průběh.
- [x] Funguje česky i anglicky (011), v programu i ve webové verzi pro vývoj; uložený soubor se otevře v Adobe Readeru.

## Mimo rozsah

- Víc obrázků na jedné stránce (mřížka, koláž).
- Úpravy obrázku: ořez, vyrovnání nakřivo vyfoceného papíru, zesvětlení, převod na černobílý.
- Komprese existujících PDF (mimo rozsah projektu, 2026-11-05).
- Skenování přímo ze skeneru nebo z fotoaparátu.
- HEIC (fotky z iPhonu) a další formáty (GIF, BMP, TIFF, WebP) — rozhodnutí vlastníka 2026-11-18, viz Poznámky.
- Export stránek PDF do obrázků.

## Nastavení

- Velikost stránky (A4 / podle obrázku): pamatuje se poslední volba, výchozí A4.

## Otevřené otázky

Žádné.

## Poznámky

2026-11-18 (odpovědi vlastníka, první kolo): obojí — vložení obrázků do dokumentu i nové PDF z obrázků; formáty JPG, PNG a HEIC (HEIC nakonec ne, viz níže); velikost stránky volbou v dialogu, výchozí A4, jinak podle obrázku; velké fotky zmenšit s volbou „zachovat původní kvalitu“; každý obrázek jedna stránka; natočení podle EXIF; OCR se nespouští samo.

2026-11-18 (rozhodnutí vlastníka): **HEIC se neřeší.** Důvody (zjištění Claude Code, podrobně neověřeno): Windows ani Electron HEIC samy nečtou; zavedené knihovny stojí na `libheif` s licencí LGPL-3.0; na kompresi HEVC jsou patenty (rozšíření HEVC ve Windows je placené), takže šíření dekodéru ve Storu může být sporné; iPhone při přenosu do Windows fotky obvykle sám převede na JPG. Program u HEIC jen poradí, jak fotku získat jako JPG.

2026-11-18 (rozhodnutí vlastníka): specifikace včetně kritérií označených (A) **schválena**, stav `pripraveno`, milník M17; staví se po záložkách (M16).

2026-11-18 (technické poznámky Claude Code):

- Vložení obrázku do PDF umí stávající `@cantoo/pdf-lib` (`embedJpg`, `embedPng`); rozpoznání typu souboru už je v `src/core/signature/signature-image.ts` (012). Zmenšení a natočení podle EXIF jde v rozhraní přes vestavěné API prohlížeče (`createImageBitmap` s `imageOrientation: "from-image"`, `OffscreenCanvas`) — bez nové knihovny. Čtení DPI a orientace z hlavičky souboru patří do jádra (testovatelné v Node.js).
- „Otevřít v programu“ u obrázků: doplnit do registru v instalátoru MSI (`installer/open-with.ts`) a do `fileAssociations` balíčku pro Store; ověřit, že tím program nepřebere výchozí program pro obrázky.
- Odhad: 2 dávky — (1) jádro: obrázek → stránka (A4 / podle obrázku, zmenšení, EXIF) a „Vložit z obrázku“, (2) nové PDF z obrázků a otevírání z Průzkumníku.

2026-11-20 (rozhodnutí vlastníka): staví se hned, před úpravou odstavce (M5) a záložkami (M16). Dokud nejsou záložky, otevření obrázků při rozpracovaném dokumentu se ptá na neuložené změny jako dnešní otevření jiného souboru.

2026-11-20 (volby Claude Code při stavbě, pravidlo 4 v `CLAUDE.md`):

- **Tlačítko Vložit** v panelu stránek teď otevře malou nabídku „Z PDF…“ / „Z obrázku…“ (dřív rovnou vybíralo PDF); v nabídce pravého tlačítka přibyla položka „Vložit z obrázku…“.
- **Otevřít** nabízí v dialogu PDF i obrázky a dovolí vybrat víc souborů najednou (kvůli víc obrázkům). O druhu rozhoduje **první** vybraný soubor: je-li to PDF, otevře se jako dřív (u víc PDF první a hláška o ostatních); je-li to obrázek, vznikne z vybraných souborů nové PDF a soubory, které nejsou JPG/PNG (i PDF), se ohlásí jako nepodporované.
- Pořadí stránek při výběru víc obrázků najednou (dialog i přetažení) je podle názvu souboru, jako u vkládání PDF (003).
- „Nikdy nezvětšený nad původní rozlišení“ = obrázek na A4 se zmenší, aby se vešel, ale malý obrázek se nezvětší nad svou přirozenou velikost (podle DPI ze souboru, jinak 96 DPI) a zůstane vystředěný.
- Obrázek, který na stránce nepřekročí 300 DPI o víc než 10 %, se nepřekódovává (vloží se beze změny). Zmenšený JPG má kvalitu 0,9. „Malý počet barev“ u PNG = nejvýš 256 barev.
- Natočení podle EXIF: obrázek vložený beze změny se natočí maticí v PDF (data fotky zůstanou původní); zmenšený obrázek natočí už prohlížeč při dekódování.
- Stránka „podle obrázku“ je nejvýš 200 palců (limit PDF); větší se zmenší.
- Kvůli kritériu 20 fotek do 10 s se obrázky zpracovávají po čtyřech současně (20 fotek 4032 × 3024 v testu asi 3 s).
- Nový dokument z obrázků nemá v popisných údajích nic o programu (Producer, Creator, data) — v souladu s 021.

2026-12-20 (ruční test vlastníka, oprava): po vložení více obrázků na šířku a otočení jednoho na výšku nebyla stránka v okně zarovnaná a při maximalizaci a obnovení okna obraz problikával. Příčina byla v zobrazení (002): „Na šířku“ se počítalo podle aktuální stránky. Podle rozhodnutí vlastníka se teď počítá podle nejširší stránky dokumentu; podrobnosti ve specifikaci 002.

2026-12-20 (ruční test vlastníka, oprava): více obrázků s volbou „Podle obrázku“ vypadalo jako jedna dlouhá stránka, dokud se jedna neotočila. Mezi stránkami byla mezera 10 bodů, ale bez okraje a v barvě blízké světlým fotkám a papíru, takže stejně široké stránky bez bílých okrajů splynuly. Stránky v hlavním pohledu teď mají tenký okraj a mezeru 18 bodů (ve světlém i tmavém režimu; pravidlo 4, stránky odděluje i Adobe Reader). Platí pro všechny dokumenty, samotné PDF se nemění. Kód: `src/ui/styles.css`; test „stránky mají viditelný okraj a mezeru…“ (`tests/e2e/theme.spec.ts`) před opravou selhal.

2026-12-20 (ruční test vlastníka, druhé kolo): okraj a mezera stránek hlášenou chybu nevyřešily. Podstatou bylo, že se při posouvání přes různě velké obrázky neměnilo číslo stránky ani označený náhled (ukazatel zůstal např. na 4 z 5). Opraveno v zobrazení, podrobnosti ve specifikaci 002.

2026-12-20 (rozhodnutí vlastníka): ruční test prošel, specifikace je **hotová** (milník M17) a vychází ve verzi 1.2.0. Nabídka „Otevřít v programu“ u obrázků v Průzkumníku se ověří po instalaci vydané verze (krok 20 checklistu), proto zatím není odškrtnutá.

2026-12-20 (po vydání): verze 1.2.0 je v Microsoft Storu a vlastník ji má nainstalovanou („sedí to, už to běží“). V jeho Windows ověřeno, že je program ze Storu 1.2.0 zaregistrovaný pro „Otevřít v programu“ u PDF, JPG, JPEG a PNG a že výchozím programem pro JPG a PNG zůstaly Fotky. Tím je splněné i poslední kritérium.

2026-12-22 (zjištění Z-009): obrázky zkoušejí i testy skutečného programu (`tests/program/images.spec.ts`): Otevřít, „Otevřít v programu“, přetažení, vložení do dokumentu a uložení; k tomu přetažení více PDF najednou.

2026-12-23 (oprava bodu 8 nezávislé revize verze 1.2.4): obrázek vložený mezi stránky, které mají společné otočení nebo ořez, ho nepřevezme. Test: „po vložení obrázku mezi otočené stránky“ v `tests/unit/core/page-content.test.ts`.
