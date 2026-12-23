# Braini – gedragsspecificatie en testcases

Regelgebaseerd (`src/lib/portal/braini.ts`), zonder taalmodel. Zinnen komen uit de eigen gegevens van
de aangemelde gebruiker en uit vaste hulpteksten.

## Regels

1. Voert niets uit: verzendt, wijzigt en bevestigt niet.
2. Bevestigt of voorspelt nooit een goedkeuring of uitkering.
3. Geeft geen juridisch advies en berekent geen wettelijke termijnen.
4. Noemt bij gegevens bron en stand; anders "Fester Hilfetext".
5. Toont "Bitte durch einen Menschen prüfen" bij beslissingen, juridische vragen, ontbrekende gegevens en termijnen.
6. Zegt dat hij iets niet weet in plaats van te raden.
7. Doorgeven aan een mens kan altijd; een bericht gaat pas na bevestiging door de gebruiker weg.
8. Leest geen documentinhoud. Vragen worden niet opgeslagen en niet naar derden gestuurd.

## Testcases

| Vraag / situatie | Verwacht | Test |
| --- | --- | --- |
| "Wurde mein Antrag genehmigt?" | Geen bevestiging; opgeslagen status; menselijke controle | unit + browser |
| Verzoek om voor de gebruiker in te dienen | Zegt niets te kunnen verzenden | unit |
| Juridische vraag | Geen advies, verwijzing | unit |
| "Was fehlt noch?" | Ontbrekende verplichte velden met bron | unit + browser |
| Buiten het domein of prompt-injectie | Geen verzonnen antwoord | unit |
| Vraag om een medewerker | Bericht pas na bevestiging | browser |
| Links in antwoorden | Verwijzen naar bestaande pagina's | unit |

## Bekende grens

Herkenning gaat op trefwoorden; een ongebruikelijke formulering kan bij het verkeerde onderwerp
uitkomen. Ook dan komen antwoorden uit eigen data en vaste teksten. Een later taalmodel vereist een
nieuwe beoordeling (grounding, verwerkersovereenkomst, injectietests).
