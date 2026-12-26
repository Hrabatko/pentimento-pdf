# 021 – Vlastnosti dokumentu a skryté údaje

- **Stav:** hotovo
- **Priorita:** P2
- **Závisí na:** 003 (ukládání), 004 (rozdělení, vyjmutí stránek), 017 (neuložené změny)

## Cíl

Ukázat, co o sobě PDF prozrazuje mimo samotný text: autora, program, ve kterém vzniklo, data, přílohy a skripty. Půjde to upravit nebo jedním tlačítkem odstranit, třeba před odesláním dokumentu někomu cizímu. Bezplatný Adobe Reader vlastnosti jen ukáže a nic neodstraní. Sedí to na zásadu soukromí projektu. Nápad z 2026-11-18.

## Popis

**„⋯ → Vlastnosti dokumentu…“** (Ctrl+D jako v Readeru) otevře dialog s popisnými údaji dokumentu:

- **dají se změnit:** název, autor, předmět, klíčová slova;
- **jen se ukazují:** program, ve kterém dokument vznikl, program, který ho převedl do PDF, datum vytvoření a datum poslední změny, počet stránek, velikost souboru, verze PDF a jestli je chráněný heslem.

V dialogu je tlačítko **„Odstranit skryté údaje…“**. Ukáže, co v dokumentu našlo: popisné údaje, přílohy s názvy souborů a skripty. Po potvrzení to všechno odstraní.

Program sám o sobě do dokumentu nic nezapisuje, ani svůj název, ani datum změny.

## Akceptační kritéria

Kritéria označená **(A)** nejsou přímo z odpovědí vlastníka, ale z chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Dialog Vlastnosti

- [x] „⋯ → Vlastnosti dokumentu…“ a Ctrl+D otevřou dialog (jen s otevřeným dokumentem); Esc ho zavře. **(A)**
- [x] Dialog ukazuje: název souboru, název dokumentu, autora, předmět, klíčová slova, aplikaci (v PDF „Creator“), převod do PDF („Producer“), datum vytvoření a změny (v místním formátu podle jazyka), počet stránek, velikost souboru, verzi PDF a zda je soubor chráněný heslem. Chybějící údaj = „—“. **(A)**
- [x] Údaje se čtou z obou míst, kam je PDF ukládá (slovník Info i metadata XMP); když se liší, má přednost XMP jako v Acrobatu. **(A)**
- [x] Název, autor, předmět a klíčová slova jdou v dialogu přepsat; OK změnu uloží do dokumentu (do obou míst), Zrušit nic nezmění. Prázdné pole údaj odstraní. **(A)**
- [x] Změna je neuložená změna (hvězdička, zvýrazněné Uložit, 017) a jde vrátit jedním Zpět; 009 ohlásí, že se vrátily vlastnosti dokumentu.

### Odstranit skryté údaje

- [x] Tlačítko „Odstranit skryté údaje…“ ukáže seznam toho, co v dokumentu je: popisné údaje (autor, programy, data, klíčová slova, název, předmět), přílohy (názvy souborů, včetně příloh v komentářích) a skripty (JavaScript). Když nic z toho dokument nemá, řekne to a nic nenabízí. **(A)**
- [x] Po potvrzení se odstraní všechny popisné údaje ze slovníku Info i metadata XMP celého dokumentu, všechny přílohy a všechny skripty (u dokumentu, při otevření, u akcí stránek a odkazů). Text, obrázky, stránky, odkazy na stránky a heslo zůstanou. **(A)**
- [x] Je to jedna neuložená změna, jde vrátit jedním Zpět; po uložení a znovuotevření (i v Adobe Readeru) údaje, přílohy ani skripty v souboru nejsou ani skryté.
- [x] Hláška po odstranění řekne, co se odstranilo (např. „Odstraněno: popisné údaje, 2 přílohy, skripty.“).

### Co program zapisuje o sobě

- [x] Uložení dokumentu (Uložit, Uložit jako) nepřidá ani nezmění žádný popisný údaj: žádný název programu, žádné datum změny. Program mění jen to, co uživatel změnil.
- [x] Nové dokumenty, které program vytváří (rozdělení, vyjmutí stránek, 004; po 019 i PDF z obrázků), neobsahují nic o programu (dnes knihovna `pdf-lib` zapisuje do „Producer“ a „Creator“ svůj název a data vytvoření — opravit). Dokumenty z rozdělení a vyjmutí převezmou popisné údaje zdrojového dokumentu. **(A)**
- [x] Sloučení (004) zachová popisné údaje prvního (cílového) dokumentu. **(A)**

### Návaznost

- [x] Funguje i u dokumentu chráněného heslem (005); heslo zůstane.
- [x] Funguje česky i anglicky (011), ve světlém i tmavém režimu (010), v programu i ve webové verzi pro vývoj.

## Mimo rozsah

- Upozornění při uložení, že dokument obsahuje jméno autora (rozhodnutí vlastníka 2026-11-18).
- Odstranění komentářů, formulářových polí, záložek (osnovy), skrytého textu a vrstev — doména Readeru a začernění (mimo rozsah projektu).
- Úprava metadat XMP po položkách (vlastní pole, autorská práva).
- Hromadné odstranění údajů z víc souborů najednou.

## Nastavení

Žádné.

## Otevřené otázky

Žádné.

## Poznámky

2026-11-18 (odpovědi vlastníka): ukázat všechny popisné údaje, název/autor/předmět/klíčová slova jde změnit; „Odstranit skryté údaje“ smaže popisné údaje, přílohy a skripty; program o sobě nic nezapisuje; „⋯ → Vlastnosti dokumentu…“ a Ctrl+D; bez upozornění při ukládání; staví se jako milník M19 po přidání textu (M18).

2026-11-18 (rozhodnutí vlastníka): specifikace včetně kritérií označených (A) **schválena**, stav `pripraveno`, milník M19; staví se po přidání textu (M18).

2026-11-18 (zjištění Claude Code): úpravy dokumentu už dnes metadata nemění (`updateMetadata: false` v `src/core/pdf-editing.ts`, `text-edit.ts`, `password.ts`, `signature-pdf.ts`, `ocr/text-layer.ts`). Výjimkou je vytvoření nového dokumentu při vyjmutí a rozdělení (`PDFDocument.create()` v `src/core/pdf-editing.ts`), kde knihovna zapíše svůj název do „Producer“ a „Creator“ a data vytvoření a změny. Řeší kritérium „Nové dokumenty… neobsahují nic o programu“.

2026-11-18 (technické poznámky Claude Code):

- Jádro: čtení a zápis slovníku Info (`@cantoo/pdf-lib` `getTitle`/`setTitle`…) a proudu XMP (`/Metadata` v katalogu, XML — číst jen známé položky `dc:title`, `dc:creator`, `pdf:Producer`, `xmp:CreatorTool`… a při úpravě je přepsat, při odstranění smazat celý proud). Přílohy: strom `/EmbeddedFiles` v `/Names` a anotace `/FileAttachment`; skripty: `/Names/JavaScript`, `/OpenAction` a `/AA` s akcí JavaScript v katalogu, stránkách a anotacích. Vše testovatelné v Node.js na vygenerovaných PDF.
- Odhad: 2 dávky — (1) dialog Vlastnosti s úpravou a oprava zápisu údajů u nových dokumentů, (2) odstranění skrytých údajů.

2026-12-21 (zjištění při opravách z revize, zatím neopraveno): po **otevření souboru s heslem** v programu se ztratí popisné údaje (název, autor…): pdf-lib po načtení s heslem ztratí odkaz na slovník /Info, takže je nemá ani znovu uložený soubor. Samotné šifrování je zachová. Patří k této specifikaci (dávka 1: oprava zápisu údajů).

2026-12-22 (Z-001 vyřešeno předem, rozhodnutí vlastníka opravit s druhou revizí kódu): popisné údaje souboru s heslem po otevření zůstanou. `prepareForEditing` vrátí odkaz na slovník /Info z nedešifrovaného čtení (knihovna ho při dešifrování ztrácí u souborů s tabulkou objektů zapsanou jako proud). Z dávky 1 tím tato část odpadá.

2026-12-23 (bod 22 nezávislé revize vyřešen předem): vyjmuté a rozdělené soubory už neobsahují název knihovny ani datum vytvoření. Z dávky 1 tím odpadá „oprava zápisu údajů u nových dokumentů“.

2026-12-24 (rozhodnutí vlastníka): s touto specifikací se vyřeší i Z-054 (název vrstvy smazané stránky zůstane v souboru) a Z-053 (text z vypnuté vrstvy jde najít a zkopírovat; chování potvrdí vlastník), viz [`zjisteni.md`](zjisteni.md).

2026-12-25: začernění už není mimo rozsah projektu, řeší ho návrh [027](027-skryti-citlivych-udaju.md). Ten potřebuje odstranění skrytých údajů z této specifikace (dávka 2).

2026-12-25 (rozhodnutí vlastníka): text z vypnuté vrstvy (Z-053) se dál najde přes Ctrl+F a jde zkopírovat; hledání zůstane, jak je. Ověřeno pokusem, že se opravdu najde. V kopii bez citlivých údajů (027) takový text nebude.

2026-12-25 (stavba, větev `021-vlastnosti-dokumentu`): hotové jsou obě dávky i Z-054. Splnění kritérií ověřují automatické testy; nezaškrtnuté zůstává jen to, které potřebuje Adobe Reader (ruční test).

2026-12-25 (volby Claude Code podle pravidla 4 v `CLAUDE.md`):

- **Zápis:** mění se jen údaje, které uživatel přepsal; datum změny se nemění. Dokument bez metadat XMP je dostane jen s přepsanými údaji. Poškozené XMP, které nejde přečíst, se při úpravě nahradí novým, aby v něm nezůstal starý údaj.
- **Vyjmutí a rozdělení:** převezmou se jen údaje, které dialog ukazuje, a zapíšou se do slovníku Info. Celé XMP ne: může v něm být obrázek první stránky, historie souboru nebo označení PDF/A, které pro nový soubor neplatí.
- **Odstranění jde do hloubky:** smaže i popisné údaje jednotlivých obrázků (XMP) a soukromé poznámky programu, ve kterém dokument vznikl; v seznamu jsou jako „další údaje“. U formulářů se starším popisem (XFA) vyřízne jen skripty a popisné údaje, formulář zůstane. Komentář, který je jen přílohou, zmizí celý i s odpověďmi.
- **Odkaz, který nejdřív spustí skript a potom někam vede,** dál vede na stejné místo, jen bez skriptu.
- **PDF/A:** odstraněním údajů dokument přestane být PDF/A (označení je v XMP); program to v seznamu řekne předem. Pouhá změna názvu nebo autora označení nechá.
- **Velikost souboru** je velikost otevřeného, nebo naposledy uloženého souboru; nový dokument z obrázků má „—“.
- **Dokument jen ke čtení** (knihovna ho neumí upravit) má položku v nabídce neaktivní, stejně jako Heslo a Rozdělit.

2026-12-25 (zjištění): údaje z fotoaparátu uvnitř fotek JPG (EXIF, i místo pořízení) se neodstraní, kritéria je nejmenují. Zapsáno jako Z-058 v [`zjisteni.md`](zjisteni.md), čeká na rozhodnutí vlastníka.

2026-12-26 (oprava Z-058, ve [027](027-skryti-citlivych-udaju.md), dávka 3): „Odstranit skryté údaje“ vyřízne i údaje uvnitř fotek JPG – EXIF (datum, místo, fotoaparát), popis XMP, poznámky Photoshopu, komentář, náhled a další obrázky, které telefony ukládají za fotku. V seznamu jsou jako „další údaje“. Obrazová data, barevný profil a rozměry zůstanou bajt po bajtu; natočení neovlivní, protože PDF ho má zapsané jinde. Fotky uvnitř PDF v jiném formátu než JPG (např. JPEG 2000) se nečistí.

2026-12-25 (ruční test vlastníka): prošel včetně kontroly v Adobe Readeru podle checklistu; specifikace je hotová.
