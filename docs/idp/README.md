# CollaBrains-ID — de merk-set voor de inlogpagina

De inlogpagina van Office is onze eigen `/login` (passkey-only, met de globe als
hero). Draait er naast Office ook een **Pocket ID** als algemene inlogdienst voor
de andere diensten, dan hoort die dezelfde huid en dezelfde naam te hebben:
**CollaBrains-ID**. Deze map is de kant-en-klare set daarvoor.

| Bestand | Waarvoor |
| --- | --- |
| `collabrains-id.css` | De globe-hero, de glasachtige kaart, de knoppen en de focusranden |
| `collabrains-id-logo.svg` | Logo voor licht gebruik (website, mailhandtekening) |
| `collabrains-id-logo-dark.svg` | Zelfde logo op een donkere achtergrond |

De globe komt uit onze eigen site (`public/brand/globe.webp`), dus er hoeft geen
afbeelding geüpload te worden zolang Office op `next.collabrains.nl` staat.

## Zo zet je het om (eenmalig, ±10 minuten)

1. **Naam.** Pocket ID draait op **`https://auth.collabrains.nl`**. Zet in
   Beheer → Instellingen → Applicatie de applicatienaam op `CollaBrains-ID`
   (publieke URL blijft `https://auth.collabrains.nl`). Staat de dienst in
   Dokploy, zet dan ook `APP_NAME=CollaBrains-ID` en
   `PUBLIC_APP_URL=https://auth.collabrains.nl` in het project-env, zodat mails
   en de browsertitel kloppen.
2. **Logo.** Beheer → Instellingen → Weergave → *Custom logo*: upload
   `collabrains-id-logo-dark.svg` (het inlogscherm is donker).
3. **Huid.** Zelfde pagina → *Custom CSS*: plak de hele inhoud van
   `collabrains-id.css` en sla op. Ververs `/login` in een incognitovenster —
   je hoort de globe rechts te zien, de kaart in het midden en de violette knop.
4. **Mail.** Zet de afzender van Pocket ID-mails op `CollaBrains-ID` en het
   antwoordadres op het adres uit `docs/DEPLOY.md` (Colofon).
5. **OIDC-clients.** Hernoem de client die Office gebruikt naar
   `CollaBrains-ID → Office`; de redirect-URI blijft ongewijzigd. Office zelf
   logt in met passkeys op `/login`; deze IdP bedient de omliggende diensten.

## Hoe de CSS werkt (en waarom hij niet snel stuk gaat)

Pocket ID gebruikt Tailwind-klassen die per versie kunnen verschillen. Daarom
hangt de opmaak aan `form:has(input[type='password'])`: zodra er een
wachtwoordveld in het formulier staat, is dat het inlogformulier. De globe en het
raster hangen aan `body:has(...)`, zodat ze alleen op het inlogscherm verschijnen
en niet in het beheerscherm.

- Werkt je Pocket ID-versie met een wachtwoordloze eerste stap (alleen
  e-mailadres of passkey)? Voeg dan `body:has(input[autocomplete='username'])`
  toe aan dezelfde regels, of stuur de DOM van dat scherm door; dan breid ik de
  selector uit.
- De kleuren staan bovenaan in `:root` (`--cb-violet`, `--cb-night`, …). Eén
  waarde wijzigen is genoeg; de rest volgt.
- `prefers-reduced-motion` zet de knop-animatie uit; de rest is stil ontworpen.

## Wat er in Office zelf al goed staat

- `/login` heeft de globe-hero al (`CinematicGlobe variant="auth"`), inclusief de
  tekst "Al je post. Op één plek." in het Nederlands en Duits.
- De naam **CollaBrains Office** staat in de navigatie, de voettekst, de
  e-mailsjablonen en `/juridisch` (Colofon).
- De enige plek in de repo die nog over "PocketID" sprak, was
  `docs/DEPLOY.md`; die verwijst nu naar deze map.

## Controleren

Open `https://auth.collabrains.nl` op 390 px en op 1440 px breed: de kaart moet binnen het
scherm blijven, de globe mag nooit over de invoervelden schuiven en de
focusrand moet zichtbaar zijn bij tabben. Op een telefoon staat de globe boven,
zwakker, en de kaart bijna over de volle breedte.
