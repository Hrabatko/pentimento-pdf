# 029 – Návrhy jmen, firem a adres

- **Stav:** napad
- **Priorita:** P2
- **Závisí na:** 027 (skrytí citlivých údajů), 028 (hezčí skrývání citlivých údajů)

## Cíl

Při skrývání citlivých údajů program sám navrhne i jména, firmy a adresy. Dnes navrhuje jen rodná čísla, IČO, DIČ, čísla účtů, telefony a e-maily; ostatní musí uživatel najít a označit. Nápad Claude Code z 2026-12-27, zapsaný na přání vlastníka.

## Popis

Návrhy vzniknou podle pravidel a seznamu českých jmen, bez jazykového modelu a bez internetu. Příklady pravidel:

- **jména:** křestní jméno ze seznamu a za ním příjmení; titul před jménem; slova jako „zastoupená“ nebo „jednatel“;
- **firmy:** právní forma za názvem („s.r.o.“, „a.s.“);
- **adresy:** ulice s číslem, PSČ, slova „bytem“ nebo „se sídlem“.

Návrhy se ukážou v panelu mezi ostatními návrhy programu a uživatel je zkontroluje. Program nenajde všechno, proto dál připomene, že kontrola je na uživateli.

## Akceptační kritéria

Doplní se po rozboru požadavku s vlastníkem.

## Mimo rozsah

- Rozpoznání jmen jazykovým modelem (vyřazeno už v 027 kvůli velikosti programu).
- Klíč ke štítkům a vrácení skutečných údajů do textu (rozhodnutí vlastníka 2026-12-25).

## Nastavení

Zatím neurčeno.

## Otevřené otázky

1. Mají být návrhy předem zaškrtnuté jako u čísel? Omylů tu bude víc.
2. Odkud vzít seznam českých jmen a s jakou licencí? Jak moc zvětší program?
3. Má program navrhovat i jména v anglických dokumentech?
4. Kolik jmen smí přehlédnout a kolik omylů smí navrhnout, aby to ještě pomáhalo? Je potřeba změřit na smyšlených dokumentech.

## Poznámky

2026-12-27 (Claude Code): zatím jen úvaha, neověřeno pokusem. Pořadí a důvody jsou v roadmapě v [`README.md`](README.md).
