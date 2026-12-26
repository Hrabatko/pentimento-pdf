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

## Výsledky

| Datum      | Verze                | Tester   | Výsledek | Poznámka                                                                              |
| ---------- | -------------------- | -------- | -------- | ------------------------------------------------------------------------------------- |
| 2026-12-25 | 1.2.5 (rozpracovaná) | Hrabatko | neprošlo | Kopie vlastní faktury: Adobe Reader hlásil chybu na stránce; opraveno, k novému testu |
| 2026-12-26 | 1.2.5 (rozpracovaná) | Hrabatko | prošlo   | Dávka 1 podle checklistu, včetně nové kopie po opravě                                 |
