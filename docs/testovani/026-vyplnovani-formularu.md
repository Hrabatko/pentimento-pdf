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

### Co v této dávce ještě není

- Tab přejde na další pole jen na stránkách, které jsou už zobrazené, a v pořadí zápisu v souboru; pořadí podle formuláře a přes hranici stránky je dávka 2.
- Součty a tvar čísel (měna, tisíce), hlášky u tlačítek a pole pro podpis, formuláře jen pro Adobe Reader – dávka 2.
- Uzamčená kopie – dávka 3.
