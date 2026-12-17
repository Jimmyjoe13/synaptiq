# Registre des décisions d'architecture (ADR) — SynaptiQ

Ce document fige les choix structurants et invariants à ne pas casser lors des évolutions futures.

---

## ADR-001 — Auto-hébergement mono-tenant strict (`SYNAPTIQ_TENANT`)
- **Date** : 24/07/2026
- **Décision** : 1 déploiement = 1 tenant fixé côté serveur par `SYNAPTIQ_TENANT`. Les API, SDKs et outils MCP n'acceptent jamais `tenant_id` depuis le payload appelant ; l'isolation multi-agents se fait par `agent_id`.
- **Raison** : Empêcher toute élévation de privilèges par usurpation de tenant côté client.

## ADR-002 — Outbox transactionnel + Relay + Redis Streams
- **Date** : 24/07/2026
- **Décision** : `POST /v1/events` écrit l'événement et son message dans `event_outbox` dans la même transaction PostgreSQL. Un service dédié (`apps/relay/relay.py`) publie vers Redis Streams, consommé par `apps/worker/worker.py` (consumer group, ACK, DLQ).
- **Raison** : Garantir zéro perte d'événement entre Postgres et Redis et permettre l'idempotence via `idempotency_key` et `memories.source_event_id`.

## ADR-003 — Alembic comme autorité unique du schéma
- **Date** : 29/07/2026
- **Décision** : Toute évolution de schéma passe exclusivement par `migrations/` (Alembic), avec `postgresql+psycopg2://` forcé dans `migrations/env.py`. `infra/postgres/init.sql` ne contient que `CREATE EXTENSION IF NOT EXISTS vector`.
- **Raison** : Éviter toute dérive entre un DDL statique et les migrations réelles (et contourner le défaut `psycopg` v3 de SQLAlchemy 2.1).

## ADR-004 — Identité agent MCP verrouillée en configuration
- **Date** : 29/07/2026
- **Décision** : `SYNAPTIQ_AGENT_ID` est obligatoire dans la configuration du serveur MCP (aucune valeur par défaut) et retiré des paramètres d'outils exposés au LLM.
- **Raison** : Éviter qu'un LLM ne change son `agent_id` à la volée pour lire un autre cerveau, et éviter le « vide silencieux » en cas d'oubli de variable d'env.

## ADR-005 — Juge de contradiction fail-closed (`CONTRADICTION_JUDGE`)
- **Date** : 29/07/2026
- **Décision** : La similarité cosinus (`CONTRADICTION_SIM_THRESHOLD`) n'est qu'un pré-filtre. L'archivage d'une préférence nécessite un verdict explicite du juge LLM (`CONTRADICTION_JUDGE=auto|llm|off`) ; en l'absence de juge, rien n'est archivé.
- **Raison** : Empêcher la destruction silencieuse de préférences simplement proches sémantiquement.

## ADR-006 — Calibrage HNSW et moteur Q-EM
- **Date** : 29/07/2026 · 26/09/2026
- **Décision** :
  1. Répéter les filtres `tenant_id` / `agent_id` / `project` directement dans les requêtes SQL (jamais factorisés dans une CTE matérialisée) et trier par `<=>` pour activer l'index HNSW (64–125 ms → 6–9 ms).
  2. Déduplication (`0,90`) : le souvenir **le mieux classé** survit, jamais simplement le plus récent.
  3. Propagation d'intrication : agrégation par `max` et non `sum` pour éviter l'effet hub.
- **Raison** : Préserver la latence sous HNSW et la précision de rappel mesurée sur le banc privé.

## ADR-007 — 9 compartiments cérébraux fixes (`COMPARTIMENTS`)
- **Date** : 22/11/2026 (`v0.4.0`)
- **Décision** : Remplacer les collections dynamiques v0.3 par 9 compartiments fixes définis dans `synaptiq_core/compartments.py` (`reflexes`, `decisions`, `savoir_faire`, `alertes`, `environnement`, `savoirs`, `episodes`, `observations`, `croyances`). `memories.type` est déduit du compartiment ; `reflexes` et `croyances` ne sont jamais choisis par le classifieur automatique.
- **Raison** : Supprimer la dérive taxonomique où une même étiquette existait sur plusieurs familles cognitives.

## ADR-008 — Sommeil nocturne sans suppression physique (`archives`)
- **Date** : 23/11/2026 (`v0.5.0`)
- **Décision** : Aucun `DELETE` automatique dans le sommeil (`apps/worker/sommeil.py`) : doublons, souvenirs jamais relus et épisodes consolidés basculent dans le compartiment dormant `archives` (restaurable via `POST /v1/memories/{id}/restore`). La plasticité n'affaiblit que les liens déjà renforcés (`last_reinforced_at` non nul), jamais sous `0,5`.
- **Raison** : Réversibilité totale des données (décision produit) et préservation du graphe sémantique.

## ADR-009 — LLM gratuits OpenCode Go en rotation
- **Date** : 23/11/2026 (`v0.5.0`)
- **Décision** : `synaptiq_core.llm` découvre les modèles `-free` sur `/zen/go/v1/models`, injecte `x-opencode-session`, impose un budget minimal (`LLM_MIN_TOKENS=512`) avec relance doublée si tronqué, et bascule sur le modèle suivant en cas de 429/5xx/réponse invalide.
- **Raison** : Assurer la continuité du worker, du juge et du sommeil à coût nul malgré l'instabilité des quotas gratuits.

## ADR-010 — Observatoire des Cerveaux : frontend 3D strictement lecture seule
- **Date** : 02–03/12/2026
- **Décision** : `apps/observatory/` s'appuie sur un BFF FastAPI dédié (`server/graph_api.py`, pool Postgres lecture seule, aucune écriture) et un edge Caddy exposé uniquement sur le tailnet. Côté rendu 3D (`nebula.ts`), les étoiles (`THREE.Points`) et synapses (`THREE.LineSegments`) partagent la même géométrie indexée `BufferAttribute` pour suivre gravité et orbites sans dérive ; les zones saturées restent calibrées `< 0,1 %`.
- **Raison** : Offrir une exploration interactive quotidienne sans jamais coupler ni exposer le moteur de production.

## ADR-011 — La Sylve Synaptique : un jeu d'exploration sans écriture
- **Date** : 15/12/2026
- **Décision** :
  1. Le mode exploration est un paquet séparé (`src/sylve/`), chargé seulement quand on l'ouvre. Il réutilise les routes du BFF existantes et n'en ajoute aucune.
  2. Réveiller une graine, lire ou glisser n'envoie rien à SynaptiQ : ni accès, ni récompense, ni intrication. La progression vit dans `localStorage`.
  3. Le décor est généré par code à partir du nom de l'agent ; seuls le personnage et ses animations viennent d'un paquet extérieur, en domaine public (KayKit, CC0).
  4. Relief, ombres, ciel et matières sont cuits au chargement, et la résolution s'adapte à la machine.
- **Raison** : Une partie ne doit jamais modifier ce que les agents se rappellent (une lecture qui renforcerait un souvenir fausserait le classement). Le rendu doit tenir 60 images/s sur un GPU intégré.

## ADR-012 — La Sylve devient un jeu de rôle, toujours sans écriture ni IA
- **Date** : 17/12/2026 (branche `feat/aventure`, étapes 1 et 2 sur 5, pas encore en production)
- **Décision** :
  1. « Balade » ou « Aventure » se choisit à l'entrée. L'aventure est un paquet à part (`src/sylve/aventure/`), chargé seulement si on y joue ; la balade garde son comportement.
  2. Quêtes et créatures sont tirées des souvenirs par des règles, dans le navigateur : aucun appel à un modèle, aucun texte envoyé. Même cerveau, mêmes quêtes, mêmes nids.
  3. Une quête de combat ne vise que les nids réellement posés, et jamais plus de créatures qu'il n'en vit dans la zone. Si le cerveau change, la quête s'adapte au lieu de se bloquer.
  4. Une défaite ne coûte rien. La partie vit dans `localStorage` (`synaptiq-sylve-aventure:v1`) et s'exporte dans un fichier. Elle n'écrit rien dans SynaptiQ (ADR-010).
  5. Tout l'équilibrage tient dans `regles.ts`. Règles, quêtes, nids et sauvegarde sont des modules purs, testés par Node sans navigateur (`npm test`).
  6. Les sons sont synthétisés par code : aucun fichier audio, aucune licence à suivre.
- **Raison** : Donner envie de relire ses souvenirs sans que le jeu puisse les modifier ni les faire sortir. Un nid voile un souvenir isolé, ancien ou peu sûr : combattre ramène vers ce que l'on ne lit jamais.
