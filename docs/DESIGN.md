# CollaBrains Designtaal

Eén taal voor componenten, elementen en animaties — gebouwd op de
bestaande `.cb-*` klassen. Voorbeeld: **`/design`** (noindex, niet gelinkt).

## Tokens (`src/app/globals.css` → `:root`)

| Token | Waarde | Gebruik |
|---|---|---|
| `--color-brand` / `-deep` / `-bright` | `#7043ed` / `#5b32d6` / `#9970ff` | Acties, focus, accenten |
| `--color-ink` / `-text` / `-mute` | `#151526` / `#211f2e` / `#6b6a7c` | Tekst |
| `--color-canvas` / `-surface` | `#f6f6fb` / wit | Achtergrond |
| `--color-ok` / `-danger` | `#219869` / `#cf3547` | Status |
| `--cb-r-sm/md/lg/xl` | `10/14/22/28px` | Hoeken |
| `--cb-shadow-sm/md/lg/xl` | — | Diepte |
| `--cb-dur-fast/base/slow` | `140/220/360ms` | Beweging |
| `--cb-ease` / `-out` / `-spring` | — | Curve |

## Componenten (`src/components/UI.tsx`)

| Component | Klassen | Wanneer |
|---|---|---|
| `Button` | `.cb-btn` + `-violet/ink/ghost/soft/danger`, `-sm/lg`, `loading` | Elke actie |
| `Card` | `.cb-card` + `hover/flat/accent` | Groepen inhoud |
| `Chip` | `.cb-chip` + `violet/ok/warn/danger/info`, `dot` | Status, tags |
| `Field` + `Input`/`Textarea`/`Select` | `.cb-field*`, `.cb-input-invalid` | Formulieren |
| `Skeleton` / `Progress` / `Toast` | `.cb-skeleton` / `.cb-progress` / `.cb-toast` | Laden, voortgang, feedback |
| `Avatar` / `Reveal` | `.cb-avatar` / `.cb-reveal` | Initialen, scroll-entree |
| `PageHead` / `Empty` / `Loading` / `Modal` / `Confirm` | bestaand | Schermkop, leeg, laden, dialoog |

## Animaties

- Entree: `.animate-fade-up` · `.animate-fade-in` · `.animate-scale-in`
- Beweging: `.animate-float` · `.animate-pulse-soft` · shimmer (skeleton)
- Scroll: `<Reveal>` voegt `.is-visible` toe via IntersectionObserver.
- Stagger: `.cb-stagger` met `--cb-i` per item.
- Alles respecteert `prefers-reduced-motion` (bestaande media query).

## Regels

1. Gebruik tokens, geen harde hex in nieuwe code (uitzondering: donkere panelen).
2. Eén primaire actie per scherm (`violet`); rest `ghost`/`soft`.
3. Status altijd met kleur **én** tekst/icoon (nooit kleur alleen).
4. Focus zichtbaar: `outline` + `--cb-focus` ring; formulierfouten met `role="alert"`.
5. Nieuw component? Voeg token + klasse toe in `globals.css`, primitive in
   `UI.tsx`, en een voorbeeld op `/design` — in die volgorde.
