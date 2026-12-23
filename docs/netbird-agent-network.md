# Network agent met toegang tot Ollama (NetBird Agent Network, bèta)

```
agent (NetBird-peer in groep "network-agent")
  -> NetBird-tunnel -> agent network endpoint (private proxy)
  -> Ollama op zijn NetBird-adres, poort 11434
```

Status: **niet uitgevoerd op een echte NetBird**. Het script is getest tegen een nagebootste API.

## Vooraf

1. `netbird-server` 0.82.0+ en dashboard 2.90.0+.
2. Een reverse proxy in private mode (`NB_PROXY_PRIVATE=true`) en `NETBIRD_AGENT_NETWORK_ENABLED=true` in het dashboard.
   Volg <https://docs.netbird.io/agent-network/existing-self-hosted>. Die gids gaat uit van de standaard
   installatie met eigen Traefik; controleer eerst of jouw opstelling daarvan afwijkt. Een proxy herstarten
   onderbreekt bestaande reverse-proxy-diensten.
3. Een groep `network-agent` met alleen het apparaat waarop de agent draait.
4. De proxy moet het Ollama-adres op TCP 11434 kunnen bereiken (NetBird-access policy).
5. Een personal access token van een beheerder. Zet hem alleen in de omgeving, niet in een bestand in deze repo.

## Instellen

```bash
export NETBIRD_API_URL=https://<jouw-netbird>
read -rs NETBIRD_TOKEN && export NETBIRD_TOKEN
node scripts/netbird-agent-network-ollama.mjs \
  --upstream http://<netbird-ip-van-ollama>:11434 \
  --model qwen3:1.7b --group network-agent          # toont alleen het plan
```

Klopt het plan, voeg dan `--apply` toe. Bij de eerste keer vraagt het script ook om `--proxy-address`;
het endpoint dat daaruit ontstaat kan niet meer worden gewijzigd. Gebruik modelnamen precies zoals
`ollama list` ze toont.

## Agent aansluiten

De agent gebruikt de OpenAI-vorm van de API: base URL `https://<endpoint>/v1`, geen echte API-sleutel.
De eigen Ollama-paden (`/api/chat`, `/api/tags`) lopen niet via dit endpoint. PostAI zelf gebruikt die paden
en blijft daarom rechtstreeks met Ollama praten.

## Controleren

- Vanaf het agent-apparaat geeft de testopdracht van het script antwoord.
- Vanaf een apparaat buiten de groep wordt hetzelfde verzoek geweigerd.
- Ollama luistert nog steeds niet op een publiek adres.

Terugdraaien: verwijder de policy en daarna de provider in het dashboard.
