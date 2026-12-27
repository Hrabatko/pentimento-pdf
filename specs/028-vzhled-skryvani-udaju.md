# 028 – Hezčí skrývání citlivých údajů

- **Stav:** napad
- **Priorita:** P2
- **Závisí na:** 027 (skrytí citlivých údajů), 010 (vzhled)

## Cíl

Část programu pro skrývání citlivých údajů má vypadat moderně a být přehlednější, hlavně štítky. Dnes jsou na stránce šedé rámečky, v kopii černé pruhy a v panelu textová pole se zaškrtávátky. Nápad vlastníka 2026-12-27.

## Popis

Jde jen o vzhled a ovládání panelu, vyznačení na stránce a podobu štítků. Co program najde a jak údaje z kopie odstraní, se nemění.

### Návrh panelu (Claude Code 2026-12-27, vlastník ho zatím neschválil)

- **Nahoře** je název a pod ním průběžný součet: „Skryje se 7 údajů · 12 míst“.
- **Přidání** je jeden řádek: pole „Přidat text“ a tlačítko „Obdélník“. Volba druhu (Jméno, Firma, Adresa, Jiný) a tlačítko „Přidat“ se ukážou, až když je v poli text.
- **Seznam** má na každý údaj jeden řádek: ikona a barva druhu, skutečný text, pod ním štítek a počet míst. Vpravo je přeškrtnuté oko (skryje se) a šipka. U podobných tvarů je oranžově „2 ke kontrole“.
- **Kliknutí na řádek** ho rozbalí a přejde na první místo v dokumentu. Uvnitř jsou podobné tvary, štítek, místa a „Odebrat ze seznamu“. Rozbalený je vždy jen jeden údaj; nově přidaný údaj s podobnými tvary se rozbalí sám, aby je uživatel nepřehlédl.
- **Dole** zůstávají „Uložit kopii…“ a „Zkopírovat text“.
- **Na stránce** mají údaje stejnou barvu jako v seznamu, podobné tvary navíc tečkované podtržení.

Kam se přesunou dnešní funkce:

| Dnes                                     | V návrhu                                                       |
| ---------------------------------------- | -------------------------------------------------------------- |
| Text ke skrytí, Co to je, Přidat         | pole „Přidat text“; druh a „Přidat“ se ukážou po napsání textu |
| Označit obdélník                         | tlačítko „Obdélník“ vedle pole                                 |
| Zaškrtávátko u údaje a u místa           | oko u řádku a u místa                                          |
| Štítek v textovém poli                   | v řádku jako text, přejmenování po rozbalení                   |
| Podobné – zkontrolujte                   | počet v řádku, jednotlivé tvary po rozbalení                   |
| Seznam míst                              | po rozbalení                                                   |
| Koš                                      | „Odebrat ze seznamu“ po rozbalení                              |
| Opakované kliknutí na text = další místo | klikání na místa v rozbaleném seznamu                          |
| Obdélníky, návrhy programu               | vlastní oddíly stejného seznamu                                |
| Hledání a jeho zrušení, sken bez textu   | pruh nad seznamem, jen když je potřeba                         |
| Nápovědné texty                          | při prázdném seznamu a po najetí myší                          |

## Akceptační kritéria

Doplní se po rozboru požadavku s vlastníkem.

## Mimo rozsah

- Nové druhy údajů a jiné hledání.
- Vzhled ostatních částí programu.

## Nastavení

Zatím neurčeno.

## Otevřené otázky

1. Má se změnit jen vzhled v programu, nebo i štítky v uložené kopii? Specifikace 027 určuje „štítek v černém poli“ a její kritérium by se muselo změnit.
2. Vyhovuje vlastníkovi návrh panelu výše, včetně barev a ikon podle druhu?

## Poznámky

2026-12-27: zapsáno jako nápad, vlastník ho chce probrat po dokončení úprav na GitHubu.

2026-12-27 (vlastník): postranní panel je funkčně v pořádku, ale nelíbí se vzhledem a měl by být jednodušší; o žádnou funkci se nesmí přijít.

2026-12-27 (zjištění Claude Code): v okně vysokém 768 bodů jsou v dnešním panelu vidět 2 údaje ze 7, protože formulář nahoře je pořád otevřený a každý údaj ukazuje všechno najednou. V nakresleném návrhu se vejde všech 7. Ikony jsou z už používané sady Tabler, nová knihovna není potřeba.
