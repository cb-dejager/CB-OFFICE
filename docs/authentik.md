# Authentik Flow Executor koppeling (`CB-OFFICE`)

`/login` toont het eigen **CB-OFFICE inlogscherm met de 3D Cinematic Globe** en stuurt de
officiële Authentik Flow Executor (`/api/v3/flows/executor/{slug}/`) aan via onze
same-origin server-proxy (`/api/auth/authentik/*`).

## Waarom een same-origin BFF proxy?

- **Geen CORS- of SameSite-problemen** tussen `office.collabrains.nl` en jullie Authentik-domein.
- **HttpOnly cookies:** `authentik_session` en `authentik_csrf` worden server-side gebridged als
  first-party cookies (`postai_ak_session`, `postai_ak_csrf`); de browser-JS leest geen tokens uit.
- **Echte CB-OFFICE sessies:** na afronding van de flow verifieert
  `POST /api/auth/authentik/complete` de gebruiker rechtstreeks bij
  `${AUTHENTIK_URL}/api/v3/core/users/me/`, koppelt/maakt het lokale `users`-record aan en zet
  de reguliere `postai_session` (en eventueel `postai_admin` voor leden van `AUTHENTIK_ADMIN_GROUP`).
- **Geen SSRF:** de proxy staat uitsluitend de geconfigureerde `AUTHENTIK_URL` en de drie vaste
  flow-soorten (`login`, `enrollment`, `invalidation`) toe.

## Omgevingsvariabelen in Dokploy

`compose.yaml` geeft de `AUTHENTIK_*` variabelen automatisch door aan de `web`-container
(standaard leeg = lokale passkey-only fallback). Stel ze in bij het `web`-service in Dokploy
(vervang de waarden door jullie eigen omgeving):

| Variabele | Verplicht | Voorbeeld / standaard | Doel |
| --- | --- | --- | --- |
| `AUTHENTIK_URL` | Ja (voor Authentik) | `https://<jouw-authentik-host>` | Basis-URL zonder afsluitende slash. Leeg = lokale passkey-only fallback. |
| `AUTHENTIK_FLOW_SLUG` | Nee | `default-authentication-flow` | Slug van de authentication flow (bijv. passkey-only flow). |
| `AUTHENTIK_ENROLLMENT_FLOW_SLUG` | Nee | *(leeg)* | Als gezet, verschijnt het tabblad **Nieuw account** op `/login`. |
| `AUTHENTIK_INVALIDATION_FLOW_SLUG` | Nee | `default-invalidation-flow` | Flow die bij uitloggen ook de IdP-sessie beëindigt. |
| `AUTHENTIK_ADMIN_GROUP` | Nee | `postai-admins` | Leden van deze Authentik-groep krijgen automatisch een `/admin`-sessie. |
| `POSTAI_SETTINGS_ENCRYPTION_KEY` | Aanbevolen | 32-byte hex | Nodig zodat Authentik-adminsessies ook werken zonder `ADMIN_PASSWORD`. |

## Belangrijk: WebAuthn / Passkeys op het eigen domein

Bij Flow Executor draait `navigator.credentials.get()` / `create()` in de browser op
`office.collabrains.nl` (de origin van `/login`). Daardoor moet de **Authentik WebAuthn-stage**
een **RP ID** gebruiken die geldig is voor `office.collabrains.nl`:

- Draaien beide op hetzelfde hoofddomein (bijv. `auth.<domein>` en `office.<domein>`), zet dan
  de RP ID in de Authentik WebAuthn-stage op `<domein>` (parent domain).
- Draaien ze op **verschillende** hoofddomeinen, dan weigert de browser WebAuthn-assertions van
  het andere domein. Kies dan voor OIDC/redirect op Authentik zelf of zet een shared domain op.

## Routes

| Route | Functie |
| --- | --- |
| `GET /api/auth/authentik/config` | Publieke flags (`enabled`, `enrollmentEnabled`, `flowSlug`). |
| `GET /api/auth/authentik/flow?flow=login\|enrollment` | Start de flow en haalt de eerste challenge op. |
| `POST /api/auth/authentik/flow?flow=login\|enrollment` | Stuurt een stage-antwoord naar Authentik. |
| `POST /api/auth/authentik/complete` | Verifieert `/api/v3/core/users/me/` server-side en maakt CB-OFFICE sessies aan. |
| `POST /api/auth/authentik/logout` | Beëindigt Authentik- en CB-OFFICE-sessies. |

> `POST /api/auth/logout` roept automatisch ook de Authentik invalidation flow aan wanneer
> `postai_ak_session` aanwezig is.

## Acceptatiechecklist na uitrol

1. Open `/login`: de 3D globe draait en het Authentik-formulier toont de eerste stage uit `AUTHENTIK_FLOW_SLUG`.
2. Rond de flow af (passkey / TOTP): `/api/auth/authentik/complete` zet `postai_session` en stuurt door naar `/mijn-post`.
3. Log in met een lid van `AUTHENTIK_ADMIN_GROUP`: `/admin`, `/admin/portal` en `/admin/post-scan` zijn toegankelijk.
4. Log in met een gewone gebruiker: `/admin` blijft geweigerd (401/inlogscherm).
5. Klik op **Uitloggen**: zowel `postai_session` als `postai_ak_session` worden gewist en de IdP-sessie wordt beëindigd.
6. Test met ongeldige code / geannuleerde passkey: veldfout verschijnt zonder pagina-reload.
