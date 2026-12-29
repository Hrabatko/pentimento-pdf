# 026 – Vyplňování formulářů

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 023 (zobrazení polí a komentářů), 003 (ukládání), 017 (neuložené změny), 027 (převod polí na text stránky)

## Cíl

Vyplnit formulář s vyplňovacími poli přímo v Pentimentu, aby šlo dokument vyplnit, upravit i podepsat v jedné aplikaci. Dnes se kvůli tomu musí do Adobe Readeru. Mění rozhodnutí z 2026-11-05, že formuláře patří Readeru.

## Popis

Uživatel klikne do pole a píše, zaškrtne políčko nebo vybere položku ze seznamu. Nic se předem nezapíná. Pole k vyplnění jsou na obrazovce světle podbarvená. Po uložení jsou údaje v souboru a v Readeru jdou dál upravit.

Běžné výpočty (třeba součet cen) spočítá program sám, skripty z dokumentu nespouští. Hotový formulář jde uložit i jako uzamčenou kopii, kde jsou údaje obyčejný text stránky.

## Akceptační kritéria

Kritéria označená **(A)** jsou podle chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`), **(N)** jsou návrh Claude Code. Vlastník je schvaluje spolu se specifikací.

### Vyplnění

- [x] Kliknutím do textového pole jde hned psát. Potvrdí ho kliknutí jinam nebo Enter, Esc vrátí původní hodnotu. **(A)**
- [x] Víceřádkové pole zalamuje text podle své šířky a Enter v něm začne nový řádek. **(A)**
- [x] Zaškrtávací políčko a přepínač se změní jedním kliknutím; z přepínačů ve skupině je vybraný jen jeden. **(A)**
- [x] Rozbalovací seznam nabídne své položky. Když to formulář dovoluje, jde napsat i vlastní hodnota nebo vybrat víc položek. **(A)**
- [x] Tab přejde na další pole, Shift+Tab na předchozí, i přes hranici stránky; mezerník zaškrtne políčko. **(A)**
- [x] Program dodrží omezení pole: nejvyšší počet znaků, políčka po jednom znaku (třeba rodné číslo), zarovnání, skryté psaní hesla a pole jen ke čtení. **(A)**
- [x] Pole se stejným názvem na více místech ukážou stejnou hodnotu. **(A)**
- [x] Česká písmena jsou v poli i v uloženém souboru správně, i když je písmo formuláře nemá.

### Jak je poznat, kam psát

- [x] Pole k vyplnění mají na obrazovce světle modré pozadí, čitelné ve světlém i tmavém režimu. Do souboru ani do náhledů stránek se nezapisuje.
- [x] Podbarvení jde vypnout v nabídce „⋯“; program si volbu pamatuje. U dokumentu bez polí tam položka není.
- [x] Povinná pole mají červený okraj. Uložit jde i nevyplněný formulář. **(A)**

### Výpočty a tvar čísel

- [x] Součet, součin, průměr, nejmenší a nejvyšší hodnotu z jiných polí program spočítá sám a po každé změně přepočítá. Skript z dokumentu přitom nespustí.
- [x] Číslo v poli s předepsaným tvarem dostane po potvrzení správná desetinná místa, oddělovač tisíců a měnu. **(A)**
- [x] Když formulář obsahuje jiný výpočet nebo kontrolu, program na to při prvním vyplnění jednou upozorní: výsledek je potřeba doplnit nebo zkontrolovat ručně.

### Skripty se záměrně nespouští

Program nikdy nespustí skript uvnitř PDF. Je to záměr kvůli bezpečnosti (skript je častá cesta, kterou PDF nese malware), ne chybějící funkce, a uživatel se to má dozvědět (požadavek vlastníka 2026-12-28). Texty nesmí slibovat ochranu před viry: program není antivirus. Místa navrhl Claude Code **(N)**:

- [x] Hláška u výpočtu, kontroly nebo tlačítka, které skript potřebuje, řekne i důvod: skripty z dokumentů program kvůli bezpečnosti nespouští.
- [x] „⋯ → O programu“ má větu, že program skripty v dokumentech záměrně nespouští.
- [x] README (česky i anglicky) to uvádí v oddílu „Soukromí a bezpečnost“ (dnes „Soukromí“) a v „Co neumí“ u formulářů.
- [x] Popis v Microsoft Storu to uvádí vedle věty, že soubory neopustí počítač.
- [x] Automatický test otevře dokument se skripty (při otevření, v poli, na tlačítku) a ověří, že se žádný nespustil.
- [x] Část pdf.js, která umí skripty spouštět, není ani v sestaveném programu; hlídá to test.

### Uložení a Zpět

- [x] Vyplnění pole je neuložená změna (017). Změna každého pole je jeden krok Zpět a program po něm ukáže dotčené místo (009).
- [x] Rozepsané pole se při uložení a při otevření jiného souboru potvrdí; zavření programu se na něj zeptá, stejně jako u přidaného textu (020). **(N)**
- [x] Po uložení jsou hodnoty vidět v Adobe Readeru i ve čtečce PDF ve Windows a v Readeru jdou dál upravit.
- [x] Elektronicky podepsaný dokument: před uložením program upozorní, že podpis přestane platit, jako u ostatních úprav. **(N)**

### Uzamčená kopie

- [x] „⋯ → Uložit uzamčenou kopii…“ uloží nový soubor, kde jsou vyplněné údaje běžný text stránky a pole v něm nejsou. Otevřený dokument se nezmění.
- [x] Kopie vypadá na obrazovce i ve čtečce PDF ve Windows stejně jako vyplněný formulář, jen bez podbarvení. **(N)**
- [x] Název kopie program nabídne se slovem „uzamčeno“ a původní soubor jí nepřepíše. **(N)**
- [x] V uzamčené kopii nejsou žádné skripty, takže je nespustí ani jiný program, ve kterém ji příjemce otevře. **(N)**

### Zvláštní formuláře

- [x] Formulář, který umí vyplnit jen Adobe Reader (dynamický XFA, typicky větší úřední formuláře), to po otevření řekne česky nebo anglicky. Dnes je místo něj vidět jen anglická stránka „Please wait…“. **(N)**
- [x] Formulář s oběma popisy (pole i XFA) jde vyplnit a Reader ukáže nové hodnoty. **(N)**
- [x] Tlačítka ve formuláři (odeslat, vymazat, spustit skript) nic neudělají a po kliknutí program řekne proč. **(N)**
- [x] Po kliknutí do pole pro podpis certifikátem program řekne, že takhle podepsat jde v Adobe Readeru a obrázek podpisu jde vložit tlačítkem „Podpis“. **(N)**

### Návaznost na ostatní funkce

- [x] Vyplňovat jde i v režimu „Upravit text“; hláška z 023, že to jde jen v Adobe Readeru, zmizí. **(N)**
- [x] Při přidávání textu, vkládání podpisu a skrývání citlivých údajů patří kliknutí té funkci a pole se nevyplňuje. **(N)**
- [x] Vyplněné hodnoty najde a skryje „Skrýt citlivé údaje“ (027).
- [x] Po otočení, přesunutí nebo smazání stránek (003) jdou zbylá pole dál vyplnit a hodnoty zůstanou.
- [x] Dokument s 200 stránkami a tisíci poli se otevře a první stránka je vidět do 2 sekund (jako 002); přechod na další pole nečeká na zápis předchozího. **(N)**
- [x] Funguje i u dokumentu chráněného heslem (005) a česky i anglicky (011).

## Mimo rozsah

- Vytváření a úprava formulářových polí.
- Elektronický podpis certifikátem.
- Odeslání formuláře na internet.
- Spouštění skriptů z dokumentu (rozhodnutí vlastníka 2026-12-28).
- Zobrazení a vyplnění dynamických formulářů XFA. **(N)**
- Zapamatování údajů pro příští formulář, načtení a uložení dat formuláře zvlášť, vymazání celého formuláře jedním tlačítkem.
- Vložení obrázku do obrázkového pole.

## Nastavení

„⋯ → Zvýraznit pole formuláře“, výchozí zapnuto.

## Otevřené otázky

Žádné.

## Poznámky

2026-12-25 (rozhodnutí vlastníka při rozboru 023): nejdřív se opraví zobrazení polí (023), vyplňování se sepíše hned potom jako samostatný požadavek.

2026-12-25 (rozhodnutí vlastníka): rozebere se a postaví až po 021 a 027.

2026-12-28 (rozhodnutí vlastníka při rozboru): pole světle podbarvit, vypnutí v nabídce „⋯“; uzamčení údajů jako nová kopie; počítat jen běžné výpočty bez spouštění skriptů, u ostatních upozornit. Píše se hned po kliknutí do pole jako v Readeru.

2026-12-28 (zjištění Claude Code, ověřeno pokusem na umělém formuláři mimo projekt):

- Jde to bez nové knihovny. Ovládání polí na stránce umí pdf.js, které v programu už je, hodnoty do souboru zapíše pdf-lib.
- **Vzhled hodnoty musí program kreslit sám.** pdf-lib s písmem Noto Sans text v poli ořezal a ve víceřádkovém poli ho zvětšil tak, že se nevešel. Zápis přes pdf.js u českých písmen spoléhá na to, že si hodnotu nakreslí až čtečka.
- **Hodnoty se nesmí zapisovat celým dokumentem po každém poli.** Otevření, vyplnění a uložení formuláře s 200 stránkami a 4 000 poli trvalo asi 4 s. Během psaní je proto drží stránka a do dokumentu se zapíšou najednou.
- Běžné výpočty zapisuje Acrobat jednotným příkazem (`AFSimple_Calculate`), takže jdou přečíst bez spuštění skriptu. pdf.js umí skripty spouštět odděleně, tato cesta se ale nepoužije.
- Uzamčená kopie využije převod polí na text stránky z 027 (`src/core/hiding/flat-fields.ts`).

2026-12-28 (zjištění na skutečném úředním formuláři, který dal vlastník k vyzkoušení; do projektu ani sem se z něj nic nepřevzalo):

- Je to dynamický XFA. Obyčejná stránka v souboru je jediná a obsahuje jen výzvu „Please wait…“; vyplňovacích polí, která tahle specifikace řeší, je v něm nula.
- Skutečný formulář má 11 stránek, asi 500 polí a 889 skriptů, z toho 95 výpočtů a 124 kontrol. pdf.js ho umí rozložit na stránky, ale bez skriptů by nepočítal ani nehlídal správnost. Vyplněný úřední formulář s chybným součtem je horší než žádný, proto návrh nechává tyto formuláře na Readeru.
- Dnes program skripty nespouští: spouštění v pdf.js není zapnuté a okno programu cizí kód zakazuje. Soubory motoru na skripty (`quickjs-eval`, asi 0,5 MB) se ale do programu kopírují s ostatními daty pdf.js, i když je nic nepoužívá; při stavbě se vynechají. Nová kritéria to hlídají testem a říkají to uživateli.
- Ani se zapnutými skripty by pdf.js tenhle typ formuláře nepočítal: skripty XFA jen přečte, ale nespouští.
- Ke stavbě: některé formuláře mají zvláštní povolení pro Reader (`/Perms`), které po změně souboru přestane platit. Co na to Reader řekne, se musí ověřit ručně.

2026-12-28 (rozhodnutí vlastníka): specifikace včetně kritérií (A) a (N) schválena jako milník M23 a staví se hned. Skripty se nespouští; kdyby se ukázalo, že jsou potřeba, zvolí se bezpečná cesta (jen se svolením u každého dokumentu, odděleně, bez přístupu k souborům a internetu, s časovým limitem).

2026-12-28 (odhad Claude Code): 3 dávky.

1. Vyplnění všech druhů polí, podbarvení, Zpět a uložení.
2. Klávesnice napříč poli, výpočty a tvar čísel, zvláštní formuláře, texty o skriptech.
3. Uzamčená kopie a návaznost na ostatní funkce.

2026-12-28 (stavba, dávka 1, Claude Code) – vyplnění všech druhů polí, podbarvení, Zpět a uložení:

- **Ovládání polí** má program vlastní, ne z pdf.js. To při každém překreslení stránky pole zahodí a rozepsaný text i kurzor by zmizely (třeba při zvětšení).
- **Vzhled hodnoty** počítá jedno místo v jádře pro obrazovku i soubor, takže je po uložení stejný. Píše se přibaleným písmem Noto Sans v řezu podle původního písma pole; automatická velikost, zarovnání, políčka po znaku a otočené stránky se dodrží.
- **Zápis do dokumentu** proběhne až při uložení nebo jiné úpravě, najednou pro všechna pole.
- **Jeden krok Zpět** je všechno, co uživatel udělá v jednom poli, než z něj odejde (třeba procházení položek seznamu). V poli s rozepsaným textem vrací Ctrl+Z psaní, jinak krok v dokumentu.
- **Pole pro heslo** píše skrytě, ale hodnotu program do souboru neuloží a řekne to: přečíst by ji mohl každý, kdo soubor otevře. **(N)**
- **Znak, který písmo nemá** (třeba čínský), program odmítne s hláškou a pole nechá, jak bylo. **(N)**
- **Text nebo podpis vložený přes pole** jde dál chytit a upravit; kliknutí patří jemu, ne poli pod ním.
- **Formulář s oběma popisy (pole i XFA):** při zápisu se starší popis XFA odstraní, aby Reader neukázal staré hodnoty. Samostatně se to ověří v dávce 2.
- **Rychlost:** dokument s 200 stránkami a 4 000 poli se otevře do 2 s a potvrzení pole trvá do půl sekundy (hlídá test).
- **Zbývá na dávku 2:** Tab v pořadí polí i přes hranici stránky, výpočty a tvar čísel, hlášky u tlačítek, podpisu a skriptů, formuláře jen pro Reader. **Na dávku 3:** uzamčená kopie.

2026-12-28 (zjištění vlastníka při ručním testu dávky 1): seznam „Dny“ se choval divně. Během vybírání měl vyšší řádky než na stránce, takže po kliknutí poskočil a dole šel vybrat jiný den; po výběru posledního dne zmizel první. Opraveno: řádky i barva výběru jsou stejné jako na stránce a řádek, který se vejde až na mezeru pod písmem, seznam neposune. Velikost seznamu určuje formulář; dočasně roztáhnout při vybírání by šel, zatím se to nedělá.

2026-12-28 (zjištění vlastníka při ručním testu dávky 1): přepínače vypadaly v Pentimentu jako čtverečky, v Acrobatu jako kolečka. Čtverečky byly nakreslené přímo ve vzorovém formuláři; Pentimento ukazuje značku ze souboru, Acrobat si ji kreslí sám. Vzor má teď běžné značky (fajfka, tečka v kolečku). Při tom se našly tři chyby u přepínačů, ke kterým formulář obrázek nemá (vzácné): do souboru se tečka kreslila do čtverce místo do kolečka, na obrazovce se po kliknutí neukázala vůbec a po uložení a novém otevření mohly být vybrané dva najednou. Opraveno; na obrazovce je stejný obrázek jako v souboru. Testy: „přepínač bez vlastního obrázku je kolečko…“ a „přepínače bez obrázku…“ v `tests/unit/forms/write-fields.test.ts`, „přepínač, ke kterému formulář nemá obrázek…“ v `tests/e2e/forms.spec.ts`.

2026-12-28 (zjištění vlastníka při ručním testu dávky 1): s vypnutým zvýrazněním nebyla prázdná pole ve vzorovém formuláři vůbec vidět. Některé formuláře rámeček pole jen popisují a obrázek k němu nemají; Acrobat ho podle popisu nakreslí, Pentimento ho ukázalo až po vyplnění. Opraveno: prázdná pole bez obrázku kreslí program sám stejně jako vyplněná (rámeček, políčka na číslice, položky seznamu, kolečko přepínače), na stránce i v náhledu. Do souboru se nic nezapisuje, dokud uživatel pole nevyplní. Testy: „pole bez obrázku v souboru…“ a „seznam bez obrázku…“ v `tests/e2e/forms.spec.ts`. Zbývá pro dávku 2: tlačítko bez obrázku (ve vzoru „Odeslat“) se také nekreslí.

2026-12-28 (vlastník): dávka 1 prošla ručním testem. Připomínka: přepínače byly v Pentimentu dál hranaté. Vlastník měl otevřený původní vzorový formulář, který má čtverečky nakreslené v souboru; Pentimento ukazuje značku ze souboru. U nového vzoru jsou kulaté, ale hranaté zůstalo světle modré podbarvení a vybraný přepínač měl z klávesnice dva rámečky. Opraveno v dávce 2.

2026-12-28 (stavba, dávka 2, Claude Code) – klávesnice, výpočty a tvar čísel, tlačítka a podpis, formuláře jen pro Reader, texty o skriptech:

- **Tab** jde po polích v pořadí, které určuje formulář (po řádcích, po sloupcích, podle struktury dokumentu, jinak podle zápisu v souboru), i na stránku, která ještě není vidět. Každý přepínač je samostatná zastávka, ve skupině se vybírá i šipkami. Pole jen ke čtení přeskočí. Po posledním poli formulář opustí a nezačíná znovu od prvního. Co se napíše po Tabu, nahradí původní hodnotu. **(A)**
- **Výpočty** (součet, součin, průměr, nejmenší a nejvyšší hodnota) se přepočítají po každé změně kteréhokoli pole, i když se jich netýká, a patří do stejného kroku Zpět. Prázdné pole se počítá jako nula, takže po prvním vyplnění ukáže prázdný součet nulu. **(A)** Když je v některém poli text místo čísla, výsledek zůstane prázdný, aby nebyl špatně. **(N)**
- **Číslo s předepsaným tvarem:** do souboru se zapíše čisté číslo a na obrázku pole je s tisíci a měnou, stejně jako z Acrobatu. Psát jde s desetinnou čárkou i tečkou, s mezerami i s měnou. Co číslo není, program odmítne s hláškou a pole nechá, jak bylo. **(A)**
- **Upozornění na skripty** přijde jednou za otevřený dokument, při prvním vyplnění, a zůstane, dokud ho uživatel nezavře. Patří k němu i kontrola data a rozsahu čísel, protože ji program nedělá.
- **Výsledek, který by počítal jen skript,** jde vyplnit ručně, i když je pole ve formuláři jen ke čtení. Jinak by zůstal prázdný a formulář by nešel dokončit. **(N)**
- **Tlačítka a místo pro podpis** program kreslí i bez obrázku v souboru (rámeček a nápis) a po kliknutí řekne, proč nic neudělají. Kritérium mluví o tlačítku „Podpis“; v programu se jmenuje „Podepsat“ a hláška používá tenhle název.
- **Obrázek podpisu vložený do prázdného místa pro podpis** už nehlásí, že ho pole může zakrýt: program tam vložení sám doporučuje a prázdné místo bez podkladu nic nezakryje.
- **Formulář s poli i XFA** jde vyplnit, starší popis XFA se při zápisu odstraní (hlídá test). Formulář jen pro Reader to po otevření řekne; zpráva zůstane, dokud ji uživatel nezavře. Funguje i u formuláře chráněného proti úpravám, což je skutečný úřední formulář z rozboru: jinak by program ohlásil jen to, že dokument nejde upravit.
- **„Odstranit skryté údaje“** (021) odebere z formuláře i skripty; program potom nic nepočítá, stejně jako Reader.
- **Motor na skripty** (`quickjs-eval`) ani jeho licence se do programu nekopírují; test sestaveného programu hlídá, že v něm nejsou.
- **Texty** o vyplňování a skriptech jsou v „O programu“, v README a v popisu pro Store česky i anglicky. Do Storu patří až k verzi 1.4.0.
- **Neověřeno:** chování v Adobe Readeru a Acrobatu (ruční test vlastníka), hlavně jestli Reader ukáže spočítaný součet a jde v něm dál počítat.
- **Zbývá na dávku 3:** uzamčená kopie, návaznost na ostatní funkce a zmínka o formulářích na úvodní obrazovce.

2026-12-28 (vlastník): dávka 2 prošla ručním testem.

2026-12-28 (stavba, dávka 3, Claude Code) – uzamčená kopie, návaznost na ostatní funkce, úvodní obrazovka:

- **Uzamčená kopie** převádí pole stejně jako skrývání údajů (027); převod je teď v `src/core/forms/flat-fields.ts`. Hodnoty bez obrázku v souboru kreslí stejný kód jako při vyplňování, takže kopie vypadá jako formulář na obrazovce. Chybí v ní jen podbarvení a červený okraj povinných polí.
- **Co v kopii zůstane:** komentáře, odkazy, záložky, přílohy a vlastnosti dokumentu; rámečky prázdných polí a tlačítek jako na obrazovce. **Co ne:** skrytá pole, hesla napsaná do polí a skripty, i ty mimo formulář. **(N)**
- **Heslo:** kopie dostane stejné heslo jako otevřený dokument, jako u „Uložit jako“. **(N)**
- **Elektronický podpis** do kopie přejít nemůže, zůstane z něj jen obrázek; program to po uložení řekne. **(N)**
- **Nabídka:** položka je vidět jen u dokumentu s poli; u dokumentu, který nejde upravit, je neaktivní. **(N)**
- **Úvodní obrazovka:** jeden společný řádek „Vyplnění formulářů a doplnění textu“, aby seznam nenarostl. **(N)**
- **Nalezená chyba 027 (i ve verzi 1.3.0), opraveno:** u formulářů, které kreslení hodnot nechávají na čtečce, skrývání údajů vyplněnou hodnotu nevidělo. Nic neuniklo, hodnota ale nešla skrýt a v kopii chyběla. Test v `tests/unit/hiding/fields.test.ts`.
- **Rychlost:** kopie formuláře s 200 stránkami a 4 000 poli trvá asi 3 až 6 sekund, běžný formulář je hned.
- **Testy:** `tests/unit/forms/locked-copy.test.ts`, oddíl „uzamčená kopie“ v `tests/e2e/forms.spec.ts` včetně porovnání se čtečkou PDF ve Windows a nový krok náhodného klikání.
- **Neověřeno:** jak kopii ukáže Adobe Reader (ruční test vlastníka).

2026-12-28 (ruční test vlastníka): dávka 3 prošla. Stav `hotovo`. Jediné, co hlídá jen automatický test: že nové hodnoty ve formuláři s oběma popisy (pole i XFA) ukáže i Adobe Reader; checklist na to krok neměl.

2026-12-29 (oprava při přípravě verze 1.4.0, Claude Code):

- **Nalezeno při focení snímků pro Store, opraveno:** pole jen ke čtení, které má v souboru vlastní obrázek (typicky součet), kreslí pdf.js do samostatné vrstvy nad stránkou, a ta ležela i nad hodnotami, které kreslí program. Nový součet se spočítal a správně uložil, ale na stránce ho zakryl starý obrázek: prázdné pole, nebo v dřív uloženém formuláři minulý součet. V náhledu stránky byl správně. Verze 1.3.0 chybu nemá (vyplňovat neuměla).
- **Proč to testy nenašly:** zkušební formulář neměl u součtu obrázek a testy kontrolovaly uloženou hodnotu, ne to, co je vidět. Nový test „součet je vidět i přes obrázek…“ měří skutečnou obrazovku; bez opravy selže na prázdném i na minulém součtu.
- Zkušební `formular-k-vyplneni.pdf` má teď u součtu obrázek jako běžné formuláře z Acrobatu.
- Ruční test opravy vlastníka prošel 2026-12-29.

2026-12-29 (nález náhodných procházek před vydáním 1.4.0, Claude Code), opraveno:

- **Psaní do pole, než se dokončí předchozí úprava** (např. otočení stránky): potvrzená hodnota se uložila správně, ale na obrazovce zůstala stará; ještě nepotvrzený text se ztratil. Teď se rozepsaný text před výměnou dokumentu potvrdí jako po kliknutí jinam a program ukáže stav i s novou hodnotou. Dva testy v `tests/e2e/forms.spec.ts` to vyvolají pokaždé (procházky 513026004 a 513026034 jen asi v jednom případě z osmi).
- **Chyba v testu:** klidná procházka mezi psaním a Esc přeskočila na jiné místo pole se stejným názvem, protože se mezitím dokreslila dřívější stránka. Teď drží jedno pole.
- Ruční test opravy vlastníka prošel 2026-12-29.
