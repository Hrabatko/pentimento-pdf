# 024 – Osnova dokumentu a odkazy

- **Stav:** navrh
- **Priorita:** P2
- **Závisí na:** 002 (prohlížení), 003 (stránky a panel náhledů), 023 (zobrazení polí a komentářů)

## Cíl

Rychle se pohybovat v dlouhém dokumentu: podle kapitol a podle odkazů v textu. Dnes program osnovu nezobrazuje a odkazy na stránce nefungují, takže se musí listovat nebo psát číslo stránky.

## Popis

Levý panel dostane přepínač **Náhledy | Osnova**. Osnova je seznam kapitol uložený v dokumentu; Adobe Reader ji česky označuje jako „Záložky“. Tady se jmenuje „Osnova“, aby se nepletla se záložkami oken (015). Kliknutím na kapitolu se dokument posune na její místo.

**Odkazy** na stránce fungují kliknutím. Odkaz na jiné místo dokumentu tam skočí. Webový odkaz ukáže celou adresu a teprve po potvrzení ji otevře v prohlížeči uživatele. Program sám se k internetu dál nepřipojuje.

## Akceptační kritéria

Kritéria označená **(A)** nejsou z odpovědí vlastníka, ale z chování Adobe Readeru/Acrobatu (pravidlo 4 v `CLAUDE.md`); vlastník je schvaluje spolu se specifikací.

### Osnova

- [ ] Levý panel má přepínač „Náhledy“ a „Osnova“. Po otevření dokumentu jsou vždy vidět náhledy.
- [ ] Osnova ukazuje kapitoly dokumentu jako strom ve správném pořadí a vnoření, včetně tučného písma a kurzívy. Podkapitoly jdou rozbalit a sbalit; výchozí stav určuje dokument. **(A)**
- [ ] Klik na kapitolu posune dokument na její místo. Klávesnicí: šipky nahoru a dolů, vpravo rozbalit, vlevo sbalit, Enter skočit. **(A)**
- [ ] U dokumentu bez osnovy je v panelu napsáno „Dokument nemá osnovu.“
- [ ] Dlouhý název kapitoly se zalomí nebo zkrátí a celý je v nápovědě pod myší.
- [ ] Po smazání, přesunutí nebo vložení stránek a po Zpět/Znovu osnova odpovídá dokumentu: kapitola vede na svou stránku a kapitola smazané stránky zmizí (rozhodnutí 2026-12-23).
- [ ] Osnova s 5 000 položkami se ukáže do 1 sekundy a okno při tom nezamrzne.

### Odkazy uvnitř dokumentu

- [ ] Nad odkazem se kurzor změní na ruku a nápověda ukáže, kam vede („Strana 5“). **(A)**
- [ ] Klik na odkaz skočí na jeho cíl; odkaz na smazanou stránku nedělá nic.
- [ ] Alt+šipka vlevo se po skoku odkazem nebo osnovou vrátí na předchozí místo, Alt+šipka vpravo zase zpět. **(A)**

### Webové odkazy

- [ ] Klik na webový odkaz nebo e-mailovou adresu ukáže okno s celou adresou a tlačítky **Otevřít v prohlížeči**, **Kopírovat adresu** a **Zrušit**. Bez potvrzení se nic neotevře.
- [ ] Otevřít jde jen adresy `http`, `https` a `mailto`. Program sám přitom nenaváže žádné síťové spojení (ověřeno testem).
- [ ] Rozpozná se i adresa napsaná jen jako text, která v dokumentu není zapsaná jako odkaz. **(A)**
- [ ] Odkaz, který by spustil program, skript, otevřel jiný soubor nebo odeslal formulář, neudělá nic a program řekne proč.

### Návaznost

- [ ] V režimu „Upravit text“, při přidávání textu a při vkládání podpisu odkazy nereagují, aby šlo na text kliknout. **(A)**
- [ ] Text odkazu jde dál označit myší a zkopírovat.
- [ ] Funguje i u dokumentu chráněného heslem (005), česky i anglicky (011), ve světlém i tmavém režimu (010).
- [ ] `PRIVACY.md` a texty pro Store popisují, že webový odkaz otevře až po potvrzení prohlížeč uživatele.

## Mimo rozsah

- Úprava osnovy (přidat, přejmenovat, přesunout, smazat kapitolu) a její automatické vytvoření z nadpisů.
- Vytváření, úprava a mazání odkazů.
- Zvýraznění kapitoly, ve které uživatel právě je.
- Rozdělení souboru podle kapitol (004).

## Nastavení

Žádné. Program si nepamatuje, zda byla naposledy otevřená osnova.

## Otevřené otázky

1. **Webové odkazy:** co má klik udělat?
   - Doporučení: **ukázat celou adresu a po potvrzení otevřít prohlížeč**. Uživatel vidí, kam odkaz opravdu vede, a program sám zůstává bez internetu.
   - Druhá možnost: adresu jen ukázat a nechat zkopírovat.
   - Třetí možnost: webové odkazy nechat nečinné jako dnes.

## Poznámky

2026-12-24 (vlastník): po porovnání s jinými programy se má nejdřív dohnat základ, který lepší aplikace mají.

2026-12-24 (zjištění Claude Code, ověřeno pokusem na zkušebním sestavení mimo projekt):

- pdf.js (už v projektu) umí osnovu přečíst (`getOutline`), odkazy nakreslit jako klikací místa a poznat i adresu napsanou jako text (`enableAutoLinking`). Bez nové knihovny.
- Program dnes jakékoli opuštění okna blokuje (`will-navigate` a `setWindowOpenHandler` v `electron/main.ts`); tak to zůstane. Otevření prohlížeče půjde zvláštním příkazem hlavního procesu, který adresu znovu ověří.
- Test sítě z 002 („soubor se nikam neodesílá“) platí dál.
- Zásada „žádné síťové spojení“ (016) se nemění: spojení naváže až prohlížeč uživatele.
- Odhad: 2 dávky – (1) osnova a odkazy uvnitř dokumentu, (2) webové odkazy.
