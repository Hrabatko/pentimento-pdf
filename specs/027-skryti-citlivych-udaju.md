# 027 – Skrytí citlivých údajů

- **Stav:** hotovo
- **Priorita:** P1
- **Závisí na:** 006 a 007 (úprava textu), 008 (rozpoznání textu), 021 (odstranění skrytých údajů), 023 (zobrazení polí a komentářů)

## Cíl

Předat dokument, třeba smlouvu, AI modelu nebo cizímu člověku bez citlivých údajů. Text má zůstat čitelný a srozumitelný, jen místo jmen, rodných čísel a dalších údajů jsou v něm štítky. Skutečné údaje v kopii nesmí zůstat ani skryté. Bezplatný Adobe Reader to neumí.

## Popis

**„⋯ → Skrýt citlivé údaje…“** otevře vpravo panel se seznamem údajů ke skrytí. Seznam vzniká dvěma způsoby:

- **program navrhne** údaje s jasným tvarem: rodná čísla, IČO, DIČ, čísla účtů, telefony a e-maily;
- **uživatel označí** ostatní, hlavně jména, firmy a adresy. Program k nim najde všechny další výskyty v dokumentu, i v jiném pádu (Novák, Nováka, Novákovi).

Každý údaj dostane **štítek**, stejný v celém dokumentu: Jan Novák → [JMÉNO 1]. Štítek jde přejmenovat, třeba na [PRODÁVAJÍCÍ]. Na stránce je štítek bílým písmem v černém poli.

Program nic neskryje bez potvrzení. Po kontrole seznamu jsou dvě možnosti:

- **Uložit kopii…** vytvoří nové PDF bez citlivých údajů;
- **Zkopírovat text** dá text celého dokumentu se štítky do schránky, takže jde rovnou vložit do chatu s AI.

Otevřený dokument se nezmění. Všechno běží v počítači, program se nikam nepřipojuje.

## Akceptační kritéria

Kritéria označená **(N)** jsou návrh Claude Code, ne odpověď vlastníka; vlastník je schvaluje spolu se specifikací.

### Návrhy programu

- [x] Po otevření panelu program projde celý dokument a navrhne rodná čísla, IČO, DIČ, čísla účtů (i IBAN), telefony a e-maily. Údaje s kontrolní číslicí navrhne, jen když vychází. **(N)**
- [x] Stejný údaj pozná i v jiném zápisu: rodné číslo bez lomítka, účet nebo telefon s mezerami, údaj rozdělený na dva řádky.
- [x] Částky, data a lhůty program sám nenavrhuje; ručně je označit jde.
- [x] Dokument s 200 stránkami textu se projde do 3 sekund; okno přitom nezamrzne a hledání jde zrušit. **(N)**

### Ruční označení

- [x] Text označený myší jde přidat do seznamu a vybrat, co to je: jméno, firma, adresa nebo jiný údaj. **(N)**
- [x] Program k němu najde všechny další výskyty v dokumentu bez ohledu na velikost písmen a zalomení řádku.
- [x] Podobné tvary (jiný pád, samotné příjmení) nabídne také: jsou předem zaškrtnuté a v seznamu zřetelně odlišené, aby je uživatel zkontroloval.

### Seznam a štítky

- [x] Seznam ukazuje u každého údaje štítek, skutečný text a počet míst. Klik přejde na výskyt a na stránce je vidět, co se skryje. **(N)**
- [x] Vynechat jde celý údaj i jednotlivé místo.
- [x] Stejný údaj má v celém dokumentu stejný štítek, různé údaje mají různé štítky.
- [x] Štítek jde přejmenovat. Když by dva různé údaje měly stejný, program na to upozorní.
- [x] Program neukládá ani nenabízí tabulku, který štítek patří ke kterému údaji (rozhodnutí vlastníka 2026-12-25).
- [x] Zavření panelu nebo dokumentu s rozpracovaným ručním označením se nejdřív zeptá. **(N)**

### Kopie bez údajů

- [x] Před vytvořením kopie program ukáže souhrn: kolik údajů a míst se skryje, co zůstane viditelné a které stránky nešly prohledat (skeny bez rozpoznaného textu). Připomene, že nemusel najít všechno. **(N)**
- [x] V kopii je místo údaje štítek v černém poli. Okolní text se neposune; delší štítek se zmenší, aby se vešel. **(N)**
- [x] Štítky jdou v kopii najít, označit a zkopírovat jako běžný text, i v Adobe Readeru.
- [x] Skrytý údaj v kopii není nikde: ve stránkách, ve skrytých popiscích, v osnově, v adresách odkazů, ve vlastnostech dokumentu ani v nepoužitých částech souboru.
- [x] Kopie nemá popisné údaje, přílohy ani skripty (stejně jako „Odstranit skryté údaje“ v 021).
- [x] Vyplněná pole formuláře jsou v kopii běžný text a platí pro ně totéž co pro ostatní text. **(N)**
- [x] Komentáře v kopii nejsou a program to v souhrnu řekne.
- [x] Elektronický podpis certifikátem v kopii není, protože obsahuje jméno podepsaného a po úpravě by neplatil. Program to v souhrnu řekne.
- [x] Kopie dokumentu chráněného heslem heslo nemá a program to v souhrnu řekne. **(N)**
- [x] Program před uložením kopii znovu přečte jako cizí soubor. Když v ní skrytý údaj najde, kopii neuloží, text nezkopíruje a řekne, na které stránce problém je.
- [x] Výsledkem je vždy nový soubor; původní soubor touto cestou nejde přepsat.
- [x] Nabídnutý název souboru neobsahuje žádný skrytý údaj: „Smlouva Novák.pdf“ → „Smlouva [JMÉNO 1] – bez údajů.pdf“. **(N)**

### Zkopírování textu

- [x] „Zkopírovat text“ dá do schránky text celého dokumentu ve správném pořadí se štítky místo údajů. Stránky jsou oddělené řádkem s číslem strany. **(N)**
- [x] Text vzniká z ověřené kopie, takže pro něj platí stejná kontrola.
- [x] Stránky bez textu program po zkopírování vyjmenuje.

### Obrázky a skeny

- [x] Myší jde označit i obdélník: podpis, razítko, logo nebo část skenu. V kopii je toto místo černé přímo v obrázku a původní obsah v souboru není.
- [x] U skenu bez rozpoznaného textu program nabídne nejdřív text rozpoznat (008). Potom v něm hledá a skrývá stejně jako v běžném textu a začerní i místo v obrázku. **(N)**
- [x] Stránku, na které údaj nejde spolehlivě vymazat, program převede na obrázek s černými místy a rozpoznaným textem a řekne to. **(N)**

### Návaznost

- [x] Otevřený dokument zůstane beze změny, nevznikne neuložená změna (017).
- [x] Program při tom nenaváže žádné síťové spojení (ověřeno testem jako v 002).
- [x] Funguje česky i anglicky (011), ve světlém i tmavém režimu (010) a celé jde ovládat klávesnicí. Anglické rozhraní má anglické štítky. **(N)**

## Mimo rozsah

- Tabulka štítků a skutečných údajů (klíč) a vrácení údajů zpět do textu.
- Automatické rozpoznání jmen, firem a adres jazykovým modelem (zvětšilo by program o desítky až stovky MB).
- Odeslání dokumentu do AI přímo z programu.
- Víc souborů najednou; dokumenty jde předem sloučit (004).
- Záruka, že dokument nejde poznat podle obsahu, a právní posouzení anonymizace.

## Nastavení

Žádné.

## Otevřené otázky

Žádné.

## Poznámky

2026-12-25 (podnět vlastníka): odstranit citlivá data, ideálně začernit. Hlavní použití: smlouva se předá AI modelu bez citlivých údajů. Mění rozhodnutí z 2026-11-05, že se začernění nedělá.

2026-12-25 (rozhodnutí vlastníka): kombinace automatických návrhů a ručního označení; štítky místo pouhé černé; klíč ke štítkům ne; zkopírování textu pro AI ano.

2026-12-25 (rozhodnutí vlastníka): specifikace včetně kritérií (N) schválena jako milník M21; staví se po 021 (M19).

2026-12-25 (odpovědi vlastníka): staví se v pořadí 021 → 027 → 026; výsledkem je vždy nová kopie, otevřený dokument se nemění; komentáře se do kopie nepřenesou; podobné tvary jsou předem zaškrtnuté a odlišené.

2026-12-25 (zjištění Claude Code, ověřeno pokusem mimo projekt):

- Text 200 stran po 45 řádcích přečte jádro (`readPageText`) asi za 0,7 s.
- Přepsat část řádku na štítek jde už dnešní funkcí (`replaceTextLine`): po přepsání je při čtení na místě jména a rodného čísla jen štítek.
- Převod vyplněných polí na text (`flatten` v `@cantoo/pdf-lib`) skončí chybou, když některé pole nemá hotový vzhled. Bude potřeba vlastní převod.
- Bez nové knihovny. Návrhy údajů jsou jen pravidla a kontrolní součty, velikost programu se prakticky nezmění.

2026-12-25 (technické poznámky Claude Code, zatím neověřeno pokusem):

- Ověření kopie hledá skryté údaje i v rozbalených proudech a řetězcích souboru, bez ohledu na mezery a velikost písmen. Místa, která uživatel nechal viditelná, se nepočítají.
- Text z vypnutých vrstev v kopii ani ve zkopírovaném textu nebude (rozhodnutí vlastníka 2026-12-25, u Z-053). Pozor i na miniatury stránek, data XFA a strukturu dokumentu (`Alt`, `ActualText`).
- Skloňování: porovnání podle kmene slova a běžných koncovek; raději nabídnout víc než méně.
- Odhad: 3 dávky – (1) ruční označení, všechny výskyty, štítky, kopie s ověřením a zkopírování textu, (2) automatické návrhy, (3) obrázky, skeny a převod stránky na obrázek. Dokud není dávka 3, kopii dokumentu s místem, které nejde spolehlivě vymazat, program odmítne vytvořit.

2026-12-25 (stavba, dávka 1, Claude Code) – ruční označení, seznam, kopie s ověřením a zkopírování textu:

- **Panel** se otevře vpravo a seznam platí pro otevřený dokument. Úprava dokumentu při otevřeném panelu seznam zachová a místa najde znovu. Zavřením panelu se seznam zapomene (předtím se program zeptá).
- **Přidání:** text označený myší se rozšíří na celá slova a nabídne se do pole v panelu i s odhadem druhu; stejně tak hodnota vyplněného pole po kliknutí. Text jde i napsat, takže se dá pracovat jen klávesnicí.
- **Co se hledá:** nerozhoduje velikost písmen, mezery, pomlčky ani konec řádku. U jména navíc jiné pády (i když je označené už skloněné), samotné příjmení, iniciála, obrácené pořadí, zápis bez háčků a e-mail s příjmením. U firmy název bez „s.r.o.“ a v jiném pádu, u adresy ulice s číslem bez města. Všechno kromě celého údaje je mezi „podobnými“.
- **Štítky** se číslují podle druhu. Štítek, ve kterém je skrývaný údaj, program odmítne až při vytváření kopie.
- **Ověření kopie:** kopii přečte znovu vlastní čtení programu, potom pdf.js (nezávisle) a nakonec se prohledají všechna data souboru. Stačí jeden nález a kopie nevznikne.
- **Rychlost:** hustá smlouva s 200 stránkami se přečte za 0,8 s, prohledá za 0,8 s a kopie s ověřením trvá asi 8 s (jde zrušit, okno reaguje).
- **Původní soubor** nejde kopií přepsat ani jinou cestou k němu (jiná velikost písmen, odkaz na disku).
- **Chybějící části (dávky 2 a 3):** program zatím sám nic nenavrhuje a do obrázků nevidí. Dokument s údajem v rozpoznaném textu skenu odmítne, protože v obrázku by údaj zůstal.
- **Známá omezení:**
  - délka černého pole zhruba prozrazuje délku údaje (okolní text se podle kritéria neposouvá);
  - jméno rozdělené koncem stránky se najde jen po částech (samotné příjmení ano, samotné křestní jméno ne);
  - zkrácený název firmy („Contoso“ místo „Contoso Stavby“) a křestní jméno samotné se musí přidat zvlášť;
  - ve starých dokumentech z LaTeXu, kde je háček samostatný znak vedle písmene, se jméno s háčky nemusí najít;
  - když text používá písmo, které program neumí přečíst, souhrn na takové stránky upozorní.

2026-12-25 (ruční test vlastníka, dávka 1) – kopie skutečné faktury hlásila v Adobe Readeru „Na této stránce existuje chyba“:

- **Příčina:** některé programy píšou příkazy stránky těsně za sebou (`T*[(text)]TJ`). Zápis štítku se spojil s předchozím příkazem do neznámého `T*ET`. Pentimento i pdf.js takový příkaz přeskočí, proto to ověření kopie nepoznalo.
- **Stejná chyba byla i v přepsání řádku (006), ve vydaných verzích do 1.2.5:** přepsaný řádek skončil na špatném místě (u této faktury 28 ze 110 řádků).
- **Oprava** je na jednom společném místě (`applyEdits`). Ověřeno v Adobe Readeru: tatáž kopie jen s tímto místem opraveným se otevře bez hlášky, stejně tak nové kopie z opraveného programu.
- **Nová kontrola v testech:** každá kopie, každý přepsaný řádek a každý soubor uložený při náhodném klikání se prohlédne přísně, jako v Readeru (`tests/support/sound-content.ts`).

2026-12-26 (ruční test vlastníka): dávka 1 prošla.

2026-12-26 (stavba, dávka 2, Claude Code) – automatické návrhy:

- **Panel:** údaje od uživatele jsou nahoře, pod nimi oddíl „Návrhy programu“. Návrhy jsou předem zaškrtnuté a mají vlastní štítky (RODNÉ ČÍSLO, IČO, DIČ, ÚČET, TELEFON, E-MAIL). Dlouhý seznam se ukazuje po stovkách.
- **Kdy program údaj navrhne:**
  - rodné číslo, IČO, DIČ, účet a IBAN jen se správnou kontrolní číslicí; devítimístná rodná čísla (do roku 1953) ji nemají, proto u nich musí být lomítko nebo slovo „r. č.“;
  - telefon podle tvaru (+420…, mobil, pevná linka po trojicích) nebo podle slova před ním (tel., mobil…); IČO bez slova „IČO“ jen jako osm číslic, které nejsou datum ani částka;
  - e-mail podle zavináče a domény.
- **Stejný údaj** je i účet a jeho český nebo slovenský IBAN, telefon s předvolbou a bez ní, rodné číslo s lomítkem a bez něj, IČO bez úvodních nul. Má jeden štítek a jeden řádek v seznamu.
- **Odebraný návrh** se po úpravě dokumentu nevrátí; nový údaj přibude. Návrh, který uživatel označí jako jméno, firmu nebo adresu, se jím nahradí.
- **Zavření** se ptá jen na práci uživatele: přidaný údaj, odškrtnutí, jiný štítek nebo odebraný návrh. Na samotné návrhy ne.
- **Souhrn** upozorní, když uživatel nepřidal žádné jméno, firmu ani adresu, protože ty program sám nepozná.
- **Zrušené hledání** jde pustit znovu tlačítkem „Prohledat dokument“; bez něj nejde uložit neúplná kopie, protože se dokument před uložením vždy prohledá celý.
- **Rychlost:** 200 hustě popsaných stránek s 1 201 údaji projde okno za 2,1 s (limit 3 s) a nejdéle se zastaví na 0,2 s.
- **Pravidla** pro kontrolní číslice jsou porovnaná s knihovnou [python-stdnum](https://github.com/arthurdejong/python-stdnum) a [seznamem kódů bank ČNB](https://www.cnb.cz/export/sites/cnb/cs/platebni-styk/.galleries/ucty_kody_bank/download/kody_bank_CR.pdf); knihovna se nepoužívá.
- **Známá omezení:**
  - číslo s překlepem v kontrolní číslici program nenavrhne (podle kritéria); musí se přidat ručně;
  - DIČ jiných zemí než Česka a Slovenska, čísla občanských průkazů, pasů, karet a datových schránek nenavrhuje;
  - číslo, které jen vypadá jako telefon (např. číslo zakázky 777 123 456), se navrhne také a stačí ho odškrtnout;
  - e-maily, které se liší jen tečkou nebo pomlčkou, mají stejný štítek; skryjí se oba.

2026-12-26 (ruční test vlastníka): dávka 2 prošla.

2026-12-26 (stavba, dávka 3, Claude Code) – obdélníky, skeny a stránky převedené na obrázek:

- **Obdélník** se kreslí po stisknutí „Označit obdélník“; po jednom obdélníku se nástroj vypne, aby šlo dál označovat text. Z klávesnice se obdélník ukáže uprostřed viditelné části stránky a posouvá se šipkami (se Shiftem se mění velikost). Obdélníky mají v panelu vlastní oddíl: jdou nechat vidět, odebrat a klik k nim přejde. Patří ke stránce, takže se s ní přesunou i otočí.
- **Co je pod obdélníkem:** obrázek se začerní přímo ve svých bodech, čáry a tvary se z kopie vynechají, text se smaže a odkaz také. Co přes obdélník jen prochází (rámeček, čára tabulky), zůstane a černá ho překryje.
- **Stejný obrázek na víc místech** (logo na každé stránce) se začerní jen tam, kde je obdélník; souhrn na ostatní stránky upozorní.
- **Sken bez textu:** panel nabídne „Rozpoznat text“. Je to stejné rozpoznání jako v 008, takže se text přidá do otevřeného dokumentu a jde vrátit přes Zpět. Je to jediná změna otevřeného dokumentu a udělá se jen po kliknutí. Souhrn připomene, že text skenu je jen rozpoznaný.
- **Sken s textem:** údaj zmizí z rozpoznaného textu, místo se začerní v obrázku a přes něj je štítek. Černé pole je o kousek větší než písmena, takže u skenu zakryje i čárku nebo tečku hned za údajem.
- **Převod stránky na obrázek** (300 DPI) se použije, jen když místo nejde z kresby vyříznout (např. obdélník přes půlku podpisu nakresleného jednou čarou), když nejde přečíst začerňovaný obrázek nebo celá stránka. Text stránky v ní zůstane neviditelný na svém místě, jde hledat i kopírovat. Program po uložení řekne, které stránky to jsou, a v panelu to zůstane napsané do další změny. U stránky, kterou neumí přečíst, se text nejdřív rozpozná a údaje se hledají v něm.
- **Rozpoznávání textu** (Tesseract) hlásí místa slov nepřesně. Slovo někdy sahá přes další, takže se „Jan“ a „Novák“ četly každé zvlášť a jméno zůstalo vidět; jindy ocásek písmene J z černého pole vykukoval. Obojí je opravené i pro skeny rozpoznané dřív. Změřeno na 16 stránkách s 8 písmy a 368 jmény: z 324 celých jmen, která program ve skenu našel, nezůstal vidět žádný zbytek. U 44 jmen rozpoznání samo přečetlo špatné písmeno („Ouisová“ místo „Quisová“, „fan“ místo „Jan“).
- **Kontrola kopie** nově ověří i to, že jsou obrázky pod obdélníky opravdu černé a že pod nimi není žádný text.
- **Údaje uvnitř fotek JPG** (datum a místo pořízení) v kopii nejsou; platí to i pro „Odstranit skryté údaje“ (Z-058, viz [021](021-vlastnosti-dokumentu.md)).
- **Známá omezení:**
  - ve fotkách a obrázcích bez textu program sám nic nenajde; souhrn stránky s nimi vyjmenuje a označit se musí obdélníkem;
  - co rozpoznání přečte špatně, to program nenajde (např. rukou psaný text); taková místa se také označí obdélníkem;
  - převedená stránka je větší v souboru a při velkém zvětšení méně ostrá.

2026-12-26 (ruční test vlastníka): dávka 3 prošla. Všechna kritéria splněna, stav `hotovo`.

2026-12-27 (rozhodnutí vlastníka): panel a štítky dostanou novou podobu ve specifikaci [028](028-vzhled-skryvani-udaju.md). Mění se v ní kritérium „štítek v černém poli“: štítky v textu budou světlé v barvě druhu, ve skenech a u obdélníků zůstane černá.
