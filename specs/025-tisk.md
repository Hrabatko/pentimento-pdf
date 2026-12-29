# 025 – Tisk

- **Stav:** navrh
- **Priorita:** P1
- **Závisí na:** 002 (prohlížení), 014 (program pro Windows), 023 (zobrazení polí a komentářů)

## Cíl

Vytisknout dokument přímo z programu, i s úpravami, které ještě nejsou uložené. Dnes je potřeba soubor uložit a otevřít v Adobe Readeru. Mění rozhodnutí z 2026-11-05, že tisk zůstává na Readeru.

## Popis

Tlačítko **Tisk** v liště a Ctrl+P otevřou okno tisku s náhledem. Uživatel vybere tiskárnu, stránky a počet kopií a vidí, jak bude stránka na papíře ležet. Pro zvláštní vlastnosti tiskárny (zásobník, kvalita) otevře odkazem okno tisku Windows.

## Akceptační kritéria

Kritéria označená **(A)** nejsou z odpovědí vlastníka, ale z chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Otevření

- [ ] Tlačítko Tisk (ikona tiskárny vedle Uložit) a Ctrl+P otevřou okno tisku; bez otevřeného dokumentu nejsou k dispozici. **(A)**
- [ ] Tiskne se dokument tak, jak je právě vidět, včetně neuložených změn. Rozepsaný text se před tiskem potvrdí jako při ukládání.
- [ ] Tisk dokument nezmění: nevznikne neuložená změna a do souboru se nic nezapíše.

### Okno tisku

- [ ] Nabízí tiskárny nainstalované ve Windows; předvybraná je výchozí. Když žádná není, okno to řekne a tisk nenabídne.
- [ ] Stránky: všechny, aktuální, vybrané v panelu náhledů (když je jich vybráno víc) nebo rozsah ve tvaru „1-3, 5“ jako u rozdělení (004). Neplatný rozsah okno označí a nedovolí tisk. **(A)**
- [ ] Počet kopií 1 až 99; víc kopií se tiskne po celých sadách. **(A)**
- [ ] Barevně nebo černobíle; jednostranně, oboustranně podél delší strany nebo oboustranně podél kratší strany. **(A)**
- [ ] Velikost: **Přizpůsobit papíru** (výchozí; stránka se zmenší nebo zvětší na tisknutelnou plochu) nebo **Skutečná velikost**. **(A)**
- [ ] Stránka na šířku se na papír natočí sama, aby byla co největší; v dokumentu se nic neotočí. **(A)**
- [ ] Náhled ukazuje stránku na papíře podle zvolených možností, jde v něm listovat a po změně volby se hned přepočítá.
- [ ] Odkaz „Okno tisku Windows…“ otevře systémové okno se všemi vlastnostmi tiskárny. **(A)**
- [ ] Esc a Zrušit okno zavřou a nic se nevytiskne.

### Výsledek

- [ ] Vytištěná stránka má rozlišení aspoň 300 bodů na palec; při „Skutečné velikosti“ měří 100 mm v dokumentu 100 mm na papíře (odchylka do 1 mm).
- [ ] Stránky různých velikostí a natočení se vytisknou správně a ve správném pořadí.
- [ ] Vyplněná pole a komentáře se vytisknou, pokud nejsou nastavené jako netisknutelné; text poznámky schovaný pod ikonou se netiskne. **(A)**
- [ ] Příprava 200 běžných textových stránek trvá nejvýš 30 sekund. Ukazuje se průběh, jde ji zrušit a okno nezamrzne.
- [ ] Po odeslání program ohlásí „Odesláno na tiskárnu …“; když tisk selže, řekne to srozumitelně.
- [ ] Zavření programu během přípravy tisku se zeptá jako u ostatních běžících akcí (Z-043).

### Bezpečnost a soukromí

- [ ] Program kvůli tisku neuloží na disk žádný dočasný soubor s obsahem dokumentu. (Tiskovou frontu spravuje Windows.)
- [ ] Dokument, který tisk výslovně zakazuje, program nevytiskne a řekne proč. **(A)**
- [ ] Funguje i u dokumentu chráněného heslem (005).

### Návaznost

- [ ] Lišta se dál vejde do okna širokého 1200 i 900 px (010).
- [ ] Funguje v programu ze Storu, česky i anglicky (011), ve světlém i tmavém režimu (010). Ve webové verzi pro vývoj stačí okno tisku prohlížeče.

## Mimo rozsah

- Víc stránek na jeden list, brožura, plakát přes víc papírů.
- Tisk jen vybrané části stránky.
- Přidání čísel stránek, záhlaví nebo vodoznaku při tisku.
- Tisk víc souborů najednou a tisk z Průzkumníku bez otevření programu.
- Volba formátu papíru v okně programu (řídí se tiskárnou; změnit jde v okně tisku Windows).

## Nastavení

Program si do svého zavření pamatuje zvolenou tiskárnu a velikost; ostatní volby začínají vždy výchozí. **(A)**

## Otevřené otázky

1. **Jaké okno tisku?**
   - Doporučení: **vlastní okno s náhledem** a odkazem na okno Windows, jako má Acrobat. Uživatel vidí předem, co z tiskárny vyjede.
   - Druhá možnost: jen okno tisku Windows. Je to méně práce, ale není jisté, že ukáže náhled, a vybrat stránky z panelu náhledů v něm nejde.
2. **Barva, oboustranný tisk a kopie bez tiskárny na zkoušku:** vlastník doma tiskárnu nemá (2026-12-29), takže je nejde ověřit.
   - Doporučení: v okně programu nebudou; nastaví se v okně tisku Windows přes odkaz, který už specifikace má. Okno programu nabídne tiskárnu, stránky, velikost a náhled, tedy to, co ověřit jde.
   - Druhá možnost: nechat je v okně programu a před vydáním je vyzkoušet na skutečné tiskárně.

## Poznámky

2026-12-24 (vlastník): po porovnání s jinými programy se má nejdřív dohnat základ, který lepší aplikace mají.

2026-12-24 (zjištění Claude Code):

- Electron 45.6.1 (`webContents.print`, ověřeno v typech této verze) umí tisk bez systémového okna s volbou tiskárny, kopií, rozsahu, barvy a oboustranného tisku a seznam tiskáren (`getPrintersAsync`). Bez nové knihovny.
- Vestavěný prohlížeč PDF v Electronu podle starších hlášení uživatelů spolehlivě tisknout neumí. Proto se stránky nakreslí přes pdf.js jako obrázky ve vysokém rozlišení do skrytého okna a vytiskne se to. Rozložení na papíře tak má program plně v rukou.
- Změřeno v Chrome na tomto počítači: příprava stránky A4 v rozlišení 300 bodů na palec trvá asi 40 ms (sken 150 ms), v 600 bodech asi 130 ms (sken 570 ms).
- **Neověřeno:** skutečný tisk. Jako první krok stavby se vyzkouší tisk do „Microsoft Print to PDF“ a chování v balíčku pro Store; podle výsledku se způsob potvrdí, nebo se vlastník dozví o změně.
- Automatické testy ověří složené stránky před odesláním na tiskárnu; samotný papír musí ověřit ruční test.
- Odhad: 2 dávky – (1) ověření způsobu a tisk všech stránek s výběrem tiskárny, (2) náhled a ostatní volby.

2026-12-29 (vlastník): tisk má být další funkce; doma nemá tiskárnu, takže papír sám neověří.

2026-12-29 (zjištění Claude Code), co jde ověřit přes „Microsoft Print to PDF“ (jediná tiskárna na počítači vlastníka; tiskne do souboru PDF):

- **Jde ověřit:** že se vytisknou správné stránky ve správném pořadí a natočení, velikost na papíře v milimetrech, přizpůsobení a skutečná velikost, vyplněná pole a komentáře, rozlišení (tiskárna má 600 bodů na palec) a okno programu s náhledem.
- **Nejde ověřit:** oboustranný tisk (tiskárna ho neumí), víc kopií (umí jednu), okraje, na které skutečná tiskárna netiskne (tahle žádné nemá), a přesnost na skutečném papíře.
- Netisknutelné okraje se dají aspoň napodobit v jednotkových testech rozložení. Papír ověří jednorázový ruční test na cizí tiskárně (asi 10 minut), nejlépe před vydáním.
