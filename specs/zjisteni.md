# Nevyřešená zjištění

Chyby a slabiny, které se našly (revize kódu, ruční test, náhodné klikání, práce na jiné funkci), ale ještě nejsou opravené a nemají vlastní specifikaci. Seznam založen 2026-12-22 (rozhodnutí vlastníka).

## Pravidla

- Každé zjištění má číslo `Z-NNN` (čísla se znovu nepoužívají), datum a zdroj, dopad na uživatele, závažnost, návrh řešení a kam patří.
- **Závažnost:**
  - `vysoká` – poškodí nebo prozradí data, nebo se ztratí práce;
  - `střední` – funkce nefunguje u části dokumentů nebo v určité situaci;
  - `nízká` – vzácný případ, kdy program úpravu poctivě odmítne, nebo údržba kódu bez přímého dopadu na uživatele.
- **Pořadí oprav určuje vlastník** a zapisuje se do roadmapy v [`README.md`](README.md) jako ostatní rozhodnutí o pořadí.
- Zjištění, jehož oprava by změnila akceptační kritérium nebo chování popsané ve specifikaci, má stav **čeká na rozhodnutí vlastníka**; bez jeho souhlasu se neopravuje.
- Oprava jde ve vlastní větvi (drobné opravy společně, např. `oprava-revize`) a přidá test, který před opravou selhal. Po sloučení do `main` se zjištění odsud **odstraní**; opravu popisuje `CHANGELOG.md`, případně poznámka v dotčené specifikaci.
- Zjištění, které patří k rozpracované nebo připravené specifikaci, je i v jejích „Poznámkách“; tady zůstává kvůli přehledu, dokud není opravené.

## Chyby

### Z-037 – Sousední buňky tabulky bez čar se dál nabídnou jako jeden řádek

- **Dopad:** v tabulce, která nemá svislé čáry ani ořez buněk, se blízké buňky upravují společně (např. „1500 Kč ks“). Když je mezera mezi nimi menší než mezera mezi slovy, jsou v poli slepené.
- **Závažnost:** střední, jen u části tabulek; text nezmizí a jde to vrátit.
- **Návrh:** poznat sloupce podle více řádků pod sebou. Úprava odstavce (018) je od 2026-12-30 hotová a tohle nemění; opraví se samostatně.
- **Patří k:** [006](006-prepsani-textu.md), [018](018-uprava-odstavce.md).
- **Zjištěno:** 2026-12-23 při opravě bodu 5 nezávislé revize, ověřeno pokusem.

### Z-057 – Malá stránka se někdy ukáže o pár bodů nižší

- **Dopad:** jen vzhled. Malá stránka (např. z obrázku 400 × 300) se po změnách přiblížení a velikosti okna může v okně ukázat asi o 1 % nižší (296 místo 300 bodů). Uložený soubor je v pořádku. Občas kvůli tomu selže náhodná procházka při porovnání se čtečkou Windows.
- **Závažnost:** nízká.
- **Návrh:** velikost stránky zaokrouhluje pdf.js podle rozlišení, ve kterém ji kreslí; zjistit přesnou podmínku a po návratu na běžné přiblížení ji nechat spočítat znovu, nebo porovnání v testu srovnat na stejnou velikost.
- **Patří k:** [002](002-prohlizeni.md).
- **Zjištěno:** 2026-12-25, náhodná procházka `npm.cmd run walk -- opakovat 109573046` ve verzi z commitu `c820ef2` (od 021 má procházka krok navíc, stejné číslo tedy dá jiný postup); stejně se chová i verze před 023.

### Z-060 – Vložený podpis ani přidaný text nejde přetáhnout na jinou stránku

- **Dopad:** když si uživatel rozmyslí, na kterou stránku podpis patří, musí ho smazat a vložit znovu; podpis se při tažení zastaví na okraji své stránky. Přidaný text se také přesouvá jen v rámci stránky.
- **Závažnost:** nízká, jde to obejít.
- **Návrh:** při tažení nad jinou stránku se podpis (i přidaný text) po puštění přesune tam, kde ho uživatel pustil, ve stejné velikosti a jedním krokem Zpět. Mimo stránky ho pustit dál nepůjde.
- **Stav:** odloženo (rozhodnutí vlastníka 2026-12-28: zatím jen zapsat, do verze 1.4.0 nepatří). Oprava by změnila kritérium „Podpis nejde posunout mimo stránku“ ve specifikaci [012](012-podpis.md), takže se začne jen s jeho souhlasem.
- **Patří k:** [012](012-podpis.md), [020](020-pridani-textu.md).
- **Zjištěno:** 2026-12-28 vlastníkem při ručním testu 026.

### Z-061 – Stránky se po úpravě na okamžik ukážou rozmazaně, když je první stránka obří

- **Dopad:** v dokumentu, jehož první stránka je mnohem větší než okno (třeba fotka 2000 × 1500 bodů v okně 900 × 640), nakreslí pdf.js po každé úpravě všechny stránky nejdřív hrubě a ostře je překreslí až potom (naměřeno 10–400 ms). Výsledek je správný a uložený soubor taky.
- **Závažnost:** nízká.
- **Návrh:** pdf.js odhadne rozlišení všech stránek podle první; ověřit v novější verzi pdf.js, případně nahlásit autorům.
- **Patří k:** [002](002-prohlizeni.md).
- **Zjištěno:** 2026-12-29 náhodným klikáním č. 276548009, ověřeno měřením.

### Z-063 – Šipky, zaškrtnutí a matematické znaky program napsat neumí

- **Dopad:** znaky jako →, ✓, □, ●, ≤, ≥, ≠, ≈ nebo ∞ jdou v textu použít, jen když je má písmo dokumentu. Písma Noto Sans a Noto Serif, která jsou v programu, je nemají, takže program úpravu odmítne a řekne proč (od opravy Z-062). Totéž platí pro vyplňování formulářů (026).
- **Závažnost:** nízká.
- **Návrh:** přidat písmo se symboly (třeba Noto Sans Math a Noto Sans Symbols 2, licence OFL-1.1) a brát z něj znaky, které ostatní písma nemají. Je to nová závislost a program o něco naroste; rozhodne vlastník.
- **Patří k:** [006](006-prepsani-textu.md), [018](018-uprava-odstavce.md), [020](020-pridani-textu.md), [026](026-vyplnovani-formularu.md).
- **Zjištěno:** 2027-01-01 při opravě Z-062, ověřeno v souborech písem.

### Z-064 – Podbarvení označeného nebo nalezeného textu nesedí přesně na písmenech

- **Dopad:** v některých dokumentech je modré podbarvení o pár bodů posunuté nebo širší než slovo, takže to vypadá, že je označená i mezera za ním. Označí a zkopíruje se správný text. Ze stejného důvodu je posunuté i zvýraznění při hledání a kliknutí těsně na kraj slova může vybrat sousední.
- **Závažnost:** nízká, jen vzhled; roste s délkou řádku.
- **Příčina:** text k označování kreslí pdf.js neviditelně přes stránku písmem Arial (nebo podobným) a celý řádek roztáhne na správnou délku. Začátek a konec řádku proto sedí, slova uprostřed jen přibližně. V dokumentech s písmem Arial to sedí přesně (`upravy-textu.pdf`), s jiným písmem ne (`odstavce.pdf`, slovo „zavazuje“ v prvním řádku odstavce: o šířku mezery).
- **Návrh:** buď text k označování psát písmem dokumentu, když je nainstalované ve Windows (menší zásah, pomůže jen u části dokumentů), nebo podbarvení kreslit podle skutečných míst písmen, která už program zná ze skrývání údajů (větší zásah, přesné všude). Obojí je potřeba nejdřív vyzkoušet.
- **Stav:** opraví se hned po verzi 1.6.0 (rozhodnutí vlastníka 2027-01-02).
- **Patří k:** [002](002-prohlizeni.md).
- **Zjištěno:** 2027-01-02 vlastníkem při ručním testu verze 1.6.0, ověřeno snímky.

### Z-065 – Kliknutí do pole formuláře se ztratí, když se stránka po úpravě zrovna překresluje

- **Dopad:** když uživatel hned po úpravě (třeba po smazání podpisu) klikne do pole formuláře, pole kurzor nedostane, nebo o něj hned přijde, a musí kliknout znovu. Běžně to trvá zlomek vteřiny, na pomalém počítači nebo u velkého dokumentu déle. Co už bylo v poli napsané, se neztratí.
- **Závažnost:** nízká.
- **Návrh:** zapamatovat si pole, do kterého uživatel během překreslení klikl, a po něm mu vrátit kurzor; pro přidání textu a podpis to tak už funguje (012, 020). Po opravě vrátit test „podpis přes pole: kliknutí i tažení patří podpisu“ na jediné kliknutí.
- **Patří k:** [026](026-vyplnovani-formularu.md).
- **Zjištěno:** 2027-01-02, neúspěšná kontrola na GitHubu po nahrání 1.6.0; ověřeno na uměle zpomaleném programu.

### Z-066 – Po rychlých úpravách stránek se může objevit hlášení o neplatném čísle stránky

- **Dopad:** jen hlášení v konzoli, uživatel ho nevidí: „currentPageNumber: "3" is not a valid page“. Objevilo se jednou, když se náhled přetáhl hned po smazání stránky a Zpět. Skok na stránku se v tu chvíli nejspíš neprovede; jiný dopad se neukázal.
- **Závažnost:** nízká.
- **Návrh:** na stránku skočit, až když má dokument v okně po úpravě správný počet stránek.
- **Patří k:** [003](003-stranky.md).
- **Zjištěno:** 2027-01-02 na uměle zpomaleném programu při hledání příčiny neúspěšné kontroly na GitHubu.

## Údržba kódu

Žádné.
