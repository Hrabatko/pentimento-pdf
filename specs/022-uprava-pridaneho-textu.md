# 022 – Úprava přidaného textu s lištou formátu

- **Stav:** napad
- **Priorita:** P2
- **Závisí na:** 020 (přidání nového textu)

## Cíl

Přidaný text (020) jde po vložení dál ladit: změnit jeho text i formát, aniž by se musel smazat a napsat znovu. Dnes dvojklik otevře jen běžnou úpravu řádku (006) bez lišty formátu a víceřádkový text se upravuje po řádcích. Nápad vlastníka z ručního testu 020 (2026-12-20).

## Popis

V režimu „Upravit text“ otevře dvojklik na přidaný text znovu **stejné pole s lištou formátu** jako při přidání (020). V poli je celý text (všechny řádky) s jeho písmem, velikostí, barvou, tučným, kurzívou a podtržením. Změny se uloží klikem mimo pole nebo Ctrl+Enter; Esc nechá text beze změny. Chování jako v Adobe Acrobatu.

## Akceptační kritéria

Návrh Claude Code (2026-12-20), zatím neschválený:

- [ ] Dvojklik na přidaný text otevře pole s celým textem a lištou formátu nastavenou podle toho textu. **(A)**
- [ ] Změna textu i formátu se projeví v poli; klik mimo pole nebo Ctrl+Enter ji uloží, Esc nic nezmění. **(A)**
- [ ] Text zůstane na svém místě (i po předchozím přesunu) a zůstane „přidaný“ (jde dál přesouvat a mazat). **(A)**
- [ ] Celá úprava je jedna neuložená změna (017), jde vrátit jedním Zpět a provést znovu Znovu; 009 ukáže místo. **(A)**
- [ ] Funguje i po uložení a znovuotevření dokumentu v Pentimento PDF.
- [ ] Podtržení po úpravě odpovídá nové délce řádků.
- [ ] Původní text dokumentu se dál upravuje dvojklikem po řádcích (006), bez lišty.

## Mimo rozsah

- Různý formát uvnitř jednoho přidaného textu (jako v 020).
- Změna formátu původního textu dokumentu.

## Nastavení

Žádné.

## Otevřené otázky

- Kdy se staví (milník a pořadí v roadmapě).
- Texty přidané před touto funkcí nemají zapsaný formát: stačí, že se upravují po řádcích jako dosud (návrh Claude Code), nebo má program formát odhadnout z textu?
- Schválení kritérií označených (A).

## Poznámky

2026-12-20 (rozhodnutí vlastníka): zapsat jako samostatný požadavek a zpracovat později; 020 se kvůli tomu nemění.

2026-12-20 (technická poznámka Claude Code): formát (písmo, velikost, barva, řez, podtržení) a text se zapíšou do slovníku značky přidaného textu (`/PentimentoText <</Id … >> BDC`); ostatní programy ho ignorují. Úprava = nahrazení obsahu značky novým zápisem se zachováním posunutí (`cm`) z přesunu.

2026-12-20 (zjištění z náhodného klikání): text přidaný na **otočené stránce** nejde dvojklikem upravit vůbec – program ohlásí „šikmý nebo otočený text“, protože text je vůči stránce natočený (006 takové řádky neupravuje). Jde ho jen přesunout a smazat. Znovuotevření pole s lištou to vyřeší i pro otočené stránky; přidat do kritérií.

2026-12-30: část nápadu je hotová v [020](020-pridani-textu.md): dvojklik otevře pole s celým víceřádkovým textem a jde upravit i text na otočené stránce. Zbývá **změna formátu** (lišta při úpravě) a stejné pole i pro text s jedním řádkem. Formát program umí z textu přečíst, takže se do značky zapisovat nemusí a půjde to i u textů přidaných dřív.
