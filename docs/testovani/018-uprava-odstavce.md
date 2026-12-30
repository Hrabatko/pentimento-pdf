# 018 – Úprava odstavce: ruční test

Specifikace: [`specs/018-uprava-odstavce.md`](../../specs/018-uprava-odstavce.md)

## Příprava

1. Projekt je ve větvi `018-uprava-odstavce`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty).
2. Ukázkový dokument je `tests/data/odstavce.pdf`. Zkoušet na jeho kopii, ať zůstane původní.
3. Mít po ruce 2–3 skutečná PDF s odstavci bez citlivých údajů (např. export z Wordu nebo dopis). Do složky projektu nepatří.

## Kroky – ukázkový dokument

| #   | Krok                                                                                  | Očekávaný výsledek                                                                                                               | Kritérium              |
| --- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 1   | Zapnout **Upravit text** a najet na první odstavec                                    | Orámuje se celý odstavec, všechny čtyři řádky                                                                                    | Rozpoznání 1–2         |
| 2   | Najet na nadpis a na adresu dole                                                      | Orámuje se jen jeden řádek                                                                                                       | Rozpoznání 4           |
| 3   | Dvojklik doprostřed prvního odstavce                                                  | Na jeho místě je pole se stejně zalomeným textem, kurzor je tam, kam jsem klikl (tučné slovo v poli tučné není, to je v pořádku) | Úprava 1               |
| 4   | Připsat pár slov                                                                      | Text se při psaní hned zalamuje                                                                                                  | Úprava 2               |
| 5   | Kliknout mimo pole                                                                    | Odstavec je přepsaný, „sjednaném“ zůstalo tučné, oba okraje jsou zarovnané, poslední řádek končí volně                           | Zalamování 3, Formát 1 |
| 6   | Ctrl+Z, pak Ctrl+Y                                                                    | Zpět vrátí původní odstavec a ukáže místo; Znovu vrátí úpravu                                                                    | Návaznost 3            |
| 7   | Dvojklik na odstavec, něco přepsat, **Esc**                                           | Nic se nezmění                                                                                                                   | Úprava 3               |
| 8   | V odstavci „Odstavec zarovnaný vlevo…“ připsat na konec celou větu, **Ctrl+Enter**    | Odstavec se protáhne dolů přes modrý text a program upozorní na možný překryv                                                    | Delší text 1–2         |
| 9   | Dvojklik na první položku seznamu, připsat pár slov, potvrdit                         | Odrážka zůstane na místě, další řádek začíná pod textem, ne pod odrážkou                                                         | Rozpoznání 5           |
| 10  | **Alt a dvojklik** na řádek uprostřed odstavce                                        | Otevře se pole jen s tím jedním řádkem                                                                                           | Rozpoznání 6           |
| 11  | Strana 2: v druhém odstavci s odsazením stisknout uprostřed **Enter**, potvrdit       | Vznikne další odstavec se stejným odsazením                                                                                      | Úprava 3–4             |
| 12  | Strana 2: upravit text v levém sloupci                                                | Pravý sloupec se nezmění                                                                                                         | Rozpoznání 3           |
| 13  | Strana 2: dvojklik na buňku tabulky                                                   | Upravuje se jen ta buňka                                                                                                         | Rozpoznání 4           |
| 14  | Vymazat celý text odstavce, potvrdit                                                  | Odstavec zmizí                                                                                                                   | Úprava 7               |
| 15  | Ctrl+F a hledat pár slov, která jsou v upraveném odstavci na konci a na začátku řádku | Hledání je najde                                                                                                                 | Úprava 6               |
| 16  | Otočit stránku (panel stránek) a upravit odstavec                                     | Pole je otočené se stránkou a úprava funguje                                                                                     | Návaznost 2            |
| 17  | Uložit a otevřít v **Adobe Readeru**                                                  | Vypadá stejně jako v programu                                                                                                    | Návaznost 4            |
| 18  | ⋯ → Jazyk → English a upravit odstavec                                                | Nápověda i upozornění jsou anglicky                                                                                              | Návaznost 7            |

### Doplněno 2026-12-30: řádek delší než stránka (Z-049)

| #   | Krok                                                                                         | Očekávaný výsledek                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 18a | Strana 1: dvojklik na nadpis, připsat text několikrát delší, než je šířka stránky, **Enter** | Úprava proběhne a program napíše, že se text nevejde na stránku a konec není vidět (před tím může být i věta o náhradním písmu, to je v pořádku) |
| 18b | Ctrl+Z, pak v nadpisu smazat poslední slovo a potvrdit                                       | Žádné upozornění                                                                                                                                 |

## Kroky – skutečné dokumenty

| #   | Krok                                                       | Očekávaný výsledek                                                             | Kritérium      |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------- |
| 19  | Projet myší celý dokument                                  | Odstavce se orámují tak, jak je vidím; nespojí se dva různé ani se nerozpadnou | Rozpoznání 1–5 |
| 20  | V každém upravit jeden odstavec, uložit, otevřít v Readeru | Písmo, velikost, zarovnání i okolí zůstaly                                     | Úprava 5       |

Co program poznal špatně, stačí popsat slovy (odkud dokument je a co se spojilo nebo rozdělilo); dokument samotný posílat není potřeba.

## Výsledky

| Datum      | Verze                                      | Tester   | Výsledek  | Poznámka                                                                            |
| ---------- | ------------------------------------------ | -------- | --------- | ----------------------------------------------------------------------------------- |
| 2026-12-30 | rozpracovaná (větev `018-uprava-odstavce`) | vlastník | v pořádku | Kroky 1–20; jestli zahrnovaly i Adobe Reader a vlastní dokumenty, vlastník neuvedl. |
| 2026-12-30 | rozpracovaná (větev `018-uprava-odstavce`) | vlastník | v pořádku | Kroky 18a a 18b: vlastník po nich potvrdil sloučení, výsledek zvlášť nepopsal.      |
