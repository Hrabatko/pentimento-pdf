# 028 – Hezčí skrývání citlivých údajů

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 027 (skrytí citlivých údajů), 010 (vzhled)

## Cíl

Část programu pro skrývání citlivých údajů má vypadat moderně a být přehlednější, hlavně štítky. Dnes jsou na stránce šedé rámečky, v kopii černé pruhy a v panelu textová pole se zaškrtávátky. Nápad vlastníka 2026-12-27.

## Popis

Jde jen o vzhled a ovládání panelu, vyznačení na stránce a podobu štítků. Co program najde a jak údaje z kopie odstraní, se nemění.

### Panel (podobu schválil vlastník 2026-12-27)

- **Nahoře** je název a pod ním průběžný součet: „Skryje se 7 údajů · 12 míst“.
- **Přidání** je jeden řádek: pole „Přidat text“ a tlačítko „Obdélník“. Volba druhu (Jméno, Firma, Adresa, Jiný) a tlačítko „Přidat“ se ukážou, až když je v poli text.
- **Seznam** má na každý údaj jeden řádek: ikona a barva druhu, skutečný text, pod ním štítek a počet míst. Vpravo je přeškrtnuté oko (skryje se) a šipka. U podobných tvarů je oranžově „2 ke kontrole“.
- **Kliknutí na řádek** ho rozbalí a přejde na první místo v dokumentu. Uvnitř jsou podobné tvary, štítek, místa a „Odebrat ze seznamu“. Rozbalený je vždy jen jeden údaj; nově přidaný údaj s podobnými tvary se rozbalí sám, aby je uživatel nepřehlédl.
- **Dole** zůstávají „Uložit kopii…“ a „Zkopírovat text“.
- **Na stránce** mají údaje stejnou barvu jako v seznamu, podobné tvary navíc tečkované podtržení.

### Štítky v uložené kopii (rozhodnutí vlastníka 2026-12-27 po vyzkoušení)

Štítky zůstanou bílým písmem v černém poli jako v 027. Barvy podle druhu jsou jen v panelu a na stránce, kde pomáhají při vybírání; příjemci kopie by nic neřekly. Údaj rozdělený do víc řádků má v kopii jen jedno pole se štítkem, bez prázdných polí navíc.

### Kam se přesunou dnešní funkce

| Dnes                                     | V návrhu                                                       |
| ---------------------------------------- | -------------------------------------------------------------- |
| Text ke skrytí, Co to je, Přidat         | pole „Přidat text“; druh a „Přidat“ se ukážou po napsání textu |
| Označit obdélník                         | tlačítko „Obdélník“ vedle pole                                 |
| Zaškrtávátko u údaje a u místa           | oko u řádku a u místa                                          |
| Štítek v textovém poli                   | v řádku jako text, přejmenování po rozbalení                   |
| Podobné – zkontrolujte                   | počet v řádku, jednotlivé tvary po rozbalení                   |
| Seznam míst                              | po rozbalení                                                   |
| Koš                                      | „Odebrat ze seznamu“ po rozbalení                              |
| Opakované kliknutí na text = další místo | klikání na místa v rozbaleném seznamu                          |
| Obdélníky, návrhy programu               | vlastní oddíly stejného seznamu                                |
| Hledání a jeho zrušení, sken bez textu   | pruh nad seznamem, jen když je potřeba                         |
| Nápovědné texty                          | při prázdném seznamu a po najetí myší                          |

## Akceptační kritéria

Kritéria označená **(N)** jsou návrh Claude Code, ne odpověď vlastníka; vlastník je schvaluje spolu se specifikací.

### Panel

- [x] Pod názvem panelu je průběžný součet údajů a míst, která se skryjí, a po přidání obdélníků i jejich počet. Změní se hned po každé úpravě seznamu. **(N)**
- [x] Přidání je jeden řádek s polem a tlačítkem „Obdélník“. Volba druhu a tlačítko „Přidat“ se ukážou, až když je v poli text, ať ho uživatel napsal, nebo označil na stránce; program přitom druh odhadne jako dnes.
- [x] Každý údaj má v seznamu jeden řádek: ikonu a barvu druhu, skutečný text, štítek a počet míst. Dlouhý text se zkrátí a celý se ukáže po najetí myší.
- [x] V okně vysokém 768 bodů je u ukázkové smlouvy vidět všech 7 údajů bez posouvání (dnes 2). **(N)**
- [x] Údaj s podobnými tvary má v řádku oranžově jejich počet „ke kontrole“.
- [x] Kliknutí na řádek údaj rozbalí a dokument přejde na jeho první místo. Rozbalený je nejvýš jeden údaj.
- [x] Nově přidaný údaj s podobnými tvary se rozbalí sám, aby je uživatel nepřehlédl.
- [x] V rozbaleném údaji jde nechat vidět jednotlivé podobné tvary a místa, přejít na kterékoli místo, přejmenovat štítek a odebrat údaj ze seznamu.
- [x] Místo zaškrtávátek je oko: přeškrtnuté znamená, že se údaj nebo místo skryje, otevřené, že zůstane vidět. Vynechaný údaj je v seznamu i jinak zřetelně odlišený.
- [x] Když má zůstat vidět jen část míst, řádek údaje to řekne, třeba „3 ze 4 míst“. **(N)**
- [x] Žádná funkce dnešního panelu nezmizí; platí tabulka výše. Zůstávají i upozornění na stejný štítek, krátký nebo nenalezený text, zrušené hledání, skeny bez textu a převedené stránky.

### Vyznačení na stránce

- [x] Údaje mají na stránce barvu svého druhu, stejnou jako v panelu, a text pod ní jde přečíst. Podobné tvary jsou oranžové s tečkovaným podtržením, vynechaná místa mají jen čárkovaný okraj.
- [x] Kliknutí na vyznačené místo rozbalí jeho údaj v panelu. Označování textu myší funguje dál i přes vyznačená místa. **(N)**

### Štítky v kopii

- [x] Štítek v kopii zůstane bílým písmem v černém poli jako v 027, stejně tak obdélníky a štítky ve skenech. (Změněno rozhodnutím vlastníka 2026-12-27; původně světlé pole v barvě druhu.)
- [x] Údaj rozdělený do víc řádků má v textu jen jedno pole se štítkem a po jeho zbytku nezůstane prázdné pole. (Přidáno 2026-12-27 z ručního testu vlastníka.)
- [x] Všechny kontroly kopie z 027 platí beze změny a jejich testy projdou.

### Návaznost

- [x] Celý panel jde ovládat klávesnicí a po každé úpravě zůstane uživatel tam, kde v seznamu byl. Tlačítka s ikonou mají popis pro čtečku i po najetí myší.
- [x] Nic nezáleží jen na barvě: druh poznáš i podle ikony a štítku. Text je dobře čitelný (kontrast aspoň 4,5 : 1) ve světlém i tmavém režimu. **(N)**
- [x] Funguje česky i anglicky (011).
- [x] Hledání není pomalejší než dnes: 200 stránek do 3 sekund (027). **(N)**

## Mimo rozsah

- Nové druhy údajů a jiné hledání (návrhy jmen, firem a adres jsou 029).
- Vzhled ostatních částí programu, včetně souhrnu před uložením kopie.
- Volba barev uživatelem.

## Nastavení

Žádné.

## Otevřené otázky

Žádné.

## Poznámky

2026-12-27: zapsáno jako nápad, vlastník ho chce probrat po dokončení úprav na GitHubu.

2026-12-27 (vlastník): postranní panel je funkčně v pořádku, ale nelíbí se vzhledem a měl by být jednodušší; o žádnou funkci se nesmí přijít.

2026-12-27 (zjištění Claude Code): v okně vysokém 768 bodů jsou v dnešním panelu vidět 2 údaje ze 7, protože formulář nahoře je pořád otevřený a každý údaj ukazuje všechno najednou. V nakresleném návrhu se vejde všech 7. Ikony jsou z už používané sady Tabler, nová knihovna není potřeba.

2026-12-27 (rozhodnutí vlastníka): podoba panelu z nákresu schválena („Ano, takhle“).

2026-12-27 (rozhodnutí vlastníka): specifikace včetně kritérií (N) schválena jako milník M22, štítky v kopii budou světlé v barvě druhu.

2026-12-27 (zjištění Claude Code, ověřeno pokusem mimo projekt):

- Světlé i tmavé zaoblené štítky jdou nakreslit do skutečné kopie, místa a velikost zůstanou stejné. Kontrast písma je v navržených barvách aspoň 6,7 : 1.
- Ve skenu je údaj začerněný přímo v bodech obrázku. Přes černou by na okrajích světlého štítku mohla zůstat vidět tmavá linka, proto tam štítky zůstanou černé.
- Barva v kopii prozradí jen druh údaje, který říká i štítek. U přejmenovaného štítku je druh poznat podle barvy.
- Odhad: 2 dávky – (1) panel a vyznačení na stránce, (2) štítky v kopii. Potom se znovu vyfotí snímky do Storu a README.

2026-12-27 (stavba, dávka 1, Claude Code) – panel a vyznačení na stránce:

- **Oko** je pořád zaškrtávátko, jen jinak vypadá. Čtečka i klávesnice s ním proto pracují jako dřív.
- **Přidání** dalšího údaje sbalí ten předchozí. Dokument se přitom neposune, uživatel zůstane u místa, které právě označil.
- **„Ke kontrole“** se počítají různé tvary, ne místa. U údaje, který má zůstat vidět celý, se neukazuje. Počet míst je u tvaru, jen když je větší než jedno.
- **Všechna místa nechaná vidět po jednom** jsou totéž jako vynechaný údaj: řádek se přeškrtne a další kliknutí na oko skryje zase všechna.
- **Kliknutí na obdélník** na stránce ho zvýrazní a ukáže v panelu; rozbalit u něj není co.
- **Opraveno při stavbě:** když na stránce zůstal označený text a uživatel klikl vedle něj, panel text nabídl znovu. Teď se kliknutí a tažení rozlišuje.
- **Opraveno po prvním ručním testu** (nahlásil vlastník 2026-12-27): kliknutí na šipku rozbaleného řádku ho nesbalilo. Test teď zkouší celou plochu všech řádků.
- **Oko ukáže své místo** (rozhodnutí vlastníka 2026-12-27, z ručního testu): kliknutí na oko u místa na něj zároveň přejde, i když je na jiné straně. Stejně se chová oko obdélníku. U celého údaje a u podobného tvaru, které mívají míst víc, se dokument posune, jen když není vidět žádné z nich (doplnil Claude Code).
- **Opraveno po ručním testu** (nahlásil vlastník 2026-12-27, chyba už od 1.3.0): po změně jazyka zůstaly štítky v seznamu v původním jazyce, i když 027 říká, že anglické rozhraní má anglické štítky. Teď se přeloží hned a čísla jim zůstanou. Štítek, který uživatel přepsal, se nemění.
- Barvy na stránce jsou poloprůhledné, takže text pod nimi zůstává černý. V nákresu měl barvu druhu, to u hotové stránky PDF nejde.

2026-12-27 (vlastník): dávka 1 ručně otestovaná, prošla.

2026-12-27 (stavba, dávka 2, Claude Code): světlé štítky v barvě druhu byly postavené a otestované, vlastník si je vyzkoušel.

2026-12-27 (rozhodnutí vlastníka, z ručního testu dávky 2): štítky v kopii budou **zpátky černé**. Barva příjemci nic neřekne, protože neví, co znamená. Vybíral ze tří podob: barevné, jednotně šedé, černé. Světlé štítky zůstaly jen v historii gitu (commit 16579b3).

2026-12-27 (stavba, dávka 2, Claude Code) – údaj rozdělený do víc řádků:

- **Nahlásil vlastník:** za slovem „nepřítomnosti“ zůstal prázdný pruh. Bylo to tak už ve verzi 1.3.0, jen černé.
- **Štítek je v posledním řádku údaje**, takže prázdné místo po začátku údaje je na konci řádku a není vidět. Kdyby tam měl být menší než 60 % velikosti v nejširším řádku, dostane ho poslední z řádků, kde se vejde dost velký; prázdné místo pak může zůstat i na začátku dalšího řádku.
- **Ve skenech** zůstávají černá všechna pole, protože zakrývají písmena v obrázku.
- Jinak je kopie stejná jako ve verzi 1.3.0; snímek ukázkové kopie pro Store se nezměnil ani o bod.

2026-12-27 (vlastník): dávka 2 ručně otestovaná, prošla. Specifikace je hotová.
