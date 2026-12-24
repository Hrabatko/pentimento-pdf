# 004 – Sloučení a rozdělení: ruční test

Specifikace: [`specs/004-slouceni-rozdeleni.md`](../../specs/004-slouceni-rozdeleni.md)

## Příprava

Jako u 003: aplikace běží (`npm.cmd run dev`), testovací soubory zkopírované do pracovní složky. Navíc prázdná složka pro výsledky rozdělení, např. `D:\pokus\vystup\`.

## Kroky

| #   | Krok                                                                                                              | Očekávaný výsledek                                                                                       | Kritérium           |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | Otevřít `cesky.pdf`, ＋ Vložit `dlouhy-200-stran.pdf` a `podepsany.pdf` na konec, Ctrl+Shift+S jako `spojeny.pdf` | V Readeru má `spojeny.pdf` 205 stránek ve viditelném pořadí; stránky na šířku a A5 si ponechaly velikost | Sloučení 1, 2       |
| 2   | Sloučit s `heslo.pdf`                                                                                             | Zeptá se na heslo; výsledek jde v Readeru otevřít bez hesla                                              | Sloučení 3          |
| 3   | Bez otevřeného dokumentu                                                                                          | Tlačítko **Rozdělit** není vidět                                                                         | Rozdělení 1         |
| 4   | Otevřít `dlouhy-200-stran.pdf`, **Rozdělit**                                                                      | Dialog se třemi způsoby; ukazuje „Vznikne 200 souborů“                                                   | Rozdělení 1, 2      |
| 5   | Zvolit „Po 50 stránkách“                                                                                          | „Vznikne 4 souborů: 1–50, 51–100, 101–150, 151–200“                                                      | Rozdělení 2         |
| 6   | „Podle rozsahů“: `1-3, 4–10; 12`                                                                                  | Náhled tří souborů a upozornění, které stránky se nikam nedostanou                                       | Rozdělení 3         |
| 7   | Rozsahy `5-2`, `1-999`, `abc`                                                                                     | Červená česká chyba, tlačítko neaktivní                                                                  | Rozdělení 3         |
| 8   | Rozsahy `1-3, 2-4` → Vybrat složku a rozdělit → vybrat `vystup`                                                   | Chrome se zeptá na povolení zápisu do složky; vzniknou `dlouhy-200-stran_1-3.pdf` a `…_2-4.pdf`          | Rozdělení 4, 5      |
| 9   | Totéž znovu do stejné složky                                                                                      | Dotaz Přepsat / Přeskočit / Přepsat vše / Zrušit                                                         | Rozdělení 6         |
| 10  | Otočit stránku 1 (neukládat), rozdělit po každé stránce                                                           | Soubor se stránkou 1 je otočený; otevřený dokument má dál hvězdičku a 200 stránek                        | Rozdělení 7         |
| 11  | Po dokončení                                                                                                      | Zpráva, kolik souborů a kam se uložilo                                                                   | Rozdělení 8         |
| 12  | Otevřít několik výsledných souborů v Readeru                                                                      | Správné stránky, pořadí i otočení                                                                        | Rozdělení 9         |
| 13  | Rozdělit 200 stránek po každé stránce                                                                             | Během ukládání „Ukládám N z 200“; hotovo do 30 s                                                         | Rozdělení 10        |
| 14  | `obsah-a-formular.pdf`: vyjmout stránky 1 a 3, nový soubor otevřít v Readeru                                      | Dvě stránky; „Odkaz na stránku 3“ vede na druhou z nich, „Odkaz na stránku 2“ nedělá nic                 | Revize 1.2.4, bod 1 |
| 15  | Otevřít `cesky.pdf`, vložit `obsah-a-formular.pdf` na konec, uložit pod jiným názvem, otevřít v Readeru           | Odkazy na vložené stránce Obsah vedou na vložené kapitoly (5. a 6. stránka)                              | Revize 1.2.4        |
| 16  | Stejné vlastní PDF s obrázky: vyjmout jednu stránku, nový soubor otevřít v Readeru                                | Stránka vypadá stejně jako v původním dokumentu                                                          | Oprava Z-032        |
| 17  | Otočit stránku, otevřít „Rozdělit“ a v okně stisknout Ctrl+Z; pak okno zavřít přes Zrušit                         | Stránka zůstane otočená (Ctrl+Z pod oknem nic neudělá)                                                   | Oprava Z-024        |
| 18  | `vrstvy-a-popisky.pdf`: vyjmout stránku 1, nový soubor otevřít v Adobe Readeru                                    | Je vidět jen „Cena pro zákazníka: 1500 Kč“; interní poznámka o marži zůstala skrytá                      | Oprava Z-041        |
| 19  | Otevřít `cesky.pdf`, vložit `vrstvy-a-popisky.pdf` na konec, uložit pod jiným názvem, otevřít v Adobe Readeru     | Ani tady není interní poznámka vidět                                                                     | Oprava Z-041        |

## Výsledky

| Datum      | Verze                                                         | Tester      | Výsledek               | Poznámka                                                      |
| ---------- | ------------------------------------------------------------- | ----------- | ---------------------- | ------------------------------------------------------------- |
| 2026-11-06 | 0.2.0                                                         | Claude Code | prošlo (automaticky)   | testy v `tests/e2e/split.spec.ts`, dialogy Windows simulované |
| 2026-11-06 | 0.2.0                                                         | Hrabatko    | prošlo (kroky 1–13)    | ruční test vlastníka                                          |
| 2026-12-23 | 1.2.4 + opravy z nezávislé revize                             | Hrabatko    | prošlo (kroky 14 a 15) | ruční test vlastníka                                          |
| 2026-12-23 | 1.2.4 + třetí dávka oprav z nezávislé revize                  | Hrabatko    | prošlo (krok 16)       | ruční test vlastníka                                          |
| 2026-12-23 | 1.2.4 + čtvrtá dávka oprav z nezávislé revize                 | Hrabatko    | prošlo (krok 17)       | ruční test vlastníka                                          |
| 2026-12-24 | 1.2.5 z Microsoft Storu (pátá dávka oprav z nezávislé revize) | Hrabatko    | prošlo (kroky 18 a 19) | ruční test vlastníka včetně Adobe Readeru                     |
