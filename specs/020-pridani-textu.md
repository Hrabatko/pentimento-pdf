# 020 – Přidání nového textu

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 006 (přepsání textu), 018 (úprava odstavce), 010 (vzhled)

## Cíl

Dopsat do PDF text, který v něm nebyl: poznámku, datum, doplněný údaj nebo chybějící řádek. Text se zapíše přímo do stránky jako běžný text dokumentu, ne jako komentář navrch, jak to umí bezplatný Adobe Reader. Jde o etapu 3 přepsání textu (006). Nápad z 2026-11-18.

## Popis

V režimu „Upravit text“ (006) je tlačítko **„Přidat text“**. Po jeho zapnutí klik na stránku vytvoří na tom místě textové pole. Uživatel napíše text, Enter začne nový řádek a klik mimo pole nebo Ctrl+Enter text vloží.

Během psaní je u pole malá lišta s **písmem** (bezpatkové, patkové, případně písma dokumentu), **velikostí**, **barvou**, **tučným**, **kurzívou** a **podtržením** (podtržení doplněno 2026-12-20). Výchozí písmo, velikost a barva se převezmou z nejbližšího textu na stránce, aby nový text ladil s dokumentem.

Přidaný text je pak běžný text dokumentu: jde ho znovu upravit dvojklikem (006, 018) a v režimu úprav i **přesunout tažením**.

## Akceptační kritéria

Kritéria označená **(A)** nejsou přímo z odpovědí vlastníka, ale z chování Adobe Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Přidání

- [x] V režimu „Upravit text“ je tlačítko „Přidat text“ (jen u dokumentu, který jde upravovat). Po zapnutí má ukazatel myši nad stránkou tvar textového kurzoru. **(A)**
- [x] Klik na stránku vytvoří na tom místě prázdné textové pole s kurzorem; první řádek textu začíná v místě kliknutí. **(A)**
- [x] Enter začne nový řádek; šířka pole se řídí nejdelším řádkem (text se sám nezalamuje). Klik mimo pole nebo Ctrl+Enter text vloží, Esc pole zruší a nic nezmění. Prázdné pole se nevloží. **(A)**
- [x] Po vložení se tlačítko „Přidat text“ vypne (další text = znovu tlačítko); režim úprav zůstává zapnutý. **(A)**
- [x] Vložený text je opravdový text stránky: hledání (Ctrl+F) a kopírování ho najdou, Adobe Reader ho zobrazí stejně a nejde v něm o komentář (anotaci).

### Písmo a formát

- [x] Lišta u pole nabízí písmo: **bezpatkové** (Noto Sans), **patkové** (Noto Serif) a písma dokumentu na stránce, která obsahují všechny znaky napsaného textu (jiná jsou nedostupná s vysvětlením v nápovědě). **(A)**
- [x] Velikost písma (výběr 6–72 bodů i vlastní hodnota), barva (několik předvoleb a výběr libovolné barvy), tučné (Ctrl+B), kurzíva (Ctrl+I) a podtržení (Ctrl+U; doplněno se souhlasem vlastníka 2026-12-20). Změna se hned projeví v poli. **(A)**
- [x] Formát platí pro celý přidaný text (viz Mimo rozsah).
- [x] Výchozí písmo, velikost a barva jsou podle nejbližšího textu na stránce (u písma dokumentu jen když obsahuje české znaky, jinak odpovídající Noto Sans / Noto Serif podle toho, zda je patkové); na prázdné stránce Noto Sans 11 bodů černě. **(A)**
- [x] Funguje čeština a angličtina včetně diakritiky; písma Noto (OFL-1.1, už součástí programu) se do dokumentu vloží jen s použitými znaky, aby soubor nenarostl zbytečně.

### Další úpravy a přesun

- [x] Přidaný text jde znovu upravit dvojklikem jako ostatní text (006); víceřádkový jako odstavec (po 018) — do té doby po řádcích.
- [x] V režimu úprav se přidaný text pod myší orámuje a jde ho tažením přesunout na jiné místo na stejné stránce; Esc během tažení přesun zruší. **(A)**
- [x] Přesouvat jde přidaný text i po uložení a znovuotevření dokumentu v Pentimento PDF.
- [x] Delete nebo Backspace u orámovaného (vybraného) přidaného textu ho smaže. **(A)**

### Návaznost

- [x] Přidání, úprava, přesun i smazání jsou neuložené změny (hvězdička, zvýrazněné Uložit, 017); každá jde vrátit jedním Zpět a provést znovu Znovu a 009 ukáže místo. **(A)**
- [x] Funguje na otočené stránce (003): text se píše vodorovně z pohledu uživatele.
- [x] Uložení funguje jako u ostatních úprav, včetně hesla (005).
- [x] Funguje česky i anglicky (011), ve světlém i tmavém režimu (010), v programu i ve webové verzi pro vývoj.

## Mimo rozsah

- Různé formátování uvnitř jednoho přidaného textu (např. jedno slovo tučně) — každý formát = samostatný přidaný text.
- Zalamování na pevnou šířku pole a zarovnání na střed, vpravo, do bloku.
- Přesun a změna formátu původního textu dokumentu (jen přidaného).
- Libovolná písma z Windows (licence vkládání písem).
- Otočený nebo svislý text, text podél křivky.
- Textová pole formulářů a komentáře (doména Readeru).

## Nastavení

Žádné (výchozí formát se bere z okolního textu).

## Otevřené otázky

Žádné.

## Poznámky

2026-11-18 (odpovědi vlastníka): tlačítko „Přidat text“ a klik na místo; výběr písem (bezpatkové, patkové, písma dokumentu se všemi znaky); velikost, barva, tučné, kurzíva; víc řádků přes Enter, šířka podle textu; přidaný text jde znovu upravit i přesunout tažením; výchozí formát podle nejbližšího textu na stránce; staví se po obrázcích do PDF (M17) jako milník M18.

2026-11-18 (rozhodnutí vlastníka): specifikace včetně kritérií označených (A) **schválena**, stav `pripraveno`, milník M18; staví se po obrázcích do PDF (M17).

2026-11-18 (technické poznámky Claude Code):

- Zápis textu využije jádro 006/018 (kódování znaků, vkládání písem Noto). Přidaný text se v obsahu stránky ohraničí značkou (marked content, např. `/PentimentoText BDC … EMC`, jako značky podpisů 012), aby ho program po znovuotevření poznal a dovolil přesun a smazání. Ostatní programy značku ignorují.
- Přesun = změna polohy v matici textu uvnitř značky; ostatní obsah stránky zůstane bajt po bajtu stejný.
- Písma dokumentu: jen vložená písma, u kterých jdou ověřit tvary všech znaků (stejné pravidlo jako oprava 006 z 2026-11-06); podmnožiny písem bývají neúplné, proto je výchozí volba často Noto.
- Odhad: 2–3 dávky — (1) přidání textu jedním formátem, (2) lišta formátu a výchozí formát z okolí, (3) přesun, smazání a znovuotevření.

2026-11-30 (rozhodnutí vlastníka): staví se **hned**, ve vlastní větvi z `main`, před úpravou odstavce (M5) a záložkami (M16); obrázky do PDF (019) mezitím čekají na ruční test ve své větvi. Důvod: vlastník potřebuje vepisovat do formulářů jméno, příjmení a další údaje. Předává se po dávkách — první dávka (přidání textu jedním písmem) jde k vyzkoušení samostatně.

2026-11-30 (rozhodnutí vlastníka, změna kritéria): úprava víceřádkového přidaného textu **jako odstavce** čeká na 018 (označeno „(po 018)“); do té doby jde víceřádkový přidaný text upravit po řádcích (006), jednořádkový normálně.

2026-11-30 (dávka 1, volby Claude Code podle pravidla 4 v `CLAUDE.md`):

- Tlačítko **Přidat text** je v liště hned vedle „Upravit text“ a ukáže se jen v režimu úprav. Esc postupně zruší rozepsané pole, pak vypne Přidat text, pak režim úprav. Po Esc v poli zůstává Přidat text zapnuté (nic se nevložilo); vypne se až po vložení.
- Místo kliknutí = levý horní roh prvního řádku (začátek velkých písmen); další řádky jsou pod ním s řádkováním 1,2.
- Přidaný text je samostatná vrstva obsahu stránky ve značce `/PentimentoText <</Id (…)>> BDC … EMC` (marked content). Značka zůstane, i když se pak řádek upraví dvojklikem (006) — úprava píše do stejné značky. Původní obsah stránky se jednou obalí `q … Q` (jako u podpisů 012).
- V dávce 1 je formát pevný: Noto Sans 11 bodů černě; lišta formátu a výchozí formát podle okolí přijdou v dávce 2.

2026-11-30 (dávka 2, volby Claude Code podle pravidla 4 v `CLAUDE.md`):

- Lišta formátu je **nad polem** (nezakrývá místo, kam se píše). Předvolené barvy: černá, tmavě modrá, modrá, červená, zelená; „Jiná barva…“ otevře výběr barvy Windows. Velikost: seznam 6–72 bodů nebo libovolné číslo 1–500 (i s desetinnou čárkou).
- **Písmo dokumentu** se nabízí jen z obsahu samotné stránky (ne z vnořených objektů 007) a jen když jeho tvary znaků jdou ověřit (stejné pravidlo jako 006). U písma dokumentu se tučné a kurzíva nemění (písmo má svůj řez); tlačítka jsou neaktivní s vysvětlením. Když uživatel napíše znak, který zvolené písmo dokumentu nemá, přepne se pole samo na odpovídající Noto (patkové / bezpatkové).
- „Nejbližší text“ = řádek, jehož obdélník je nejblíž místu kliknutí. Barva se čte z operací obsahu (RGB, šedá, CMYK); jiný barevný prostor = černá.
- Náhled v poli písmo dokumentu jen napodobuje (patkové / bezpatkové); vložený text má písmo skutečné.
- Lišta i pole jdou ovládat klávesnicí; Ctrl+Enter vloží text i z lišty, Esc zruší pole odkudkoli.

2026-11-30 (dávka 3, volby Claude Code podle pravidla 4 v `CLAUDE.md`):

- Přidaný text se pod myší orámuje a ukazatel má tvar „přesunout“. **Stisk a tažení** = přesun, **klik** = výběr (plný rámeček), **Delete / Backspace** smaže vybraný text, **dvojklik** upraví řádek (006). Esc během tažení přesun zruší; Esc u vybraného textu výběr zruší.
- Přesun = jedna posunutí (`1 0 0 1 dx dy cm`) hned za značkou; další přesun ho přepíše, nehromadí se. Smazání odstraní celou značku s textem. Mění se jen vrstva obsahu se značkou; ostatní vrstvy stránky (např. podpisy 012) zůstanou bajt po bajtu stejné.
- Přidaný text se pozná podle značky v souboru, takže přesun i smazání fungují i po uložení a znovuotevření. Text, který v dokumentu byl, se jako přidaný nevybere a Delete ho nesmaže.
- Při smazání zůstane vložená podmnožina písma v prostředcích stránky (nepoužitá, desítky kB); úklid nepoužitých písem by mohl patřit do 021.

2026-12-01 (ruční test vlastníka, oprava): po výběru velikosti písma ze seznamu nabídek program hlásil „Akce se nepovedla: Cannot read properties of undefined (reading 'toLowerCase')“. Příčina: Chrome při výběru položky ze seznamu pošle událost „stisk klávesy“ bez klávesy. Opraveno (`src/ui/keys.ts`, i v hlavní obsluze klávesnice); test „výběr velikosti ze seznamu nabídek nehlásí chybu“ před opravou selhal.

2026-12-20 (ruční test vlastníka, opravy):

- Lišta formátu u pravého okraje stránky byla schovaná: lišta se teď posune doleva, aby byla celá na stránce a ve viditelné části okna; u horního okraje je pod polem.
- Velikost nešla vybrat ze seznamu: seznam nabídek u pole (datalist) se v programu neotevřel. Teď je vedle pole s velikostí samostatný rozbalovací seznam 6–72; vlastní hodnota jde dál napsat.
- Rozbalovací seznam velikostí byl moc úzký a dvouciferné hodnoty nebyly vidět (ruční test vlastníka 2026-12-20): seznam je teď široký aspoň 4 rem, test hlídá, že se vejde „72“ i se šipkou.

2026-12-20 (rozhodnutí vlastníka): velikost písma je **jedno pole se šipkou** jako ve Wordu, místo pole a samostatného rozbalovacího seznamu vedle sebe. Do pole jde napsat vlastní hodnotu (i s desetinnou čárkou); šipka otevře vlastní seznam 6–72 (kreslí ho program, takže funguje i v programu). Ovládání klávesnicí: šipka dolů / nahoru otevře seznam a posouvá výběr, Enter vybere, Esc zavře jen seznam (rozepsaný text zůstane).

2026-12-20 (rozhodnutí vlastníka, změna kritéria): **podtržení** přibylo do lišty (tlačítko U, Ctrl+U), jako má Acrobat; **písmo** je stejné pole se šipkou a stejným seznamem jako velikost (dřív seznam Windows, který po rozbalení vypadal jinak). Volby Claude Code:

- Podtržení se v PDF kreslí jako tenký obdélník v barvě textu pod každým neprázdným řádkem (0,1 velikosti písma pod účaří, tloušťka 0,05 velikosti), uvnitř značky přidaného textu. Proto se přesune a smaže spolu s textem a funguje i s písmem dokumentu (tučné a kurzíva tam nejdou). Hledání a kopírování textu neovlivní.
- Do pole písma nejde psát, jen vybírat (klik na pole nebo na šipku otevře seznam). Písmo dokumentu, které nemá některý napsaný znak, je v seznamu šedé s vysvětlením a nejde vybrat.
- ~~Při úpravě přidaného textu dvojklikem (006) se podtržení nemění.~~ Opraveno téhož dne po ručním testu vlastníka (čára po úpravě nebo smazání textu zůstávala): podtržení každého řádku je ve vlastní značce `/PentimentoUnderline` a kreslí se v prostoru svého řádku (matice řádku jako `cm`). Po každé úpravě řádku dvojklikem program čáru najde podle matice řádku a přizpůsobí ji nové délce textu; když je řádek prázdný, čáru smaže. Úprava textu i čáry je jeden krok pro Zpět. Test „podtržení se po úpravě textu dvojklikem zkrátí a po smazání zmizí“ před opravou selhal.

2026-12-20 (rozhodnutí vlastníka): ruční test prošel (kroky 1–38), specifikace je **hotová** (milník M18) a sloučí se do `main` jako verze 1.1.0. Otevřené zůstává jen kritérium „víceřádkový jako odstavec (po 018)“. Úprava přidaného textu s lištou formátu je samostatný nápad 022.

2026-12-21 (nalezeno revizí kódu, oprava): klávesové zkratky okna nepoznaly víceřádkové pole přidaného textu – **Home a End** skočily na první nebo poslední stránku místo posunu kurzoru a **Ctrl+Z** vrátilo předchozí úpravu dokumentu. Teď patří klávesy v poli poli (`isTyping` v `src/ui/main.ts`). Test: „Home, End a Ctrl+Z při psaní pracují v poli, ne s dokumentem“ v `tests/e2e/add-text.spec.ts` (před opravou selhal).

2026-12-22 (nalezeno novými testy, oprava): na některých stránkách, jejichž obsah po sobě nechává „zapnuté“ zvětšení nebo posun (víc neuzavřených `q`, přebytečná `Q`), se přidaný text zapsal na jiné místo a v jiné velikosti. Program teď původní obsah nejdřív uzavře (`src/core/page-isolation.ts`, společné pro 008, 012 a 020). Test: `tests/unit/text/unclosed-state.test.ts`.

2026-12-23 (oprava bodů 2 a 15 nezávislé revize verze 1.2.4): rozepsaný přidávaný text se při uložení a při otevření jiného souboru potvrdí a zavření programu se na něj zeptá, stejně jako u přepisovaného řádku (006). Prázdné pole se za změnu nepovažuje. Test: `tests/e2e/unsaved-text.spec.ts`.

2026-12-23 (důsledek opravy šířek písem v 006): „nejbližší text“ pro výchozí formát měří vzdálenost nahoru a dolů dvojnásobně. S přesnými šířkami jinak vedle krátkého řádku vyhrál o kousek bližší nadpis nad ním. Test: „vedle textu platí jeho formát…“ v `tests/unit/text/text-format.test.ts`.

2026-12-23 (oprava Z-035): když otevření pole skončí nečekanou chybou, další kliknutí pole zase otevře; dřív až po otevření jiného dokumentu. Test: „po nečekané chybě při otevírání pole…“ v `tests/e2e/add-text.spec.ts`.

2026-12-23 (oprava Z-040, rozhodnutí vlastníka): když část přidaného textu skončí mimo viditelnou část stránky (po vložení i po přetažení), program na to upozorní; sám text neposune. Úpravy dvojklikem se to netýká, viz Z-049 v [zjisteni.md](zjisteni.md). Test: „text přes okraj stránky…“ v `tests/e2e/add-text.spec.ts` a `tests/unit/text/add-text.test.ts`. Náhodné klikání takový text vrátí přes Zpět.

2026-12-26 (nalezeno testy při stavbě 027, oprava): kliknutí pro nový text se ztratilo, když se stránka po Zpět nebo jiné úpravě zrovna překreslovala. Místo na stránce se teď počítá ze stránky samotné, ne z jejího obrázku (`src/ui/page-point.ts`); stejně i u podpisu (012) a přepsání řádku (006). Test: „Přidat text: kliknutí na stránku, která se po Zpět zrovna překresluje…“ v `tests/e2e/unsaved-text.spec.ts`.

2026-12-30: úprava odstavce (018) je hotová, ale text přidaný v programu záměrně vynechává (`addedOperations` v `paragraphs.ts`), protože má vlastní značku, přesun, smazání a podtržení. Kritérium „víceřádkový jako odstavec (po 018)“ je proto dál otevřené, už ale na nic nečeká; kdy se udělá, určí vlastník.

2026-12-30 (rozhodnutí vlastníka, dodělání otevřeného kritéria): víceřádkový přidaný text se dvojklikem upraví celý najednou. Čeká na ruční test vlastníka (kroky 40–51 v [checklistu](../docs/testovani/020-pridani-textu.md)); kritérium se odškrtne po něm. Volby Claude Code:

- Řádky zůstanou tak, jak je uživatel oddělil Enterem; program je sám nezalamuje, stejně jako při přidání textu. Na příliš dlouhý text upozorní. Pole roste s nejdelším řádkem a na otočené stránce se otáčí s textem.
- Písmo, velikost, barva, podtržení, místo i značka přidaného textu zůstanou. Změna formátu dál patří do nápadu [022](022-uprava-pridaneho-textu.md).
- Text s jedním řádkem se upravuje jako dosud (006, Enter potvrdí). Alt a dvojklik upraví i u delšího textu jen jeden řádek, stejně jako u odstavce (018).
- Text přidaný na otočené stránce dřív nešel upravit vůbec; teď jde, i když má jen jeden řádek.
- Vymazaný text zmizí celý i s podtržením, jako po klávese Delete.
- Když text mezitím změnil jiný program tak, že už nemá podobu, v jaké ho Pentimento zapisuje, upravuje se dál po řádcích.

Čtení je v `src/core/text/added-text-block.ts`, zápis v `src/core/text/added-text-edit.ts`; obsah skládá stejný kód jako při přidání (`addedContent` v `add-text.ts`). Testy: `tests/unit/text/added-text-edit.test.ts` porovnává upravený text s textem, který se tak rovnou přidal; v aplikaci `tests/e2e/add-text.spec.ts`; náhodné klikání má nový krok „přepsat přidaný text“.

2026-12-30 (nahlášeno vlastníkem při ručním testu, oprava): Alt a dvojklik u přidaného textu nefungoval ve dvou situacích. Na otočené stránce program ohlásil „šikmý nebo otočený text“; když přidaný text ležel přes text dokumentu, otevřel se ten původní. Stejně se místo jednořádkového přidaného textu otevřel odstavec pod ním i obyčejným dvojklikem. Teď se vždy upravuje přidaný text, na který uživatel klikl, a kliknutí mezi dva řádky vezme ten bližší. S klávesou Alt se orámuje jen řádek a nápověda to říká. Testy: čtyři nové v `tests/e2e/add-text.spec.ts` (před opravou selhaly) a „jeden řádek jde upravit samostatně…“ v `tests/unit/text/added-text-edit.test.ts`.

2026-12-30 (příčina hlášení vlastníka, nalezená na jeho dokumentu): v rámečku přidaného textu fungovalo Alt a dvojklik jen přesně na písmenech. Vedle krátkého řádku (třeba města pod delší ulicí) program řekl, že tam žádný text není. Teď se v rámečku vždy otevře řádek, na jehož výšce uživatel klikl. Test: „Alt a dvojklik vedle krátkého řádku…“ v `tests/e2e/add-text.spec.ts` (ve verzi před opravou selhal).

2027-01-01 (potvrzení vlastníka): úprava víceřádkového přidaného textu i oprava Alt a dvojkliku prošly ručním testem. Kritérium je odškrtnuté a specifikace tím má splněná všechna kritéria.

2027-01-01 (oprava Z-062): přidaný text se znakem, který nemá žádné písmo, se nevloží a pole zůstane otevřené s textem i nastaveným formátem; podrobnosti jsou v poznámkách [006](006-prepsani-textu.md).
