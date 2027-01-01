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

## Kroky – dávka 2 (lišta formátu)

| #   | Krok                                                                                            | Očekávaný výsledek                                                                                                         | Kritérium        |
| --- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 16  | Přidat text → kliknout těsně vedle existujícího řádku formuláře                                 | Nad polem je lišta; velikost a barva odpovídají nejbližšímu textu; písmo je písmo dokumentu (pokud má češtinu), jinak Noto | Písmo a formát 4 |
| 17  | Na prázdném místě prázdné stránky                                                               | Bezpatkové (Noto Sans), 11, černá                                                                                          | Písmo a formát 4 |
| 18  | Napsat text a změnit velikost (vybrat ze seznamu i napsat vlastní, např. 13,5)                  | Text v poli se hned zvětší / zmenší                                                                                        | Písmo a formát 2 |
| 19  | Kliknout na červenou, pak „Jiná barva…“ a vybrat třeba fialovou                                 | Barva textu v poli se hned změní                                                                                           | Písmo a formát 2 |
| 20  | Ctrl+B a Ctrl+I (i tlačítky B a I)                                                              | Tučné a kurzíva se zapínají a vypínají                                                                                     | Písmo a formát 2 |
| 21  | Písmo → Patkové (Noto Serif); pak písmo dokumentu                                               | Pole přepne písmo; u písma dokumentu jsou B a I šedé s vysvětlením                                                         | Písmo a formát 1 |
| 22  | Se zvoleným písmem dokumentu napsat znak, který dokument jinde nemá (např. „ř“ v anglickém PDF) | Písmo dokumentu v nabídce zešedne s nápovědou „Písmo nemá všechny napsané znaky“; pole přejde na Noto                      | Písmo a formát 1 |
| 23  | Vložit (Ctrl+Enter), uložit a otevřít v Adobe Readeru                                           | Text má zvolené písmo, velikost a barvu; soubor nenarostl o celé písmo (jen desítky kB)                                    | Písmo a formát 5 |
| 24  | Tmavý režim; ⋯ → Jazyk → English                                                                | Lišta je dobře čitelná; popisky anglicky (Font, Font size, Bold…)                                                          | Návaznost 4      |

## Kroky – dávka 3 (přesun a smazání)

| #   | Krok                                                                | Očekávaný výsledek                                                          | Kritérium             |
| --- | ------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------- |
| 25  | V režimu Upravit text najet myší na přidaný text                    | Text se orámuje, ukazatel má tvar přesunu; nápověda „Přetažením přesunout…“ | Úpravy 2              |
| 26  | Přidaný text přetáhnout na jiné místo stránky                       | Text je na novém místě; hvězdička v titulku                                 | Úpravy 2              |
| 27  | Ctrl+Z, Ctrl+Y                                                      | Zpět vrátí text na původní místo, Znovu ho přesune zpět; ukáže místo        | Návaznost 1           |
| 28  | Začít táhnout a během tažení stisknout Esc                          | Přesun se zruší, text zůstane, kde byl                                      | Úpravy 2              |
| 29  | Kliknout na přidaný text (plný rámeček) a stisknout Delete          | Text zmizí; Ctrl+Z ho vrátí                                                 | Úpravy 4, Návaznost 1 |
| 30  | Kliknout na text, který v dokumentu byl původně, a stisknout Delete | Nic se nesmaže (původní text se jen upravuje dvojklikem)                    | Úpravy 4              |
| 31  | Uložit, zavřít, znovu otevřít; přidaný text přetáhnout a pak smazat | Obojí funguje i po znovuotevření                                            | Úpravy 3              |
| 32  | Dvojklik na přidaný text, opravit ho, pak ho přetáhnout             | Úprava i přesun fungují (text zůstává „přidaný“)                            | Úpravy 1–2            |
| 33  | Na stránce s vloženým podpisem (012) přesunout přidaný text         | Podpis zůstane na místě a jde dál přesouvat                                 | Návaznost 3           |

## Kroky – podtržení a jednotný vzhled lišty (2026-12-20)

| #   | Krok                                                                                                          | Očekávaný výsledek                                                                                                | Kritérium        |
| --- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------- |
| 34  | Podívat se na lištu; kliknout na pole písma, pak na jeho šipku ▾                                              | Písmo i velikost vypadají stejně (pole se šipkou); obojí otevře stejně vypadající seznam                          | Písmo a formát 1 |
| 35  | V poli písma šipkami dolů / nahoru vybrat písmo a Enter                                                       | Písmo se změní, kurzor se vrátí do textu; Esc zavře jen seznam                                                    | Písmo a formát 1 |
| 36  | Napsat text, Ctrl+U (i tlačítkem U), vložit, uložit a otevřít v Adobe Readeru                                 | Text je podtržený v poli i v uloženém PDF; podtržení je i u každého dalšího řádku                                 | Písmo a formát 2 |
| 37  | Podtržený text přetáhnout a pak smazat (Delete)                                                               | Čára se přesune i smaže spolu s textem                                                                            | Úpravy 2, 4      |
| 38  | Podtržený text upravit dvojklikem: zkrátit, pak prodloužit, pak celý smazat (prázdný řádek + Enter); Ctrl+Z   | Čára má vždy délku textu; po smazání textu zmizí; Zpět vrátí text i čáru najednou                                 | Úpravy 1         |
| 39  | Přidat text těsně u pravého okraje stránky tak, aby přečníval, a vložit ho; pak ho přetáhnout zpět na stránku | Po vložení hláška, že část textu je mimo stránku; text zůstane, kde byl. Po přetažení je celý a hláška se neukáže | Oprava Z-040     |

## Kroky – úprava víceřádkového přidaného textu (2026-12-30)

Projekt je ve větvi `020-pridany-text-odstavec`. Spustit `spustit.cmd`.

| #   | Krok                                                                                                        | Očekávaný výsledek                                                                                  | Kritérium             |
| --- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------- |
| 40  | Přidat text se třemi řádky (třeba adresu), vložit ho a dvojkliknout na prostřední řádek                     | Otevře se pole s celým textem přesně na jeho místě; kurzor je tam, kam jsem klikl                   | Úpravy 1              |
| 41  | Prostřední řádek prodloužit, pod něj Enterem přidat další a poslední smazat; Ctrl+Enter                     | Pole při psaní roste; text je na stránce tak, jak byl v poli, se stejným písmem, velikostí a barvou | Úpravy 1              |
| 42  | Ctrl+Z, pak Ctrl+Y                                                                                          | Zpět vrátí celou úpravu najednou, Znovu ji zase provede                                             | Návaznost 1           |
| 43  | Dvojklik, něco přepsat, Esc                                                                                 | Nic se nezmění                                                                                      | Úpravy 1              |
| 44  | Alt a dvojklik na jeden řádek téhož textu, i vpravo vedle kratšího řádku (v rámečku)                        | Otevře se jen ten řádek; Enter ho potvrdí                                                           | Úpravy 1              |
| 45  | Podtržený text s více řádky upravit dvojklikem, pak ho přetáhnout a znovu upravit                           | Čáry mají délku řádků; text zůstane tam, kam jsem ho přetáhl                                        | Úpravy 1–2            |
| 46  | Dvojklik, všechno smazat, Ctrl+Enter; pak Ctrl+Z                                                            | Text zmizí i s podtržením; Zpět ho vrátí                                                            | Úpravy 1, 4           |
| 47  | Otočit stránku, přidat na ni text a dvojklikem ho upravit                                                   | Pole leží na textu ve stejném směru; úprava se zapíše                                               | Návaznost 2           |
| 48  | Uložit a otevřít v **Adobe Readeru**; pak znovu v Pentimento PDF a text upravit                             | V Readeru je upravený text na svém místě a starý nikde není; úprava funguje i po znovuotevření      | Úpravy 1, 3           |
| 49  | Na otočené stránce Alt a dvojklik na jeden řádek přidaného textu                                            | Otevře se jen ten řádek ve směru textu; Enter ho potvrdí                                            | Úpravy 1, Návaznost 2 |
| 50  | Přidat text přes existující text dokumentu (i přes odstavec); dvojklik a pak Alt a dvojklik na přidaný text | Vždy se otevře přidaný text, nikdy ten původní pod ním                                              | Úpravy 1              |
| 51  | Najet na přidaný text s více řádky, pak podržet Alt a pohnout myší                                          | Bez Alt se orámuje celý text, s Alt jen řádek pod myší                                              | Úpravy 1              |

## Výsledky

| Datum      | Verze                                                                       | Kroky | Výsledek                                                                                                            |
| ---------- | --------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------- |
| 2026-12-20 | 1.0.1 + větev `020-pridani-textu` (po opravách z testu)                     | 1–38  | Prošlo (vlastník); chyby nalezené během testu opraveny a znovu ověřeny. Víceřádkový text jako odstavec čeká na 018. |
| 2026-12-24 | 1.2.5 z Microsoft Storu (pátá dávka oprav z nezávislé revize)               | 39    | Prošlo (vlastník).                                                                                                  |
| 2027-01-01 | rozpracovaná (větev `020-pridany-text-odstavec`, po opravě Alt a dvojkliku) | 40–51 | Prošlo (vlastník); jestli i v Adobe Readeru (krok 48), neuvedl.                                                     |
