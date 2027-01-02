# Index specifikací

Každá funkce nebo požadavek má vlastní soubor v této složce, založený na [`_sablona.md`](_sablona.md).

## Jak přidat specifikaci

1. Zkopíruj `_sablona.md` do `NNN-kratky-nazev.md` s dalším volným číslem (např. `002-prihlaseni.md`). V názvech souborů bez diakritiky.
2. Vyplň aspoň cíl a krátký popis; nastav stav `napad` nebo `navrh`.
3. Přidej řádek do tabulky níže.
4. Když jsou sepsána všechna akceptační kritéria a zodpovězeny otevřené otázky, nastav stav `pripraveno`.

## Stavy

| Stav           | Význam                                             |
| -------------- | -------------------------------------------------- |
| `napad`        | Hrubá poznámka, není připraveno k práci            |
| `navrh`        | Rozpracovaná specifikace, může mít otevřené otázky |
| `pripraveno`   | Plně specifikováno, lze implementovat              |
| `rozpracovano` | Implementuje se                                    |
| `hotovo`       | Implementováno a ověřeno                           |

Priorita: `P1` (nutné) · `P2` (mělo by být) · `P3` (hezké mít)

## Specifikace

| ID  | Název                                                                      | Stav                    | Priorita |
| --- | -------------------------------------------------------------------------- | ----------------------- | -------- |
| 001 | [Technologie](001-technologie.md)                                          | hotovo                  | P1       |
| 002 | [Prohlížení](002-prohlizeni.md)                                            | hotovo                  | P1       |
| 003 | [Práce se stránkami](003-stranky.md)                                       | hotovo                  | P1       |
| 004 | [Sloučení a rozdělení souborů](004-slouceni-rozdeleni.md)                  | hotovo                  | P1       |
| 005 | [Heslo k souboru](005-heslo.md)                                            | hotovo                  | P2       |
| 006 | [Přepsání existujícího textu](006-prepsani-textu.md)                       | hotovo (etapa 1)        | P1       |
| 007 | [Text ve vnořených objektech](007-text-ve-vnorenych-objektech.md)          | hotovo                  | P1       |
| 008 | [Rozpoznání textu ve skenech (OCR)](008-rozpoznani-textu-ocr.md)           | hotovo                  | P2       |
| 009 | [Zpět/Znovu ukáže místo změny](009-zpet-znovu-ukaze-zmenu.md)              | hotovo                  | P2       |
| 010 | [Vzhled (Windows 11, tmavý režim)](010-vzhled.md)                          | hotovo                  | P2       |
| 011 | [Angličtina (vícejazyčné rozhraní)](011-anglictina.md)                     | hotovo                  | P2       |
| 012 | [Vložení podpisu](012-podpis.md)                                           | hotovo                  | P2       |
| 013 | [Instalace jako aplikace (PWA)](013-instalace.md)                          | hotovo (nahradí ji 014) | P2       |
| 014 | [Klasický instalátor (samostatný program)](014-klasicky-instalator.md)     | hotovo                  | P2       |
| 015 | [Více dokumentů v záložkách](015-zalozky.md)                               | hotovo                  | P2       |
| 016 | [Zveřejnění (GitHub a Microsoft Store)](016-zverejneni.md)                 | hotovo                  | P2       |
| 017 | [Viditelné neuložené změny](017-neulozene-zmeny.md)                        | hotovo                  | P2       |
| 018 | [Úprava odstavce](018-uprava-odstavce.md)                                  | hotovo                  | P1       |
| 019 | [Obrázky do PDF](019-obrazky-do-pdf.md)                                    | hotovo                  | P2       |
| 020 | [Přidání nového textu](020-pridani-textu.md)                               | hotovo                  | P2       |
| 021 | [Vlastnosti dokumentu a skryté údaje](021-vlastnosti-dokumentu.md)         | hotovo                  | P2       |
| 022 | [Úprava přidaného textu s lištou formátu](022-uprava-pridaneho-textu.md)   | napad                   | P2       |
| 023 | [Zobrazení vyplněných polí a komentářů](023-zobrazeni-poli-a-komentaru.md) | hotovo                  | P1       |
| 024 | [Osnova dokumentu a odkazy](024-osnova-a-odkazy.md)                        | navrh                   | P2       |
| 025 | [Tisk](025-tisk.md)                                                        | navrh                   | P1       |
| 026 | [Vyplňování formulářů](026-vyplnovani-formularu.md)                        | hotovo                  | P2       |
| 027 | [Skrytí citlivých údajů](027-skryti-citlivych-udaju.md)                    | hotovo                  | P1       |
| 028 | [Hezčí skrývání citlivých údajů](028-vzhled-skryvani-udaju.md)             | hotovo                  | P2       |
| 029 | [Návrhy jmen, firem a adres](029-navrhy-jmen-firem-a-adres.md)             | napad                   | P2       |
| 030 | [Zmenšení PDF do e-mailu](030-zmenseni-pdf.md)                             | napad                   | P3       |

## Nevyřešená zjištění

Chyby a slabiny bez vlastní specifikace (z revize kódu, testů a práce na jiných funkcích) jsou v [`zjisteni.md`](zjisteni.md). Pořadí jejich oprav určuje vlastník a zapisuje se do roadmapy níže.

## Roadmapa

Pořadí stavby. Každý milník končí verzí, kterou vlastník (Hrabatko) otestuje.

| Milník                               | Cíl                                                                                                                                                       | Specifikace |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **M0 – Základ**                      | Zvolené technologie; prázdná aplikace, která se spustí, s jedním automatickým testem a funkčními kontrolami kvality.                                      | 001         |
| **M1 – Prohlížení**                  | Otevřít PDF a procházet ho.                                                                                                                               | 002         |
| **M2 – Stránky a soubory**           | Mazat, vkládat, přeřazovat a otáčet stránky; slučovat a rozdělovat soubory.                                                                               | 003, 004    |
| **M3 – Heslo**                       | Zamknout a odemknout soubor heslem.                                                                                                                       | 005         |
| **M4 – Přepsání textu, etapa 1**     | Oprava slova nebo čísla v rámci řádku.                                                                                                                    | 006         |
| **M5 – Přepsání textu, etapa 2**     | Úprava odstavce s přelitím textu.                                                                                                                         | 018         |
| **M6 – Text ve vnořených objektech** | Přepsání řádku i uvnitř vnořených objektů stránky (PDF z PowerPointu).                                                                                    | 007         |
| **M7 – Zpět/Znovu ukáže změnu**      | Po Zpět/Znovu se dokument posune na dotčené místo a zvýrazní ho; u hesla zpráva.                                                                          | 009         |
| **M8 – Hledání ve skenech**          | Rozpoznání textu ve skenech (OCR): neviditelná textová vrstva, hledání a kopírování.                                                                      | 008         |
| **M9 – Vzhled**                      | Vzhled Windows 11 (varianta A), tmavý režim podle Windows, lišta se vejde do okna 1200 px.                                                                | 010         |
| **M10 – Angličtina**                 | Rozhraní a hlášky česky i anglicky, jazyk podle systému s přepínačem v nabídce „⋯“.                                                                       | 011         |
| **M11 – Podpis**                     | Vložení obrázku podpisu (z fotky nebo skenu) na stránku, uložení natvrdo do stránky.                                                                      | 012         |
| **M12 – Instalace**                  | Instalace z Chrome jako aplikace: vlastní okno a ikona, běh bez serveru, otevírání PDF z Průzkumníku.                                                     | 013         |
| **M13 – Program pro Windows**        | Instalátor MSI (Electron): samostatný program bez Chrome, otevírání z Průzkumníku; instalace přes Chrome (013) se ruší. Automatické aktualizace až s 016. | 014         |
| **M14 – Neuložené změny**            | Tlačítko Uložit neaktivní bez změn a zvýrazněné po změně; hvězdička v titulku zůstává.                                                                    | 017         |
| **M15 – Zveřejnění 1.0.0**           | Veřejně pro běžné lidi s Windows: Microsoft Store (MSIX), kód na GitHubu pod GPL-3.0-or-later, vydavatel „Hrabatko“.                                      | 016         |
| **M16 – Záložky**                    | Víc dokumentů v jednom okně jako záložky (nejvýš 10), otevírání z Průzkumníku do záložky.                                                                 | 015         |
| **M17 – Obrázky do PDF**             | Fotky a skeny (JPG, PNG) jako nové stránky nebo nové PDF; A4 nebo podle obrázku, zmenšení, natočení podle EXIF.                                           | 019         |
| **M18 – Přidání textu**              | Nový text na prázdné místo stránky s volbou písma a formátu; přesun a úprava přidaného textu.                                                             | 020         |
| **M19 – Vlastnosti dokumentu**       | Vlastnosti dokumentu (Ctrl+D) s úpravou; odstranění skrytých údajů, příloh a skriptů.                                                                     | 021         |
| **M20 – Zobrazení polí a komentářů** | Vyplněná pole formulářů, komentáře a poznámky vidět na stránce jako v Readeru, jen ke čtení.                                                              | 023         |
| **M21 – Skrytí citlivých údajů**     | Kopie dokumentu se štítky místo jmen, rodných čísel a dalších údajů; zkopírování textu pro AI model.                                                      | 027         |
| **M22 – Hezčí skrývání údajů**       | Jednodušší panel, barvy a ikony podle druhu údaje.                                                                                                        | 028         |
| **M23 – Vyplňování formulářů**       | Vyplnit pole formuláře přímo v programu, běžné výpočty bez skriptů, uzamčená kopie.                                                                       | 026         |

Přidání textu (M18, 020) a obrázky do PDF (M17, 019) jsou hotové; od 2026-12-30 je hotová i úprava odstavce (M5, 018). Základ, který mají lepší aplikace, se dohání dál: 023 (M20) a 021 (M19) jsou hotové, návrhy 024 a 025 čekají na schválení a milník. Hotové jsou i záložky (M16, 015), skrytí citlivých údajů (M21, 027), i jeho nová podoba (M22, 028), a vyplňování formulářů (M23, 026).

Pravidla: milník používá jen specifikace ve stavu `pripraveno`; pozdější milníky může vlastník přeřadit.

### Rozhodnutí o pořadí

2026-11-05 (rozhodnutí vlastníka): projekt založen ze šablony; první je volba technologií (001).

2026-11-05 (rozhodnutí vlastníka): rozsah je prohlížení, stránky, sloučení a rozdělení, heslo a přepsání textu (002–006); začernění, export, OCR, komprese a porovnání se nedělají. Snadné funkce jdou první, přepsání textu po etapách na konec.

2026-11-06 (rozhodnutí vlastníka): úprava textu ve vnořených objektech stránky (typicky PDF z PowerPointu) se oddělila z 006 do nové specifikace 007; zatím se nerealizuje a nemá milník.

2026-11-06 (rozhodnutí vlastníka): OCR se vrací do rozsahu jako nový požadavek 008 (mění rozhodnutí z 2026-11-05); zatím se nerozepisuje, nerealizuje a nemá milník.

2026-11-06 (rozhodnutí vlastníka): M5 (přepsání textu, etapa 2) je pozastavený; případně se udělá později spolu s novými požadavky.

2026-11-11 (rozhodnutí vlastníka): další na řadě je 007 (text ve vnořených objektech) jako milník M6, před pozastaveným M5. Specifikace 007 je od téhož dne ve stavu `pripraveno` (P1).

2026-11-11 (rozhodnutí vlastníka): nový požadavek 009 (Zpět/Znovu ukáže místo změny) jako milník M7, staví se až po dokončení 007. Specifikace 009 je od téhož dne ve stavu `pripraveno`.

2026-11-12 (rozhodnutí vlastníka): 007 je hotová (milník M6); další na řadě je 009 (milník M7).

2026-11-12 (rozhodnutí vlastníka): 009 je hotová (milník M7).

2026-11-12 (rozhodnutí vlastníka): 008 (OCR) se rozepisuje do stavu `navrh` v rozsahu „hledání a kopírování textu ve skenech“; úprava textu ve skenu mimo rozsah. Zatím bez milníku.

2026-11-12 (rozhodnutí vlastníka): 008 (OCR, hledání ve skenech) má prioritu P2 a je další v pořadí jako milník M8; po něm oprava horní lišty a případně M5.

2026-11-12 (rozhodnutí vlastníka): 008 je hotová (milník M8).

2026-11-12 (rozhodnutí vlastníka): nový vzhled 010 (varianta A + tmavý režim podle Windows) je další jako milník M9; angličtina 011 zapsaná jako nápad bez milníku, rozepíše se po 010.

2026-11-12 (rozhodnutí vlastníka): 010 je hotová (milník M9).

2026-11-13 (rozhodnutí vlastníka): angličtina 011 je další jako milník M10 (priorita P2); specifikace rozepsána do stavu `navrh`.

2026-11-13 (rozhodnutí vlastníka): 011 je hotová (milník M10, verze 0.9.0). Vložení obrázku podpisu (012) zařazeno do rozsahu jako nápad bez milníku; priorita a pořadí vůči M5 se rozhodnou při rozepsání.

2026-11-13 (rozhodnutí vlastníka): podpis 012 je další jako milník M11 (priorita P2), před úpravou odstavce M5; specifikace rozepsána do stavu `navrh`.

2026-11-14 (rozhodnutí vlastníka): přejmenování na Pentimento PDF a drobnosti vydány jako 0.10.1. Úprava odstavce (M5) zůstává zatím záměrně odložená. Instalace jako aplikace (013) je další jako milník M12; specifikace rozepsána do stavu `navrh`.

2026-11-15 (rozhodnutí vlastníka): 013 je hotová (milník M12, verze 0.11.0). Klasický instalátor (014) zapsán jako nápad bez milníku; rozhodne se spolu se zveřejněním.

2026-11-15 (rozhodnutí vlastníka): více dokumentů v záložkách (015) zapsáno jen jako nápad bez milníku.

2026-11-15 (rozhodnutí vlastníka): zveřejnění na GitHubu (016) zapsáno jako nápad; předpokladem je klasický instalátor bez závislostí (014, Electron).

2026-11-16 (rozhodnutí vlastníka): klasický instalátor (014, Electron) je další jako milník M13 (priorita P2); specifikace rozepsána do stavu `navrh`. Instalace přes Chrome (013) se v rámci 014 ruší.

2026-11-16 (rozhodnutí vlastníka): specifikace 014 schválena (stav `pripraveno`) včetně změny záměru projektu — samostatný program místo aplikace v Chrome; zápis „Změna záměru“ v `CLAUDE.md`. Instalace přes Chrome (013) se v rámci 014 ruší.

2026-11-16 (rozhodnutí vlastníka): viditelné neuložené změny (017) schváleny (stav `pripraveno`) jako milník M14; staví se hned po dokončení 014.

2026-11-16 (rozhodnutí vlastníka): 014 staví instalátor MSI místo NSIS (Inteligentní řízení aplikací ve Windows blokuje upravený nepodepsaný program); automatické aktualizace (dávka 5) se přesouvají do zveřejnění (016). 014 končí dávkou 4.

2026-11-17 (rozhodnutí vlastníka): zveřejnění (016) se staví hned, před úpravou odstavce (M5); specifikace přepsána do návrhu (běžní lidé s Windows, Microsoft Store, GPL-3.0-or-later, vydavatel „Hrabatko“). Milník se přidělí po schválení.

2026-11-17 (rozhodnutí vlastníka): specifikace 016 schválena (stav `pripraveno`) jako milník M15 — první veřejná verze 1.0.0; staví se hned, před úpravou odstavce (M5).

2026-11-18 (rozhodnutí vlastníka): úprava odstavce (M5) se rozpracovává jako samostatná specifikace 018 (stav `navrh`); 006 zůstává uzavřená po etapě 1.

2026-11-18 (rozhodnutí vlastníka): specifikace 018 schválena (stav `pripraveno`) jako milník M5; staví se po dokončení 016, až vlastník řekne.

2026-11-18 (rozhodnutí vlastníka): záložky (015) rozepsány do návrhu (priorita P2); stavět se budou po úpravě odstavce (M5).

2026-11-18 (rozhodnutí vlastníka): specifikace 015 schválena (stav `pripraveno`) jako milník M16; staví se po úpravě odstavce (M5).

2026-11-18 (nápad vlastníka): obrázky do PDF (019) rozepsány do návrhu (priorita P2); HEIC se neřeší.

2026-11-18 (rozhodnutí vlastníka): specifikace 019 schválena (stav `pripraveno`) jako milník M17; staví se po záložkách (M16).

2026-11-18 (nápad vlastníka): přidání nového textu (020, etapa 3 přepsání textu) rozepsáno do návrhu (priorita P2); staví se po obrázcích do PDF (M17).

2026-11-18 (rozhodnutí vlastníka): specifikace 020 schválena (stav `pripraveno`) jako milník M18; staví se po obrázcích do PDF (M17).

2026-11-18 (nápad vlastníka): vlastnosti dokumentu a odstranění skrytých údajů (021) rozepsány do návrhu (priorita P2); staví se po přidání textu (M18).

2026-11-18 (rozhodnutí vlastníka): specifikace 021 schválena (stav `pripraveno`) jako milník M19; staví se po přidání textu (M18).

2026-11-19 (rozhodnutí vlastníka): zveřejnění (016, M15) je hotové — verze 1.0.0 v Microsoft Storu (Store ID `9NP5BND7MLFS`) a na GitHubu, oprava 1.0.1 čeká na schválení ve Storu. Další na řadě je úprava odstavce (M5, 018).

2026-11-20 (rozhodnutí vlastníka): obrázky do PDF (019, M17) se staví hned, před úpravou odstavce (M5) a záložkami (M16) — jsou nejjednodušší ze schválených požadavků. Dokud nejsou záložky, otevření obrázků při rozpracovaném dokumentu se chová jako dnešní otevření jiného souboru.

2026-11-30 (rozhodnutí vlastníka): přidání textu (020, M18) se staví hned, před úpravou odstavce (M5) a záložkami (M16) — vlastník potřebuje vepisovat údaje do formulářů. Obrázky do PDF (019) mezitím čekají na ruční test ve větvi `019-obrazky-do-pdf`. Kritérium úpravy víceřádkového přidaného textu jako odstavce čeká na 018.

2026-12-20 (rozhodnutí vlastníka): nový požadavek 022 (úprava přidaného textu s lištou formátu, dvojklikem) zapsán jako nápad bez milníku; zpracuje se později.

2026-12-20 (rozhodnutí vlastníka): přidání textu 020 je hotové (milník M18) a vychází jako verze 1.1.0. Úprava odstavce (M5) tím dostane verzi 1.2.0 a záložky (M16) 1.3.0.

2026-12-20 (rozhodnutí vlastníka): obrázky do PDF 019 jsou hotové (milník M17) a vycházejí jako verze 1.2.0; do Storu jde rovnou 1.2.0 (verze 1.1.0 a 1.1.1 se tam neposílaly). Úprava odstavce (M5) tím dostane verzi 1.3.0 a záložky (M16) 1.4.0.

2026-12-20: verze 1.2.0 je vydaná v Microsoft Storu (obsahuje i přidání textu 020 z 1.1.0 a údržbu z 1.1.1), vlastník ji má nainstalovanou. Další na řadě je úprava odstavce (M5, 018).

2026-12-20 (rozhodnutí vlastníka): před dalšími funkcemi se vylepšují **systémové testy** (bez vlastní specifikace, program nemění funkce): každý test hlídá nečekané chyby, náhodné klikání a kontrola uložených souborů čtečkou PDF ve Windows. Nalezené chyby se opravují hned. Popis: `docs/vyvoj.md`, oddíl „Systémové testy“.

2026-12-20 (rozhodnutí vlastníka): systémové testy jsou hotové a ručně ověřené; šest chyb, které našly, vychází hned jako opravná verze 1.2.1.

2026-12-21 (rozhodnutí vlastníka): rozšířené náhodné klikání (obrázky, podpis, heslo, rozdělení, vyjmutí stránek) je hotové a ručně ověřené; tři chyby zobrazení, které našlo (jedna z nich vznikla ve verzi 1.2.1), vychází jako opravná verze 1.2.2. Verze 1.2.1 do Storu nejde.

2026-12-21 (rozhodnutí vlastníka): verze 1.2.2 je připravená a na GitHubu, do Storu ji nahraje vlastník. Aktualizace Electronu 45.6.1 → 45.8.2 (novější Chromium, bez vyjmenovaných bezpečnostních oprav) se zatím odkládá.

2026-12-22 (rozhodnutí vlastníka): opravy z revize kódu jsou ručně ověřené a v `main`; nevyřešená zjištění (z revize i budoucí) se vedou v [`zjisteni.md`](zjisteni.md).

2026-12-22 (rozhodnutí vlastníka): opravy z revize kódu vychází hned jako opravná verze 1.2.3.

2026-12-22 (rozhodnutí vlastníka): před úpravou odstavce (M5, 018) se dodělají testy a drobné opravy z revize kódu (zjištění Z-002, Z-003, Z-005 a Z-007 až Z-010), ve vlastní větvi `testy-z-revize`.

2026-12-22 (rozhodnutí vlastníka): testy a drobné opravy z revize kódu jsou ručně ověřené a v `main`; kontroly na GitHubu (Z-007) po prvním nahrání téhož dne prošly. Další na řadě je úprava odstavce (M5, 018).

2026-12-22 (rozhodnutí vlastníka): před vydáním 1.2.4 se opraví všechny ověřené nálezy druhé revize kódu (Z-001, Z-011 až Z-013), ve vlastní větvi `oprava-revize-2`. Z-001 se tím předbíhá před vlastnosti dokumentu (021).

2026-12-23 (rozhodnutí vlastníka): opravy z druhé revize kódu (Z-001, Z-011 až Z-013) a oprava skoku na stránku hned po úpravě (002) jsou ručně ověřené a v `main`. Nově čeká na rozhodnutí Z-014 (PDF/A s heslem).

2026-12-23 (rozhodnutí vlastníka): opravy z druhé revize kódu vychází hned jako opravná verze 1.2.4.

2026-12-23 (rozhodnutí vlastníka): z nezávislé revize verze 1.2.4 se jako první opraví soukromí a ztráta práce (body 1, 2, 6–9, 15, 16, 21, 22 a 26, k tomu chybné odkazy mezi stránkami), ve vlastní větvi `oprava-revize-3`. Ostatní body jsou v [`zjisteni.md`](zjisteni.md) jako Z-015 až Z-036; jejich pořadí vlastník ještě určí.

2026-12-23 (rozhodnutí vlastníka): první dávka oprav z nezávislé revize verze 1.2.4 je ručně ověřená a v `main`. O pořadí zjištění Z-015 až Z-036 vlastník teprve rozhodne.

2026-12-23 (rozhodnutí vlastníka): verze 1.2.5 se zatím nepřipravuje; nejdřív se opraví druhá dávka z nezávislé revize verze 1.2.4 – úprava textu (Z-015 až Z-022, k tomu ověření Z-036), ve vlastní větvi `oprava-revize-4`.

2026-12-23 (rozhodnutí vlastníka): druhá dávka oprav z nezávislé revize verze 1.2.4 (úprava textu) je ručně ověřená a v `main`. O pořadí zbylých zjištění Z-023 až Z-035 a Z-037 vlastník teprve rozhodne.

2026-12-23 (rozhodnutí vlastníka): jako třetí dávka z nezávislé revize verze 1.2.4 se opraví Z-032, Z-025, Z-030 a Z-023, ve vlastní větvi `oprava-revize-5`. Nově čeká na rozhodnutí Z-038 (záložky smazaných stránek).

2026-12-23 (rozhodnutí vlastníka): třetí dávka oprav z nezávislé revize verze 1.2.4 (Z-032, Z-025, Z-030 a Z-023) je ručně ověřená a v `main`. O pořadí zbylých zjištění a o Z-038 vlastník teprve rozhodne.

2026-12-23 (rozhodnutí vlastníka): jako čtvrtá dávka z nezávislé revize verze 1.2.4 se opraví všechna zbylá zjištění (Z-004, Z-014, Z-024, Z-026 až Z-029, Z-031, Z-033 až Z-035 a Z-038) ve vlastní větvi `oprava-revize-6`. Z-037 se řeší až s úpravou odstavce (018) a Z-006 až se záložkami (015). Rozhodnuto přitom: Zpět u souborů nad 20 MB pamatuje méně než 50 kroků (mění kritérium 003), PDF/A jde po upozornění uložit s heslem, se smazanou stránkou zmizí její záložka. Verze 1.2.5 se připraví až potom.

2026-12-23 (rozhodnutí vlastníka): čtvrtá dávka oprav z nezávislé revize verze 1.2.4 je ručně ověřená a v `main`. Zbývá Z-037 (s úpravou odstavce, 018), Z-006 (se záložkami, 015) a nové Z-039; další je příprava verze 1.2.5, až ji vlastník potvrdí.

2026-12-23 (rozhodnutí vlastníka): verze 1.2.5 se zatím nepřipravuje. Nejdřív se jako pátá dávka opraví zjištění z kontroly oprav (Z-041 až Z-048) a k nim Z-039 a Z-040, ve vlastní větvi `oprava-revize-7`. Rozhodnuto přitom: text ve vypnuté vrstvě se nenabízí k úpravě, při zavření okna během běžící akce se program zeptá a na text přečnívající ze stránky po vložení upozorní (sám ho neposune).

2026-12-24 (rozhodnutí vlastníka): pátá dávka oprav (Z-039 až Z-048) je sloučená do `main`. Výsledek ručního testu vlastník nesdělil, proto v tabulkách v `docs/testovani/` zatím není. Zbývá Z-049 (čeká na rozhodnutí), Z-037 (s úpravou odstavce, 018) a Z-006 (se záložkami, 015).

2026-12-24 (rozhodnutí vlastníka): před úpravou odstavce (018) se vydá verze 1.2.5 se všemi pěti dávkami oprav z nezávislé revize. Druhá kontrola oprav z téhož dne našla tři další chyby v úpravě textu (Z-050 až Z-052) a tři návrhy (Z-053 až Z-055); byly už ve starších verzích, neztrácejí data, proto vydání nebrání. Samostatná dávka oprav se kvůli nim nedělá: opraví se spolu s novými funkcemi, ke kterým patří – Z-049 až Z-052 a Z-055 s úpravou odstavce (018), Z-053 a Z-054 s vlastnostmi dokumentu a skrytými údaji (021).

2026-12-24: verze 1.2.5 je na GitHubu (větev `main` a značka `v1.2.5`) a vlastník ji odeslal do Microsoft Storu k certifikaci. První kontrola na GitHubu selhala ve dvou testech programu: na pomalém počítači přetáhly soubor do okna dřív, než bylo připravené. Chyba byla v testech, ne v programu; opraveno ve větvi `oprava-testu-startu`.

2026-12-24: verze 1.2.5 je zveřejněná v Microsoft Storu. Vlastník ověřil aktualizaci z 1.2.2 i ruční test páté dávky oprav (Z-039 až Z-048) včetně zobrazení v Adobe Readeru; vše prošlo a výsledky jsou v `docs/testovani/`.

2026-12-24 (rozhodnutí vlastníka): úprava odstavce (018) se zatím odkládá. Pentimento se má nejdřív vyrovnat lepším aplikacím (porovnáno s Adobe Acrobatem, PDF-XChange Editorem a PDFgear). Pro první skupinu, tedy základ, bez kterého program působí nedodělaně, vznikly návrhy 023 (zobrazení vyplněných polí a komentářů, řeší Z-056), 024 (osnova a odkazy) a 025 (tisk); patří do ní i už schválené záložky (015). O schválení návrhů, pořadí a číslech verzí vlastník teprve rozhodne.

2026-12-25 (rozhodnutí vlastníka): požadavky se před stavbou rozebírají s vlastníkem jeden po druhém; první je 023. Vyplněná pole a komentáře se teď jen zobrazí. Vyplňování polí formuláře se vrací do rozsahu (mění rozhodnutí z 2026-11-05) jako nový požadavek 026, který se rozebere hned po 023. Psaní komentářů zůstává na Readeru.

2026-12-25 (rozhodnutí vlastníka): specifikace 023 schválena včetně kritérií (A) jako milník M20 a staví se hned; po ní se rozebere vyplňování formulářů (026).

2026-12-25 (rozhodnutí vlastníka): zobrazení polí a komentářů 023 (milník M20) je ručně ověřené a v `main`. Další se rozebere vyplňování formulářů (026).

2026-12-25 (rozhodnutí vlastníka): nový požadavek 027, skrytí citlivých údajů (např. smlouva pro AI model). Mění rozhodnutí z 2026-11-05, že se začernění nedělá. Údaje se nahradí štítky; část navrhne program, zbytek označí uživatel; text se štítky půjde zkopírovat pro AI; klíč ke štítkům se nedělá. Pořadí stavby: 021, 027, potom 026 (mění pořadí z téhož dne, kdy měla být další 026).

2026-12-25 (rozhodnutí vlastníka): specifikace 027 schválena včetně kritérií (N) jako milník M21. Hned se staví 021 (M19), po ní 027.

2026-12-25 (rozhodnutí vlastníka): vlastnosti dokumentu a skryté údaje 021 (milník M19) jsou ručně ověřené a v `main`. Další se staví skrytí citlivých údajů (027, M21).

2026-12-26 (rozhodnutí vlastníka): skrytí citlivých údajů 027 (milník M21) je ručně ověřené ve všech třech dávkách a v `main`. Další se rozebere vyplňování formulářů (026).

2026-12-26 (rozhodnutí vlastníka): připravuje se verze 1.3.0 se zobrazením polí a komentářů (023, M20), vlastnostmi dokumentu (021, M19) a skrytím citlivých údajů (027, M21). Opravuje i chybu z verzí do 1.2.5, kdy v PDF z některých programů skončil přepsaný řádek na špatném místě; samostatná verze 1.2.6 proto není potřeba. Úprava odstavce (M5) a záložky (M16) dostanou číslo verze, až budou hotové. Vyplňování formulářů (026) se rozebere po vydání.

2026-12-26: verze 1.3.0 je na GitHubu (větev `main` a značka `v1.3.0`) a vlastník ji odeslal do Microsoft Storu k certifikaci.

2026-12-27: Microsoft Store verzi 1.3.0 schválil a vlastník ověřil, že aktualizace proběhla v pořádku (krok 16 v `docs/testovani/016-zverejneni.md`).

2026-12-27 (návrh Claude Code, zapsaný na přání vlastníka; pořadí vlastník zatím nerozhodl): čím vzbudit zájem lidí a přitom program nepřeplácat. Hlavní odlišnost je bezpečné předání dokumentu AI, bez internetu a zdarma.

1. Návrhy jmen, firem a adres (029) spolu s hezčím vzhledem skrývání (028).
2. Vyplňování formulářů (026).
3. Tisk (025).
4. Zmenšení PDF (030), jen když o něj budou lidé stát; komprese je zatím mimo rozsah.

Pravidlo pro novinky: každá patří k jedné ze tří věcí – opravit, vyplnit a podepsat, bezpečně předat. Nepřidávat převod do Wordu, psaní komentářů, podpis certifikátem, vestavěný chat s AI, cloud ani mobilní verzi. Úprava odstavce (018) až později. Je to odhad, údaje od uživatelů zatím nejsou.

2026-12-27 (rozhodnutí vlastníka): specifikace 028 schválena včetně kritérií (N) jako milník M22 a staví se hned; štítky v uložené kopii budou světlé v barvě druhu. Po ručním testu téhož dne (rozhodnutí vlastníka): štítky zůstanou černé jako ve verzi 1.3.0.

2026-12-27: 028 (M22) je hotová, ručně otestovaná a sloučená do `main`; vyjde v příští verzi.

2026-12-28 (rozhodnutí vlastníka): před vydáním 1.4.0 se staví ještě další funkce. Na řadě je vyplňování formulářů (026); vlastník ho téhož dne schválil jako milník M23, bez spouštění skriptů.

2026-12-28: 026 (M23) je hotová, ručně otestovaná a sloučená do `main`; vyjde spolu s 028 ve verzi 1.4.0.

2026-12-28 (rozhodnutí vlastníka): před vydáním 1.4.0 se aktualizuje Electron na 45.8.2 a vývojové nástroje (větev `udrzba-2026-12-28`). Oprava zápisu z 2026-12-21: novější Electron vyjmenované bezpečnostní opravy má, jen je uvádí Google u Chromu, ne Electron ([`docs/zavislosti.md`](../docs/zavislosti.md)). Ruční test vlastníka prošel 2026-12-29, sloučeno do `main`; vyjde ve verzi 1.4.0.

2026-12-29 (rozhodnutí vlastníka): připravuje se verze 1.4.0 s vyplňováním formulářů (026, M23), přehlednějším skrýváním údajů (028, M22) a aktualizovaným Electronem. Při přípravě se našla a opravila chyba 026, kdy vypočtený součet na stránce zakryl starý obrázek pole (větev `oprava-soucet-ve-formulari`); ruční test opravy vlastníka prošel 2026-12-29. Náhodné procházky před vydáním našly ještě ztracenou hodnotu při psaní do pole během dokončování jiné úpravy (větev `oprava-psani-behem-upravy`), i tahle oprava prošla ručním testem 2026-12-29.

2026-12-29: verze 1.4.0 je na GitHubu (větev `main` a značka `v1.4.0`) a vlastník ji odeslal do Microsoft Storu k certifikaci.

2026-12-29 (rozhodnutí vlastníka): tisk (025) se zatím nestaví a zůstává ve stavu `navrh`; co jde ověřit bez tiskárny, je v jeho poznámkách.

2026-12-29 (průzkum Claude Code na přání vlastníka; pořadí vlastník zatím nerozhodl): co lidé u PDF programů chtějí a Pentimentu chybí. Podklady: hlasy uživatelů u otevřených programů na GitHubu, recenze, odhady hledanosti a nabídka konkurence. Spolehlivý průzkum používání jednotlivých funkcí se nenašel, proto jde o odhad.

1. Zmenšení PDF (030) – komprese je podle rozhodnutí z 2026-11-05 mimo rozsah, musel by ho vlastník změnit.
2. Uložení stránek jako obrázků – zatím nemá specifikaci (019 řeší jen opačný směr).
3. Záložky (015) – schválené.
4. Zvýraznění a poznámky, převod do Wordu a tvorba formulářových polí – poptávané, ale mimo záměr projektu.

Tisk se v podkladech objevuje málo; lidé ho nejspíš berou jako samozřejmost.

2026-12-29 (rozhodnutí vlastníka): staví se úprava odstavce (018, milník M5), která se odkládala nejdéle. Pořadí funkcí z průzkumu z téhož dne se rozhodne po ní.

2026-12-30 (rozhodnutí vlastníka): úprava odstavce (018, milník M5) je ručně ověřená, hotová a v `main`. Spolu s ní jsou opravená zjištění Z-049 až Z-052 a Z-055. Zbývá Z-037 (buňky tabulky bez čar) a kritérium v 020, že se víceřádkový přidaný text upraví jako odstavec. Pořadí dalších funkcí teď určí vlastník.

2026-12-30 (rozhodnutí vlastníka): dodělá se otevřené kritérium z 020 – víceřádkový přidaný text se dvojklikem upraví celý. Staví se ve větvi `020-pridany-text-odstavec` hned po 018; vyjde spolu s ní.

2027-01-01 (rozhodnutí vlastníka): úprava víceřádkového přidaného textu (020) je ručně ověřená, hotová a v `main`; specifikace 020 má splněná všechna kritéria. Vyjde spolu s úpravou odstavce (018). Pořadí dalších funkcí a opravy Z-062 určí vlastník.

2027-01-01 (rozhodnutí vlastníka): před verzí 1.5.0 se opraví Z-062 (znaky, které se zapíšou prázdné), ve větvi `oprava-z062-chybejici-znaky`. Vyjde spolu s 018 a 020.

2027-01-01 (rozhodnutí vlastníka): oprava Z-062 je ručně ověřená a v `main`; vyjde spolu s 018 a 020. Písmo se šipkami, zaškrtnutím a matematickými znaky (Z-063) je nová závislost a čeká na rozhodnutí vlastníka.

2027-01-01 (rozhodnutí vlastníka): připravuje se verze 1.5.0 s úpravou odstavce (018, M5), úpravou víceřádkového přidaného textu (020) a opravou Z-062, ve větvi `priprava-1.5.0`. Patří do ní i Electron 45.8.3: je venku jen dva dny, ale má sedm bezpečnostních oprav Chromia, a ty nemají čekat. Ruční test vlastníka prošel 2027-01-01, sloučeno do `main`. Verzi 1.4.0 schválil Microsoft Store už 2026-12-29 (dřívější zápis, že ještě čeká na certifikaci, byl mylný).

2027-01-01: verze 1.5.0 je na GitHubu (větev `main` a značka `v1.5.0`), kontroly tam prošly, a vlastník ji odeslal do Microsoft Storu k certifikaci. Store ji téhož dne schválil; zbývá test aktualizace vlastníkem (krok 16 v `docs/testovani/016-zverejneni.md`).

2027-01-01 (rozhodnutí vlastníka): jako další se staví záložky (015, milník M16), ve větvi `015-zalozky`. Spolu s nimi se vyřeší Z-006.

2027-01-01 (rozhodnutí vlastníka): záložky (015, milník M16) jsou ručně ověřené, hotové a v `main`. Spolu s nimi je vyřešené Z-006 (`editor.ts` rozdělený na menší části). Zbývá krok 27 v `docs/testovani/015-zalozky.md`, až bude nainstalovaná další verze. Pořadí dalších funkcí určí vlastník.

2027-01-01 (rozhodnutí vlastníka „Oprav a připrav“): připravuje se verze 1.6.0 se záložkami (015, M16) a opravou Z-059 (hledání po změně dokumentu), ve větvi `priprava-1.6.0`. 2027-01-02 přibyly dvě opravy nahlášené vlastníkem při ručním testu: dvojklik v otevřeném poli označí slovo (006) a dvojklik v celém programu neoznačí mezeru za slovem (002). Ruční test vlastníka prošel 2027-01-02, sloučeno do `main`. Rozhodnutí vlastníka: celá sada testů se pustí až při finálním sestavení 1.6.0 a přesné podbarvení označeného textu (Z-064) se opraví hned po této verzi. Knihovny se nemění: kontrola nenašla bezpečnostní chybu v ničem, co je v programu; aktualizace vývojových nástrojů počkají na nejbližší údržbu. Nové funkce (024 a další) až potom.

2027-01-02 (rozhodnutí vlastníka): verze 1.6.0 je nahraná v Microsoft Storu a jde na GitHub (větev `main` a značka `v1.6.0`). Celá sada testů předtím prošla. Až ji Store schválí, zbývá test aktualizace (krok 16 v `docs/testovani/016-zverejneni.md`) a krok 27 v `docs/testovani/015-zalozky.md`. Další práce je Z-064.

2027-01-02 (rozhodnutí vlastníka): kontroly na GitHubu po nahrání 1.6.0 napoprvé neprošly. Chyba byla v pěti testech, které závisely na rychlosti počítače; program se nemění. Oprava je v `main`. Při hledání příčiny přibyla zjištění Z-065 a Z-066.
