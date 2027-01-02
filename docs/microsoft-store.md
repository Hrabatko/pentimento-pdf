# Microsoft Store: návod a texty

Jak dostat Pentimento PDF do Microsoft Storu (specifikace [016](../specs/016-zverejneni.md), dávka 4). Kroky označené **(vlastník)** dělá vlastník sám — vyžadují jeho účet a totožnost; ostatní připraví Claude Code.

## Postup

1. **(vlastník) Účet vývojáře** — na <https://developer.microsoft.com/en-us/store/register> (registrace jednotlivce; přesné názvy tlačítek se mohou lišit): přihlásit se osobním účtem Microsoft, zvolit **Individual developer**, zemi a **zobrazované jméno vydavatele „Hrabatko“** (Publisher display name — uvidí ho lidé ve Storu). Totožnost se ověřuje dokladem a selfie; platební karta ani poplatek nejsou potřeba. Ověření může trvat pár dní.
2. **(vlastník) Rezervace názvu** — v Partner Center v části **Apps and games** založit nový produkt typu **MSIX** (aplikace pro Windows) s názvem **Pentimento PDF**. Kdyby byl obsazený, napiš, vymyslíme jiný.
3. **(vlastník) Identita balíčku** — v aplikaci **Product management → Product identity** zkopíruj Claude Code tři hodnoty (nejsou tajné, budou v balíčku):
   - `Package/Identity/Name` (např. `12345Hrabatko.PentimentoPDF`)
   - `Package/Identity/Publisher` (`CN=…` s dlouhým kódem)
   - `Package/Properties/PublisherDisplayName` (má být `Hrabatko`)
4. **Claude Code** zapíše hodnoty do `electron-builder.store.yml`, změní verzi na **1.0.0**, doplní CHANGELOG, spustí celé ověření, sestaví balíček (`npm.cmd run store:release` v `main` → `release\store\Pentimento PDF X.Y.Z.appx`; od 1.0.1, viz `docs/vyvoj.md`) a se souhlasem vlastníka nahraje `main` na GitHub.
5. **(vlastník) Odeslání ke schválení** — v Partner Center **Start your submission**:
   - **Pricing and availability:** zdarma (Free), všechny trhy. Kdo chce nejdřív vyzkoušet sám: viditelnost **Private audience** nebo **Hidden** (program jde nainstalovat jen přes odkaz) a po vyzkoušení přepnout na **Public**.
   - **Properties:** kategorie **Productivity**; podpora: odkaz na hlášení chyb (viz níže); zásady soukromí: odkaz na `PRIVACY.md` (viz níže). Na otázku, zda program sbírá osobní údaje: **ne**.
   - **Age ratings:** dotazník — program nemá násilí, chat, nákupy ani sdílení polohy a nic neposílá na internet → nejnižší věková kategorie.
   - **Packages:** nahrát `release\store\Pentimento PDF 1.0.0.appx`.
   - **Store listings:** čeština a angličtina — texty níže, snímky obrazovky (viz níže).
   - **Submission options → Restricted capabilities:** vysvětlení k `runFullTrust` (text níže).
6. **Schválení** trvá obvykle 1–3 pracovní dny. Když Store balíček odmítne, pošli Claude Code přesný text důvodu; záložní cesta je SignPath (viz specifikace 016).
7. Po schválení **Claude Code** doplní do README odkaz do Storu a vlastník projde ruční test programu ze Storu (`docs/testovani/016-zverejneni.md`).

**Další verze** (oprava i nová funkce) se do Storu dostávají postupem v [`docs/vyvoj.md`, oddíl „Vydání verze“](vyvoj.md#vydání-verze).

## Odkazy pro formulář

- Aplikace ve Storu (Store ID `9NP5BND7MLFS`): <https://apps.microsoft.com/detail/9NP5BND7MLFS>
- Web / zdrojový kód: <https://github.com/Hrabatko/pentimento-pdf>
- Podpora (hlášení chyb): <https://github.com/Hrabatko/pentimento-pdf/issues>
- Zásady ochrany osobních údajů: <https://github.com/Hrabatko/pentimento-pdf/blob/main/PRIVACY.md>

## Snímky obrazovky

Snímky vytvoří `npm.cmd run store:screenshots` (`scripts/store-screenshots.ts`): sestaví program, vytvoří smyšlený ukázkový dokument (nabídka firmy Contoso pro „Klienta A“, česky i anglicky — žádné osobní údaje) a vyfotí skutečný program v rozlišení 1366 × 768 do `release\store\screenshots\`:

| Soubor                                          | Co ukazuje                                                      |
| ----------------------------------------------- | --------------------------------------------------------------- |
| `cs-1-hide-data.png` / `en-1-hide-data.png`     | „Skrýt citlivé údaje“ — smyšlená smlouva s vyznačenými údaji    |
| `cs-2-hidden-copy.png` / `en-2-hidden-copy.png` | hotová kopie téže smlouvy se štítky místo údajů                 |
| `cs-3-fill-form.png` / `en-3-fill-form.png`     | vyplněná smyšlená objednávka se součtem, který spočítal program |
| `cs-4-edit-text.png` / `en-4-edit-text.png`     | „Upravit text“ — přepis celého odstavce                         |
| `cs-5-add-text.png` / `en-5-add-text.png`       | „Přidat text“ — jméno vepsané do řádku formuláře                |
| `cs-6-images.png` / `en-6-images.png`           | PDF z obrázků — tři vyfocené účtenky (smyšlené)                 |
| `cs-7-viewing.png` / `en-7-viewing.png`         | otevřené dokumenty v záložkách a náhledy stránek                |
| `cs-8-split.png` / `en-8-split.png`             | dialog „Rozdělit dokument“                                      |
| `cs-9-dark.png` / `en-9-dark.png`               | tmavý režim                                                     |

Do české verze výpisu nahrát `cs-*`, do anglické `en-*` (v tomto pořadí). U příští verze stačí příkaz spustit znovu. Pořadí a texty se skrytím údajů na prvním místě jsou od 2026-12-27 (dřív byl první přepis textu); vyplněný formulář je třetí od verze 1.4.0 a přepis textu ukazuje celý odstavec od verze 1.5.0; od verze 1.6.0 je na všech snímcích lišta záložek, proto se vyměňují všechny (Store dovolí nejvýš 10 snímků na jazyk).

Čtyři z těchto snímků (česky i anglicky) jsou i v README, ve složce `docs/images/` pod jmény bez čísla. Když se vzhled programu znatelně změní, zkopírovat je tam znovu. Jiné obrázky kontrola před zveřejněním (`scripts/public-check.ts`) nepustí.

## Texty do Storu — čeština

**Název:** Pentimento PDF

**Krátký popis** (do 200 znaků):
Skryjte citlivé údaje, než PDF pošlete dál nebo dáte AI. Přepište text, vyplňte formulář, vložte podpis. Zdarma, bez účtu a bez internetu: soubory neopustí váš počítač.

**Popis:**

> Chcete dát smlouvu umělé inteligenci nebo ji poslat dál, ale bez jmen, rodných čísel a účtů? Nebo jen opravit chybu v hotovém PDF? Pentimento PDF je bezplatný program na úpravy PDF, které bezplatný Adobe Reader neumí. Pracuje úplně offline: nic neodesílá, nesbírá žádná data a vaše dokumenty nikdy neopustí počítač. Skripty uvnitř dokumentů kvůli bezpečnosti záměrně nespouští.
>
> • Skrytí citlivých údajů (anonymizace, začernění): uloží kopii, ve které jsou místo jmen, čísel účtů, telefonů a dalších údajů štítky, třeba [JMÉNO 1]. Text zůstane srozumitelný i pro AI a jde se štítky rovnou zkopírovat. Rodná čísla, IČO, účty, telefony a e-maily navrhne program, ostatní označíte vy; podpis, logo nebo část skenu začerníte obdélníkem. Program nemusí najít všechno, kopii si před předáním projděte.
> • Přepsání existujícího textu, celých odstavců i jednotlivých řádků: starý text se opravdu odstraní a nový se zapíše stejným písmem, velikostí a barvou. Odstavec se sám přelije do řádků.
> • Vyplnění formulářů: klikněte do pole a pište, zaškrtněte políčko nebo vyberte ze seznamu. Součty a další běžné výpočty spočítá program sám. Hotový formulář uložíte i jako uzamčenou kopii bez polí.
> • Doplnění nového textu: vepište jméno, adresu nebo datum i tam, kde formulář vyplňovací pole nemá. Zvolíte písmo, velikost i barvu a text můžete přesunout nebo smazat.
> • PDF z obrázků: z fotek a skenů (JPG, PNG) vznikne nové PDF, nebo je vložíte do otevřeného dokumentu. Velké fotky se zmenší.
> • Stránky: otočit, smazat, přeřadit přetažením, vložit z jiného PDF, vyjmout do nového souboru.
> • Sloučení a rozdělení souborů (po stránkách, po N stránkách nebo podle rozsahů).
> • Heslo k souboru (AES-256): nastavit, změnit, odstranit.
> • Vlastnosti dokumentu: název, autor a klíčová slova; odstranění skrytých údajů, příloh a skriptů.
> • Obrázek podpisu: z fotky podpisu připraví podpis bez pozadí papíru a vloží ho na stránku.
> • Rozpoznání textu ve skenech (čeština, angličtina, bez internetu) pro hledání a kopírování.
> • Záložky: v jednom okně máte otevřených až 10 dokumentů a přepínáte mezi nimi.
> • Zpět a Znovu ukážou, kde se co změnilo; světlý i tmavý režim; česky i anglicky.
>
> Pentimento PDF je svobodný software pod licencí GNU GPL verze 3 nebo novější; zdrojový kód je na GitHubu. Psaní komentářů, elektronické podpisy certifikátem a formuláře, které umí ukázat jen Adobe Reader (dynamické XFA), zůstávají na Adobe Readeru.

**Funkce** (seznam, každá do 200 znaků):

- Skrytí citlivých údajů: kopie se štítky místo jmen, čísel účtů a dalších údajů
- Přepsání existujícího textu v PDF
- Vyplnění formulářů s vyplňovacími poli
- Doplnění nového textu kamkoli na stránku
- PDF z fotek a obrázků (JPG, PNG)
- Otočení, smazání, přeřazení, vložení a vyjmutí stránek
- Sloučení a rozdělení PDF
- Heslo k souboru (AES-256)
- Vlastnosti dokumentu a odstranění skrytých údajů
- Vložení obrázku podpisu
- Více dokumentů v záložkách jednoho okna
- Rozpoznání textu ve skenech (OCR) bez internetu
- Úplně offline, bez účtů a telemetrie

**Klíčová slova** (nejvýš 7, každé do 30 znaků): upravit PDF, přepsat text v PDF, začernit PDF, anonymizace PDF, skrýt osobní údaje, vyplnit PDF, sloučit PDF

**Novinky ve verzi 1.6.0:** V jednom okně teď máte otevřených až 10 dokumentů v záložkách. Přepínáte mezi nimi klikem nebo Ctrl+Tab a každý si pamatuje místo, přiblížení, hledání i historii Zpět a Znovu. Soubory otevřené z Průzkumníku se přidají jako záložky do okna, které už běží, a soubor, který už otevřený je, se neotevře podruhé. Při zavírání okna se program na neuložené změny zeptá u každého dokumentu zvlášť a rovnou je umí uložit. Opraveno: dvojklik označí celé slovo i při psaní do textu a nikdy mezeru za ním, a když dokument změníte při otevřeném hledání, nalezená místa zůstanou zvýrazněná a počet souhlasí.

**Novinky ve verzi 1.5.0:** Dvojklikem teď přepíšete celý odstavec, ne jen řádek: text se při psaní sám zalamuje a po potvrzení se přelije do řádků se stejným písmem a zarovnáním. Slova, kterých se změna netýká, si nechají svůj vzhled, třeba tučné písmo. Jeden řádek upravíte jako dosud, jen s klávesou Alt. I přidaný text s více řádky se upraví celý najednou. Když program některý znak zapsat neumí, řekne který a napsaný text nechá v poli k opravě; dřív se takový znak zapsal prázdný. Bezpečnostní opravy zabudovaného prohlížeče a další drobné opravy.

**Novinky ve verzi 1.4.0:** Formuláře vyplníte přímo v programu: klikněte do pole a pište, zaškrtněte políčko nebo vyberte ze seznamu. Součty a další běžné výpočty spočítá program sám, klávesa Tab přejde na další pole a hotový formulář uložíte i jako uzamčenou kopii, ve které jsou údaje běžný text. Skripty uvnitř dokumentů program kvůli bezpečnosti nikdy nespouští; když je formulář potřebuje, řekne to. Panel „Skrýt citlivé údaje“ je přehlednější: každý údaj má jeden řádek s ikonou, barvou podle druhu a počtem míst. Bezpečnostní opravy zabudovaného prohlížeče. Opraveno: skrývání údajů nevidělo vyplněné hodnoty některých formulářů.

**Novinky ve verzi 1.3.0:** Nové „Skrýt citlivé údaje“ uloží kopii PDF, ve které jsou místo jmen, rodných čísel, účtů, telefonů a dalších údajů štítky, třeba pro předání AI modelu. Část údajů navrhne program sám, ostatní označíte vy; podpis, logo nebo část skenu začerníte obdélníkem. Text se štítky jde také zkopírovat. Nové „Vlastnosti dokumentu“: název, autora a klíčová slova jde přepsat a skryté údaje, přílohy a skripty odstranit, i datum a místo pořízení uvnitř fotek. Vyplněná pole formulářů a komentáře jsou vidět přímo na stránce. Opraveno: v PDF z některých programů skončil přepsaný řádek na špatném místě nebo Adobe Reader hlásil chybu na stránce. K tomu další drobné opravy.

**Novinky ve verzi 1.2.5:** Opravy hlavně v soukromí a přesnosti úprav. Uložené, vyjmuté a rozdělené PDF už skrytě neobsahuje jiné nebo smazané stránky, jejich formulářové údaje ani původní text přepsaného řádku a vypnuté vrstvy zůstanou vypnuté. Po uložení s heslem fungují odkazy a poznámky a s heslem jde uložit i PDF/A. Přepsání řádku zachová barvy, vzhled i místo okolního textu a buňky tabulky s čarami se upravují zvlášť. Program se zeptá, když ho zavíráte s rozepsaným textem nebo během práce, a upozorní na přidaný text mimo stránku. Odkazy, záložky a čísla stránek po úpravách stránek sedí a dlouhé dokumenty nezamrzají. K tomu další drobné opravy.

**Novinky ve verzi 1.2.4:** Opravy: po uložení s heslem zůstanou odkazy a poznámky funkční a bez hesla je ze souboru nejde přečíst; soubor s heslem neztratí název a autora. V uloženém souboru už nezůstává skrytý původní text přepsaného řádku ani obsah smazané stránky. Přidaný text a podpis se vloží na správné místo i v neobvykle zapsaných dokumentech a skok na jinou stránku hned po úpravě se nevrátí zpět. Podpis jde posunout a smazat i po přepsání řádku na stejné stránce. Lepší zobrazení dokumentů s různě velkými stránkami a další drobné opravy.

**Novinky ve verzi 1.2.3:** Opravy: v uloženém souboru už nezůstává skrytý původní text přepsaného řádku ani obsah smazané stránky. Podpis jde posunout a smazat i po přepsání řádku na stejné stránce, klávesy Home, End a Ctrl+Z při psaní přidaného textu pracují v poli, hledání v rozpoznaném textu ukáže správné místo i na otočené stránce a dotazy programu jsou v jazyce, který si zvolíte. Lepší zobrazení dokumentů s různě velkými stránkami.

**Novinky ve verzi 1.2.2:** Opravy: „Na šířku“ už nezvětší dokument s různě velkými stránkami (třeba z fotek), po otočení stránky zůstane zobrazení na místě, „Celá stránka“ ukáže stránku, jejíž číslo je nahoře, nabídka „⋯“ se při úpravě textu vejde i do užšího okna a změna velikosti okna při psaní nehlásí chybu.

**Novinky ve verzi 1.2.1** (do Storu nešla, nahradila ji 1.2.2): Opravy: „Na šířku“ už nezvětší dokument s různě velkými stránkami (třeba z fotek), nabídka „⋯“ se při úpravě textu vejde i do užšího okna, změna velikosti okna při psaní nehlásí chybu a po otočení stránky zůstane zobrazení na místě.

**Novinky ve verzi 1.2.0:** Z fotek a skenů (JPG, PNG) jde udělat nové PDF, nebo je vložit do otevřeného dokumentu. Do PDF jde dopsat nový text, třeba jméno a adresu do formuláře, s volbou písma, velikosti a barvy. Lepší zobrazení dokumentů s různě velkými stránkami, bezpečnostní opravy zabudovaného prohlížeče a další drobné opravy.

**Novinky ve verzi 1.1.1:** Do PDF jde dopsat nový text, třeba jméno a adresu do formuláře: zapíše se přímo do stránky jako běžný text, s volbou písma, velikosti, barvy, tučného, kurzívy a podtržení; přidaný text jde přesunout tažením a smazat. Bezpečnostní opravy zabudovaného prohlížeče. (Verze 1.1.0 a 1.1.1 do Storu nešly.)

**Novinky ve verzi 1.1.0:** Do PDF jde dopsat nový text, třeba jméno a adresu do formuláře: zapíše se přímo do stránky jako běžný text, s volbou písma, velikosti, barvy, tučného, kurzívy a podtržení. Přidaný text jde přesunout tažením a smazat.

**Novinky ve verzi 1.0.1:** Opraveno: u čísla verze se už neukazuje „(rozpracovaná)“.

**Novinky ve verzi 1.0.0:** První veřejná verze.

## Texty do Storu — angličtina

**Name:** Pentimento PDF

**Short description:**
Hide personal data before you share a PDF or give it to an AI. Rewrite text, fill in a form, place your signature. Free, no account, no internet: your files never leave your computer.

**Description:**

> Want to give a contract to an AI or send it on, but without names, phone numbers and accounts? Or just fix a mistake in a finished PDF? Pentimento PDF is a free program for the PDF edits that the free Adobe Reader can't do. It works completely offline: it sends nothing, collects no data, and your documents never leave your computer. For your security it deliberately never runs scripts inside documents.
>
> • Hide personal data (redact, anonymize): saves a copy with labels instead of names, account numbers, phone numbers and other data, for example [NAME 1]. The text still makes sense, also to an AI, and can be copied with the labels right away. The program suggests birth numbers, company IDs, accounts, phone numbers and emails, you mark the rest; a signature, a logo or part of a scan can be blacked out with a rectangle. The program may not find everything, so check the copy before you hand it over.
> • Rewrite existing text, whole paragraphs and single lines: the old text is really removed and the new one is written in the same font, size and colour. A paragraph flows into rows by itself.
> • Fill in forms: click a field and type, tick a box or choose from a list. Totals and other usual calculations are done by the program itself. A finished form can also be saved as a locked copy without fields.
> • Add new text: write your name, address or date also where a form has no fields. Choose the font, size and colour, and move or delete the text.
> • Images to PDF: turn photos and scans (JPG, PNG) into a new PDF, or insert them into an open document. Large photos are scaled down.
> • Pages: rotate, delete, reorder by drag and drop, insert from another PDF, extract to a new file.
> • Merge and split files (after every page, every N pages or by page ranges).
> • Password protection (AES-256): set, change, remove.
> • Document properties: title, author and keywords; removal of hidden data, attachments and scripts.
> • Signature image: turns a photo of your signature into a signature without the paper background and places it on a page.
> • Text recognition in scans (Czech, English, offline) for search and copy.
> • Tabs: keep up to 10 documents open in one window and switch between them.
> • Undo and redo show where things changed; light and dark mode; Czech and English.
>
> Pentimento PDF is free software under the GNU GPL version 3 or later; the source code is on GitHub. Writing comments, certificate-based digital signatures and forms only Adobe Reader can show (dynamic XFA) remain with Adobe Reader.

**Features:**

- Hide personal data: a copy with labels instead of names, account numbers and other data
- Rewrite existing text in a PDF
- Fill in forms with fillable fields
- Add new text anywhere on a page
- Make a PDF from photos and images (JPG, PNG)
- Rotate, delete, reorder, insert and extract pages
- Merge and split PDFs
- Password protection (AES-256)
- Document properties and removal of hidden data
- Place a signature image
- More documents in tabs of one window
- Offline text recognition in scans (OCR)
- Fully offline, no accounts, no telemetry

**Keywords:** edit PDF text, redact PDF, anonymize PDF, hide personal data, offline PDF editor, fill PDF, merge PDF

**What's new in 1.6.0:** One window can now have up to 10 documents open in tabs. Switch between them with a click or Ctrl+Tab; each remembers its place, zoom, search and Undo/Redo history. Files opened from File Explorer are added as tabs to the window that is already running, and a file that is already open isn't opened twice. When you close the window, the program asks about unsaved changes for each document separately and can save them right away. Fixed: a double-click selects the whole word, also while typing in a text, and never the space after it, and when you change a document while searching, the found places stay highlighted and the count is right.

**What's new in 1.5.0:** A double-click now edits a whole paragraph, not just a line: the text wraps by itself while you type, and after confirming it flows into rows with the same font and alignment. Words the change doesn't concern keep their look, for example bold. A single line can be edited as before, now with the Alt key. An added text with more lines is edited whole, too. When the program can't write a character, it says which one and leaves the typed text in the field to be corrected; before, such a character was written empty. Security fixes for the built-in browser and other small fixes.

**What's new in 1.4.0:** Fill in forms right in the program: click a field and type, tick a box or choose from a list. Totals and other usual calculations are done by the program itself, the Tab key goes to the next field, and a finished form can also be saved as a locked copy, where the data are ordinary text. For your security the program never runs scripts inside documents; when a form needs them, it tells you. The “Hide personal data” panel is clearer: every item has one row with an icon, a colour by its kind and the number of places. Security fixes for the built-in browser. Fixed: hiding personal data didn't see the filled-in values of some forms.

**What's new in 1.3.0:** New “Hide personal data” saves a copy of the PDF with labels instead of names, birth numbers, accounts, phone numbers and other data, for example to give it to an AI model. The program suggests some of the data itself, you mark the rest; a signature, a logo or part of a scan can be blacked out with a rectangle. The text with the labels can also be copied. New “Document properties”: change the title, author and keywords, and remove hidden data, attachments and scripts, including when and where photos were taken. Filled-in form fields and comments are shown right on the page. Fixed: in PDFs from some programs a rewritten line ended up in the wrong place or Adobe Reader reported an error on the page. Plus other small fixes.

**What's new in 1.2.5:** Fixes mainly in privacy and precise editing. Saved, extracted and split PDFs no longer contain other or deleted pages, their form data or the original text of a rewritten line hidden inside, and layers that are switched off stay switched off. After saving with a password, links and notes keep working, and PDF/A documents can be saved with a password too. Rewriting a line keeps the colours, look and place of the text around it, and cells of a table with lines are edited separately. The program asks when you close it with unconfirmed text or during work, and warns about added text that runs off the page. Links, bookmarks and page numbers stay correct after changing pages, and long documents no longer freeze. Plus other small fixes.

**What's new in 1.2.4:** Fixes: after saving with a password, links and notes keep working and can't be read from the file without the password; a password-protected file keeps its title and author. A saved file no longer keeps the original text of a rewritten line or the content of a deleted page hidden inside. Added text and signatures land in the right place even in unusually written documents, and going to another page right after an edit no longer jumps back. A signature can be moved and deleted even after rewriting a line on the same page. Better display of documents with pages of different sizes and other small fixes.

**What's new in 1.2.3:** Fixes: a saved file no longer keeps the original text of a rewritten line or the content of a deleted page hidden inside. A signature can be moved and deleted even after rewriting a line on the same page, Home, End and Ctrl+Z work in the field while typing added text, search in recognised text shows the right place on rotated pages too, and the program's questions are in the language you choose. Better display of documents with pages of different sizes.

**What's new in 1.2.2:** Fixes: “Page width” no longer enlarges documents with pages of different sizes (e.g. made from photos), the view stays in place after rotating a page, “Page fit” shows the page whose number is at the top, the “⋯” menu fits into a narrower window while editing text, and resizing the window while typing no longer reports an error.

**What's new in 1.2.1** (not sent to the Store, replaced by 1.2.2): Fixes: “Page width” no longer enlarges documents with pages of different sizes (e.g. made from photos), the “⋯” menu fits into a narrower window while editing text, resizing the window while typing no longer reports an error, and the view stays in place after rotating a page.

**What's new in 1.2.0:** Turn photos and scans (JPG, PNG) into a new PDF, or insert them into an open document. Add new text to a PDF, for example your name and address in a form, with a choice of font, size and colour. Better display of documents with pages of different sizes, security fixes for the built-in browser and other small fixes.

**What's new in 1.1.1:** Add new text to a PDF, for example your name and address in a form: it is written into the page as ordinary text, with a choice of font, size, colour, bold, italic and underline; added text can be moved by dragging and deleted. Security fixes for the built-in browser.

**What's new in 1.1.0:** Add new text to a PDF, for example your name and address in a form: it is written into the page as ordinary text, with a choice of font, size, colour, bold, italic and underline. Added text can be moved by dragging and deleted.

**What's new in 1.0.1:** Fixed: the version number no longer shows “(rozpracovaná)” (work in progress).

**What's new in 1.0.0:** First public release.

## Vysvětlení k oprávnění runFullTrust

Partner Center na něj upozorňuje u balíčku („We detected the use of one or more restricted capabilities…“). Není to chyba ani zamítnutí a oprávnění se z balíčku neodebírá, program by bez něj nefungoval. Do pole se vejde jen asi 500 znaků. Tento text (437 znaků) je odeslaný od 2027-01-01:

> Pentimento PDF is a desktop (Win32) app built with Electron and packaged as MSIX. Every such app needs runFullTrust to run outside the UWP sandbox; it cannot start without it. The app uses it only to open PDF files and images (JPG, PNG) that the user picks or opens with it, and to save PDF files where the user chooses. It makes no network connections and collects no data. Unchanged since version 1.0.0, already published in the Store.
