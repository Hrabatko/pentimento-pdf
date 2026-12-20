# 019 – Obrázky do PDF: ruční test

Specifikace: [`specs/019-obrazky-do-pdf.md`](../../specs/019-obrazky-do-pdf.md)

## Příprava

1. Projekt je ve větvi `019-obrazky-do-pdf`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty; verze ze Storu může zůstat nainstalovaná).
2. Do jedné složky si připravit:
   - 2–3 fotky z mobilu (JPG, aspoň jednu vyfocenou **na výšku** a jednu **na šířku**) — bez citlivých údajů, třeba fotku stolu nebo prázdného papíru;
   - jeden obrázek PNG (třeba snímek obrazovky, `Win+Shift+S` → uložit);
   - libovolný soubor, který není obrázek (např. `.txt`), a pokud je po ruce, fotku HEIC z iPhonu;
   - kopii libovolného PDF.
3. Do složky projektu nic z toho neukládat.

## Kroky

| #   | Krok                                                                                                                                 | Očekávaný výsledek                                                                                                                                                       | Kritérium           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| 1   | Otevřít PDF; v panelu stránek kliknout na **Vložit**                                                                                 | Otevře se malá nabídka **Z PDF…** a **Z obrázku…**                                                                                                                       | Vložení 1           |
| 2   | **Z obrázku…** → vybrat najednou dvě fotky a PNG                                                                                     | Dialog **Vložit obrázky**: seznam obrázků podle názvu, „Kam vložit“, velikost stránky (**A4** vybraná), „Zachovat původní kvalitu“ nezaškrtnuté                          | Vložení 1–2         |
| 3   | Zvolit **Na konec** → Vložit                                                                                                         | Krátce se ukáže „Zpracovávám obrázky… X z Y“; na konci přibudou tři stránky A4 v pořadí podle názvu; hvězdička v titulku, Uložit je modré                                | Vložení 3–4, Průběh |
| 4   | Prohlédnout nové stránky                                                                                                             | Fotka na výšku je na stránce na výšku, fotka na šířku na stránce na šířku; obě **správně natočené** (jako v Prohlížeči fotek), vystředěné s bílým okrajem, nedeformované | A4, Otočení         |
| 5   | Ctrl+Z, pak Ctrl+Y                                                                                                                   | Zpět odebere všechny vložené stránky najednou, Znovu je vrátí a ukáže místo                                                                                              | Vložení 4           |
| 6   | Pravým tlačítkem na náhled stránky                                                                                                   | V nabídce je **Vložit z obrázku…**                                                                                                                                       | Vložení 1           |
| 7   | Uložit jako… (nový název), zavřít program, otevřít uložený soubor v **Adobe Readeru**                                                | Stránky s fotkami se v Readeru zobrazí stejně; velikost souboru řádově stovky kB až jednotky MB na fotku, ne desítky MB                                                  | Kvalita, Návaznost  |
| 8   | V programu **Otevřít** (nebo Ctrl+O) → vybrat jednu fotku                                                                            | V dialogu jdou vybrat i obrázky; dialog **PDF z obrázků** bez „Kam vložit“, tlačítko **Vytvořit PDF**                                                                    | Nové PDF 1          |
| 9   | Vytvořit PDF                                                                                                                         | Nový dokument s jednou stránkou; v titulku **\*název-fotky.pdf** s hvězdičkou                                                                                            | Nové PDF 1–2        |
| 10  | Ctrl+S                                                                                                                               | Otevře se **Uložit jako** s názvem `název-fotky.pdf`; po uložení hvězdička zmizí; původní fotka ve složce se nezměnila                                                   | Nové PDF 2          |
| 11  | Otočit stránku (aby byla neuložená změna) a přetáhnout z Průzkumníku do okna dvě fotky najednou                                      | Nejdřív dotaz na neuložené změny; po „Neukládat“ dialog PDF z obrázků a nový dokument se dvěma stránkami                                                                 | Nové PDF 1, 4       |
| 12  | Otevřít jednu fotku, zvolit **Podle obrázku** → Vytvořit PDF                                                                         | Stránka nemá okraje a má tvar fotky                                                                                                                                      | Podle obrázku       |
| 13  | Znovu Otevřít obrázek                                                                                                                | V dialogu je předvybrané **Podle obrázku** (program si volbu pamatuje); vrátit na A4                                                                                     | Volba se pamatuje   |
| 14  | Otevřít fotku se zaškrtnutým **Zachovat původní kvalitu**, uložit; porovnat velikost s krokem 10                                     | Soubor se zachovanou kvalitou je větší (fotka je vložená beze změny)                                                                                                     | Kvalita 2           |
| 15  | Vložit z obrázku najednou fotku, soubor `.txt` a (pokud je) fotku HEIC                                                               | Fotka se vloží; hláška s názvem `.txt` („není obrázek JPG ani PNG“); u HEIC rada „Nastavení → Fotoaparát → Formáty → Nejvíce kompatibilní“                               | Formáty 2–3         |
| 16  | Vložit PNG s průhledností (pokud je po ruce, např. logo)                                                                             | Průhledné místo je na stránce bílé                                                                                                                                       | Formáty 1           |
| 17  | Na vložené stránce s fotkou zkusit **Rozpoznat text**                                                                                | Rozpoznání se samo nespustilo; jde ho spustit tlačítkem jako u skenu                                                                                                     | Návaznost 1         |
| 18  | Vložit asi 20 fotek z mobilu najednou                                                                                                | Během vkládání je vidět průběh; trvá nejvýš asi 10 s                                                                                                                     | Návaznost 2         |
| 19  | ⋯ → Jazyk → English; projít nabídku Insert a dialog                                                                                  | „From PDF… / From image…“, „Insert images“, „Page size“, hlášky anglicky                                                                                                 | Návaznost 3         |
| 20  | (po instalaci MSI z `sestavit-instalator.cmd`, nebo po vydání ve Storu) V Průzkumníku pravým tlačítkem na fotku → Otevřít v programu | Nabízí se Pentimento PDF; otevře fotku jako nové PDF; výchozí program pro obrázky (Fotky) se nezměnil                                                                    | Nové PDF 3          |
| 21  | Vyfocený papírový formulář otevřít jako nové PDF; Upravit text → Přidat text → vepsat jméno vedle kolonky; uložit                    | Jméno je na stránce s fotkou a po znovuotevření jde přesunout (spojení s 020, doplněno 2026-12-20)                                                                       | Návaznost (020)     |

## Výsledky

| Datum | Verze | Kroky | Výsledek |
| ----- | ----- | ----- | -------- |
