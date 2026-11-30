# 020 – Přidání nového textu: ruční test

Specifikace: [`specs/020-pridani-textu.md`](../../specs/020-pridani-textu.md)

## Příprava

1. Projekt je ve větvi `020-pridani-textu`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty).
2. Mít po ruce kopii formuláře v PDF bez vyplňovacích polí (např. vytištěný a naskenovaný formulář nebo PDF z Wordu s řádky „Jméno: ……“) a kopii PDF s otočenou stránkou (otočit jde v Pentimento PDF a uložit).

## Kroky – dávka 1 (přidání textu jedním písmem)

| #   | Krok                                                                                       | Očekávaný výsledek                                                                                             | Kritérium   |
| --- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Otevřít formulář                                                                           | Tlačítko **Přidat text** v liště není vidět                                                                    | Přidání 1   |
| 2   | Zapnout **Upravit text**                                                                   | Vedle se objeví **Přidat text**                                                                                | Přidání 1   |
| 3   | Zapnout **Přidat text** a najet nad stránku                                                | Tlačítko je modré; ukazatel myši je textový kurzor                                                             | Přidání 1   |
| 4   | Kliknout za „Jméno:“ a napsat jméno a příjmení                                             | Na místě kliknutí je pole s kurzorem; text začíná tam, kde jsem klikl                                          | Přidání 2   |
| 5   | Ctrl+Enter                                                                                 | Text je na stránce; hvězdička v titulku, Uložit je modré; Přidat text se vypnulo, Upravit text zůstalo zapnuté | Přidání 3–4 |
| 6   | Přidat text → kliknout k adrese, napsat ulici, **Enter**, napsat město, kliknout mimo pole | Dva řádky pod sebou; po kliknutí mimo se text vloží                                                            | Přidání 3   |
| 7   | Přidat text → kliknout, napsat něco, **Esc**                                               | Pole zmizí, nic se nevloží; Přidat text zůstane zapnuté                                                        | Přidání 3   |
| 8   | Kliknout na stránku a hned mimo pole (prázdné pole)                                        | Nic se nevloží                                                                                                 | Přidání 3   |
| 9   | Ctrl+Z, pak Ctrl+Y                                                                         | Zpět odebere poslední přidaný text celý a ukáže místo; Znovu ho vrátí                                          | Návaznost 1 |
| 10  | Ctrl+F a hledat napsané příjmení                                                           | Hledání ho najde                                                                                               | Přidání 5   |
| 11  | Dvojklik na přidaný řádek (režim Upravit text) a opravit překlep                           | Řádek jde upravit jako ostatní text                                                                            | Úpravy 1    |
| 12  | Na otočené stránce přidat text                                                             | Text je pro mě vodorovně a začíná tam, kde jsem klikl                                                          | Návaznost 2 |
| 13  | Uložit, otevřít v **Adobe Readeru**                                                        | Text je na stejném místě, jde označit a zkopírovat; není to komentář (v Readeru nejde smazat jako poznámka)    | Přidání 5   |
| 14  | Na dokumentu s heslem přidat text a uložit                                                 | Uloží se se stejným heslem                                                                                     | Návaznost 3 |
| 15  | ⋯ → Jazyk → English; tmavý režim                                                           | „Add text“, nápověda anglicky; pole je dobře vidět i v tmavém režimu                                           | Návaznost 4 |

## Výsledky

| Datum | Verze | Kroky | Výsledek |
| ----- | ----- | ----- | -------- |
