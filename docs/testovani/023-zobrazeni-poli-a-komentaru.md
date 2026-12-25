# 023 – Zobrazení vyplněných polí a komentářů: ruční test

Specifikace: [`specs/023-zobrazeni-poli-a-komentaru.md`](../../specs/023-zobrazeni-poli-a-komentaru.md)

## Příprava

1. Projekt je ve větvi `023-zobrazeni-poli-a-komentaru`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty; verze ze Storu může zůstat nainstalovaná).
2. Zkopírovat si `tests/data/formular-a-komentare.pdf` mimo projekt (např. na plochu) a zkoušet na kopii. Hodí se i vlastní vyplněný formulář a PDF s komentáři z Adobe Readeru; do složky projektu je neukládat.
3. Otevřít stejnou kopii i v Adobe Readeru, aby šla obě okna porovnat.

## Kroky

| #   | Krok                                                                                            | Očekávaný výsledek                                                                                                                                  | Kritérium           |
| --- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | Otevřít kopii v Pentimentu                                                                      | Strana 1: vyplněná pole, vybrané město, zaškrtnuté políčko, vybraný přepínač a tlačítko vypadají jako v Readeru; náhled vlevo ukazuje totéž         | Co je vidět 1, 5, 6 |
| 2   | Přejít na stranu 2                                                                              | Zvýraznění, podtržení, přeškrtnutí, text, razítko, obdélník, kresba a ikona poznámky; nic navíc proti Readeru (ikona poznámky může mít jiný vzhled) | Co je vidět 2, 4    |
| 3   | Přiblížit na 200 % a zpět                                                                       | Texty v polích jsou ostré jako text stránky                                                                                                         | Co je vidět 6       |
| 4   | Vybrat stranu 1 a otočit ji vpravo, pak Ctrl+Z                                                  | Pole se otočí se stránkou, v náhledu také                                                                                                           | Co je vidět 6       |
| 5   | Na straně 2 najet myší na ikonu poznámky a odjet                                                | Ukáže se „Klient B“ a „Prosím doplnit datum. Děkuji.“; po odjetí zmizí                                                                              | Poznámky 1          |
| 6   | Kliknout do pole, na tlačítko „Odeslat“, na oba odkazy a na komentář                            | Nic se nestane, v titulku není hvězdička, Uložit je neaktivní                                                                                       | Nic se nemění 1, 2  |
| 7   | Zapnout **Upravit text** a dvojkliknout na vyplněné jméno, pak na straně 2 na „Text na stránce“ | Hláška, že jde o pole formuláře (komentář) a změnit ho jde v Adobe Readeru                                                                          | Úpravy textu 1      |
| 8   | Dvojkliknout na „Jméno:“, změnit na „Klient:“, Enter; totéž na zvýrazněném řádku                | Řádky jdou upravit, pole a zvýraznění zůstanou                                                                                                      | Úpravy textu 3      |
| 9   | **Přidat text** → kliknout do pole „Smlouva“ a něco napsat, Ctrl+Enter                          | Program upozorní, že pole může text zakrýt; text jde přetáhnout vedle nebo vrátit přes Ctrl+Z                                                       | Úpravy textu 2      |
| 10  | **Podepsat** a vložit podpis na pole „Jméno“                                                    | Stejné upozornění pro podpis                                                                                                                        | Úpravy textu 2      |
| 11  | Uložit, otevřít v Adobe Readeru a přepsat jméno                                                 | Všechna pole i komentáře tam jsou a pole jdou vyplnit                                                                                               | Nic se nemění 3     |
| 12  | Otevřít vlastní vyplněný formulář a PDF s komentáři                                             | Vypadá stejně jako v Readeru                                                                                                                        | Co je vidět 1–3     |
| 13  | ⋯ → Jazyk → English a tmavý režim; znovu kroky 5 a 7                                            | Hlášky anglicky, bublina je čitelná i v tmavém režimu                                                                                               | Návaznost 2         |

## Výsledky

| Datum      | Verze                                          | Tester   | Výsledek | Poznámka |
| ---------- | ---------------------------------------------- | -------- | -------- | -------- |
| 2026-12-25 | 1.2.5 + větev `023-zobrazeni-poli-a-komentaru` | Hrabatko | prošlo   |          |
