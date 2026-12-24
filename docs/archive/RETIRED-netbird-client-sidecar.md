> **RETIRED — historical evidence only.** Do not create a second NetBird peer/container or use the external Ollama forwarder described below. Current architecture reuses CBHQ002 host identity and local Ollama; see root `DEPLOYMENT.md`.

# Ollama op een andere server via NetBird

```
web -> http://ollama-remote:11434 (intern Docker-netwerk)
    -> netbird-client + doorgeefluik -> NetBird-tunnel -> Ollama op de andere server
```

Alleen de NetBird-client krijgt netwerkrechten. De web-container verandert niet. Niets is gepubliceerd en
andere peers kunnen niet naar deze client verbinden (`NB_BLOCK_INBOUND`).

## In NetBird

1. Maak een groep, bijvoorbeeld `cb-office`.
2. Maak een **setup key** die nieuwe apparaten in die groep plaatst.
3. Maak een access policy: `cb-office` -> de Ollama-server, alleen TCP 11434.
   Een bestaande regel voor de host van de app geldt niet: de client in Docker is een eigen apparaat.

## Op de Ollama-server

Ollama moet op het NetBird-adres luisteren, niet alleen op `127.0.0.1`
(zie `scripts/postai-one-cb-ollama-netbird-bind.sh`).

## In Dokploy (Environment)

```
COMPOSE_PROFILES=netbird
NB_SETUP_KEY=<setup key>
NB_MANAGEMENT_URL=https://<jouw-netbird>     # leeg = NetBird Cloud
OLLAMA_REMOTE_HOST=<NetBird-IP van de Ollama-server>
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://ollama-remote:11434
```

Zet de setup key alleen in Dokploy, nooit in de repo of een chat. Daarna opnieuw deployen.
Kies in `/admin` het model (naam precies zoals `ollama list`) en draai **Test Ollama**.

## Als het niet werkt

| Waar kijken | Betekenis |
| --- | --- |
| Log `netbird` | Aanmelden mislukt: setup key of management-URL |
| Log `ollama-remote-forward`: `Ollama unreachable` | Policy, IP-adres, of Ollama luistert niet op dat adres |
| Container start niet (`/dev/net/tun`) | De host staat geen VPN in containers toe |

Terugdraaien: haal `COMPOSE_PROFILES` weg, zet `OLLAMA_BASE_URL` terug, deploy, en verwijder het apparaat in NetBird.

Draait op de host zelf al een NetBird-client, dan kan de web-container het adres mogelijk ook rechtstreeks
bereiken. Test dat met `scripts/postai-one-cb-connectivity-check.sh`.
