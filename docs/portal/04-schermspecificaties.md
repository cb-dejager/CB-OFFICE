# Schermspecificaties

Alle klantschermen: navy navigatie (mobiel: menuknop), regel "onafhankelijke private dienstverlener",
Braini rechtsonder, laad- en fouttoestand met "Erneut laden"; zonder sessie naar `/login`.

| Route | Inhoud | Acties | Leeg / fout |
| --- | --- | --- | --- |
| `/portal` | Begroeting; ingangen Vorgänge, Anfragen, Postfach, Termine, Braini; actuele aanvragen | Neue Anfrage | "noch keine Anfrage" |
| `/portal/vorgaenge`, `/[id]` | Dossiers met kenmerk, aanvragen, berichten, documenten | Afsluiten (niet bij lopende aanvraag) | "Noch keine Vorgänge"; onbekend ID |
| `/portal/anfragen` | Aanvragen met status en betekenis | Openen, nieuw | "Noch keine Anfragen" |
| `/portal/anfragen/neu` | Vier soorten | Verder | Zonder keuze: gefocuste foutmelding |
| `/portal/anfragen/[id]` | Stappen, velden, documenten, controlestap, ontvangstbevestiging, historie, verzonden versie | Opslaan, controleren, verzenden, intrekken, concept wissen | Foutoverzicht bij velden; versieconflict gemeld |
| `/portal/postfach` | Berichten, ongelezen markering | Nieuw, antwoorden, gelezen | "Postfach ist leer" |
| `/portal/dokumente` | Documenten met grootte en verzendstatus | Uploaden (PDF/JPG/PNG ≤ 8 MB), downloaden, wissen zolang niet verzonden | Fout type of te groot wordt uitgelegd |
| `/portal/termine` | Eigen termijnen en afspraakverzoeken; geen wettelijke berekening | Opslaan, afvinken, aanvragen, annuleren | "Noch keine Fristen" |
| `/portal/informationen` | Aanbieder, verantwoordelijkheden, gegevens, Barrierefreiheit, hulp (concept) | Links naar account en Postfach | – |
| `/admin/portal` | Open aanvragen, onbeantwoorde berichten, afspraakverzoeken | Statusstap met toelichting, antwoorden, bevestigen | Vergrendeld zonder beheersessie |

## Statusverloop

`Entwurf → Eingegangen → In Bearbeitung ⇄ Ihre Angaben fehlen`, daarna `Bearbeitung abgeschlossen`.
De klant kan intrekken tot afsluiting. Er bestaat bewust geen status "goedgekeurd". Verzenden vraagt
een controlepagina en een expliciet vinkje.
