# CollaBrains Design System – portaal

Bron van waarheid: `src/app/portal/portal.css` (tokens en klassen, beperkt tot `.cbp`) en
`src/components/portal/ui.tsx`. PostAI-stijlen blijven onaangeraakt.

## Tokens

| Groep | Token | Waarde | Gebruik |
| --- | --- | --- | --- |
| Merk | `--cbp-navy` / `-700` | `#101838` / `#1c2650` | Navigatie, Braini-kop |
| Merk | `--cbp-violet` / `-hover` / `-soft` | `#5b32d6` / `#4c28b5` / `#f1edfd` | Primaire actie, links, focus, iconvlak |
| Vlakken | `--cbp-bg` / `-surface` / `-line` | `#f6f7f9` / `#fff` / `#e1e4ea` | Achtergrond, kaarten, randen |
| Vlakken | `--cbp-control-line` | `#767e93` | Randen van invoervelden |
| Tekst | `--cbp-text` / `-muted` | `#171c33` / `#535a70` | |
| Status | `ok` / `warn` / `danger` / `info` / `neutral` | `#14603c` / `#854600` / `#a3122a` / `#23306b` / `#454c63` | Badges en meldingen, met lichte achtergrond |
| Radius | `-s` / `-m` / `-l` | 14 / 18 / 22 px | Knoppen en velden / kaarten / panelen |
| Ruimte | `--cbp-space-1…8` | 0,25–2 rem | |
| Diepte | `--cbp-shadow` | zachte, korte schaduw | Kaarten |
| Type | Inter Variable (zelf gehost) | basis 1 rem, regelhoogte 1,55; h1 1,65 rem, h2 1,15 rem | |
| Iconen | lucide, lijnstijl | 20–22 px, decoratief `aria-hidden` | |

## Componenten

`PageHeader`, `Card`, `Badge`, `StatusBadge`, `Notice`, `Button` (primary, secondary, danger, busy),
`ButtonLink`, `EmptyState`, `Field` (label, hint en fout gekoppeld via `aria-describedby`), de shell
(navigatie, onafhankelijkheidsregel), laad- en fouttoestanden (`data.tsx`) en Braini.

## Richtlijnen

- Eén primaire (paarse) actie per blok. Verwijderen is rood omrand.
- Status altijd als tekst, nooit alleen als kleur. Links in tekst zijn onderstreept.
- Geen gradients, zwevende decoratiekaarten, hero-beelden of marketingtaal.
- Logo ongewijzigd, op een wit vlak in de navy navigatie. Braini gebruikt de officiële robot.
- Geen wapens, zegels, overheidskleurstellingen of woorden als "Amt" of "genehmigt".
- Duits, Sie-vorm, korte zinnen, werkwoord op de knop.
- Lege toestand: zeg wat ontbreekt en wat de volgende stap is.
- Fout: zeg wat niet lukte, behoud de invoer, bied opnieuw proberen.
- Aanraakdoelen minimaal 2,75 rem hoog. Onder 1024 px wordt de navigatie een menuknop.
