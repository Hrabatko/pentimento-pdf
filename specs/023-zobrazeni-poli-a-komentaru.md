# 023 – Zobrazení vyplněných polí a komentářů

- **Stav:** navrh
- **Priorita:** P1
- **Závisí na:** 002 (prohlížení), 006 (úprava textu), 020 (přidání textu)

## Cíl

Ukázat na stránce všechno, co na ní v Adobe Readeru opravdu je. Dnes program vyplněná pole formulářů, zaškrtnutá políčka a komentáře na velké stránce nekreslí, jen v náhledu (zjištění [Z-056](zjisteni.md)). Vyplněný formulář proto vypadá prázdný a uživatel může přidat text přes údaj, o kterém neví.

## Popis

Vyplňovací pole a komentáře se na stránce zobrazí stejně jako v Readeru, ale **jen ke čtení**. Vyplňování polí přijde hned potom jako samostatná funkce ([026](026-vyplnovani-formularu.md)), psaní komentářů zůstává na Readeru. Poznámka schovaná pod ikonou lístečku ukáže svůj text po najetí myší.

## Akceptační kritéria

Kritéria označená **(A)** nejsou z odpovědí vlastníka, ale z chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Co je vidět

- [ ] Vyplněná textová pole, zaškrtnutá políčka, přepínače, vybrané položky seznamů a tlačítka jsou na stránce vidět se svou hodnotou.
- [ ] Komentáře jsou na stránce vidět: zvýraznění, podtržení, přeškrtnutí, text napsaný na stránku, kresby, tvary a razítka.
- [ ] Je vidět i vzhled elektronického podpisu certifikátem. Program jeho platnost neověřuje a nic o ní netvrdí. **(A)**
- [ ] Pole a komentáře, které má dokument nastavené jako skryté, zůstanou skryté na stránce i v náhledu. **(A)**
- [ ] Pole, u kterého soubor obsahuje jen hodnotu bez hotového vzhledu, svou hodnotu ukáže také. **(A)**
- [ ] Velká stránka a náhled ukazují totéž, i po otočení stránky; při každém přiblížení je zobrazení ostré jako text stránky.

### Poznámky pod ikonou

- [ ] Po najetí myší na ikonu poznámky se ukáže její text a jméno autora, jen ke čtení; po odjetí zmizí.

### Nic se nemění

- [ ] Kliknutím do pole ani na komentář se nic nevyplní, nesmaže ani nepřesune. Skripty ve formuláři se nespouští.
- [ ] Samotné otevření a prohlížení dokumentu není neuložená změna (017).
- [ ] Po uložení zůstanou v souboru všechna pole i komentáře a v Readeru jde pole dál vyplnit.

### Úpravy textu

- [ ] V režimu „Upravit text“ dvojklik na vyplňovací pole nebo na text komentáře ukáže hlášku, že jde o pole formuláře (nebo komentář) a upravit ho jde v Adobe Readeru.
- [ ] Když uživatel přidá text (020) nebo podpis (012) na místo, kde je vyplňovací pole, program upozorní, že ho pole může zakrýt. Text vloží, takže jde hned přesunout nebo vrátit Zpět.
- [ ] Označování textu myší, hledání a úprava textu fungují vedle polí a komentářů stejně jako dosud.

### Návaznost

- [ ] Dokument s 200 stránkami se otevře a první stránka je vidět do 2 sekund (jako 002).
- [ ] Funguje i u dokumentu chráněného heslem (005), česky i anglicky (011), ve světlém i tmavém režimu (010).

## Mimo rozsah

- Vyplňování formulářových polí – samostatný požadavek [026](026-vyplnovani-formularu.md).
- Psaní, úprava a mazání komentářů (umí je bezplatný Reader).
- Ověření platnosti elektronického podpisu.
- Seznam všech komentářů v postranním panelu.
- Hledání (Ctrl+F) v textu polí a komentářů.
- Odkazy na stránce – řeší je [024](024-osnova-a-odkazy.md).

## Nastavení

Žádné.

## Otevřené otázky

Žádné.

## Poznámky

2026-12-24 (vlastník): po porovnání s jinými programy se má nejdřív dohnat základ, který lepší aplikace mají; tohle je první z návrhů.

2026-12-25 (odpovědi vlastníka při rozboru požadavku): pole teď jen zobrazit a vyplňování sepsat hned potom (026); komentáře jen zobrazit; text poznámky ukázat po najetí myší; u textu nebo podpisu přes vyplňovací pole upozornit a vložit.

2026-12-24 (zjištění Claude Code, ověřeno pokusem na umělém dokumentu a zkušebním sestavení mimo projekt):

- Příčina: `annotationMode: AnnotationMode.DISABLE` v `src/ui/pdf-view.ts`; náhledy (`src/ui/thumbnails.ts`) mají výchozí nastavení, proto pole i komentáře ukazují.
- S `AnnotationMode.ENABLE` se pole, zaškrtnutí i komentář nakreslily správně a skrytý komentář zůstal skrytý. Bez nové knihovny.
- Zůstává dořešit: ikona poznámky potřebuje obrázky z `pdfjs-dist/web/images` (jinak je vidět rozbitý obrázek) a bublina s textem se v pokusu ukázala dvakrát.
- pdf.js v tomto režimu zapne i odkazy. Dokud není hotová specifikace 024, musí zůstat nečinné.
- Přidaný text se zapisuje do obsahu stránky, a ten leží vždy pod poli a komentáři. Proto kritérium s upozorněním: pole s vlastním pozadím by text zakrylo i v Readeru (dnes to program neukáže).
- Odhad: 1 dávka.
