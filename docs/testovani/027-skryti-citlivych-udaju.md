# 027 – Skrytí citlivých údajů: ruční test

Specifikace: [`specs/027-skryti-citlivych-udaju.md`](../../specs/027-skryti-citlivych-udaju.md)

## Dávka 1 – ruční označení, kopie se štítky a zkopírování textu

### Příprava

1. Projekt je ve větvi `027-skryti-citlivych-udaju`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty; verze ze Storu může zůstat nainstalovaná).
2. Zkopírovat `tests/data/smlouva.pdf` na plochu pod názvem `Smlouva Novák.pdf`. Údaje v ní jsou vymyšlené.
3. Hodí se i vlastní smlouva; do složky projektu ji neukládat a kopii před předáním projít.

### Kroky

| #   | Krok                                                                               | Očekávaný výsledek                                                                                                                                         | Kritérium                 |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 1   | Otevřít `Smlouva Novák.pdf`, ⋯ → **Skrýt citlivé údaje…**                          | Vpravo se otevře panel, seznam je prázdný                                                                                                                  | Ruční označení 1          |
| 2   | Na stránce označit myší „Janem Novákem“                                            | Text se objeví v panelu, „Co to je“ je Jméno                                                                                                               | Ruční označení 1          |
| 3   | **Přidat**                                                                         | Štítek [JMÉNO 1]; na stránce jsou zvýrazněná všechna místa, podobné tvary (Novák, Jana Nováková, e-mail…) oranžově a v panelu pod „Podobné – zkontrolujte“ | Ruční označení 2, 3       |
| 4   | Odškrtnout „Jana Nováková“                                                         | Na stránce zůstane jen čárkovaný obrys, ostatní místa beze změny                                                                                           | Seznam 2                  |
| 5   | Kliknout na jméno v panelu, několikrát                                             | Dokument přejde vždy na další místo a zvýrazní ho                                                                                                          | Seznam 1                  |
| 6   | Přidat stejně „Eva Veselá“ a „Contoso Stavby“ (Firma)                              | [JMÉNO 2] a [FIRMA 1]                                                                                                                                      | Seznam 3                  |
| 7   | Štítek [JMÉNO 1] přepsat na [PRODÁVAJÍCÍ], [JMÉNO 2] také                          | Upozornění, že stejný štítek má i jiný údaj; druhý vrátit na [KUPUJÍCÍ]                                                                                    | Seznam 4                  |
| 8   | **Uložit kopii…**                                                                  | Souhrn: počet údajů a míst, že „Jana Nováková“ zůstane viditelná, strana 3 bez textu, 1 komentář a popisné údaje v kopii nebudou                           | Kopie 1, 7                |
| 9   | **Uložit kopii…** v souhrnu                                                        | Nabídnutý název „Smlouva [PRODÁVAJÍCÍ] – bez údajů.pdf“; po uložení zpráva, že se otevřený dokument nezměnil; v titulku není hvězdička                     | Kopie 11, 12, Návaznost 1 |
| 10  | Totéž znovu, ale vybrat původní soubor na ploše                                    | Program ho odmítne přepsat a nabídne jiný název                                                                                                            | Kopie 11                  |
| 11  | Otevřít kopii v Adobe Readeru                                                      | Štítky bíle v černém poli, text okolo na svém místě; štítek jde najít (Ctrl+F), označit a zkopírovat; komentář ani záložka se jménem tam nejsou            | Kopie 2, 3, 4             |
| 12  | V Readeru hledat „Novák“ a „Veselá“, Ctrl+D                                        | Jen nechaná „Jana Nováková“; ve vlastnostech není název ani autor                                                                                          | Kopie 4, 5                |
| 13  | V Pentimentu **Zkopírovat text** a vložit do Poznámkového bloku nebo do chatu s AI | Celý text se štítky, před každou stránkou „--- Strana 1 ---“; program vyjmenuje stránku bez textu                                                          | Zkopírování 1, 3          |
| 14  | Přidat ještě jeden údaj a zavřít panel křížkem                                     | Program se zeptá, jestli označené údaje zahodit                                                                                                            | Seznam 6                  |
| 15  | Na první stránce kliknout na pole s podpisem „Jan Novák“                           | Hodnota pole se nabídne do panelu                                                                                                                          | Kopie 6                   |
| 16  | ⋯ → Jazyk → English, tmavý režim, panel znovu                                      | Panel anglicky (štítky [NAME 1]) a čitelný                                                                                                                 | Návaznost 3               |
| 17  | Vlastní smlouva nebo faktura: skrýt jména a firmu, kopii projít i v Adobe Readeru  | Reader kopii otevře bez hlášky o chybě; nic ze skrytých údajů v textu není (loga a razítka v obrázcích až dávka 3); kdyby program kopii odmítl, řekne proč | Kopie 4, 10               |

### Co v této dávce ještě není

- Program sám nic nenavrhuje (rodná čísla, účty, telefony) – dávka 2. Teď jde každé číslo přidat ručně.
- Obrázky, podpisy, razítka a skeny – dávka 3. Souhrn na stránky s obrázky upozorní; sken s rozpoznaným textem, ve kterém údaj je, program odmítne.

## Dávka 2 – program údaje sám navrhne

### Příprava

1. Projekt je ve větvi `027-skryti-citlivych-udaju`. Spustit `spustit.cmd`.
2. Otevřít `Smlouva Novák.pdf` z dávky 1 (kopie `tests/data/smlouva.pdf`; údaje jsou vymyšlené).

### Kroky

| #   | Krok                                                                                                                                                                 | Očekávaný výsledek                                                                                                                                                                        | Kritérium      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | ⋯ → **Skrýt citlivé údaje…**                                                                                                                                         | Oddíl „Návrhy programu“: 6 údajů (IČO, rodné číslo, telefon, 2 e-maily, účet), všechny zaškrtnuté a na stránce zvýrazněné; cena a data ne; nahoře připomínka, že jména se přidávají ručně | Návrhy 1, 3    |
| 2   | Hned zavřít panel křížkem                                                                                                                                            | Zavře se bez otázky                                                                                                                                                                       | Seznam 6       |
| 3   | Panel znovu, odškrtnout [IČO 1] a zavřít                                                                                                                             | Program se zeptá; zvolit **Zrušit**                                                                                                                                                       | Seznam 2, 6    |
| 4   | **Uložit kopii…**, v souhrnu nic nepotvrzovat                                                                                                                        | Souhrn upozorní, že jste nepřidali žádné jméno, firmu ani adresu, a že IČO zůstane viditelné; **Zrušit**                                                                                  | Kopie 1        |
| 5   | Přidat „Jan Novák“ jako Jméno                                                                                                                                        | Je nahoře nad návrhy; e-mail jan.novak@example.com zůstává zvlášť jako [E-MAIL 2]                                                                                                         | Seznam 3       |
| 6   | **Upravit text** → **Přidat text** a na prázdné místo napsat na dva řádky: `777123456, účet CZ65 0800 0000 1920 0014 5399` a `cena 125 000 000 Kč, tel. 605 111 222` | [TELEFON 1] a [ÚČET 1] mají o místo víc (jiný zápis téhož údaje), přibude [TELEFON 2]; cena se nenavrhne                                                                                  | Návrhy 2, 3    |
| 7   | Odebrat [TELEFON 2] košem, pak cokoli v dokumentu upravit nebo dát Zpět a Znovu                                                                                      | Odebraný návrh se nevrátí, ostatní zůstanou                                                                                                                                               | Seznam 2       |
| 8   | **Uložit kopii…** a kopii otevřít v Adobe Readeru                                                                                                                    | Místo údajů štítky, odškrtnuté IČO vidět, text okolo na svém místě, žádná hláška o chybě                                                                                                  | Kopie 2, 3, 4  |
| 9   | Vlastní faktura nebo smlouva: projít návrhy                                                                                                                          | Najde údaje s jasným tvarem; zkontrolovat, jestli něco nechybí nebo nepřebývá, a napsat mi druh údaje (ne samotný údaj)                                                                   | Návrhy 1, 2, 3 |
| 10  | Vlastní dlouhý dokument (100 a víc stran), hned po otevření panelu kliknout na **Zrušit hledání**, potom na **Prohledat dokument**                                   | Hledání se zastaví a okno reaguje; druhý klik ho dokončí do několika sekund. Krátký dokument se prohledá dřív, než jde kliknout                                                           | Návrhy 4       |
| 11  | ⋯ → Jazyk → English, tmavý režim, panel znovu                                                                                                                        | Štítky [COMPANY ID 1], [PHONE 1]…; všechno čitelné                                                                                                                                        | Návaznost 3    |

### Co v této dávce ještě není

- Obrázky, podpisy, razítka a skeny – dávka 3.
- Jména, firmy a adresy program sám nepozná; je to záměr (viz „Mimo rozsah“ ve specifikaci).

## Dávka 3 – obdélníky, skeny a stránka převedená na obrázek

### Příprava

1. Projekt je ve větvi `027-skryti-citlivych-udaju`. Spustit `spustit.cmd`.
2. Zkopírovat na plochu `tests/data/podpis-a-sken.pdf` (vymyšlená smlouva s logem a kresleným podpisem, stránka se stejným logem a sken).
3. Hodí se i vlastní sken a smlouva s razítkem; do složky projektu je neukládat.

### Kroky

| #   | Krok                                                                                                                              | Očekávaný výsledek                                                                                                                                          | Kritérium                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Otevřít `podpis-a-sken.pdf`, ⋯ → **Skrýt citlivé údaje…**                                                                         | Panel nabídne rozpoznat text ve skenu na straně 3                                                                                                           | Obrázky a skeny 2             |
| 2   | **Označit obdélník** a táhnout myší přes celý podpis na straně 1                                                                  | Místo ztmavne, v panelu je „Obdélník 1 – Strana 1“; další tažení myší už zase označuje text                                                                 | Obrázky a skeny 1             |
| 3   | Totéž přes logo CONTOSO na straně 1                                                                                               | Obdélník 2                                                                                                                                                  | Obrázky a skeny 1             |
| 4   | Na tlačítko **Označit obdélník** přejít klávesou Tab a stisknout Enter; šipky, Shift + šipky, Enter. Obdélník 3 pak odebrat košem | Obdélník se posouvá a mění velikost, Enter ho přidá; po odebrání z panelu i ze stránky zmizí                                                                | Návaznost 3                   |
| 5   | **Rozpoznat text** v panelu                                                                                                       | Nabídka po chvilce zmizí a program navrhne rodné číslo a telefon ze skenu                                                                                   | Obrázky a skeny 2             |
| 6   | Přidat „Jan Novák“ jako Jméno                                                                                                     | 3 místa, jedno z nich ve skenu                                                                                                                              | Obrázky a skeny 2             |
| 7   | **Uložit kopii…**                                                                                                                 | Souhrn: 3 údaje na 5 místech a 2 obdélníky; upozorní, že text strany 3 je jen rozpoznaný a že stejné logo zůstane vidět na straně 2                         | Kopie 1                       |
| 8   | Uložit a kopii otevřít v Adobe Readeru                                                                                            | Podpis i logo na straně 1 jsou černé; ve skenu jsou černá pole se štítky a nekoukají z nich zbytky písmen; Ctrl+F „Novák“ nic nenajde, žádná hláška o chybě | Obrázky a skeny 1, 2; Kopie 4 |
| 9   | V Pentimentu odškrtnout Obdélník 1, označit nový jen přes pravou půlku podpisu a uložit další kopii                               | Program řekne, že stranu 1 převedl na obrázek; v panelu to zůstane napsané, i když zpráva zmizí                                                             | Obrázky a skeny 3             |
| 10  | Tuto kopii otevřít v Adobe Readeru                                                                                                | Strana 1 vypadá stejně, pravá půlka podpisu je černá; text na ní jde najít a zkopírovat                                                                     | Obrázky a skeny 3             |
| 11  | **Zpět** (Ctrl+Z)                                                                                                                 | Rozpoznaný text z dokumentu zmizí a panel ho nabídne znovu; obdélníky zůstanou                                                                              | Návaznost 1                   |
| 12  | Zavřít panel křížkem                                                                                                              | Program se zeptá, jestli označené údaje zahodit                                                                                                             | Seznam 6                      |
| 13  | Vlastní sken nebo smlouva s razítkem: rozpoznat text, skrýt jména, razítko a podpis obdélníkem, kopii projít v Adobe Readeru      | Nic ze skrytých údajů není vidět ani nejde najít; co rozpoznání přečetlo špatně, označit obdélníkem                                                         | Obrázky a skeny 1, 2          |
| 14  | Otevřít fotku JPG z telefonu, ⋯ → **Vlastnosti dokumentu…** → **Odstranit skryté údaje…**                                         | V seznamu jsou „další údaje“ (datum a místo pořízení uvnitř fotky); po odstranění vypadá fotka stejně a není otočená                                        | Kopie 5                       |
| 15  | ⋯ → Jazyk → English, tmavý režim, kroky 1–3 znovu                                                                                 | Všechno anglicky a čitelné                                                                                                                                  | Návaznost 3                   |

## Výsledky

| Datum      | Verze                | Tester   | Výsledek | Poznámka                                                                              |
| ---------- | -------------------- | -------- | -------- | ------------------------------------------------------------------------------------- |
| 2026-12-25 | 1.2.5 (rozpracovaná) | Hrabatko | neprošlo | Kopie vlastní faktury: Adobe Reader hlásil chybu na stránce; opraveno, k novému testu |
| 2026-12-26 | 1.2.5 (rozpracovaná) | Hrabatko | prošlo   | Dávka 1 podle checklistu, včetně nové kopie po opravě                                 |
| 2026-12-26 | 1.2.5 (rozpracovaná) | Hrabatko | prošlo   | Dávka 2 podle checklistu                                                              |
| 2026-12-26 | 1.2.5 (rozpracovaná) | Hrabatko | prošlo   | Dávka 3 podle checklistu                                                              |
