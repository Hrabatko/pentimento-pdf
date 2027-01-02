# Pentimento PDF

**English:** [README.md](README.md)

_Pentimento_ je v malířství místo, kde malíř obraz přemaloval — jako tenhle program přepisuje text v PDF.

Bezplatný program pro Windows na úpravy PDF, které bezplatný Adobe Reader neumí: skrýt citlivé údaje, než dokument pošlete dál nebo dáte AI, přepsat a doplnit text, udělat PDF z obrázků, pracovat se stránkami, sloučit a rozdělit soubory, zamknout soubor heslem. Běží offline — **vaše soubory nikdy neopustí počítač.**

**[Nainstalovat z Microsoft Storu](https://apps.microsoft.com/detail/9NP5BND7MLFS)** — zdarma a bez reklam.

| Označíte, co se má skrýt                                                                               | V kopii jsou místo údajů štítky                                                                                  |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ![Smlouva s vyznačenými údaji a panel „Skrýt citlivé údaje“ se seznamem](docs/images/cs-hide-data.png) | ![Kopie smlouvy, ve které jsou místo jmen, čísel a kontaktů štítky jako JMÉNO 1](docs/images/cs-hidden-copy.png) |
| **Přepíšete text přímo v PDF**                                                                         | **Z fotek uděláte PDF**                                                                                          |
| ![Nabídka, ve které se přepisuje celý odstavec](docs/images/cs-edit-text.png)                          | ![PDF vytvořené ze tří vyfocených účtenek](docs/images/cs-images.png)                                            |

Dokumenty na obrázcích jsou smyšlené.

## Co umí

- **Skrýt citlivé údaje:** uložit kopii, ve které jsou místo jmen, čísel účtů, telefonů a dalších údajů štítky (např. [JMÉNO 1]), nebo zkopírovat text se štítky, třeba pro AI model. Rodná čísla, IČO, účty, telefony a e-maily navrhne program; jména, firmy a adresy označíte vy a program k nim najde další výskyty. Podpis, logo nebo část skenu začerníte obdélníkem.
- **Přepsat existující text** v PDF po řádcích i po celých odstavcích — starý text se opravdu odstraní a nový se zapíše stejným písmem, velikostí a barvou. Text odstavce se sám přelije do řádků. Funguje i uvnitř vnořených objektů (např. PDF z PowerPointu).
- **Doplnit nový text**, třeba jméno a adresu do formuláře bez vyplňovacích polí — s volbou písma, velikosti a barvy; text jde přesunout tažením nebo smazat.
- **Vyplnit formulář:** kliknout do pole a psát, zaškrtnout políčko nebo vybrat ze seznamu. Běžné výpočty (součet, součin, průměr) spočítá program sám a uložený formulář jde dál měnit i v Adobe Readeru. Hotový formulář jde uložit i jako uzamčenou kopii, ve které jsou údaje běžný text.
- **Obrázky do PDF:** z fotek a skenů (JPG, PNG) udělat nové PDF, nebo je vložit do otevřeného dokumentu.
- **Stránky:** otočit, smazat, přeřadit přetažením, vložit stránky z jiného PDF, vyjmout stránky do nového souboru.
- **Sloučit a rozdělit** soubory (po každé stránce, po N stránkách nebo podle rozsahů).
- **Heslo:** zamknout dokument heslem (AES-256), heslo změnit nebo odstranit.
- **Záložky:** mít v jednom okně otevřených až 10 dokumentů a přepínat mezi nimi; každý si pamatuje místo, přiblížení i historii Zpět a Znovu.
- **Vlastnosti dokumentu:** změnit název, autora a klíčová slova; jedním tlačítkem odstranit popisné údaje, přílohy a skripty.
- **Obrázek podpisu:** z fotky podpisu připravit podpis bez pozadí papíru a vložit ho na stránku.
- **Skeny:** rozpoznat text (čeština a angličtina, bez internetu), aby šlo ve skenech hledat a kopírovat.
- Zpět a Znovu ukážou, kde se co změnilo; světlý a tmavý režim podle Windows; rozhraní česky i anglicky.

## Co neumí

- Text ve skenu nejde přepsat (sken je obrázek; rozpoznaný text slouží jen k hledání a kopírování).
- Šikmý text a text otočený jinak než stránka. Když se odstavec prodlouží, obsah pod ním se neposune; program na překryv upozorní.
- Psaní komentářů a elektronické podpisy certifikátem — na ty je bezplatný Adobe Reader. Komentáře, které v dokumentu už jsou, program ukáže.
- Skripty ve formulářích: program je záměrně nikdy nespouští, kvůli bezpečnosti. Když formulář nějaký potřebuje k výpočtu nebo kontrole, program to řekne a výsledek doplníte nebo zkontrolujete sami.
- Formuláře, které umí ukázat jen Adobe Reader (dynamické XFA, většinou velké úřední formuláře) — program to řekne hned po otevření.

## Instalace

Pentimento PDF nainstalujete z **Microsoft Storu**: <https://apps.microsoft.com/detail/9NP5BND7MLFS> (nebo v aplikaci Microsoft Store vyhledejte „Pentimento PDF“). Je zdarma. Verzi ze Storu podepisuje Microsoft, nainstaluje se bez varování a aktualizuje se sama.

Po instalaci jde PDF otevřít z Průzkumníku přes **pravé tlačítko → Otevřít v programu → Pentimento PDF**. Výchozí program pro PDF se nemění.

## Soukromí a bezpečnost

Program nic nikam neposílá a nesbírá žádná data: žádné účty, žádná telemetrie, žádné síťové spojení. Dokumenty, nastavení i uložené podpisy zůstávají ve vašem počítači. Podrobnosti: [PRIVACY.md](PRIVACY.md).

Skripty uvnitř dokumentů program nikdy nespouští. Je to záměr: skript je častá cesta, jak může PDF udělat něco, o čem nevíte. Antivirus to nenahrazuje.

## Nahlášení chyby

Našli jste chybu? Nahlaste ji prosím v sekci **Issues** tohoto úložiště — viz [CONTRIBUTING.md](CONTRIBUTING.md). **Nikdy nepřikládejte důvěrné dokumenty**; popište problém nebo vytvořte testovací PDF bez osobních údajů.

## Licence

Pentimento PDF je svobodný software pod licencí **GNU General Public License verze 3 nebo novější** ([LICENSE](LICENSE)), © Hrabatko. Poskytuje se bez jakékoli záruky. Kdo šíří upravenou verzi, musí zveřejnit její zdrojový kód pod stejnou licencí.

Program obsahuje knihovny, písma a data pod jejich vlastními licencemi (MIT, Apache-2.0, SIL Open Font License 1.1); jejich texty jsou v programu v nabídce **⋯ → O programu → Licence knihoven a dat**.

## Vývoj

- [Vývoj: spuštění, sestavení, instalátor, testy](docs/vyvoj.md) (anglický přehled: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md))
- [Pravidla pro Claude Code](CLAUDE.md) — projekt vzniká ve spolupráci s AI (Claude Code)
- [Specifikace a roadmapa](specs/README.md)
- [Závislosti](docs/zavislosti.md)
- [Ruční testování](docs/testovani/README.md)
- Změny: [CHANGELOG.md](CHANGELOG.md) · [CHANGELOG.en.md](CHANGELOG.en.md) (anglicky)
