# Změny

Každá dokončená změna se sem zapíše jednou větou z pohledu uživatele. Nejnovější nahoře.

## Nevydáno

Zatím nic.

### 1.6.0 – Více dokumentů v záložkách (M16)

- V jednom okně jde mít otevřených až 10 dokumentů v záložkách. Tlačítko Otevřít, Ctrl+O i přetažení přidají dokument jako novou záložku; víc přetažených souborů se otevře najednou, každý ve své.
- Mezi záložkami přepíná klik, Ctrl+Tab a Ctrl+Shift+Tab; zavře je křížek, Ctrl+W nebo prostřední tlačítko myši. U neuložených změn se program nejdřív zeptá.
- Každý dokument si po návratu pamatuje místo, přiblížení, výběr stránek, historii Zpět/Znovu, hledání i rozpracované skrývání údajů.
- Soubor, který už je otevřený, se neotevře podruhé: program ukáže jeho záložku.
- PDF nebo obrázek otevřený z Průzkumníku se přidá jako záložka do okna běžícího programu a okno se ukáže; dřív se otevřelo další okno. Když program zrovna pracuje, třeba rozpoznává text, soubor počká a otevře se potom.
- Zavření okna s neuloženými změnami se ptá na jeden dokument po druhém (Uložit / Neukládat / Zrušit); dřív šlo okno jen zavřít bez uložení. Zrušit nechá otevřené všechno.
- Když se dokument změní při otevřeném hledání (úprava textu, otočení stránky, Zpět…), nalezená místa zůstanou zvýrazněná, počet se opraví a stránka se nepohne; dřív zvýraznění zmizelo. Po opravě nalezeného slova vede Enter na další výskyt a žádný nepřeskočí.
- Při psaní do řádku, odstavce nebo nového textu dvojklik označí celé slovo a trojklik celý řádek nebo odstavec; dřív se neoznačilo nic.
- Dvojklik v celém programu (na stránce, v polích formuláře i v hledání) označí jen slovo, bez mezery za ním. Označí ho i tehdy, když trefí konec posledního písmene; dřív se místo slova označila jen mezera nebo tečka za ním.

### 1.5.0 – Úprava celého odstavce (M5)

- Dvojklik v režimu „Upravit text“ upraví celý odstavec, ne jen řádek: text se při psaní sám zalamuje a po potvrzení (Ctrl+Enter nebo klik mimo) se přelije do řádků se stejným písmem, zarovnáním a odsazením. Slova, kterých se změna netýká, si nechají svůj vzhled, třeba tučné písmo.
- Alt a dvojklik upraví jako dosud jen jeden řádek. Nadpisy, adresy a buňky tabulky se po řádcích upravují dál.
- Když se odstavec prodlouží přes text nebo obrázek pod ním nebo přes okraj stránky, program na to upozorní; obsah pod ním se neposouvá.
- Když se jeden řádek přepíše na text, který se nevejde na stránku, program upozorní, že jeho konec není vidět.
- Přidaný text s více řádky se dvojklikem upraví celý najednou: řádky jdou přepsat, přidat i smazat a písmo, barva, podtržení i místo zůstanou. Jeden řádek z něj upraví Alt a dvojklik.
- Text přidaný na otočené stránce jde také upravit dvojklikem; dřív šel jen přesunout nebo smazat.
- Opraveno: dvojklik na přidaný text, který leží přes text dokumentu, otevře přidaný text, ne ten původní.
- Opraveno: znaky, které nemá žádné z písem programu (třeba → nebo ✓), se při úpravě a přidání textu zapsaly prázdné a bez upozornění. Teď program řekne, které to jsou, dokument nezmění a napsaný text nechá v poli k opravě.
- Opraveno: znak jako ≤ nebo → mohl z upravovaného řádku zmizet, když jiný napsaný znak potřeboval náhradní písmo; teď zůstane v původním písmu.
- Po úpravě řádku si slova, kterých se změna netýká, nechají přesně svůj vzhled: kapitálky, tvary číslic, rozestupy písmen i mezery řádku zarovnaného do bloku.
- Opraveno: řádek, před kterým stála samostatná jinak velká mezera, se po úpravě zvětšil nebo zmenšil podle ní.
- Opraveno: stránka s tisíci kusy textu nulové velikosti na několik sekund zdržela úpravu textu.
- Program běží na Electronu 45.8.3 s dalšími bezpečnostními opravami zabudovaného prohlížeče.

### 1.4.0 – Vyplňování formulářů, přehlednější skrývání údajů a bezpečnostní opravy (M22, M23)

- Formulář s vyplňovacími poli jde vyplnit přímo v programu: stačí kliknout do pole a psát, zaškrtnout políčko nebo vybrat ze seznamu. Česká písmena se zapíšou správně a po uložení jsou údaje vidět i v jiných programech.
- Pole k vyplnění jsou na obrazovce světle podbarvená a povinná mají červený okraj; podbarvení jde vypnout v nabídce „⋯ → Zvýraznit pole formuláře“.
- Zpět a Znovu vrací vyplněná pole jedno po druhém a ukážou, kde se to stalo.
- Klávesa Tab přejde na další pole formuláře a Shift+Tab na předchozí, i na jiné stránce; mezerník zaškrtne políčko.
- Součty a další běžné výpočty ve formuláři (součin, průměr, nejmenší a nejvyšší hodnota) spočítá program sám a čísla ukáže s měnou a desetinnými místy, jak to formulář předepisuje.
- Skripty uvnitř dokumentů program kvůli bezpečnosti záměrně nikdy nespouští. Když je formulář potřebuje k výpočtu nebo kontrole, program na to upozorní a výsledek jde doplnit ručně.
- Po kliknutí na tlačítko ve formuláři nebo na místo pro elektronický podpis program řekne, co s ním.
- U formuláře, který umí ukázat jen Adobe Reader, to program řekne hned po otevření.
- Vyplněný formulář jde uložit jako uzamčenou kopii („⋯ → Uložit uzamčenou kopii…“): údaje jsou v ní běžný text stránky a pole ani skripty v ní nejsou. Otevřený formulář zůstane, jak byl, a jde dál vyplňovat.
- Úvodní obrazovka zmiňuje i vyplnění formulářů.
- Panel „Skrýt citlivé údaje“ je jednodušší a přehlednější: každý údaj má jeden řádek s ikonou, štítkem a počtem míst a nahoře je vidět, kolik se toho skryje. Podobné tvary, přejmenování štítku a jednotlivá místa se ukážou po kliknutí na řádek.
- Skrývané údaje mají v panelu i na stránce barvu podle druhu: jména fialovou, firmy zelenou, ostatní modrou a podobné tvary ke kontrole oranžovou.
- Údaj rozdělený do dvou řádků má v uložené kopii jen černé pole se štítkem; prázdné černé pole ve druhém řádku už nezůstane.
- Kliknutí na vyznačené místo na stránce ukáže jeho údaj v panelu a kliknutí na oko v panelu ukáže dané místo v dokumentu.
- Program běží na aktualizovaném Electronu 45.8.2 s bezpečnostními opravami zabudovaného prohlížeče; aktualizované jsou i nástroje pro sestavení a testy.
- Opraveno: „Skrýt citlivé údaje“ nevidělo vyplněné hodnoty ve formulářích, které jejich kreslení nechávají na čtečce; nešly skrýt a v kopii chyběly.
- Opraveno: když přidaný text ležel přes vložený podpis, klávesa Delete smazala podpis místo vybraného textu.
- Opraveno: po změně jazyka zůstaly štítky už přidaných údajů v původním jazyce (např. [JMÉNO 1] místo [NAME 1]).

### 1.3.0 – Skrytí citlivých údajů, vlastnosti dokumentu, vyplněná pole a komentáře (M19–M21)

- Nové „⋯ → Skrýt citlivé údaje…“: označte jméno, firmu, adresu nebo jiný údaj a program najde všechna místa v dokumentu, i jméno v jiném pádu nebo samotné příjmení. Uloží kopii, ve které jsou místo údajů štítky (např. [JMÉNO 1]), třeba pro předání AI modelu. Otevřený dokument se nezmění.
- Rodná čísla, IČO, DIČ, čísla účtů (i IBAN), telefony a e-maily v něm program navrhne ke skrytí sám, i v různých zápisech nebo rozdělené na dva řádky; co má zůstat vidět, jen odškrtnete.
- Podpis, razítko, logo nebo část skenu v něm označíte obdélníkem (myší i z klávesnice). V kopii je místo černé přímo v obrázku a to, co pod ním bylo, v souboru není.
- U skenu program nejdřív nabídne rozpoznat text; potom v něm údaje najde a začerní je i v obrázku.
- Stránku, ze které údaj nejde spolehlivě vyříznout, program v kopii převede na obrázek s textem, který jde dál hledat a kopírovat, a řekne, která to je.
- Text dokumentu se štítky místo údajů jde také rovnou zkopírovat do schránky.
- Kopie bez údajů se před uložením znovu přečte; když by v ní některý údaj zůstal, program ji neuloží a řekne proč.
- Nové „⋯ → Vlastnosti dokumentu…“ (Ctrl+D): název, autor, předmět a klíčová slova jdou přepsat, vidět je i program, ve kterém dokument vznikl, data, počet stránek, velikost a verze PDF.
- Nové „Odstranit skryté údaje…“ ve vlastnostech dokumentu: ukáže, jaké popisné údaje, přílohy a skripty v PDF jsou, a najednou je odstraní, třeba před odesláním někomu cizímu. Jde to vrátit přes Zpět.
- „Odstranit skryté údaje“ smaže i údaje uvnitř fotek JPG, např. datum a místo pořízení a typ fotoaparátu. Fotka sama se nezmění.
- Vyjmuté a rozdělené soubory si nechají název, autora a další popisné údaje původního dokumentu.
- Vyplněná pole formulářů, zaškrtnutá políčka a komentáře (zvýraznění, text na stránce, kresby, razítka, poznámky) jsou teď na stránce vidět stejně jako v Adobe Readeru; dřív je ukazoval jen náhled stránky. Jsou jen ke čtení.
- Po najetí myší na ikonu poznámky nebo na okomentovaný text se ukáže autor a text komentáře.
- Dvojklik na pole formuláře nebo na text komentáře v režimu Upravit text řekne, že ho jde změnit v Adobe Readeru.
- Když přidáte text nebo podpis na místo, kde je pole formuláře, program upozorní, že ho pole může zakrýt.
- Úvodní stránka zmiňuje i skrytí citlivých údajů.
- Opraveno: ve skenu s rozpoznaným textem se některá slova překrývala, takže nešla přesně označit.
- Opraveno: kliknutí pro přidání textu nebo podpisu hned po Zpět nebo jiné úpravě se občas ztratilo.
- Opraveno: po smazání stránky zůstal v souboru skrytě název vrstvy, kterou používala jen ona.
- Opraveno: v PDF z některých programů (např. některé faktury) skončil přepsaný řádek na špatném místě, překryl jiný text nebo Adobe Reader při otevření hlásil „Na této stránce existuje chyba“.

### 1.2.5 – Soukromí, přesnější úprava textu a ochrana rozdělané práce

- Opraveno: text rozepsaný v poli se neuložil a zavření programu se na něj nezeptalo. Uložit, Uložit jako i Ctrl+S teď rozepsaný text nejdřív potvrdí a pak uloží; při zavření nebo otevření jiného souboru se program zeptá.
- Opraveno: vyjmuté a rozdělené PDF mohlo skrytě obsahovat i stránky, které jste nevybrali (když na ně vedl odkaz), a údaje z jejich formulářů. Soubory vytvořené ve starší verzi opraví jen nové vyjmutí nebo rozdělení z původního dokumentu.
- Opraveno: po smazání stránky zůstaly v uloženém souboru údaje vyplněné do jejích formulářových polí.
- Opraveno: odkazy mezi stránkami (např. v obsahu) vedly po vyjmutí, rozdělení nebo vložení PDF na nesprávnou stránku.
- Opraveno: přesunutá nebo vložená stránka mohla v některých dokumentech změnit velikost, otočení i písmo.
- Opraveno: po přepsání řádku mohl starý text zůstat v souboru ve skrytém popisku pro kopírování a předčítání.
- Opraveno: když se uložení nebo jiná akce nečekaně nepovedla, program nic neřekl; teď ukáže chybu.
- Opraveno: otevření jiného souboru během dlouhé úpravy přeskočilo dotaz na neuložené změny a starý dokument se mohl ukázat přes nový.
- Opraveno: dokument s mimořádně dlouhým seznamem údajů nešel uložit.
- Opraveno: po přepsání tučné nebo obyčejné části řádku se zbytek řádku posunul a texty se mohly překrýt; okolní text teď zůstane na svém místě.
- Opraveno: v PDF z některých programů (např. LaTeX) byla slova v poli slepená bez mezer a tak se i zapsala.
- Opraveno: sousední buňky tabulky s čarami se upravovaly jako jeden řádek a část textu mohla zmizet; teď se každá buňka upravuje zvlášť.
- Opraveno: barevná část řádku po přepsání změnila barvu; části různých barev se teď upravují zvlášť, stejně jako tučné.
- Opraveno: přepsaný řádek se v některých dokumentech o kousek posunul.
- Opraveno: text nakreslený dvakrát (napodobené tučné písmo) se přepsal jen jednou a starý zůstal vidět pod novým.
- Opraveno: kapitálky a nápisy s rozestupy mezi písmeny si po přepsání nechají svůj vzhled a řecká písmena v písmu Symbol se v poli neukazují jako latinka.
- Opraveno: v některých písmech se místo znaku, který písmo nemá, mohl nakreslit jiný; teď se použije náhradní písmo.
- Opraveno: po smazání stránky a ve vyjmutém nebo rozděleném PDF mohly v některých dokumentech skrytě zůstat obrázky, písma a popisky jiných stránek. Soubory vytvořené ve starší verzi opraví jen nová úprava původního dokumentu.
- Opraveno: rychlý dvojí stisk Delete smazal kromě vybraných stránek i další.
- Opraveno: soubor, který nejde přečíst (např. ho drží jiný program), se při otevírání nebo vkládání tiše přeskočil; teď program řekne, který to je, a ostatní soubory zpracuje.
- Opraveno: se smazanou stránkou zmizí i její záložka; dřív v souboru zůstal její název. Záložka, pod kterou patří i jiné stránky, zůstane.
- Opraveno: v PDF, které uvádí stejnou stránku dvakrát, byla po smazání nebo přesunu jedné z nich druhá nečitelná.
- Opraveno: dokument PDF/A (formát pro archivaci) nešel uložit s heslem. Program teď předem upozorní, že s heslem přestane být PDF/A, a po souhlasu ho uloží.
- Opraveno: po přepsání řádku mohl starý text zůstat ve skrytém popisku kolem vložené části stránky (např. v PDF z PowerPointu).
- Opraveno: malé PDF schválně sestavené tak, aby se jeho obsah kreslil pořád dokola, zablokovalo okno programu.
- Opraveno: podpis vložený na stránku, která se právě mazala, skončil na následující; teď zůstane u kurzoru a vloží se dalším kliknutím.
- Opraveno: rámeček vybraného podpisu zůstal po Zpět na místě, kde už podpis nebyl.
- Opraveno: Ctrl+Z a další zkratky fungovaly i pod otevřeným oknem (např. Rozdělit) a provedly se po jeho zavření.
- Opraveno: po nečekané chybě při přidávání textu další kliknutí už pole neotevřelo.
- Opraveno: soubor s velmi dlouhým názvem (asi od 214 znaků) nešel uložit.
- Opraveno: vrstva, která je v PDF vypnutá (např. interní poznámka nebo jiná jazyková verze), se po vyjmutí, rozdělení nebo vložení stránky ukázala. Teď zůstane vypnutá a její text se nenabízí k úpravě. Soubory vytvořené ve starší verzi opraví jen nové vyjmutí, rozdělení nebo vložení z původního dokumentu.
- Opraveno: přepsání řádku změnilo vzhled jeho zesvětlených, zúžených nebo zvýšených částí; ty se teď upravují zvlášť.
- Opraveno: zavření okna během rozpoznávání textu, rozdělení nebo jiné práce se nezeptalo a výsledek se ztratil; teď se program zeptá.
- Opraveno: po smazání, přesunu nebo vložení stránek patřila vlastní čísla stránek (např. i, ii, A-1, ukazuje je třeba Adobe Reader) k jiným stránkám.
- Opraveno: v dlouhých dokumentech s hustým textem okno po otevření i po každé úpravě na chvíli zamrzlo.
- Opraveno: vložený odkaz nebo poznámka mohly mít při předčítání popis z jiného místa dokumentu.
- Když část přidaného textu skončí mimo stránku, program na to upozorní.
- Zpět u velkých souborů nezabere tolik paměti: do 20 MB si dál pamatuje nejméně 50 kroků, u větších méně (u 100 MB asi 10).
- Když okno programu spadne, program to řekne a nabídne nové načtení; dřív zůstalo prázdné. Uložený soubor je odolnější proti výpadku proudu.
- Hláška u naskenovaného textu odkáže na „Rozpoznat text“ místo tvrzení, že to program neumí.
- Přidávaný text převezme velikost a barvu přednostně od textu vedle, ne od nadpisu nad ním.
- Vyjmuté a rozdělené soubory už neobsahují název použité knihovny ani datum vytvoření a heslo zadané při otevření souboru nezůstává v zavřeném okně.

### 1.2.4 – Bezpečnější uložení s heslem a další opravy

- Opraveno: při uložení s heslem přestaly u některých dokumentů fungovat odkazy a poznámky a jejich text šel ze souboru přečíst i bez hesla. Text a obrázky na stránkách byly chráněné vždy. Soubory uložené s heslem ve starší verzi opraví jen nové uložení z původního dokumentu.
- Opraveno: soubor s heslem po otevření a uložení ztratil název, autora a další údaje o dokumentu.
- Opraveno: přepsat text jde i v písmech s dalším neobvyklým zápisem tabulky znaků a na stránkách s neobvykle zapsaným drobným obrázkem.
- Opraveno: skok na jinou stránku hned po úpravě se u dlouhých dokumentů mohl vrátit zpět na původní místo.
- Opraveno: přidaný text, podpis a rozpoznaný text se v některých dokumentech vložily na jiné místo a v jiné velikosti (stránka po sobě nechávala „zapnuté“ zvětšení nebo posun).
- Opraveno: přepsání textu odmítalo stránky s některými drobnými obrázky zapsanými přímo v obsahu stránky a řádky v písmech s neobvykle zapsanou tabulkou znaků.
- Opraveno: u poškozených dokumentů mohla úprava textu skončit nečekanou chybou; teď program řekne, že stránku nejde přečíst.

### 1.2.3 – Uložený soubor bez skrytého obsahu a další opravy

- Opraveno: po přepsání řádku zůstával původní text skrytě v uloženém souboru a po smazání stránky i její obsah; šlo je z něj vytáhnout nástroji na PDF. Uložený soubor teď obsahuje jen to, co dokument opravdu používá.
- Opraveno: po přepsání řádku na stránce s vloženým podpisem už podpis nešel posunout ani smazat.
- Opraveno: Home, End a Ctrl+Z při psaní přidaného textu skočily na první nebo poslední stránku, nebo vrátily předchozí úpravu dokumentu; teď pracují v poli.
- Opraveno: rozpoznaný text na otočené stránce ležel napříč slovy, takže hledání ukazovalo špatné místo.
- Opraveno: dotaz při zavření s neuloženými změnami a název dialogu Otevřít byly v jazyce Windows, ne v jazyce zvoleném v programu.

### 1.2.2 – Opravy zobrazení

- Opraveno: u dokumentu s úzkými a širokými stránkami se po posunu do strany pohled sám vracel zpět, takže pravá část široké stránky nešla prohlédnout (chyba verze 1.2.1).
- Opraveno: „Celá stránka“ (Ctrl+0) někdy přizpůsobila zobrazení sousední stránce místo té, jejíž číslo je nahoře.
- Opraveno: po zmenšení okna mohlo číslo stránky nahoře ukazovat stránku, která už v okně nebyla vidět.

### 1.2.1 – Opravy zobrazení a psaní do řádku

- Opraveno: „Na šířku“ u dokumentu s různě širokými stránkami (např. fotky různých velikostí) někdy zobrazení několikanásobně zvětšilo – po volbě z nabídky, po změně velikosti okna i po úpravě stránek.
- Opraveno: v režimu „Upravit text“ se v okně užším než asi 1240 bodů nevešla nabídka „⋯“ do okna. Číslo verze se v užším okně skryje (je v „⋯ → O programu“) a popisky tlačítek zmizí o něco dřív.
- Opraveno: změna velikosti okna nebo přiblížení při psaní do řádku hlásila „Akce se nepovedla“; teď se napsaný text uloží.
- Opraveno: dvojklik na další řádek hned po úpravě předchozího otevřel pole, které vzápětí zmizelo.
- Opraveno: číslo stránky nahoře po Zpět nebo po změně přiblížení někdy neodpovídalo stránce v okně.
- Opraveno: End nebo klik na náhled těsně po úpravě stránek mohly vyvolat chybovou hlášku.
- Opraveno: po otočení stránky nebo po Zpět v dokumentu s různě velkými stránkami zobrazení někdy skočilo na jinou stránku, nebo ukázalo prázdné šedé okno.

### 1.2.0 – Obrázky do PDF (M17)

- Fotky a skeny JPG a PNG jde vložit do dokumentu jako nové stránky (Vložit → Z obrázku…, i pravým tlačítkem na náhledu) nebo z nich udělat nové PDF (Otevřít, Ctrl+O, přetažení do okna, „Otevřít v programu“ v Průzkumníku); stránka A4 nebo podle obrázku, velké fotky se zmenší na kvalitu pro tisk a fotky z mobilu se natočí správně.
- „Na šířku“ se u dokumentu s různě širokými stránkami (např. fotky na výšku i na šířku) počítá podle nejširší stránky: přiblížení po otočení stránky ani při změně velikosti okna neskáče, nic nepřetéká okno a obraz neproblikává.
- Stránky v dokumentu mají viditelný okraj a větší mezeru, takže fotky bez okrajů ani bílé stránky nesplývají do jedné.
- Úvodní stránka ukazuje i novější funkce: doplnění textu, PDF z fotek a obrázků a vložení podpisu.
- Opraveno: když je v okně vidět víc stránek najednou (třeba různě velké fotky), číslo stránky a označený náhled se při posouvání mění správně a dojdou až k poslední stránce.
- Opraveno: klávesa End nebo skok na stránku hned po otevření dlouhého dokumentu se občas ztratily a dokument zůstal na první stránce.

### 1.1.1 – Údržba knihoven

- Program běží na aktualizovaném Electronu 45.6.1 s bezpečnostními opravami zabudovaného prohlížeče; aktualizované jsou i nástroje pro sestavení a testy (opravy bezpečnostních chyb ve vývojovém serveru).

### 1.1.0 – Přidání textu (M18)

- Do PDF jde dopsat nový text, třeba jméno a adresu do formuláře: v režimu „Upravit text“ tlačítko **Přidat text**, klik na místo na stránce, psaní (Enter = nový řádek) a Ctrl+Enter nebo klik mimo pole; text se zapíše přímo do stránky jako běžný text.
- U pole pro nový text je lišta formátu: písmo (bezpatkové, patkové nebo písmo dokumentu, které má všechny napsané znaky), velikost, barva, tučné (Ctrl+B), kurzíva (Ctrl+I) a podtržení (Ctrl+U), které se po opravě textu dvojklikem přizpůsobí nové délce textu a se smazaným textem zmizí; písmo i velikost jsou pole se šipkou a stejně vypadajícím seznamem; výchozí písmo, velikost a barva se převezmou z nejbližšího textu na stránce.
- Text, který program upravit neumí (písmo Type3, kde je každé písmeno kresba — např. PDF „vytištěné“ z prohlížeče), se v režimu „Upravit text“ orámuje červeně s vysvětlením, místo aby se nic nedělo.
- Přidaný text jde v režimu „Upravit text“ přesunout tažením (Esc během tažení přesun zruší) a po kliknutí smazat klávesou Delete, i po uložení a znovuotevření dokumentu.

### 1.0.1 – Oprava značky verze

- Opraveno: verze z Microsoft Storu u čísla verze (v liště a v „⋯ → O programu“) chybně ukazovala „(rozpracovaná)“.

### 1.0.0 – Zveřejnění (M15)

- První veřejná verze: zdrojový kód na GitHubu pod licencí GPL-3.0-or-later (vydavatel Hrabatko) a balíček pro Microsoft Store s vlastní ikonou, dlaždicemi a nabídkou „Otevřít v programu“ pro PDF.
- Interní názvy úložiště nastavení a podpisů se změnily (verze ze Storu začíná s čistými daty): rozpracovaná verze po aktualizaci začne s výchozím vzhledem, jazykem a bez uložených podpisů.
- Nová položka „⋯ → O programu“: verze, vydavatel, licence programu (GPL-3.0-or-later) a licence použitých knihoven, písem a dat.
- Opraveno: přetažení náhledu stránky přes dokument krátce po otevření nebo po úpravě už nevyvolá hlášku „Akce se nepovedla“.

### 0.12.1 – Neuložené změny (M14)

- Tlačítko Uložit je šedé, dokud v dokumentu není co uložit, a po změně se zvýrazní modře; Ctrl+S bez změn nic neudělá (Uložit jako jde vždy).

### 0.12.0 – Program pro Windows (M13)

- Instalátor `Pentimento PDF X.Y.Z.msi` (sestaví ho `sestavit-instalator.cmd`) nainstaluje program jen pro vás, bez práv správce: zástupci v nabídce Start a na ploše, „Otevřít v programu“ u PDF v Průzkumníku (výchozí program pro PDF se nemění) a odinstalace v Nastavení → Aplikace, která nechá podpisy a nastavení. Projde i přes zapnuté Inteligentní řízení aplikací ve Windows.
- Instalace přes Chrome jako aplikace je zrušená (položka „Nainstalovat jako aplikaci…“ zmizela); nahrazuje ji instalátor programu.
- Když se akce se souborem nepovede (např. se neotevře dialog), aplikace to ohlásí hláškou místo toho, aby se nic nestalo.
- V programu se soubory otevírají a ukládají přes dialogy Windows; Ctrl+S uloží zpět bez dotazu na povolení, funguje i přetažení, Uložit jako, Vyjmout a Rozdělit do složky. Další spuštění programu se souborem ho otevře v novém okně.
- `spustit.cmd` otevírá Pentimento PDF jako samostatný program — bez Chrome a bez okna serveru (rozpracovaná verze).

### 0.11.0 – Instalace (M12)

- Nainstalovaná aplikace je v Průzkumníku v nabídce „Otevřít v programu“ u souborů PDF; každý soubor se otevře ve vlastním okně a Ctrl+S ho uloží zpět.
- Nainstalovaná aplikace nabídne novou verzi oznámením „Je k dispozici verze … – Načíst“ (s dotazem na uložení změn); rozpracovaná verze má u čísla značku „(rozpracovaná)“, i v liště.
- Nová ikona aplikace a možnost nainstalovat Pentimento PDF z Chrome jako aplikaci (nabídka „⋯ → Nainstalovat jako aplikaci…“): vlastní okno, ikona v nabídce Start a běh bez `spustit.cmd` i bez internetu.

### 0.10.1 – Pentimento PDF a drobnosti

- Při rozdělení a v oznámeních jsou správné tvary podle počtu („1 soubor“, „3 soubory“, „5 souborů“, „Dokument má 3 stránky“), i anglicky („1 file“).
- Při tažení podpisu se s rámečkem posouvá i obrázek podpisu.
- Úprava textu, podpisu a rozpoznání textu je ve velkém dokumentu o něco rychlejší.
- Aplikace má jméno **Pentimento PDF** (v titulku okna, v liště a v README); uložené podpisy, vzhled a jazyk zůstávají.

### 0.10.0 – Podpis (M11)

- Příprava podpisů: tlačítkem Podepsat jde z fotky nebo skenu podpisu připravit podpis bez pozadí papíru a pojmenovat ho; aplikace si pamatuje až 10 podpisů jen v tomto počítači a jde je přejmenovat a smazat. Vybraný podpis se vloží kliknutím na stránku; do uložení jde posunout, zvětšit nebo zmenšit a smazat (i přes Zpět/Znovu); při uložení se stane pevnou součástí stránky.

### 0.9.0 – Angličtina (M10)

- Aplikace umí anglicky: jazyk se zvolí podle Windows a v nabídce „⋯“ jde přepnout (Čeština / English / Podle systému); přeložené je celé rozhraní včetně dialogů a hlášek, v angličtině se i procenta píší bez mezery („125%“) a vyjmuté stránky dostanou název `…_pages_2-4.pdf`.

### 0.8.0 – Vzhled (M9)

- Opraveno: při posouvání dokumentem jde výběr v panelu náhledů s aktuální stránkou (dřív zůstávala vybraná první stránka a úpravy stránek se týkaly jí); ručně vybrané stránky zůstanou.
- Nový vzhled ve stylu Windows 11 (barvy, písmo, tlačítka, dialogy) a tmavý režim, který se zapne automaticky podle nastavení Windows.
- Zprávy se ukazují jako oznámení vpravo dole (informace samy zmizí, chyby zůstanou) a bez otevřeného dokumentu je úvodní plocha s tlačítkem Otevřít a přehledem funkcí.
- Nová lišta s ikonami ve skupinách; méně časté akce (Uložit jako, Rozdělit, Heslo…, volby přiblížení) a volba vzhledu Světlý / Tmavý / Podle systému jsou v nabídce „⋯“. Lišta se vejde i do užšího okna, chráněný dokument má v liště ikonu zámku.

### 0.7.0 – Hledání ve skenech (M8)

- Neviditelný text (typicky rozpoznaný text skenu) v režimu „Upravit text“ nejde upravit a aplikace řekne proč — úprava by změnila jen text pro hledání, ne to, co je vidět.
- Rozpoznávání textu ukazuje průběh a jde zrušit.
- Tlačítko „Rozpoznat text“: u naskenovaných stránek bez textu rozpozná text (čeština, angličtina, bez internetu) a přidá neviditelnou textovou vrstvu, takže ve skenu jde hledat (Ctrl+F) a text najde i jiný program; u dokumentu bez skenů je tlačítko neaktivní a vysvětlí proč.

### 0.6.0 – Zpět/Znovu ukáže místo změny (M7)

- Opraveno: přiblížení „Na šířku“ a „Celá stránka“ se po změně velikosti okna přizpůsobí hned (jako v Adobe Readeru), ne až po úpravě textu.
- Zpět a Znovu ukážou, co se změnilo: dokument se posune na dotčený řádek nebo stránku a krátce je zvýrazní žlutě; u hesla aplikace oznámí, co se vrátilo.

### 0.5.0 – Text ve vnořených objektech (M6)

- Aplikace se spouští dvojklikem na `spustit.cmd`: otevře se v Chrome ve vlastním okně, bez terminálu a psaní adresy.
- Dokumentace projektu uvedena do pořádku: opravené formátování, odškrtnutá kritéria hotových specifikací 003 a 004; kontrola kvality zase prochází.
- Projekt má místní historii verzí (git): každý ověřený krok se uloží jako verze a k libovolné se jde vrátit; nic se nikam neodesílá.
- Text uvnitř vnořených objektů stránky (typicky snímky z PowerPointu s diagramy) jde upravit stejně jako ostatní text; když se stejný objekt opakuje (např. na více stránkách), změní se jen místo, kde uživatel upravuje.
- Když je nový text delší, než kolik místa má objekt stránky, ve kterém leží, aplikace upozorní, že část textu nemusí být vidět.
- Opraveno: po úpravě textu a po Zpět/Znovu se zobrazení posunulo na začátek stránky a upravený řádek mohl zmizet z obrazu; teď zůstává přesně na stejném místě.
- Opraveno: u PDF z PowerPointu se po úpravě textu mohla nově použitá písmena (např. „Z“, „K“) kreslit přes sebe; aplikace teď v takovém případě použije náhradní písmo.

### 0.4.0 – Přepsání textu, etapa 1 (M4)

- Režim „Upravit text“: dvojklik na řádek ho změní v pole přímo na stránce; Enter nebo klik mimo potvrdí, Esc zruší.
- Starý text se ze souboru opravdu odstraní a nový se zapíše na stejné místo stejným písmem, velikostí a barvou; hledání a kopírování najdou jen nový text.
- Když písmo dokumentu nějaký znak nemá, řádek se zapíše podobným náhradním písmem (Noto Sans / Noto Serif) a aplikace na to upozorní.
- Řádky, které upravit nejde, aplikace pozná a řekne proč; úpravu textu jde vrátit přes Zpět a zaheslovaný dokument se uloží se stejným heslem.
- Opraveno: u PDF z tiskového ovladače Windows mohlo po úpravě textu některé písmeno zmizet (písmo ho ve skutečnosti nemělo); aplikace teď tvar znaku v písmu ověří a jinak použije náhradní písmo.
- U PDF z PowerPointu se řádek upravuje celý, ne po jednotlivých slovech; text ve vnořeném objektu stránky (např. diagram ze snímku) se orámuje červeně a aplikace řekne, že ho zatím upravit nejde.
- Dvojklik na sken nebo jiný obrázek v režimu „Upravit text“ vysvětlí, že text v obrázku upravit nejde (bylo by potřeba rozpoznání textu, které aplikace nedělá).

### 0.3.0 – Heslo (M3)

- Tlačítkem Heslo… jde dokument zamknout heslem pro otevření (AES-256, aspoň 6 znaků), heslo změnit nebo odstranit; změna se uloží s Ctrl+S a jde vrátit přes Zpět.
- Zaheslovaný dokument se po úpravách uloží se stejným heslem; soubory z Vyjmout a Rozdělit dostanou stejné heslo.
- Tlačítko „🔒 Chráněno heslem“ ukazuje, že se dokument uloží s heslem.

### 0.2.0 – Stránky a soubory (M2)

- Vlevo je panel s náhledy stránek; stránky jde vybírat klikem, Ctrl+klikem, Shift+klikem a Ctrl+A.
- Stránky jde otočit, smazat, přeřadit přetažením, vložit z jiného PDF a vyjmout do nového souboru — tlačítky nad panelem i pravým tlačítkem myši.
- Úpravy jde vracet a opakovat (Ctrl+Z, Ctrl+Y), nejméně 50 kroků.
- Ctrl+S uloží do původního souboru, Ctrl+Shift+S pod novým názvem; neuložené změny označí hvězdička v titulku a aplikace se na ně zeptá před otevřením jiného souboru.
- Upozornění před uložením podepsaného dokumentu (podpis přestane platit) a zaheslovaného dokumentu (uloží se zatím bez hesla).
- Sloučení souborů: vložit další PDF do otevřeného a uložit jako nový soubor.
- Rozdělení dokumentu po stránkách, po N stránkách nebo podle rozsahů do vybrané složky.

### 0.1.0 – Prohlížení (M1)

- PDF jde otevřít tlačítkem Otevřít (Ctrl+O) nebo přetažením z Průzkumníku; v okně je vždy jeden dokument, jeho název je v titulku karty.
- Stránky se plynule posouvají kolečkem i klávesami; ukazatel „3 / 12“ umí skočit na zadanou stránku.
- Přiblížení tlačítky, Ctrl+plus/minus, Ctrl+kolečkem (10–800 %) a volby Celá stránka, Na šířku, 100 %.
- Text jde vybrat a zkopírovat; Ctrl+F hledá v dokumentu (bez ohledu na velikost písmen, s rozlišením diakritiky).
- Zaheslované PDF se otevře po zadání hesla; poškozený soubor nebo soubor, který není PDF, ukáže srozumitelnou českou chybu.
- Soubory nikdy neopouštějí počítač (žádné síťové požadavky mimo aplikaci).

### 0.0.1 – Základ (M0)

- Prázdná aplikace se spustí v Chrome (`npm.cmd run dev`) a ukáže název a verzi; kontroly kvality a testy se spouštějí jedním příkazem (`npm.cmd run verify`).
- Zvoleny technologie: aplikace v Chrome, TypeScript, pdf.js a @cantoo/pdf-lib.

- Založena šablona projektu: pravidla pro Claude Code, specifikace a dokumentace.
