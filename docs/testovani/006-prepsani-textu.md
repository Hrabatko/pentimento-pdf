# 006 – Přepsání textu (etapa 1): ruční test

Specifikace: [`specs/006-prepsani-textu.md`](../../specs/006-prepsani-textu.md)

## Příprava

1. `npm.cmd run testdata`, `npm.cmd run dev`, Chrome na **http://127.0.0.1:5173**.
2. Do pracovní složky (např. `D:\pokus\006\`) zkopírovat `tests\data\upravy-textu.pdf`, `cesky.pdf`, `casti-radku.pdf`, `sken.pdf`, `heslo.pdf` (heslo `testovaci-heslo`).
3. **Vaše skutečné dokumenty** (2–3 PDF bez citlivých údajů: export z Wordu, faktura z účetního programu, „Microsoft Print to PDF“) — také jen kopie.

## Kroky

| #   | Krok                                                                                                                       | Očekávaný výsledek                                                                         | Kritérium             |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------- |
| 1   | Otevřít `upravy-textu.pdf`, tlačítko **Upravit text**                                                                      | Tlačítko zmodrá; Esc režim vypne                                                           | Režim 1               |
| 2   | V režimu posouvat myší přes text                                                                                           | Řádek pod myší má modré čárkované orámování                                                | Režim 2               |
| 3   | Mimo režim dvojklik na slovo, Ctrl+F                                                                                       | Vybere slovo / hledá jako dřív                                                             | Režim 3               |
| 4   | V režimu dvojklik na „Total: 1250 CZK“                                                                                     | Pole přímo na řádku, se stejným textem, kurzor u místa kliknutí                            | Úprava 1              |
| 5   | Přepsat na „Total: 990 CZK“, Esc                                                                                           | Nic se nezmění, bez hvězdičky                                                              | Úprava 2              |
| 6   | Znovu, přepsat, Enter                                                                                                      | Řádek se změní na stejném místě, stejným písmem a velikostí; „Paid“ vpravo zůstane         | Úprava 2, 3, 5        |
| 7   | Upravit jiný řádek a kliknout mimo pole                                                                                    | Úprava se potvrdí                                                                          | Úprava 2              |
| 8   | Ctrl+F „990“ a „1250“                                                                                                      | „990“ najde, „1250“ ne                                                                     | Úprava 4              |
| 9   | Přepsat nadpis na „Faktura č. 5 – Příliš žluťoučký kůň“                                                                    | Modrá zpráva o náhradním písmu; čeština správně                                            | Úprava 6; Písmo 1, 2  |
| 10  | Řádek „Serif line in Times“ přepsat na text s „ř“                                                                          | Náhradní písmo je patkové (s patkami)                                                      | Písmo 1               |
| 11  | Smazat celý text řádku „Paid“, Enter                                                                                       | Řádek zmizí                                                                                | Úprava 7              |
| 12  | Stránka 3 (otočená), upravit řádek                                                                                         | Pole je otočené jako text; úprava funguje                                                  | Úprava 8              |
| 13  | Ctrl+Z, Ctrl+Y                                                                                                             | Úprava se vrátí a zopakuje                                                                 | Návaznost 1           |
| 14  | Ctrl+S, otevřít v **Adobe Readeru**                                                                                        | Upravené řádky jsou správně; Reader nehlásí chybu; kopírování textu v Readeru dá nový text | Návaznost 2; Úprava 4 |
| 15  | `cesky.pdf`: upravit „Druhý kůň stál opodál.“ na „Druhý kůň stál.“                                                         | Stejné písmo, bez upozornění                                                               | Úprava 6              |
| 16  | `heslo.pdf`: upravit řádek, uložit, otevřít v Readeru                                                                      | Chce heslo; text je upravený                                                               | Návaznost 2           |
| 17  | `dlouhy-200-stran.pdf`: upravit řádek                                                                                      | Projeví se skoro hned                                                                      | Návaznost 3           |
| 17a | `upravy-textu.pdf`, stránka 4: dvojklik na „title“                                                                         | Pole obsahuje celý řádek „Slide title here“, ne jen jedno slovo                            | Úprava 1              |
| 17b | Stránka 5: najet myší na „Nested slide text“ a dvojkliknout                                                                | Červené orámování; hláška, že text je ve vnořeném objektu a zatím upravit nejde            | Úprava (řekne proč)   |
| 17c | `sken.pdf`: Upravit text, dvojklik doprostřed stránky                                                                      | Hláška, že jde o obrázek a text upravit nejde; nic se nezmění                              | Úprava (řekne proč)   |
| 18  | **Vaše dokumenty:** v každém upravit 2–3 různé řádky (číslo, jméno, datum, slovo s diakritikou), uložit, otevřít v Readeru | Vypadá to jako původní text; když řádek upravit nejde, aplikace řekne proč a nic nepokazí  | všechna               |
| 19  | Přepsat řádek a **bez Enteru** stisknout Ctrl+S; soubor zavřít a znovu otevřít                                             | Nový text je uložený                                                                       | Revize 1.2.4, bod 2   |
| 20  | Přepsat řádek a bez Enteru kliknout na **Uložit**                                                                          | Uloží se napoprvé, hvězdička zmizí                                                         | Revize 1.2.4, bod 15  |
| 21  | Přepsat řádek a bez Enteru zavřít okno; totéž s rozepsaným přidávaným textem                                               | Program se zeptá na neuložené změny; Zrušit okno nechá otevřené                            | Revize 1.2.4, bod 2   |
| 22  | Dvojkliknout na řádek, nic nezměnit a zavřít okno                                                                          | Zavře se bez dotazu                                                                        | Revize 1.2.4, bod 2   |
| 23  | `casti-radku.pdf`: tučné „1250 Kč“ přepsat na „990 Kč“                                                                     | Zůstane tučné; „Cena:“ i „bez DPH“ se nepohnou                                             | Revize 1.2.4, bod 3   |
| 24  | Červené „nezaplaceno“ přepsat na „zaplaceno“, pak „Stav:“ na „Kdy:“                                                        | Červená zůstane červená, černá černá                                                       | Revize 1.2.4, bod 11  |
| 25  | Dvojklik na „Mezery jsou tady jen posuny“, jedno slovo změnit                                                              | V poli jsou mezi slovy mezery a po potvrzení zůstanou                                      | Revize 1.2.4, bod 4   |
| 26  | Dvojklik na „1500 Kč“ v tabulce, přepsat na „1750 Kč“; totéž „Tužka“ na „Pero“                                             | V poli je jen jedna buňka; ostatní buňky se nezmění                                        | Revize 1.2.4, bod 5   |
| 27  | Nadpis „Cenová nabídka“ přepsat na „Nabídka 2026“                                                                          | Starý nadpis pod novým není vidět                                                          | Revize 1.2.4, bod 14  |
| 28  | „ROZPÁLENÝ“ přepsat na „ROZPÁLENÁ“; dvojklik na „αβχ“                                                                      | Rozestupy písmen zůstanou; v poli jsou řecká písmena                                       | Revize 1.2.4, bod 28  |
| 29  | Uložit a otevřít v **Adobe Readeru**                                                                                       | Vypadá stejně jako v programu, Reader nehlásí chybu                                        | Návaznost 2           |
| 30  | **Vaše dokumenty** (hlavně faktura nebo jiná tabulka): přepsat 2–3 buňky a část řádku s tučným slovem                      | Mění se jen to, co jste přepsali; okolní text zůstane na místě                             | všechna               |
| 31  | `sken.pdf`: Upravit text, dvojklik doprostřed stránky                                                                      | Hláška, že jde o obrázek a upravit nejde, a odkaz na „Rozpoznat text“                      | Oprava Z-031          |
| 32  | `vrstvy-a-popisky.pdf`, stránka 2: „Dodání:“ přepsat na „Termín:“, pak světlé „do 14 dnů“ na „do 30 dnů“                   | V poli je vždy jen ta část; světlá část zůstane světlá a černá černá                       | Oprava Z-042          |
| 33  | Stránka 3: v tabulce přepsat „1500 Kč“ na „1750 Kč“                                                                        | V poli je jen „1500 Kč“; „ks“ vedle se nezmění                                             | Oprava Z-047          |

### Doplněno 2027-01-01: znaky, které program napsat neumí (Z-062)

Projekt je ve větvi `oprava-z062-chybejici-znaky`; spustit `spustit.cmd` a otevřít `tests/data/znaky-na-zkousku.pdf`. Znaky k vložení zkopírujte odsud: → ✓ (emotikony nabídne Windows + tečka).

| #   | Krok                                                                                                            | Očekávaný výsledek                                                                         | Kritérium    |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------ |
| 34  | Upravit text, dvojklik na druhý odstavec, doprostřed vložit „→“ a kliknout mimo pole                            | Červená hláška znak jmenuje, pole zůstane otevřené s celým textem a znak je v něm označený | Oprava Z-062 |
| 35  | S otevřeným polem zkusit Ctrl+S, Zpět a otočení stránky                                                         | Nic z toho se neprovede, text zůstane v poli a hláška se ukáže znovu                       | Oprava Z-062 |
| 36  | Přepsat označený znak třeba na „-“ a kliknout mimo pole                                                         | Text se zapíše a hláška zmizí                                                              | Oprava Z-062 |
| 37  | Alt a dvojklik na jeden řádek, vložit „✓“, Enter; pak Esc                                                       | Totéž jako v kroku 34; Esc úpravu zruší, hláška zmizí a řádek je, jak byl                  | Oprava Z-062 |
| 38  | „Přidat text“, zapnout tučné, napsat text s emotikonem a vložit ho (Ctrl+Enter); emotikon smazat a vložit znovu | Poprvé se pole vrátí s textem i tučným písmem; podruhé se text vloží                       | Oprava Z-062 |
| 39  | V prvním odstavci přepsat „≤ 5“ na „≤57“ a „vypne“ na „VYPNE žluťoučký“; uložit a otevřít v **Adobe Readeru**   | Všechny znaky ≤, ≥ a → jsou na svém místě; program řekne jen to, že použil náhradní písmo  | Oprava Z-062 |

### Doplněno 2027-01-02: označení slova v otevřeném poli

Otevřít `tests/data/upravy-textu.pdf` a zapnout **Upravit text**.

| #   | Krok                                                                               | Očekávaný výsledek                                                  | Kritérium |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------- |
| 40  | Dvojklik na „Total: 1250 CZK“; v otevřeném poli dvojklik na „1250“ a napsat „1300“ | Označí se jen „1250“ bez mezery za ním; v poli je „Total: 1300 CZK“ | Úprava 1  |
| 41  | V poli trojklik                                                                    | Označí se celý řádek                                                | Úprava 1  |
| 42  | Totéž v odstavci (`odstavce.pdf`) a v novém textu přes „Přidat text“               | Dvojklik označí slovo                                               | 018, 020  |

Ke krokům 18 a 30 prosím zapište do poznámky, co se dělo u každého dokumentu (jaký program ho vytvořil, co šlo a co ne) — zjištění se zapíší do specifikace a budou podkladem pro etapu 2.

## Výsledky

| Datum      | Verze                                                         | Tester      | Výsledek               | Poznámka                                                                                                                                                       |
| ---------- | ------------------------------------------------------------- | ----------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-06 | 0.4.0                                                         | Claude Code | prošlo (automaticky)   | `tests/unit/text/`, `tests/e2e/text-edit.spec.ts`                                                                                                              |
| 2026-11-06 | 0.4.0                                                         | Hrabatko    | prošlo                 | ruční test vlastníka včetně skutečných dokumentů (faktura z tiskového ovladače, PDF z PowerPointu, sken); nalezené chyby opraveny, viz poznámky ve specifikaci |
| 2026-12-23 | 1.2.4 + opravy z nezávislé revize                             | Hrabatko    | prošlo (kroky 19–22)   | ruční test vlastníka                                                                                                                                           |
| 2026-12-23 | 1.2.4 + opravy z nezávislé revize                             | Hrabatko    | prošlo (kroky 23–30)   | ruční test vlastníka                                                                                                                                           |
| 2026-12-23 | 1.2.4 + čtvrtá dávka oprav z nezávislé revize                 | Hrabatko    | prošlo (krok 31)       | ruční test vlastníka                                                                                                                                           |
| 2026-12-24 | 1.2.5 z Microsoft Storu (pátá dávka oprav z nezávislé revize) | Hrabatko    | prošlo (kroky 32 a 33) | ruční test vlastníka                                                                                                                                           |
| 2027-01-01 | rozpracovaná (větev `oprava-z062-chybejici-znaky`)            | Hrabatko    | prošlo (kroky 34–39)   | ruční test vlastníka                                                                                                                                           |
| 2027-01-02 | 1.6.0 před vydáním (větev `priprava-1.6.0`)                   | Hrabatko    | prošlo (kroky 40–42)   | ruční test vlastníka                                                                                                                                           |
