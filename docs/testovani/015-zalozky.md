# 015 – Více dokumentů v záložkách: ruční test

Specifikace: [`specs/015-zalozky.md`](../../specs/015-zalozky.md)

## Příprava

1. Projekt je ve větvi `015-zalozky`. Spustit `spustit.cmd` (rozpracovaná verze s vlastními daty).
2. Mít po ruce složku s aspoň 12 různými PDF (stačí kopie), jedno z nich s heslem a jedno s vyplňovacími poli.

## Kroky – dávka 1 (záložky v okně)

| #   | Krok                                                                                                                          | Očekávaný výsledek                                                                        | Kritérium         |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------- |
| 1   | Spustit program                                                                                                               | Úvodní obrazovka jako dřív, žádná lišta záložek                                           | Lišta 2           |
| 2   | Otevřít jedno PDF                                                                                                             | Nad dokumentem je záložka s názvem a křížkem; jinak je vše jako dřív                      | Lišta 1, Návaz. 2 |
| 3   | Ctrl+O a otevřít druhé PDF                                                                                                    | Přibude záložka vpravo a je vidět; titulek okna ukazuje druhý dokument                    | Otevírání 1       |
| 4   | V druhém dokumentu otočit stránku, pak kliknout na první záložku                                                              | U druhé je hvězdička; Uložit je v prvním šedé, po návratu ve druhém modré                 | Lišta 1 a 4       |
| 5   | V prvním dokumentu sjet na jinou stránku, přiblížit, vybrat dvě stránky v náhledech, Ctrl+F a něco najít; přepnout tam a zpět | Vše je přesně jako před přepnutím, i rozepsané hledání                                    | Přepínání 4       |
| 6   | Ctrl+Tab několikrát, pak Ctrl+Shift+Tab                                                                                       | Přepíná dokola doprava a doleva                                                           | Přepínání 1       |
| 7   | Přetáhnout do okna tři PDF najednou                                                                                           | Každé má vlastní záložku, vidět je poslední                                               | Otevírání 2       |
| 8   | Přetáhnout znovu soubor, který už je otevřený                                                                                 | Nepřibude, jen se ukáže jeho záložka                                                      | Otevírání 4       |
| 9   | Otevřít PDF s heslem a dotaz zrušit; pak znovu a heslo zadat                                                                  | Po zrušení žádná nová záložka; po zadání hesla se otevře a v liště je zámek jen u něj     | Otevírání 5       |
| 10  | Dvojklikem upravit řádek textu a bez potvrzení kliknout na jinou záložku                                                      | Text se potvrdí (hvězdička), po návratu je v dokumentu                                    | Přepínání 6       |
| 11  | U záložky beze změn kliknout na křížek; na další prostředním tlačítkem; na další Ctrl+W                                       | Zavřou se bez ptaní; ukáže se záložka vlevo, u první ta vpravo                            | Zavírání 2 a 3    |
| 12  | Ctrl+W u dokumentu s hvězdičkou: postupně Zrušit, Neukládat, u jiného Uložit                                                  | Zrušit nechá otevřené; Neukládat zavře beze změny souboru; Uložit uloží a zavře           | Zavírání 2        |
| 13  | Zavřít křížkem záložku s hvězdičkou, která zrovna není vidět                                                                  | Program ji ukáže a zeptá se; po odpovědi se vrátí na předchozí dokument                   | Zavírání 2        |
| 14  | Zavřít všechny záložky                                                                                                        | Okno zůstane, je vidět úvodní obrazovka                                                   | Zavírání 3        |
| 15  | Přetáhnout najednou 12 PDF                                                                                                    | Otevře se 10, zpráva řekne, že víc nejde, a vyjmenuje zbylá dvě                           | Limit 1 a 2       |
| 16  | S 10 záložkami zúžit okno na minimum                                                                                          | Záložky se zúží, názvy se zkrátí (celý po najetí myší); lištou jde posouvat kolečkem myši | Lišta 3           |
| 17  | Uložit jako pod novým názvem; pak Uložit jako přes soubor otevřený v jiné záložce                                             | Záložka se přejmenuje; přes otevřený soubor program uložit nedovolí a nabídne jiný název  | Návaznost 1       |
| 18  | V jednom dokumentu otevřít **Skrýt citlivé údaje**, něco přidat a přepnout na jiný                                            | Panel je jen u svého dokumentu a po návratu je v něm vše                                  | Přepínání 4       |
| 19  | Tmavý režim; ⋯ → Jazyk → English                                                                                              | Aktivní záložka je dobře poznat, názvy jsou čitelné; popisky anglicky                     | Lišta 1, Návaz. 3 |

## Kroky – dávka 2 (Průzkumník, zavření okna, rychlost)

V Průzkumníku musí být soubory předané zkoušené verzi, ne nainstalované: přetažení souborů na `spustit.cmd` je otevře v ní, i když už běží.

| #   | Krok                                                                                                                   | Očekávaný výsledek                                                                                             | Kritérium       |
| --- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------- |
| 20  | Spustit program, otevřít jedno PDF a okno minimalizovat; v Průzkumníku přetáhnout jiné PDF na `spustit.cmd`            | Okno se obnoví a PDF je v nové záložce; žádné druhé okno                                                       | Otevírání 3     |
| 21  | Totéž se souborem, který už je otevřený                                                                                | Jen se ukáže jeho záložka                                                                                      | Otevírání 3 a 4 |
| 22  | Ve skenu spustit **Rozpoznat text** a během něj přetáhnout další PDF na `spustit.cmd`                                  | Program řekne, že se soubor otevře, až práce skončí; po ní se otevře sám                                       | Otevírání 3     |
| 23  | Otevřít tři PDF, první a třetí změnit, zavřít okno křížkem; u prvního dát **Neukládat**, u třetího **Zrušit**          | Program postupně ukáže první a třetí dokument a zeptá se; po Zrušit zůstanou otevřené všechny tři i se změnami | Zavírání 5      |
| 24  | Zavřít okno znovu; u prvního dát **Uložit**, u třetího **Neukládat**                                                   | Program skončí; první soubor je uložený, třetí beze změny                                                      | Zavírání 5      |
| 25  | Zavřít okno, když nikde není hvězdička                                                                                 | Zavře se hned bez ptaní                                                                                        | Zavírání 5      |
| 26  | Otevřít několik velkých PDF (stovky stránek), každým kus projít a přepínat mezi nimi                                   | Dokument je vidět hned, na stejném místě; stránky okolo se dokreslí                                            | Přepínání 4     |
| 27  | Po instalaci další verze ze Storu: v Průzkumníku vybrat tři PDF → pravé tlačítko → Otevřít v programu → Pentimento PDF | Všechna tři jsou v záložkách jednoho okna                                                                      | Otevírání 3     |

## Výsledky

| Datum      | Verze                                     | Výsledek                                                                 |
| ---------- | ----------------------------------------- | ------------------------------------------------------------------------ |
| 2027-01-01 | 1.5.0 (rozpracovaná), větev `015-zalozky` | Kroky 1–19 (dávka 1) prošly                                              |
| 2027-01-01 | 1.5.0 (rozpracovaná), větev `015-zalozky` | Kroky 20–26 (dávka 2) prošly; krok 27 čeká na nainstalovanou další verzi |
