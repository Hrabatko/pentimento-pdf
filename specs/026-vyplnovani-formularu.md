# 026 – Vyplňování formulářů

- **Stav:** napad
- **Priorita:** P2
- **Závisí na:** 023 (zobrazení polí a komentářů), 003 (ukládání), 017 (neuložené změny)

## Cíl

Vyplnit formulář s vyplňovacími poli přímo v Pentimentu, aby šlo dokument vyplnit, upravit i podepsat v jedné aplikaci. Dnes se kvůli tomu musí do Adobe Readeru. Mění rozhodnutí z 2026-11-05, že formuláře patří Readeru.

## Popis

Uživatel klikne do pole a píše, zaškrtne políčko nebo vybere položku ze seznamu. Po uložení jsou údaje v souboru a v Readeru jdou dál upravit.

## Akceptační kritéria

Doplní se po rozboru požadavku s vlastníkem.

## Mimo rozsah

- Vytváření a úprava formulářových polí.
- Elektronický podpis certifikátem.
- Odeslání formuláře na internet.

## Nastavení

Zatím neurčeno.

## Otevřené otázky

1. Vyplňuje se kdykoli kliknutím do pole, nebo až po zapnutí tlačítkem?
2. Mají se pole zvýraznit, aby bylo vidět, kam jde psát (Reader je podbarvuje modře)?
3. Má jít vyplněné údaje „zamknout“, tedy udělat z nich obyčejný text stránky?
4. Co s formuláři, které samy počítají nebo kontrolují údaje skriptem? Program skripty nespouští.

## Poznámky

2026-12-25 (rozhodnutí vlastníka při rozboru 023): nejdřív se opraví zobrazení polí (023), vyplňování se sepíše hned potom jako samostatný požadavek.

2026-12-25 (rozhodnutí vlastníka): rozebere se a postaví až po 021 a 027.
