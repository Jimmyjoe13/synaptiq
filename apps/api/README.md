# SynaptiQ API (`apps/api`)

Serveur HTTP FastAPI (`v0.5.0`) exposant la surface versionnée `/v1/*` de SynaptiQ.

## Rôle et endpoints principaux
- **Santé & observabilité** : `GET /v1/health` (statut `postgres`, `redis`, `ingestion`), `GET /metrics` (Prometheus).
- **Ingestion** : `POST /v1/events` (écriture atomique `events` + `event_outbox`), `POST /v1/memories` (consolidation directe avec routage par compartiment et juge de contradiction).
- **Rappel & contexte** : `POST /v1/retrieve` (recherche hybride vectorielle + plein texte RRF), `POST /v1/context/build` (moteur Q-EM en 4 phases, `explain=true`).
- **Cycle de vie & récompense (`v0.5`)** : `POST /v1/memories/reinforce` (récompense + plasticité), `POST /v1/memories/{id}/restore` (sortie de `archives`), `GET /v1/compartments`, `GET /v1/beliefs`, `DELETE /v1/tenants/{tenant_id}` (purge RGPD scope `admin`).

## Sécurité et isolation
- Mono-tenant fixé côté serveur (`SYNAPTIQ_TENANT`) ; isolation des agents via `agent_id`.
- Authentification Bearer avec scopes (`read`, `write`, `admin`) et `agent_scope` optionnel (`SYNAPTIQ_AUTH_REQUIRED=true`).

## Lancement local (développement)
```bash
docker compose up -d postgres redis migrate
python -m uvicorn apps.api.main:app --host 127.0.0.1 --port 8000
```

Références : [`docs/configuration.md`](../../docs/configuration.md) · [`docs/suivi/EXPLOITATION.md`](../../docs/suivi/EXPLOITATION.md)
