# 026 – Vyplňování formulářů: ruční test

Specifikace: [`specs/026-vyplnovani-formularu.md`](../../specs/026-vyplnovani-formularu.md)

## Dávka 1 – vyplnění polí, podbarvení, Zpět a uložení

### Příprava

1. Projekt je ve větvi `026-vyplnovani-formularu`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty; verze ze Storu může zůstat nainstalovaná).
2. Zkopírovat `tests/data/formular-k-vyplneni.pdf` na plochu pod názvem `Formulář.pdf`.
3. Hodí se i vlastní běžný formulář s poli (ne úřední, který umí jen Adobe Reader); do složky projektu ho neukládat.

### Kroky

| #   | Krok                                                                                                       | Očekávaný výsledek                                                                                         | Kritérium           |
| --- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | Otevřít `Formulář.pdf`                                                                                     | Pole jsou světle modrá, „Částka“ má červený okraj, „Číslo smlouvy“ podbarvené není (je jen ke čtení)       | Kam psát 1, 3       |
| 2   | Kliknout do „Jméno a příjmení“, napsat „Žluťoučký kůň“, Enter                                              | Text je v poli i s háčky, v titulku je hvězdička a tlačítko Uložit zmodrá                                  | Vyplnění 1, 8       |
| 3   | Kliknout tam znovu, něco připsat a stisknout Esc                                                           | Vrátí se „Žluťoučký kůň“                                                                                   | Vyplnění 1          |
| 4   | „Rodné číslo“: psát víc než 10 číslic                                                                      | Každá číslice má svoje políčko, víc než 10 nejde napsat                                                    | Vyplnění 6          |
| 5   | „Poznámka“: napsat dlouhou větu, Enter a další řádek, kliknout jinam                                       | Text se zalomí podle šířky pole, Enter začal nový řádek                                                    | Vyplnění 2          |
| 6   | „Město“, „Barva“ a „Dny“: vybrat ze seznamu; do „Barva“ zkusit napsat i vlastní; v „Dny“ vybrat dva s Ctrl | Hodnoty se ukážou; vlastní barva jde napsat, dny jsou vybrané oba a řádky seznamu při klikání neposkakují  | Vyplnění 4          |
| 7   | Zaškrtnout „Souhlas“ a „Novinky“, pod nimi klikat na dva přepínače                                         | Stačí jedno kliknutí; z kulatých přepínačů je vybraný vždy jen jeden                                       | Vyplnění 3          |
| 8   | „Heslo k účtu“: něco napsat a Enter                                                                        | Píšou se tečky; program řekne, že heslo do souboru neuloží, a pole zůstane prázdné                         | Vyplnění 6          |
| 9   | „Klient“: vyplnit a přejít na stranu 2                                                                     | Stejná hodnota je i na druhé, otočené stránce                                                              | Vyplnění 7          |
| 10  | Několikrát **Zpět** a **Znovu**                                                                            | Vrací se vždy jedno pole a program žlutě ukáže, které to bylo                                              | Uložení 1           |
| 11  | Rozepsat jakékoli pole, nechat v něm kurzor a zvětšit stránku (Ctrl a kolečko)                             | Rozepsaný text i kurzor zůstanou, pole sedí na svém místě                                                  | Vyplnění 1          |
| 12  | S rozepsaným polem zavřít okno křížkem, v otázce zvolit **Zrušit**, potom Ctrl+S                           | Program se zeptá; po Ctrl+S je uložený i rozepsaný text                                                    | Uložení 2           |
| 13  | Uložený soubor otevřít v Adobe Readeru                                                                     | Všechny hodnoty jsou vidět i s háčky a jdou dál měnit; Reader nehlásí chybu                                | Uložení 3           |
| 14  | ⋯ → **Zvýraznit pole formuláře** vypnout, program zavřít a znovu otevřít s formulářem                      | Podbarvení zůstane vypnuté, rámečky polí jsou vidět dál; u dokumentu bez polí tahle položka v nabídce není | Kam psát 2          |
| 15  | Vložit **Podpis** přes pole „Klient“ a zkusit ho přesunout                                                 | Podpis jde chytit a přesunout, do pole se přitom nepíše                                                    | Návaznost 2         |
| 16  | Zapnout **Upravit text** a kliknout do pole                                                                | Pole jde vyplnit i tak                                                                                     | Návaznost 1         |
| 17  | ⋯ → **Skrýt citlivé údaje…**, přidat vyplněné jméno a uložit kopii                                         | V kopii je místo jména štítek                                                                              | Návaznost 3         |
| 18  | Vlastní formulář: vyplnit, uložit, otevřít v Adobe Readeru                                                 | Text má v polích rozumnou velikost a je ve správném místě                                                  | Vyplnění, Uložení 3 |

Dávka 1 prošla ručním testem vlastníka 2026-12-28.

## Dávka 2 – klávesnice, výpočty, tlačítka a skripty

### Příprava

1. Zavřít program, pokud běží, a znovu spustit `spustit.cmd`.
2. Zkopírovat nový `tests/data/formular-k-vyplneni.pdf` na plochu pod názvem `Formulář.pdf`. Přibyly v něm „Počet kusů“, „Cena za kus“, „Celkem“ a „Podpis“.

### Kroky

| #   | Krok                                                                           | Očekávaný výsledek                                                                                                 | Kritérium     |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------- |
| 1   | Otevřít `Formulář.pdf` a podívat se na dva přepínače pod „Souhlas“             | Jsou kulaté i s modrým podbarvením; tlačítko „Odeslat“ a místo „Podpis“ mají rámeček                               | Vyplnění 3    |
| 2   | Kliknout do „Jméno a příjmení“, napsat jméno a dál už jen Tab a psát           | Tab jde po řádcích shora dolů, „Zkratka“ je hned za „Rodné číslo“; „Číslo smlouvy“ přeskočí                        | Vyplnění 5    |
| 3   | Na „Souhlas“ stisknout mezerník, na přepínačích mezerník a šipky               | Políčko se zaškrtne, šipky vybírají z přepínačů; kolem vybraného je jen jeden modrý rámeček                        | Vyplnění 3, 5 |
| 4   | Tabem dojít až za „Podpis“ a potom Shift+Tab                                   | Program přejde na „Klient“ na druhé stránce a zase zpátky                                                          | Vyplnění 5    |
| 5   | „Počet kusů“ 3, „Cena za kus“ 1234,5 a Enter                                   | Cena se ukáže jako 1.234,50 Kč a „Celkem“ jako 3.703,50 Kč                                                         | Výpočty 1, 2  |
| 6   | Změnit počet na 4 a potom dát **Zpět**                                         | Celkem se přepočítá na 4.938,00 Kč a Zpět vrátí počet i součet najednou                                            | Výpočty 1     |
| 7   | Do „Cena za kus“ napsat „nevím“ a Enter                                        | Program řekne, že do pole patří číslo, a cena zůstane původní                                                      | Výpočty 2     |
| 8   | Kliknout na tlačítko „Odeslat“                                                 | Nic se neodešle; program řekne, že skripty kvůli bezpečnosti nespouští                                             | Zvláštní 3    |
| 9   | Kliknout do místa „Podpis“, potom tam přes **Podepsat** vložit obrázek podpisu | Zpráva pošle na Adobe Reader a na tlačítko „Podepsat“; vložený podpis jde chytit a přesunout                       | Zvláštní 4    |
| 10  | Uložit a otevřít v Adobe Readeru; změnit tam počet kusů                        | Hodnoty i měna vypadají stejně a Reader součet přepočítá                                                           | Uložení 3     |
| 11  | Otevřít úřední formulář, který umí jen Adobe Reader                            | Program to po otevření řekne česky a zpráva zůstane, dokud ji nezavřete                                            | Zvláštní 1    |
| 12  | ⋯ → **O programu**                                                             | Je tam věta, že program skripty uvnitř dokumentů záměrně nespouští                                                 | Skripty 2     |
| 13  | Vlastní formulář s výpočty nebo datem: vyplnit první pole                      | Když formulář potřebuje skript, program na to jednou upozorní; výsledek, který by počítal skript, jde napsat ručně | Výpočty 3     |

Dávka 2 prošla ručním testem vlastníka 2026-12-28.

## Dávka 3 – uzamčená kopie a návaznost na ostatní funkce

Dávka 3 prošla ručním testem vlastníka 2026-12-28.

### Příprava

1. Zavřít program, pokud běží, a znovu spustit `spustit.cmd`.
2. Zkopírovat `tests/data/formular-k-vyplneni.pdf` na plochu pod názvem `Formulář.pdf` (stejný jako v dávce 2).

### Kroky

| #   | Krok                                                                           | Očekávaný výsledek                                                                                            | Kritérium   |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Spustit program bez dokumentu                                                  | Na úvodní obrazovce je „Vyplnění formulářů a doplnění textu“                                                  | –           |
| 2   | Otevřít `Formulář.pdf` a vyplnit několik polí včetně políčka, přepínače a ceny | Jako v dávkách 1 a 2                                                                                          | –           |
| 3   | ⋯ → **Uložit uzamčenou kopii…**                                                | Program nabídne název „Formulář – uzamčeno.pdf“                                                               | Kopie 1, 3  |
| 4   | V dialogu vybrat původní `Formulář.pdf` a potvrdit přepsání                    | Program řekne, že původní soubor nejde přepsat, a nabídne jiný název; `Formulář.pdf` se nezmění               | Kopie 3     |
| 5   | Uložit kopii pod nabídnutým názvem                                             | Zpráva o uložení; otevřený formulář jde dál vyplňovat a jeho změny jsou pořád neuložené                       | Kopie 1     |
| 6   | Otevřít kopii v Adobe Readeru                                                  | Vypadá stejně jako vyplněný formulář, jen bez podbarvení a červeného okraje; do polí se nedá psát             | Kopie 1, 2  |
| 7   | V Readeru vybrat myší vyplněné jméno a zkopírovat ho                           | Jde to jako u každého jiného textu, i s háčky                                                                 | Kopie 1     |
| 8   | Otevřít kopii v Pentimentu a podívat se do nabídky ⋯                           | „Uložit uzamčenou kopii…“ ani „Zvýraznit pole formuláře“ v ní nejsou; jméno jde přepsat přes **Upravit text** | Kopie 1     |
| 9   | Ve formuláři přesunout stranu 2 na začátek, otočit ji a vyplnit na ní „Klient“ | Pole sedí na svém místě, dřív vyplněné hodnoty zůstaly                                                        | Návaznost 4 |
| 10  | Nastavit formuláři heslo, uložit uzamčenou kopii a otevřít ji                  | Kopie chce stejné heslo                                                                                       | Návaznost 6 |
| 11  | Vlastní vyplněný formulář: uložit uzamčenou kopii a otevřít ji v Readeru       | Všechny údaje jsou vidět a na svém místě                                                                      | Kopie 2     |

## Oprava 2026-12-29 – součet zakrytý starým obrázkem

Oprava prošla ručním testem vlastníka 2026-12-29.

### Příprava

1. Zavřít program, pokud běží, a znovu spustit `spustit.cmd`.
2. Zkopírovat nový `tests/data/formular-k-vyplneni.pdf` na plochu pod názvem `Formulář.pdf` (starou kopii přepsat).

### Kroky

| #   | Krok                                                                 | Očekávaný výsledek                                               | Kritérium |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------- | --------- |
| 1   | Otevřít `Formulář.pdf`, „Počet kusů“ 3, „Cena za kus“ 1234,5 a Enter | „Celkem“ ukáže 3.703,50 Kč                                       | Výpočty 1 |
| 2   | Uložit, zavřít a soubor znovu otevřít; změnit počet na 4             | „Celkem“ ukáže 4.938,00 Kč, nic ze starého čísla nezůstane vidět | Výpočty 1 |
| 3   | **Zpět** a potom přiblížit stránku                                   | „Celkem“ se vrátí na 3.703,50 Kč a po přiblížení zůstane         | Výpočty 1 |

## Oprava 2026-12-29 – psaní do pole během otáčení stránky

Oprava prošla ručním testem vlastníka 2026-12-29.

Samotnou chybu ručně vyvolat téměř nejde (jde o zlomek vteřiny), hlídají ji dva automatické testy. Ručně se ověří, že oprava nic nerozbila; příprava je stejná jako u předchozí opravy.

| #   | Krok                                                                                                                             | Očekávaný výsledek                          | Kritérium   |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ----------- |
| 1   | Otevřít `Formulář.pdf`, otočit stránku 1 tlačítkem **Otočit vpravo** a hned kliknout do „Jméno a příjmení“, napsat jméno a Enter | Jméno je vidět na otočené stránce           | Návaznost 4 |
| 2   | Dvakrát **Zpět**                                                                                                                 | Zmizí jméno a potom se stránka otočí zpátky | Uložení 1   |
| 3   | Vyplnit jméno a hned po Enter stránku otočit; uložit a znovu otevřít                                                             | Jméno je vidět před uložením i po otevření  | Návaznost 4 |
