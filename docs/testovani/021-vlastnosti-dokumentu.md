# 021 – Vlastnosti dokumentu a skryté údaje: ruční test

Specifikace: [`specs/021-vlastnosti-dokumentu.md`](../../specs/021-vlastnosti-dokumentu.md)

## Příprava

1. Projekt je ve větvi `021-vlastnosti-dokumentu`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty; verze ze Storu může zůstat nainstalovaná).
2. Zkopírovat si `tests/data/skryte-udaje.pdf` mimo projekt (např. na plochu) a zkoušet na kopii. Hodí se i vlastní dokument z Wordu nebo smlouva; do složky projektu je neukládat.

## Kroky

| #   | Krok                                                                | Očekávaný výsledek                                                                                                              | Kritérium             |
| --- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| 1   | Otevřít kopii v Adobe Readeru a zavřít                              | Reader ukáže okna s textem TAJNYSKRIPT (může se nejdřív zeptat, nebo skripty blokovat) a vlevo přílohy                          | příprava              |
| 2   | Otevřít ji v Pentimentu a stisknout Ctrl+D                          | Vlastnosti: název „Smlouva klienta A“, autor, předmět, klíčová slova, dole program, data, 2 stránky, velikost, verze, bez hesla | Dialog 1–3            |
| 3   | Přepsat název, smazat autora, OK                                    | V titulku je hvězdička, Uložit je zvýrazněné                                                                                    | Dialog 4, 5           |
| 4   | Ctrl+Z, Ctrl+Y                                                      | Hláška o vrácení a opětovné změně vlastností dokumentu                                                                          | Dialog 5              |
| 5   | Ctrl+D, něco přepsat a Zrušit (nebo Esc)                            | Nic se nezmění                                                                                                                  | Dialog 1, 4           |
| 6   | Ctrl+D → **Odstranit skryté údaje…**                                | Seznam: popisné údaje, 3 přílohy s názvy, skripty                                                                               | Odstranit 1           |
| 7   | **Odstranit**                                                       | Hláška „Odstraněno: popisné údaje, 3 přílohy, skripty.“; ikona přílohy ze stránky zmizí, text i druhý komentář zůstanou         | Odstranit 2, 4        |
| 8   | Ctrl+Z, Ctrl+Y, uložit                                              | Zpět údaje vrátí, Znovu je zase odstraní                                                                                        | Odstranit 3           |
| 9   | Otevřít uložený soubor v Adobe Readeru, Ctrl+D                      | Žádná okna se skripty, žádné přílohy, údaje prázdné                                                                             | Odstranit 3           |
| 10  | V Pentimentu znovu Ctrl+D → Odstranit skryté údaje…                 | „Není co odstranit.“                                                                                                            | Odstranit 1           |
| 11  | Totéž s vlastním dokumentem (Word, smlouva) a s dokumentem s heslem | Údaje sedí s Readerem, po odstranění zmizí, heslo zůstane, stránky vypadají stejně                                              | Dialog 3, Návaznost 1 |
| 12  | Z vlastního dokumentu vyjmout stránku a otevřít ji                  | Ve vlastnostech má název a autora původního dokumentu                                                                           | Co program zapisuje 2 |
| 13  | ⋯ → Jazyk → English a tmavý režim; Ctrl+D                           | Dialog anglicky a čitelný                                                                                                       | Návaznost 2           |

## Výsledky

| Datum      | Verze                                    | Tester   | Výsledek | Poznámka |
| ---------- | ---------------------------------------- | -------- | -------- | -------- |
| 2026-12-25 | 1.2.5 + větev `021-vlastnosti-dokumentu` | Hrabatko | prošlo   |          |
