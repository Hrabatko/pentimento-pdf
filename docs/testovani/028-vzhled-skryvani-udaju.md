# 028 – Hezčí skrývání citlivých údajů: ruční test

Specifikace: [`specs/028-vzhled-skryvani-udaju.md`](../../specs/028-vzhled-skryvani-udaju.md)

## Dávka 1 – nový panel a vyznačení na stránce

### Příprava

1. Projekt je ve větvi `028-vzhled-skryvani-udaju`. Spustit `spustit.cmd`.
2. Zkopírovat `tests/data/smlouva.pdf` na plochu pod názvem `Smlouva Novák.pdf`. Údaje v ní jsou vymyšlené.

### Kroky

| #   | Krok                                                                             | Očekávaný výsledek                                                                                                                                                 | Kritérium          |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| 1   | Otevřít smlouvu, ⋯ → **Skrýt citlivé údaje…**                                    | Pod názvem panelu je součet „Skryje se 6 údajů · 6 míst“. Každý údaj má jeden řádek s ikonou, skutečným textem, štítkem a počtem míst; na stránce jsou údaje modře | Panel 1, 3         |
| 2   | Na stránce označit myší „Janem Novákem“                                          | Text se objeví v poli a pod ním volba Jméno, Firma, Adresa, Jiný; vybrané je Jméno                                                                                 | Panel 2            |
| 3   | **Přidat**                                                                       | Údaj se sám rozbalí a ukáže podobné tvary; na stránce je jméno fialově a podobné tvary oranžově s tečkovaným podtržením; volba druhu zmizí                         | Panel 7, Stránka 1 |
| 4   | Kliknout na tvar „Jana Nováková“                                                 | Přeškrtne se, na stránce zůstane jen čárkovaný okraj a řádek údaje řekne, „7 z 8 míst“                                                                             | Panel 8, 10        |
| 5   | Kliknout postupně na místa pod „Místa v dokumentu“                               | Dokument přejde na dané místo a modře ho orámuje; řádek místa v panelu je podbarvený                                                                               | Panel 8            |
| 6   | U místa na straně 1 kliknout na přeškrtnuté oko, potom totéž u místa na straně 2 | Oko se otevře, místo zůstane vidět a součet nahoře se sníží. Dokument pokaždé přejde na dané místo a orámuje ho, i když je na jiné straně                          | Panel 1, 9         |
| 7   | Přidat „Contoso Stavby“ jako Firmu                                               | Firma je zeleně, tvar „Contoso Stavby, s.r.o.“ oranžově; předchozí údaj se sbalí a má v řádku oranžové „5 ke kontrole“                                             | Panel 5, 6         |
| 8   | Kliknout na řádek některého údaje, potom na jiný                                 | Rozbalený je vždy jen jeden a dokument přejde na jeho první místo; druhé kliknutí ho sbalí, i když se klikne na šipku                                              | Panel 6            |
| 9   | Na stránce kliknout na barevně vyznačené jméno                                   | V panelu se rozbalí jeho údaj a podbarví se právě to místo                                                                                                         | Stránka 2          |
| 10  | Myší označit text, který začíná uvnitř vyznačeného místa                         | Označení funguje jako jinde a text se nabídne do pole                                                                                                              | Stránka 2          |
| 11  | V rozbaleném údaji přepsat štítek na `[PRODÁVAJÍCÍ]`, u firmy také               | Změní se i v řádku; oba údaje mají upozornění na stejný štítek, i ten sbalený. Pak firmě vrátit `[FIRMA 1]`                                                        | Panel 8, 11        |
| 12  | U rozbaleného údaje **Odebrat ze seznamu**                                       | Údaj zmizí z panelu i ze stránky                                                                                                                                   | Panel 8            |
| 13  | **Obdélník** a na stránce ho myší nakreslit                                      | Přibude oddíl Obdélníky, součet má navíc „1 obdélník“; oko a koš jsou v řádku                                                                                      | Panel 1, 2         |
| 14  | Do pole napsat `a` a Enter, potom `Dvořák` a Enter                               | „Text je moc krátký.“ a „Takový text v dokumentu není…“                                                                                                            | Panel 11           |
| 15  | **Uložit kopii…**                                                                | Souhrn a kopie jako dřív; štítky v kopii jsou zatím černé (změní je dávka 2)                                                                                       | Kopie 3            |
| 16  | Jen klávesnicí: Tab přes pole, řádky a oči, Enter a mezerník                     | Je vidět, kde jste; po každé úpravě zůstanete na stejném místě                                                                                                     | Návaznost 1        |
| 17  | Tmavý režim a angličtina (⋯ → Vzhled, Jazyk), když už jsou údaje v seznamu       | Všechno je čitelné, texty jsou anglicky a nic se neusekne. Štítky se přeloží také, `[JMÉNO 1]` je `[NAME 1]`; ty, které jste přepsali, zůstanou                    | Návaznost 2, 3     |
| 18  | Vlastní smlouva nebo faktura                                                     | Chybí proti dřívějšku nějaká funkce, nebo něco není jasné? Napsat mi to (ne samotné údaje)                                                                         | Panel 11           |

### Výsledek

2026-12-27 (vlastník): prošlo. Nalezené chyby byly opravené ještě v této dávce: šipka nesbalila rozbalený údaj, oko nepřešlo na místo na jiné straně a štítky se po změně jazyka nepřeložily.

## Dávka 2 – štítky v uložené kopii

### Příprava

Stejná jako u dávky 1. Hodí se i vlastní dokument s barevným nebo tmavým pozadím a sken; do složky projektu je neukládat.

### Kroky

| #   | Krok                                                                                                               | Očekávaný výsledek                                                                                              | Kritérium   |
| --- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Ve smlouvě přidat „Janem Novákem“ (Jméno), „Contoso Stavby“ (Firma) a „Dlouhá 12“ (Adresa) a dát **Uložit kopii…** | Kopie se uloží, otevřený dokument se nezmění                                                                    | Kopie 3     |
| 2   | Kopii otevřít v Pentimentu                                                                                         | Štítky jsou světlé se zaoblenými rohy: jména fialová, firmy zelená, ostatní modrá. Okolní text je na svém místě | Kopie 1     |
| 3   | Kopii otevřít v Adobe Readeru                                                                                      | Vypadá stejně a otevře se bez hlášky o chybě                                                                    | Kopie 1, 3  |
| 4   | V Readeru najít „JMÉNO 1“ (Ctrl+F), štítek označit a zkopírovat                                                    | Jde to; „Novák“ v kopii není                                                                                    | Kopie 3     |
| 5   | V bodech 2 a 3 smlouvy se podívat na údaj rozdělený na dva řádky a na samotné „Novák“                              | Na druhém řádku je jen prázdné světlé pole; krátké místo má menší štítek                                        | Kopie 1     |
| 6   | Kopii vytisknout, stačí náhled tisku i černobíle                                                                   | Štítky jdou dobře přečíst                                                                                       | Návaznost 2 |
| 7   | Nakreslit obdélník přes podpis a uložit další kopii                                                                | Místo obdélníku je černé jako dřív                                                                              | Kopie 2     |
| 8   | Vlastní sken: rozpoznat text, skrýt jméno a uložit kopii                                                           | Štítek ve skenu je bíle v černém poli jako dřív                                                                 | Kopie 2     |
| 9   | Vlastní faktura nebo smlouva, kopii projít i v Readeru                                                             | Štítky ladí s dokumentem, nic nepřekrývají a nic ze skrytých údajů v textu není                                 | Kopie 1, 3  |
