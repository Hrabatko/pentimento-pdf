// České texty rozhraní (specifikace 011). Klíč = místo v aplikaci; {jméno}
// v textu doplní funkce t() z údajů. Anglická verze (en.ts) musí mít
// přesně stejné klíče — hlídá to typová kontrola i test.
export const CS = {
	// Lišta
	"app.version": "verze {version}",
	"app.versionDev": "{version} (rozpracovaná)",
	"program.closeUnsaved":
		"V okně jsou neuložené změny nebo nedokončená práce. Zavřít ho bez uložení?",
	"program.closeWithoutSaving": "Zavřít bez uložení",
	"program.crashed": "Okno programu přestalo fungovat.",
	"program.crashedDetail":
		"Změny od posledního uložení se ztratily. Soubor na disku zůstal, jak byl naposledy uložený.",
	"program.reload": "Načíst znovu",
	"program.closeWindow": "Zavřít okno",
	"error.unexpected": "Akce se nepovedla: {detail}",
	"toolbar.label": "Nástroje",
	"toolbar.open": "Otevřít",
	"toolbar.open.title": "Otevřít PDF nebo obrázky (Ctrl+O)",
	"toolbar.save": "Uložit",
	"toolbar.save.title": "Uložit do původního souboru (Ctrl+S)",
	"toolbar.save.nothing": "Žádné změny k uložení",
	"toolbar.undo": "Zpět",
	"toolbar.undo.title": "Zpět (Ctrl+Z)",
	"toolbar.redo": "Znovu",
	"toolbar.redo.title": "Znovu (Ctrl+Y)",
	"toolbar.thumbnails": "Náhledy",
	"toolbar.thumbnails.title": "Skrýt nebo ukázat náhledy stránek",
	"toolbar.pageNumber": "Číslo stránky",
	"toolbar.pageNumber.title": "Napište číslo stránky a stiskněte Enter",
	"toolbar.zoomOut": "Oddálit",
	"toolbar.zoomOut.title": "Oddálit (Ctrl+minus)",
	"toolbar.zoom": "Přiblížení",
	"toolbar.zoomIn": "Přiblížit",
	"toolbar.zoomIn.title": "Přiblížit (Ctrl+plus)",
	"toolbar.lock": "Chráněno heslem",
	"toolbar.lock.title":
		"Dokument se uloží s heslem. Kliknutím heslo změníte nebo odstraníte.",
	"toolbar.editText": "Upravit text",
	"toolbar.addText": "Přidat text",
	"toolbar.addText.title":
		"Klikněte na místo na stránce a napište text (Ctrl+Enter vloží, Esc zruší)",
	"toolbar.editText.title":
		"Režim úprav textu: dvojklik upraví odstavec, s klávesou Alt jen řádek (Esc vypne)",
	"toolbar.ocr": "Rozpoznat text",
	"toolbar.find": "Hledat",
	"toolbar.find.title": "Hledat v dokumentu (Ctrl+F)",
	"toolbar.more": "Další možnosti",

	// Nabídka „⋯“
	"menu.saveAs": "Uložit jako…",
	"menu.lockedCopy": "Uložit uzamčenou kopii…",
	"menu.split": "Rozdělit",
	"menu.password": "Heslo…",
	"menu.properties": "Vlastnosti dokumentu…",
	"menu.pageFit": "Celá stránka",
	"menu.pageWidth": "Na šířku",
	"menu.actualSize": "100 %",
	"menu.highlightFields": "Zvýraznit pole formuláře",
	"menu.theme": "Vzhled",
	"menu.theme.light": "Světlý",
	"menu.theme.dark": "Tmavý",
	"menu.theme.system": "Podle systému",
	"menu.language": "Jazyk",
	"menu.language.system": "Podle systému",

	// Hledání
	"find.input": "Hledat v dokumentu",
	"find.previous": "Předchozí výskyt",
	"find.previous.title": "Předchozí (Shift+Enter)",
	"find.next": "Další výskyt",
	"find.next.title": "Další (Enter)",
	"find.close": "Zavřít hledání",
	"find.close.title": "Zavřít (Esc)",

	// Oznámení a průběh
	"message.close": "Zavřít zprávu",
	"message.close.title": "Zavřít",
	"common.cancel": "Zrušit",
	"common.close": "Zavřít",
	// O programu (016)
	"menu.about": "O programu",
	"about.title": "O programu",
	"about.version": "verze {version}",
	"about.publisher": "Vydavatel: {publisher}",
	"about.description":
		"Bezplatný program pro Windows na úpravy PDF. Soubory neopustí váš počítač: program nic neodesílá a nesbírá žádná data.",
	"about.scripts":
		"Skripty uvnitř dokumentů program záměrně nikdy nespouští, kvůli bezpečnosti.",
	"about.license":
		"Svobodný software pod licencí GNU GPL verze 3 nebo novější ({license}). Poskytuje se bez jakékoli záruky.",
	"about.showLicense": "Licence programu",
	"about.showThirdParty": "Licence knihoven a dat",

	// Panel náhledů a kontextová nabídka
	"pages.panel": "Náhledy stránek",
	"pages.tools": "Úpravy stránek",
	"pages.list": "Stránky",
	"pages.rotateLeft": "Otočit vlevo",
	"pages.rotateLeft.title": "Otočit vybrané stránky vlevo",
	"pages.rotateRight": "Otočit vpravo",
	"pages.rotateRight.title": "Otočit vybrané stránky vpravo",
	"pages.delete": "Smazat",
	"pages.delete.title": "Smazat vybrané stránky (Delete)",
	"pages.insert": "Vložit",
	"pages.insert.title": "Vložit stránky z jiného PDF nebo z obrázků",
	"pages.extract": "Vyjmout",
	"pages.extract.title": "Uložit vybrané stránky jako nový soubor",
	"pages.menu.insert": "Vložit z PDF…",
	"pages.menu.insertImages": "Vložit z obrázku…",
	"pages.insertMenu.pdf": "Z PDF…",
	"pages.insertMenu.images": "Z obrázku…",
	"pages.menu.extract": "Vyjmout do nového souboru…",

	// Dokument a úvodní plocha
	"document.label": "Dokument",
	"welcome.title": "Otevřete PDF nebo obrázky",
	"welcome.text": "Přetáhněte je sem, nebo je vyberte tlačítkem.",
	"welcome.open": "Otevřít soubor…",
	"welcome.feature.editText": "Přepsání textu přímo v PDF",
	"welcome.feature.addText": "Vyplnění formulářů a doplnění textu",
	"welcome.feature.images": "PDF z fotek a obrázků",
	"welcome.feature.signature": "Vložení podpisu",
	"welcome.feature.hide": "Skrytí citlivých údajů",
	"welcome.feature.pages": "Úpravy stránek, sloučení a rozdělení souborů",
	"welcome.feature.password": "Heslo k souboru",
	"welcome.feature.ocr": "Hledání ve skenech",
	"welcome.note": "Soubory nikdy neopustí počítač.",
	"drop.hint": "Pusťte soubor PDF nebo obrázky",

	// Dialog: heslo pro otevření
	"passwordDialog.title": "Dokument je chráněný heslem",
	"passwordDialog.reason": "Zadejte heslo pro otevření dokumentu.",
	"passwordDialog.input": "Heslo",
	"passwordDialog.open": "Otevřít",

	// Dialog: dotaz
	"choiceDialog.title": "Dotaz",

	// Dialog: heslo k souboru
	"securityDialog.title": "Nastavit heslo",
	"securityDialog.newPassword": "Nové heslo",
	"securityDialog.repeatPassword": "Zopakovat heslo",
	"securityDialog.set": "Nastavit heslo",
	"securityDialog.remove": "Odstranit heslo",

	// Dialog: vložení stránek
	"insertDialog.title": "Vložit stránky",
	"insertDialog.files": "Vkládá se:",
	"insertDialog.position": "Kam vložit",
	"insertDialog.before": "Před vybranou stránku",
	"insertDialog.after": "Za vybranou stránku",
	"insertDialog.start": "Na začátek",
	"insertDialog.end": "Na konec",
	"insertDialog.confirm": "Vložit",
	"imagesDialog.titleInsert": "Vložit obrázky",
	"imagesDialog.titleNew": "PDF z obrázků",
	"imagesDialog.files": "Obrázky:",
	"imagesDialog.pageSize": "Velikost stránky",
	"imagesDialog.a4": "A4 (obrázek se vejde s okraji)",
	"imagesDialog.image": "Podle obrázku (bez okrajů)",
	"imagesDialog.keepQuality": "Zachovat původní kvalitu (větší soubor)",
	"imagesDialog.confirmInsert": "Vložit",
	"imagesDialog.confirmNew": "Vytvořit PDF",
	"images.progress": "Zpracovávám obrázky… {current} z {total}",
	"images.unsupported":
		"„{file}“: Soubor není obrázek JPG ani PNG, nedá se vložit.",
	"images.corrupted": "„{file}“: Obrázek je poškozený a nedá se načíst.",
	"images.heic":
		"„{file}“: Fotky HEIC z iPhonu program neumí. V iPhonu zvolte Nastavení → Fotoaparát → Formáty → „Nejvíce kompatibilní“, nebo fotku pošlete jako JPG.",
	"images.none": "Žádný z vybraných obrázků se nepodařilo načíst.",

	// Dialog: rozdělení
	"splitDialog.title": "Rozdělit dokument",
	// Tvary podle počtu: .one = 1, .few = 2–4, .other = 0 a 5+ (pluralForm).
	"splitDialog.pageCount.one": "Dokument má {count} stránku.",
	"splitDialog.pageCount.few": "Dokument má {count} stránky.",
	"splitDialog.pageCount.other": "Dokument má {count} stránek.",
	"splitDialog.mode": "Způsob rozdělení",
	"splitDialog.each": "Po každé stránce",
	"splitDialog.everyBefore": "Po",
	"splitDialog.everyAfter.one": "stránce",
	"splitDialog.everyAfter.few": "stránkách",
	"splitDialog.everyAfter.other": "stránkách",
	"splitDialog.everyInput": "Počet stránek v souboru",
	"splitDialog.ranges": "Podle rozsahů",
	"splitDialog.rangesInput": "Rozsahy stránek",
	"splitDialog.rangesPlaceholder": "např. 1-3, 4-10, 12",
	"splitDialog.confirm": "Vybrat složku a rozdělit",

	// Společné
	"common.join": "{first} {second}",
	"common.list": "{first}, {second}",
	"common.ok": "OK",
	"common.save": "Uložit",
	"common.dontSave": "Neukládat",

	// Otevření souboru
	"load.notPdf": "„{file}“: Soubor není PDF. Vyberte prosím soubor PDF.",
	"load.notPdfOrImage":
		"„{file}“: Soubor není PDF ani obrázek. Vyberte prosím PDF nebo obrázek JPG či PNG.",
	"load.corrupted": "„{file}“: Soubor PDF je poškozený a nedá se otevřít.",
	"load.readFailed":
		"„{file}“: Soubor se nepodařilo načíst z disku. Zkontrolujte, že existuje a není otevřený jinde.",
	"load.unknown": "„{file}“: Soubor se nepodařilo otevřít.",

	// Záložky (015)
	"tabs.label": "Otevřené dokumenty",
	"tabs.close": "Zavřít {file}",
	"tabs.close.title": "Zavřít (Ctrl+W)",
	"tabs.limit":
		"Otevřít jde nejvýš {count} dokumentů najednou. Nejdřív nějaký zavřete.",
	"tabs.notOpened": "Neotevřelo se: {files}.",
	"tabs.busy":
		"Program teď pracuje s tímto dokumentem. Počkejte, až skončí, nebo práci zrušte.",
	"tabs.opensLater": "Další soubor se otevře, až tahle práce skončí.",
	"tabs.target.title": "Soubor je otevřený v jiné záložce",
	"tabs.target.open":
		"„{file}“ je otevřený v jiné záložce. Uložte dokument pod jiným názvem, nebo nejdřív zavřete tu záložku.",

	// Úpravy a ukládání
	"edit.allPages":
		"Všechny stránky smazat nejde. Dokument musí mít aspoň jednu stránku.",
	"edit.noPages": "Nejsou vybrané žádné stránky.",
	"edit.passwordRequired":
		"Dokument je chráněný heslem a bez něj ho nejde upravit.",
	"edit.failed":
		"Úpravu se nepodařilo provést: dokument má strukturu, kterou aplikace neumí upravit. Dokument zůstal beze změny.",
	"edit.viewOnly":
		"Dokument jde jen prohlížet: jeho stránky aplikace neumí upravit.",
	"write.permissionDenied":
		"Do souboru „{file}“ nejde zapisovat: Chrome nedostal povolení.",
	"write.failed":
		"Soubor „{file}“ nejde přepsat. Může být otevřený v jiném programu nebo jen pro čtení.",
	"unsaved.title": "Neuložené změny",
	"unsaved.text": "Dokument „{file}“ má neuložené změny. Chcete je uložit?",
	"saveFailed.title": "Soubor nejde uložit",
	"saveFailed.text": "{error} Chcete ho uložit pod jiným názvem?",
	"signed.title": "Dokument je elektronicky podepsaný",
	"signed.text":
		"Úpravou dokumentu přestane elektronický podpis platit. Chcete dokument přesto uložit?",
	"extract.saved": "Stránky {pages} jsou uložené do „{file}“.",
	"extract.savedOne": "Stránka {pages} je uložená do „{file}“.",

	// Heslo
	"password.tooShort": "Heslo musí mít aspoň {min} znaků.",
	"password.mismatch": "Hesla se neshodují.",
	"passwordDialog.reasonFile":
		"„{file}“: Zadejte heslo pro otevření dokumentu.",
	"passwordDialog.incorrect": "Heslo není správné. Zkuste to znovu.",
	"passwordDialog.incorrectFile":
		"„{file}“: Heslo není správné. Zkuste to znovu.",
	"securityDialog.titleProtected": "Dokument je chráněný heslem",
	"securityDialog.textSet":
		"Dokument se pak otevře jen s tímto heslem. Heslo se zapíše při uložení.",
	"securityDialog.textChange":
		"Můžete heslo změnit (zadejte nové), nebo ho odstranit. Změna se zapíše při uložení.",
	"securityDialog.change": "Změnit heslo",
	"pdfa.title": "S heslem přestane být soubor PDF/A",
	"pdfa.text":
		"Dokument je ve formátu PDF/A pro dlouhodobou archivaci, který heslo nedovoluje. S heslem se uloží jako běžné PDF; stránky se nezmění.",
	"pdfa.continue": "Pokračovat",
	"passwordUndo.set": "Vráceno: nastavení hesla — dokument se uloží bez hesla.",
	"passwordRedo.set": "Znovu: heslo nastaveno — dokument se uloží s heslem.",
	"passwordUndo.remove":
		"Vráceno: odstranění hesla — dokument se uloží s heslem.",
	"passwordRedo.remove":
		"Znovu: heslo odstraněno — dokument se uloží bez hesla.",
	"passwordUndo.change":
		"Vráceno: změna hesla — dokument se uloží s předchozím heslem.",
	"passwordRedo.change":
		"Znovu: heslo změněno — dokument se uloží s novým heslem.",

	// Vlastnosti dokumentu a skryté údaje (021)
	"properties.title": "Vlastnosti dokumentu",
	"properties.documentTitle": "Název",
	"properties.author": "Autor",
	"properties.subject": "Předmět",
	"properties.keywords": "Klíčová slova",
	"properties.file": "Soubor",
	"properties.creator": "Aplikace",
	"properties.producer": "Převod do PDF",
	"properties.created": "Vytvořeno",
	"properties.modified": "Změněno",
	"properties.pages": "Počet stránek",
	"properties.size": "Velikost souboru",
	"properties.version": "Verze PDF",
	"properties.password": "Chráněno heslem",
	"properties.yes": "Ano",
	"properties.no": "Ne",
	"properties.missing": "—",
	"properties.clean": "Odstranit skryté údaje…",
	"propertiesUndo.change": "Vráceno: změna vlastností dokumentu.",
	"propertiesRedo.change": "Znovu: vlastnosti dokumentu změněny.",
	"propertiesUndo.clean":
		"Vráceno: odstranění skrytých údajů — v dokumentu zase jsou.",
	"propertiesRedo.clean": "Znovu: skryté údaje odstraněny.",
	"hidden.title": "Odstranit skryté údaje",
	"hidden.text": "Kromě stránek je v dokumentu:",
	"hidden.none":
		"Dokument nemá žádné popisné údaje, přílohy ani skripty. Není co odstranit.",
	"hidden.properties": "Popisné údaje: {items}",
	"hidden.attachments.one": "{count} příloha: {files}",
	"hidden.attachments.few": "{count} přílohy: {files}",
	"hidden.attachments.other": "{count} příloh: {files}",
	"hidden.scripts": "Skripty (JavaScript)",
	"hidden.item.title": "název",
	"hidden.item.author": "autor",
	"hidden.item.subject": "předmět",
	"hidden.item.keywords": "klíčová slova",
	"hidden.item.creator": "aplikace",
	"hidden.item.producer": "převod do PDF",
	"hidden.item.created": "datum vytvoření",
	"hidden.item.modified": "datum změny",
	"hidden.item.more": "další údaje",
	"hidden.file": "„{file}“",
	"hidden.unnamedFile": "soubor bez názvu",
	"hidden.note":
		"Text, obrázky, stránky, komentáře, vyplněná pole, odkazy na stránky a heslo zůstanou.",
	"hidden.pdfa":
		"Dokument přestane být PDF/A (formát pro dlouhodobou archivaci); stránky se nezmění.",
	"hidden.confirm": "Odstranit",
	"hidden.removed": "Odstraněno: {items}.",
	"hidden.removed.properties": "popisné údaje",
	"hidden.removed.files.one": "{count} příloha",
	"hidden.removed.files.few": "{count} přílohy",
	"hidden.removed.files.other": "{count} příloh",
	"hidden.removed.scripts": "skripty",

	// Rozdělení
	"ranges.empty": "Zadejte aspoň jednu stránku nebo rozsah, např. 1-3, 5.",
	"ranges.invalid": "„{part}“ není číslo stránky ani rozsah (např. 4-10).",
	"ranges.outOfDocument": "„{part}“: dokument má stránky 1 až {count}.",
	"ranges.reversed": "„{part}“: začátek rozsahu je za jeho koncem.",
	"split.everyInvalid": "Zadejte počet stránek v jednom souboru (1 nebo víc).",
	"split.preview.one": "Vznikne {count} soubor: {ranges}.",
	"split.preview.few": "Vzniknou {count} soubory: {ranges}.",
	"split.preview.other": "Vznikne {count} souborů: {ranges}.",
	"split.previewShort.one": "Vznikne {count} soubor.",
	"split.previewShort.few": "Vzniknou {count} soubory.",
	"split.previewShort.other": "Vznikne {count} souborů.",
	"split.previewMissing.one":
		"Stránka {pages} není v žádném rozsahu a do žádného souboru se nedostane.",
	"split.previewMissing.few":
		"Stránky {pages} nejsou v žádném rozsahu a do žádného souboru se nedostanou.",
	"split.previewMissing.other":
		"Stránky {pages} nejsou v žádném rozsahu a do žádného souboru se nedostanou.",
	"split.exists.title": "Soubor už existuje",
	"split.exists.text": "Ve složce „{folder}“ už je soubor „{file}“.",
	"split.exists.overwrite": "Přepsat",
	"split.exists.skip": "Přeskočit",
	"split.exists.overwriteAll": "Přepsat vše",
	"split.progress": "Ukládám {current} z {total}",
	"split.saved.one": "Uložen {count} soubor do složky „{folder}“.",
	"split.saved.few": "Uloženy {count} soubory do složky „{folder}“.",
	"split.saved.other": "Uloženo {count} souborů do složky „{folder}“.",
	"split.skipped": "Přeskočeno: {files}.",
	"split.failed": "Nepodařilo se uložit: {files}.",
	"split.cancelled": "Rozdělení bylo zrušeno.",

	// Úprava textu
	"textEdit.notEditable": "Tento text upravit nejde: {reason}.",
	"textEdit.pageNotReadable":
		"Text na této stránce upravit nejde: obsah stránky má formát, kterému aplikace nerozumí.",
	"textEdit.noSuchLine": "Na tomto místě není text, který by šel upravit.",
	"textEdit.nestedObject":
		"Tento text je ve vnořeném objektu stránky, který aplikace neumí přečíst (je poškozený, zacyklený nebo vnořený příliš hluboko). Upravit ho proto nejde.",
	"textEdit.image":
		"Tady je obrázek (např. sken nebo logo). Text v obrázku není uložený jako text, takže ho upravit nejde. Na naskenované stránce v něm půjde hledat a kopírovat po stisknutí „Rozpoznat text“.",
	"textEdit.field":
		"Tohle pole formuláře vyplnit nejde: je jen ke čtení, pro podpis, nebo je to tlačítko.",
	"textEdit.comment":
		"Tohle je komentář k dokumentu. Upravit ho jde v Adobe Readeru.",
	"textEdit.failed":
		"Úpravu se nepodařilo provést; dokument zůstal beze změny.",
	"textEdit.missingCharacters":
		"Tyto znaky program do dokumentu zapsat neumí: {characters}. Opravte text v poli, nebo úpravu zrušte klávesou Esc.",
	"textEdit.fallbackFont":
		"Upravený řádek používá náhradní písmo (Noto), protože písmo dokumentu některý znak nemá. Může vypadat trochu jinak.",
	"textEdit.fallbackWords":
		"Slova se znaky, které písmo dokumentu nemá, používají náhradní písmo (Noto). Mohou vypadat trochu jinak.",
	"textEdit.mayOverlap":
		"Odstavec je teď delší a může překrývat obsah pod ním nebo přesahovat okraj stránky. Případně ho zkraťte nebo vraťte přes Zpět.",
	"textEdit.paragraphNotEditable":
		"Tento odstavec najednou upravit nejde: {reason}. Alt a dvojklik upraví jen jeden řádek.",
	"textEdit.noSuchParagraph":
		"Odstavec už na stránce není, úprava se neprovedla.",
	"textEdit.mayBeClipped":
		"Nový text je delší než místo, které pro něj dokument má (např. buňka tabulky); část textu nemusí být vidět. Případně ho zkraťte nebo vraťte přes Zpět.",
	"textEdit.offPage":
		"Nový text se nevejde na stránku a jeho konec není vidět. Případně ho zkraťte nebo vraťte přes Zpět.",
	"textEdit.hint": "Dvojklikem upravit",
	"textEdit.hintParagraph":
		"Dvojklikem upravit odstavec, s klávesou Alt jen řádek",
	"textEdit.hintParagraphNotEditable":
		"Odstavec najednou upravit nejde: {reason}. Alt a dvojklik upraví řádek.",
	"textEdit.hintNotEditable": "Nejde upravit: {reason}",
	"textEdit.hintNested":
		"Nejde upravit: vnořený objekt stránky, který aplikace neumí přečíst",
	"textEdit.hintField": "Nejde upravit: pole formuláře",
	"textEdit.hintComment": "Nejde upravit: komentář",
	"textEdit.input": "Upravit řádek textu",
	"textEdit.paragraphInput": "Upravit odstavec",
	"addText.empty": "Prázdný text se nevkládá.",
	"addText.offPage":
		"Část přidaného textu je mimo stránku a není vidět. Přetáhněte ho zpět na stránku, nebo ho vraťte přes Zpět.",
	"addText.underField":
		"Na tomto místě je pole formuláře, které může přidaný text zakrýt. Přesuňte text jinam, nebo ho vraťte přes Zpět.",
	"addText.hintAddedLines":
		"Přetažením přesunout, kliknutím vybrat (Delete smaže), dvojklikem upravit, s klávesou Alt jen řádek",
	"addText.hintAdded":
		"Přetažením přesunout, kliknutím vybrat (Delete smaže), dvojklikem upravit",
	"addText.editInput":
		"Upravit přidaný text (Enter = nový řádek, Ctrl+Enter = uložit)",
	"addText.bar": "Formát nového textu",
	"addText.font": "Písmo",
	"addText.fontList": "Vybrat písmo ze seznamu",
	"addText.fontSans": "Bezpatkové (Noto Sans)",
	"addText.fontSerif": "Patkové (Noto Serif)",
	"addText.fontUnavailable": "Písmo nemá všechny napsané znaky",
	"addText.size": "Velikost písma (body)",
	"addText.sizeList": "Vybrat velikost ze seznamu",
	"addText.colorCustom": "Jiná barva…",
	"addText.color.black": "Černá",
	"addText.color.darkBlue": "Tmavě modrá",
	"addText.color.blue": "Modrá",
	"addText.color.red": "Červená",
	"addText.color.green": "Zelená",
	"addText.bold": "Tučné (Ctrl+B)",
	"addText.italic": "Kurzíva (Ctrl+I)",
	"addText.underline": "Podtržené (Ctrl+U)",
	"addText.styleFromFont": "U písma dokumentu se tučné a kurzíva nemění",
	"addText.fontLacksCharacters":
		"Zvolené písmo dokumentu nemá všechny napsané znaky; zvolte jiné písmo.",
	"addText.input": "Nový text (Enter = nový řádek, Ctrl+Enter = vložit)",
	"reason.invisible":
		"text je neviditelný (typicky rozpoznaný text skenu) — úprava by změnila jen text pro hledání a kopírování, ne to, co je na stránce vidět",
	"reason.fontMissing": "písmo řádku není ve zdrojích stránky",
	"reason.undecodable": "řádek obsahuje znaky, které aplikace neumí přečíst",
	"reason.skewed": "šikmý nebo otočený text",
	"reason.type3": "písmo typu Type3 (znaky jako kresby)",
	"reason.unknownFontType": "neznámý typ písma {type}",
	"reason.verticalFont": "svislé písmo",
	"reason.fontEncoding": "kódování písma {encoding}",
	"reason.customFontEncoding": "kódování písma (vlastní)",
	"reason.noToUnicode": "písmo bez tabulky znaků (ToUnicode)",
	"reason.nestedCopy": "vnořený objekt nejde bezpečně zkopírovat",
	"reason.unterminated": "neukončený textový objekt",
	"reason.mixedLook":
		"jeho části mají různou průhlednost, vrstvu nebo oblast, ve které jsou vidět",

	// Rozpoznání textu
	"ocr.noScans":
		"Dokument nemá skenované stránky bez textu — není co rozpoznat.",
	"ocr.done":
		"Text je rozpoznaný ({pages}). Teď v něm jde hledat (Ctrl+F) a kopírovat ho. Rozpoznaný text je neviditelný a slouží jen k hledání — upravit ho nejde (sken zůstává obrázkem).",
	"ocr.nothingRecognized":
		"Na skenovaných stránkách se nepodařilo rozpoznat žádný text; dokument zůstal beze změny.",
	"ocr.writeFailed":
		"Rozpoznaný text se nepodařilo zapsat; dokument zůstal beze změny.",
	"ocr.checking":
		"Ještě zjišťuji, zda dokument obsahuje skenované stránky; zkuste to za chvíli.",
	"ocr.progress": "Rozpoznávám text: stránka {current} z {total}",
	"ocr.progressDetail": "{label} ({percent})",
	"ocr.cancelled": "Rozpoznávání textu je zrušené; dokument zůstal beze změny.",
	"ocr.failed": "Rozpoznání textu se nepodařilo; dokument zůstal beze změny.",
	"ocr.title.notEditable": "Dokument nejde upravovat.",
	"ocr.title.checking": "Zjišťuji, zda dokument obsahuje skenované stránky…",
	"ocr.title.ready":
		"Rozpoznat text ve skenovaných stránkách ({pages}), aby v nich šlo hledat a kopírovat. Rozpoznaný text je neviditelný a upravit ho nejde.",

	// Hledání a náhledy
	"find.notFound": "Nenalezeno",
	"find.count": "{current} z {total}",
	"thumbnails.page": "Stránka {number}",

	// Navržené názvy souborů (vyjmutí stránek)
	"fileName.pages": "stránky",

	// Podpis (012)
	"toolbar.sign": "Podepsat",
	"toolbar.sign.title": "Vložit podpis do dokumentu",
	"signatureMenu.label": "Podpisy",
	"signatureMenu.add": "Přidat podpis…",
	"signatureMenu.rename": "Přejmenovat podpis {name}",
	"signatureMenu.delete": "Smazat podpis {name}",
	"signatureMenu.full":
		"Uložit jde nejvýš {max} podpisů. Pro nový podpis nejdřív některý smažte.",
	"signatureDialog.title": "Přidat podpis",
	"signatureDialog.text":
		"Vyberte fotku nebo sken podpisu na světlém papíře (PNG nebo JPG). Světlé pozadí se odstraní a podpis se uloží jen v tomto počítači.",
	"signatureDialog.pick": "Vybrat obrázek…",
	"signatureDialog.preview": "Náhled podpisu",
	"signatureDialog.noImage": "Zatím není vybraný obrázek.",
	"signatureDialog.name": "Název",
	"signatureDialog.namePlaceholder": "např. Jan Novák",
	"signatureDialog.save": "Uložit podpis",
	"renameDialog.title": "Přejmenovat podpis",
	"renameDialog.save": "Přejmenovat",
	"signature.nameRequired": "Zadejte název podpisu.",
	"signature.nameTooLong": "Název může mít nejvýš {max} znaků.",
	"signature.nameTaken": "Podpis s názvem „{name}“ už existuje.",
	"signature.notImage": "„{file}“: Soubor není obrázek PNG ani JPG.",
	"signature.tooLarge": "„{file}“: Soubor je pro podpis příliš velký.",
	"signature.unreadable": "„{file}“: Obrázek je poškozený a nedá se načíst.",
	"signature.empty":
		"Na obrázku se nenašel žádný podpis: po odstranění světlého pozadí nic nezbylo. Vyberte fotku tmavého podpisu na světlém papíře.",
	"signature.saved": "Podpis „{name}“ je uložený v tomto počítači.",
	"signature.underField":
		"Na tomto místě je pole formuláře, které může podpis zakrýt. Přesuňte podpis jinam, nebo ho vraťte přes Zpět.",
	"signature.deleteTitle": "Smazat podpis",
	"signature.deleteText":
		"Smazat podpis „{name}“? Z tohoto počítače se odstraní a nepůjde vrátit.",
	"signature.storageFailed":
		"Podpisy se nepodařilo uložit nebo načíst v úložišti prohlížeče.",
	"signature.invalidStored":
		"Některý uložený podpis je poškozený a nedá se použít; ostatní podpisy fungují.",
	"common.delete": "Smazat",

	// Skrytí citlivých údajů (027, vzhled 028)
	"menu.hide": "Skrýt citlivé údaje…",
	"hide.title": "Skrýt citlivé údaje",
	"hide.close": "Zavřít panel",
	"hide.total.one": "Skryje se {count} údaj · {places}",
	"hide.total.few": "Skryjí se {count} údaje · {places}",
	"hide.total.other": "Skryje se {count} údajů · {places}",
	"hide.total.withAreas": "{items} · {areas}",
	"hide.total.onlyAreas": "Začerní se {areas}",
	"hide.total.areas.one": "{count} obdélník",
	"hide.total.areas.few": "{count} obdélníky",
	"hide.total.areas.other": "{count} obdélníků",
	"hide.total.nothing": "Zatím se nic neskryje",
	"hide.text": "Text ke skrytí",
	"hide.text.placeholder": "Přidat text",
	"hide.hint":
		"Označte text na stránce myší, nebo ho sem napište. Program najde i jeho další výskyty.",
	"hide.kind": "Co to je",
	"hide.kind.person": "Jméno",
	"hide.kind.company": "Firma",
	"hide.kind.address": "Adresa",
	"hide.kind.data": "Jiný",
	"hide.label.person": "JMÉNO",
	"hide.label.company": "FIRMA",
	"hide.label.address": "ADRESA",
	"hide.label.data": "ÚDAJ",
	"hide.label.birthNumber": "RODNÉ ČÍSLO",
	"hide.label.companyId": "IČO",
	"hide.label.taxId": "DIČ",
	"hide.label.account": "ÚČET",
	"hide.label.phone": "TELEFON",
	"hide.label.email": "E-MAIL",
	"hide.add": "Přidat",
	"hide.area": "Obdélník",
	"hide.area.hint":
		"Označit na stránce obdélník: podpis, razítko, logo nebo část skenu",
	"hide.area.mouse":
		"Táhněte myší přes místo, které má být černé. Esc označování zruší.",
	"hide.area.keyboard":
		"Šipky obdélník posouvají, se Shiftem mění velikost. Enter ho přidá, Esc zruší.",
	"hide.area.frame":
		"Obdélník na stránce. Šipky ho posouvají, se Shiftem mění velikost, Enter ho přidá, Esc zruší.",
	"hide.areas": "Obdélníky",
	"hide.area.name": "Obdélník {number}",
	"hide.area.hidden": "Začernit obdélník {number} na straně {page}",
	"hide.area.remove": "Odebrat obdélník {number}",
	"hide.scans":
		"Skeny bez textu: {pages}. Program v nich najde údaje, až text rozpozná. Přidá ho do dokumentu, což jde vrátit zpět.",
	"hide.scans.recognize": "Rozpoznat text",
	"hide.list": "Přidané",
	"hide.empty":
		"Jména, firmy a adresy program sám nepozná. Přidejte je, třeba označením na stránce.",
	"hide.reading": "Prohledávám dokument…",
	"hide.reading.cancel": "Zrušit hledání",
	"hide.reading.cancelled": "Hledání je zrušené, seznam není úplný.",
	"hide.reading.again": "Prohledat dokument",
	"hide.suggested": "Našel program",
	"hide.suggested.none":
		"Program nenašel žádné rodné číslo, IČO, DIČ, číslo účtu, telefon ani e-mail.",
	"hide.suggested.more": "Zobrazit další návrhy",
	"hide.tooShort": "Text je moc krátký.",
	"hide.notFound": "Takový text v dokumentu není. Hledají se celá slova.",
	"hide.item.hidden": "Skrýt údaj {text}",
	"hide.item.label": "Štítek pro {text}",
	"hide.item.label.title": "Štítek v kopii",
	"hide.item.willHide": "Skryje se. Kliknutím ho necháte vidět.",
	"hide.item.willStay": "Zůstane vidět. Kliknutím ho skryjete.",
	"hide.item.check": "{count} ke kontrole",
	"hide.item.remove": "Odebrat ze seznamu: {text}",
	"hide.item.remove.title": "Odebrat ze seznamu",
	"hide.item.repeated": "Stejný štítek má i jiný údaj.",
	"hide.item.similar": "Podobné tvary – zkontrolujte",
	"hide.item.places.one": "{count} místo",
	"hide.item.places.few": "{count} místa",
	"hide.item.places.other": "{count} míst",
	"hide.item.places.title": "Místa v dokumentu",
	"hide.item.partly.one": "{hidden} z {count} místa",
	"hide.item.partly.few": "{hidden} ze {count} míst",
	"hide.item.partly.other": "{hidden} z {count} míst",
	"hide.form": "{text} ({count}×)",
	"hide.place.page": "Strana {page}",
	"hide.place.hidden": "Skrýt na straně {page}: {text}",
	"hide.place.more": "Zobrazit další",
	"hide.save": "Uložit kopii…",
	"hide.copy": "Zkopírovat text",
	"hide.progress": "Vytvářím a kontroluji kopii: {percent}",
	"hide.saved": "Kopie „{file}“ je uložená. Otevřený dokument se nezměnil.",
	"hide.pictures":
		"Údaje šly spolehlivě odstranit jen převodem stránky na obrázek s textem. Stránky: {pages}",
	"hide.copied": "Text dokumentu se štítky je ve schránce.",
	"hide.copied.withoutText": "Bez textu jsou stránky: {pages}.",
	"hide.page": "Strana {page}",
	"hide.fileName": "bez údajů",
	"hide.summary.title": "Kopie bez citlivých údajů",
	"hide.summary.items.one": "Skryje se {count} údaj {places}.",
	"hide.summary.items.few": "Skryjí se {count} údaje {places}.",
	"hide.summary.items.other": "Skryje se {count} údajů {places}.",
	"hide.summary.places.one": "na {count} místě",
	"hide.summary.places.few": "na {count} místech",
	"hide.summary.places.other": "na {count} místech",
	"hide.summary.warnings": "Zkontrolujte",
	"hide.summary.visible.one": "Viditelné zůstane {count} místo: {texts}",
	"hide.summary.visible.few": "Viditelná zůstanou {count} místa: {texts}",
	"hide.summary.visible.other": "Viditelných zůstane {count} míst: {texts}",
	"hide.summary.areas.one": "Začerní se {count} obdélník.",
	"hide.summary.areas.few": "Začerní se {count} obdélníky.",
	"hide.summary.areas.other": "Začerní se {count} obdélníků.",
	"hide.summary.withoutText":
		"Stránky bez textu (skeny) nešly prohledat: {pages}",
	"hide.summary.unreadable":
		"Stránky, které program neumí přečíst, převede na obrázek a údaje v nich hledá až pak. Zkontrolujte je v kopii: {pages}",
	"hide.summary.recognized":
		"Text skenu je jen rozpoznaný a program v něm mohl údaj přehlédnout. Stránky: {pages}",
	"hide.summary.samePicture":
		"Obrázek, ve kterém je váš obdélník, je i jinde a tam zůstane vidět. Stránky: {pages}",
	"hide.summary.unknownText":
		"Část textu nejde přečíst, takže ani prohledat, na stránkách: {pages}",
	"hide.summary.pictures":
		"Do obrázků program nevidí; zůstanou, jak jsou, na stránkách: {pages}",
	"hide.summary.onlySuggested":
		"Žádné jméno, firmu ani adresu jste nepřidali. Program je sám nepozná a zůstanou vidět.",
	"hide.summary.leftOut": "V kopii nebude",
	"hide.summary.comments.one": "{count} komentář",
	"hide.summary.comments.few": "{count} komentáře",
	"hide.summary.comments.other": "{count} komentářů",
	"hide.summary.signatures":
		"elektronický podpis (obsahuje jméno a po úpravě by neplatil)",
	"hide.summary.password": "heslo – kopii otevře každý",
	"hide.summary.properties": "popisné údaje, přílohy a skripty",
	"hide.summary.note":
		"Program nemusel najít všechno. Než kopii předáte, projděte si ji.",
	"hide.close.title": "Zahodit označené údaje?",
	"hide.close.text":
		"Z označených údajů ještě nevznikla kopie. Po zavření je program zapomene; dokument zůstane beze změny.",
	"hide.close.discard": "Zahodit",
	"copy.original.title": "Původní soubor nejde přepsat",
	"hide.original.text":
		"„{file}“ je otevřený dokument se skutečnými údaji. Kopii uložte pod jiným názvem.",
	"copy.original.again": "Vybrat jiný název",
	"hide.error.load":
		"Dokument se nepodařilo pro skrytí údajů přečíst. Kopie nevznikla.",
	"hide.error.save":
		"Kopii se nepodařilo vytvořit. Dokument zůstal beze změny.",
	"hide.error.label":
		"Ve štítku „{label}“ je některý ze skrývaných údajů. Přejmenujte ho.",
	"hide.error.unreadable":
		"Obsah některých stránek nejde přečíst, a proto z nich údaje nejdou spolehlivě odstranit. Kopie nevznikla. Stránky: {pages}",
	"hide.error.stillThere":
		"Na straně {page} by v kopii některý z údajů zůstal. Kopie proto nevznikla.",
	"hide.error.stillInFile":
		"Program nedokázal ověřit, že v kopii žádný z údajů nezůstal. Kopie proto nevznikla.",
	"hide.error.clipboard":
		"Text se nepodařilo dát do schránky. Zkuste to znovu.",

	// Vyplňování formulářů (026)
	"form.openList": "Otevřít seznam",
	"form.password":
		"Heslo by v souboru mohl přečíst kdokoli, proto ho program do formuláře nezapisuje.",
	"form.missingCharacters":
		"Tyto znaky program do pole zapsat neumí: {characters}. V poli zůstala původní hodnota.",
	"form.notNumber":
		"Do tohoto pole patří číslo. V poli zůstala původní hodnota.",
	"form.scripts":
		"Některé výpočty nebo kontroly v tomhle formuláři dělá skript. Skripty z dokumentů program kvůli bezpečnosti nespouští, proto výsledky doplňte nebo zkontrolujte sami.",
	"form.scriptButton":
		"Tohle tlačítko spouští skript. Skripty z dokumentů program kvůli bezpečnosti nespouští.",
	"form.button":
		"Tlačítka ve formuláři tu nic neudělají: neodešlou ho ani nevymažou. Vyplněný formulář uložte a pošlete sami, třeba e-mailem.",
	"form.signature":
		"Podepsat certifikátem jde v bezplatném Adobe Readeru. Obrázek svého podpisu vložíte tlačítkem „Podepsat“.",
	"form.locked.fileName": "uzamčeno",
	"form.locked.original":
		"„{file}“ je otevřený formulář, který jde dál vyplňovat. Uzamčenou kopii uložte pod jiným názvem.",
	"form.locked.saved":
		"Uzamčená kopie „{file}“ je uložená: údaje v ní jsou obyčejný text. Otevřený dokument se nezměnil.",
	"form.locked.signed":
		"Elektronický podpis do kopie přejít nemůže, zůstává jen v původním dokumentu.",
	"form.needsAdobe":
		"Tenhle formulář umí ukázat a vyplnit jen Adobe Reader. V dokumentu je místo něj jen stránka s výzvou, aby se v něm otevřel.",
} as const;

export type MessageKey = keyof typeof CS;
