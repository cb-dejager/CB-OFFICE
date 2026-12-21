# Guided PWA shell — audit en beperkingen

## Merk en routes

De bestaande Tailwind-tokens zijn leidend: `#6f42ec` (accent), `#9067f9` (licht accent), `#241259` (diep merkpaars), `#1d1c22` (graphite) en `#f2f1ee` (canvas). Het ontwerp gebruikt de bestaande CollaBrains-beeldmerken en PWA-iconen; er zijn geen nieuwe merkassets of databasewijzigingen nodig.

- `/start`: publieke begeleide start en keuzebladen voor brief, formulier en afwijkend formaat; de PWA start hier. De bestaande publieke homepage en inhoud blijven beschikbaar op `/`.
- Brief: `/brief-upload` (voorlopig, bestelling nog niet mogelijk), `/generator?mode=letter` en `/sjablonen` zijn bestaande ingelogde routes. Een gast wordt met een veilige `next`-link naar de login geleid.
- Formulier: `/gratis` is de bestaande gastentool; `/generator?mode=form` gebruikt de bestaande ingelogde assistent. Functies blijven afhankelijk van providerconfiguratie en eigen validaties.
- `/mijn-post` toont de bestaande, accountgebonden `/api/letters`, `/api/letter-drafts` en `/api/orders` met links naar de bestaande detail- en beheerpagina’s. Het maakt geen nieuwe orders aan.
- `/agenda` blijft de bestaande termijnenfunctie met iCalendar-export. `/dossier` verwijst naar `/profiel`, `/contacten`, `/clienten`, `/admin` en `/probleem-melden`.
- Het bestaande `/checkout`, de Stripe-webhook, e-mailroutes, AI-routes en admin-/PDF-routes zijn niet vervangen of omgeleid. Stripe-betaalmethoden blijven afhankelijk van de Stripe-accountconfiguratie en de bestaande checkoutlogica; een live transactie is niet getest.

## Geen claims buiten de actuele mogelijkheden

Pakketinvoer is alleen een lokaal voorbeeld met handmatige maten. De app kan nog geen tarief of checkout voor pakketten berekenen. De PDF-uploadflow levert nog geen betaalde postorder op en er wordt geen automatisch merk gekocht. Een specifieke levertijd, cutoff, actuele frankeerprijs of gegarandeerde vervoerder is niet aangetoond. Het nieuwe scherm suggereert die niet. De bestaande oude checkout en vaste prijzen zijn niet gevalideerd voor de nieuwe uploadflow; de voorbereidingen en productiegates staan in `brief-upload-herontwerp.md`.

## PWA en toegankelijkheid

Het manifest start op `/start`, gebruikt standalone en beperkt iPad niet meer tot portret. De startpagina vraagt de iOS-statusbalk met `black-translucent` aan; viewport-fit en touch-icons bestonden al. Safe areas, bereikbare focus, terugkeer naar de knop en Escape zijn meegenomen bij de sheets. De root `html`/`body` zijn bewust niet op `overflow: hidden` vastgezet: dat zou bestaande lange formulieren, toetsenbordnavigatie en pagina's buiten de nieuwe shell kunnen blokkeren. In plaats daarvan blijft de pagina zelf normaal scrollen en is de dock veilig boven de onderrand geplaatst. De service worker blijft alleen publieke statische assets cachen, geen privé-HTML of API-responses.

Emulatie op 320, 390, 768 en 1024 px en de bestaande PWA-/offline-tests vervangen geen echte test op iPhone, iPad, Safari of geïnstalleerde PWA. Er is geen productiehost of echte provideromgeving aangepast.

## Passkeys en iOS

Bij inloggen worden aanmeldopties voorbereid voordat de gebruiker expliciet op de passkeyknop tikt. Voor het instellen van een passkey zijn twee stappen zichtbaar: eerst voorbereiden, daarna instellen. Zo vindt de browseraanroep direct plaats na een gebruikersactie, zonder eerst een netwerkverzoek af te wachten. Als een voorbereiding of controle mislukt kan opnieuw worden voorbereid. Meerdere WebAuthn-transporten worden afzonderlijk doorgegeven.

Een virtuele Chromium-authenticator test registratie en inloggen, maar bewijst geen werking van Face ID, iCloud-sleutelhanger of de geïnstalleerde PWA op een fysieke iPhone. Accountaanmaak met alleen een passkey kent nog geen betrouwbaar herstel wanneer de sleutel verloren gaat; zonder herstel en een echte device-/productiecontrole mag dit niet als productierijp worden gepresenteerd.
