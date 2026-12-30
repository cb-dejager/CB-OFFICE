# Beveiliging

Deze applicatie verwerkt betaalgegevens (Stripe), adressen, IBAN's, geboortedata,
brieven en scans. Meld een vermoede kwetsbaarheid **niet** als publieke GitHub-issue.

**Melden:** `security@collabrains.nl` met een korte beschrijving, de getroffen URL of
commit en de stappen om het te reproduceren. Bestaat dat adres nog niet, gebruik dan
`privacy@collabrains.nl` met als onderwerp `BEVEILIGING` — dat adres bestaat al voor
de privacyverzoeken.

Wat je van ons mag verwachten:

- ontvangstbevestiging binnen twee werkdagen;
- een inschatting en plan binnen vijf werkdagen;
- geen juridische stappen voor onderzoek dat binnen deze afspraken blijft, zolang je
  geen data van anderen inziet, geen dienstverstoring veroorzaakt en niets publiceert
  voordat we samen een moment hebben afgesproken.

## Wat in scope is

- de Office-app (`office` / `next.collabrains.nl`): authenticatie met passkeys,
  checkout en betaalstatus, archief-upload en OCR, AI-routes, admin-printruimte;
- de koppelingen: Paperless (persoonlijk archief per gebruiker), Stalwart (klant-inbox),
  Braini-relay en de betaalprovider.

## Wat buiten scope is

- kwetsbaarheden in Paperless-ngx, Stalwart, Dokploy, Traefik of andere upstreams zelf —
  meld die bij het betreffende project (wij horen het graag als onze configuratie het
  probleem vergroot);
- aanvallen die een gecompromitteerd account of fysieke toegang tot de host vereisen;
- ontbrekende securityheaders zonder aantoonbaar gevolg (stuur ze wel, dan zetten we ze
  op de lijst);
- social engineering en spam.

## Hoe wij het beveiligen (kort)

- Sessies en passkey-challenges staan in PostgreSQL, niet in een client-cookie; elke
  challenge is eenmalig en verloopt.
- Papierless-toegang is per gebruiker getagd; elke query filtert server-side op die tag
  en `archiveText()` weigert een document zonder de tag van de aanvrager.
- Archief-uploads zijn idempotent op de sha256 van de bytes, zodat een retry geen tweede
  document maakt.
- Geheimen staan uitsluitend in de serveromgeving (`.env`, Dokploy-env) en nooit in de
  client; `scripts/preflight.mjs` controleert dat de gedocumenteerde variabelen
  doorgekoppeld zijn.
- De databasepool heeft een verbindingstimeout, `statement_timeout` en een
  error-handler, zodat een trage of weggevallen database geen proces omlegt.

## Na een melding

Wij beoordelen de impact, patchen via een PR met een test die het gat dicht, en
vermelden de fix in de release notes zonder exploitdetails. Bij een datalek volgen we
het eigen protocol (registratie, beoordeling, en melding aan de Autoriteit
Persoonsgegevens binnen 72 uur als dat vereist is).
