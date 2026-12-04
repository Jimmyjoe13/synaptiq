# Configuration reference

Every setting is an environment variable, read from the **repository-root `.env`** (single
source — the API, worker, relay and MCP server all load that file explicitly).
[`.env.example`](../.env.example) is the annotated template.

Settings are read **at call time**, not frozen at import, so a benchmark or a test can vary
one phase without a redeploy.

---

## Storage

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql://synaptiq:synaptiq_password@127.0.0.1:5435/synaptiq_db` | Compose overrides it to the internal hostname for containers. |
| `REDIS_URL` | `redis://127.0.0.1:6399/0` | The DB index separates environments on a shared Redis. |
| `DB_POOL_MIN` / `DB_POOL_MAX` | `1` / `10` | API connection pool. |
| `WORKER_DB_POOL_MIN` / `WORKER_DB_POOL_MAX` | `1` / `4` | Worker pool. |

## Embeddings

| Variable | Default | Notes |
|---|---|---|
| `EMBEDDING_PROVIDER` | `lmstudio` | `lmstudio` · `openrouter` · `openai` · `mock` (**tests only** — non-semantic vectors). |
| `EMBEDDING_BASE_URL` | `http://localhost:1234/v1` | OpenAI-compatible endpoint, as seen **from the host**. |
| `EMBEDDING_BASE_URL_DOCKER` | `http://host.docker.internal:1234/v1` | Same endpoint **as seen from a container**. |
| `EMBEDDING_MODEL` | `text-embedding-paraphrase-multilingual-minilm-l12-v2.gguf` | |
| `EMBEDDING_DIM` | `384` | **Must match the `VECTOR(n)` column.** Changing it is a schema migration. |
| `EMBEDDING_API_KEY` | — | Also read from `OPENROUTER_API_KEY` / `OPENAI_API_KEY`. |
| `EMBEDDING_COHERENCE_CHECK` | `true` | Worker refuses to start if the model disagrees with the stored vectors. |
| `EMBEDDING_COHERENCE_MIN` | `0.999` | Cosine floor for that check. |

> [!CAUTION]
> [!IMPORTANT]
> **A container's `localhost` is the container itself.** That is why every endpoint reachable
> on the host has a second variable with a `_DOCKER` suffix, and why the override must use a
> *different name* than the value it overrides. Reusing the same name looks tidier and is a
> trap: Compose then picks up the host value from `.env` and points the container at itself —
> `Connection refused` on every call, with a configuration that reads as correct.

> [!CAUTION]
> **`EMBEDDING_DIM` protects only against the noisy case.** The dangerous one is silent: two
> *different* models of the *same* dimension. No exception, no log — the vectors simply stop
> being comparable and recall degrades invisibly. That is what
> `EMBEDDING_COHERENCE_CHECK` exists for: at startup the worker re-embeds a stored memory and
> compares. Disable it only for a deliberate model migration, with a full re-embed.

## LLM extraction & rotation (worker, API, sleep)

| Variable | Default | Notes |
|---|---|---|
| `LLM_PROVIDER` | `mock` | `lmstudio` · `opencode-go` · `openrouter` · `openai` · `nvidia` · `mock` (regex heuristics). |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | As seen **from the host**. A local endpoint needs no API key. |
| `LLM_BASE_URL_DOCKER` | `http://host.docker.internal:1234/v1` | Same endpoint **as seen from a container** (worker *and* API — contradiction judge runs API-side). With `opencode-go`, set `https://opencode.ai/zen/go/v1`. |
| `LLM_MODEL` | `meta-llama/llama-3-8b-instruct:free` | Use `auto` with `opencode-go` to enable automatic free-model rotation. |
| `LLM_API_KEY` | — | |
| `LLM_MAX_RETRIES` / `LLM_RETRY_BACKOFF_S` | `3` / `2.0` | Honours `Retry-After`; `429` is frequent on free tiers. |
| `LLM_MODEL_PREFERENCE` | `beam-free` | Preferred free model prefix/id tried first when rotating. |
| `LLM_FREE_MODEL_PATTERN` | `-free$` | Regex filtering free models from OpenCode Go catalog. |
| `LLM_ROTATION_REFRESH_S` | `3600` | Catalog refresh cadence (seconds). |
| `LLM_ROTATION_COOLDOWN_S` | `600` | Cooldown after a model failure (`Retry-After` takes precedence). |
| `LLM_MIN_TOKENS` / `LLM_MAX_TOKENS` | `512` / `8000` | Reasoning models think before answering: minimum budget `512`, doubled retry up to `8000` on `finish_reason: length`. |
| `MAX_FACTS_PER_EVENT` | `5` | A dialogue turn rarely states more. |

> [!WARNING]
> **`LLM_PROVIDER=mock` caps what Q-EM can demonstrate.** Regex heuristics mostly produce
> `episodes` (excluded from entanglement), so the graph stays empty and Q-EM degenerates
> into plain top-k. `POST /v1/memories` and MCP `store_memory` are unaffected because the
> caller provides the compartment directly.

## Retrieval, HNSW & context cache

| Variable | Default | Notes |
|---|---|---|
| `RETRIEVAL_HYBRID` | `true` | `false` = pure vector ranking. Useful to measure the hybrid's contribution. |
| `RETRIEVAL_CANDIDATES` | `50` | Candidates **per path** before fusion. |
| `RETRIEVAL_HNSW_ITERATIVE` | `strict_order` | Iterative HNSW scan when filtering (`strict_order` · `relaxed_order` · `off`). |
| `HNSW_EF_SEARCH` | `150` | Candidate list size per PostgreSQL session (`SET hnsw.ef_search`). |
| `HNSW_ITERATIVE_SCAN` | `relaxed_order` | Iterative scan mode for filtered vector queries (`relaxed_order` · `strict_order` · `off`). |
| `CONTEXT_CACHE_ENABLED` / `CONTEXT_CACHE_TTL` | `true` / `60` | Redis cache for repeated `/v1/context/build` calls (seconds). |
| `RRF_K` | `60` | Reciprocal-rank-fusion damping; 60 is the reference value. |
| `RRF_WEIGHT_VECTOR` / `RRF_WEIGHT_FTS` | `1.0` / `1.0` | Relative weight of each path. |

Fusion is by **rank**, not by score: cosine similarity and `ts_rank` do not live on the same
scale, so combining their raw values would be meaningless.

## Q-EM engine

| Variable | Default | Notes |
|---|---|---|
| `QEM_ENTANGLE_THRESHOLD` | `0.7` | Cosine above which two memories are linked, on **both** write paths. Read at call time. ⚠️ Calibrated on English — see below. |
| `QEM_ENTANGLE_DAMPING` | `0.5` | Activation attenuation per hop. |
| `QEM_ENTANGLE_MAX_HOPS` | `2` | `1` = historical single-hop behaviour; `0` disables spreading. |
| `QEM_REDUNDANCY_THRESHOLD` | `0.90` | Above this cosine, only the highest-ranked candidate survives (below `0.90`, multilingual MiniLM merges distinct French memories). |
| `QEM_COLLAPSE_TOP_K` | `3` | Top-k candidates admitted before utility-density ranking (`score / tokens**β`). |
| `QEM_DENSITY_EXPONENT` | `0.5` | Density exponent `β` (`1.0` favours short fragments). |
| `QEM_RECENCY_HALFLIFE_DAYS` | `14` | Decay half-life since last access (`0` disables decay). Recalibrated from `90` → `14` on 11/08/2026. |

> [!WARNING]
> **`QEM_ENTANGLE_THRESHOLD=0.7` does not transfer to every language or embedding model.**
>
> Field measurement on 55 short, non-redundant French memories with
> `paraphrase-multilingual-MiniLM-L12-v2`: **8 edges at `0.70`, 52 at `0.62`** — nearest
> neighbours peaked around 0.68, so almost nothing cleared the default and the graph stayed
> effectively empty. A sparse graph raises no error; the entanglement phase simply has nothing
> to spread through.
>
> The default is left as-is on purpose: lowering it in the shipped configuration would change
> recall for every existing deployment, silently. Look at your own distribution instead:
>
> ```bash
> python scripts/rebuild_entanglement.py --agent my_agent --dry-run
> ```
>
> Two consequences to internalise. The threshold applies to **subsequent writes only** — after
> changing it, re-run the same script without `--dry-run`, or the existing memory stays exactly
> as connected as before. And watch `synaptiq_graph_edges_per_memory` (see Observability):
> aiming for roughly 1 edge per memory is a reasonable target, while too low a threshold
> spreads activation into unrelated memories and fills the packet with plausible noise.

## Compartments (v0.4)

Since `v0.4.0`, SynaptiQ uses **9 fixed brain-inspired compartments** (`synaptiq_core.compartments`)
plus `archives` (dormant, introduced in `v0.5.0`). Legacy `v0.3` agent-created collections were removed.

| Variable | Default | Notes |
|---|---|---|
| `QEM_REFLEXES_MAX_SHARE` | `0.20` | Max token budget share reserved for `reflexes` (brainstem, injected on every context). |
| `QEM_REFLEXES_INJECTES` | `8` | Max `reflexes` injected per context (`0` disables unconditional injection). |
| `QEM_CROYANCES_MAX_SHARE` | `0.15` | Max token budget share for `croyances` (legacy fallback `QEM_REFLECTIVE_MAX_SHARE`). |

## Sleep, reward & plasticity (v0.5)

Nothing is ever physically deleted: duplicates, stale unread memories, and consolidated episodes
move to the dormant `archives` compartment (restorable via `POST /v1/memories/{id}/restore`).

| Variable | Default | Notes |
|---|---|---|
| `SOMMEIL_DOUBLON_SEUIL` | `0.95` | Cosine threshold above which sleep archives duplicates (highest-ranked survives). |
| `SOMMEIL_OUBLI_SEUIL` | `0.05` | Recency floor under which never-read memories move to `archives` (never `reflexes`/`croyances`). |
| `SOMMEIL_OUBLI_AGE_MIN_JOURS` | `30` | Minimum age (days) before forgetting applies. |
| `SOMMEIL_CONSOLIDATION_AGE_MIN_JOURS` / `SOMMEIL_CONSOLIDATION_SEUIL` | `3` / `0.75` | Age and similarity threshold for clustering episodes into durable memories. |
| `SOMMEIL_CONSOLIDATION_GROUPES_MAX` | `20` | Max episode clusters consolidated per agent per sleep run. |
| `SOMMEIL_GRAPHE_MAX` | `500` | Max isolated nodes repaired per sleep run. |
| `SOMMEIL_PLASTICITE_FACTEUR` / `SOMMEIL_PLASTICITE_REPOS_JOURS` | `0.05` / `7` | Decay rate and idle threshold for reinforced edges only (floor `0.5`). |
| `RECOMPENSE_GAIN` | `0.1` | Recall multiplier `× (1 + gain × reward)`, `reward` clamped to `[-5, +5]`. |
| `PLASTICITE_PAS` | `0.1` | Edge weight increment when memories prove useful together (`reinforce`). |

## Ingestion pipeline

| Variable | Default | Notes |
|---|---|---|
| `EVENT_STREAM` / `EVENT_GROUP` / `EVENT_DLQ` | `synaptiq:events` / `synaptiq-workers` / `synaptiq:events:dlq` | |
| `EVENT_MAX_DELIVERIES` | `5` | Redeliveries before the dead-letter queue. |
| `EVENT_IDLE_RECLAIM_MS` | `30000` | Idle time before a pending message is reclaimed. |
| `EVENT_RECLAIM_INTERVAL_MS` | `15000` | Forced reclaim interval, so retries progress even under constant load. |
| `OUTBOX_POLL_SECONDS` | `0.5` | Relay polling interval. |
| `IDEMPOTENCY_TTL` | `86400` | |
| `HEALTH_OUTBOX_MAX_AGE_S` | `300` | Age of the oldest unpublished event above which `/v1/health` reports `"ingestion":"stalled"`. |

## Security

| Variable | Default | Notes |
|---|---|---|
| `SYNAPTIQ_TENANT` | `default` | The instance's tenant. **Never accepted from a request payload.** |
| `SYNAPTIQ_AUTH_REQUIRED` | `true` | `false` allows unauthenticated `read`/`write`. `admin` is refused either way. |
| `AUTH_CACHE_TTL` | `60` | API-key cache. Bounded revocation delay; `0` disables the cache. |
| `AUTH_CACHE_MAX` | `1024` | |
| `RATE_LIMIT` | `120/minute` | Per client IP (slowapi). |
| `CORS_ORIGINS` | *(empty)* | No browser origin allowed by default — SynaptiQ is called server-to-server. |

> [!IMPORTANT]
> `SYNAPTIQ_AUTH_REQUIRED=false` is a convenience for a trusted localhost instance. It does
> **not** open the GDPR purge: `admin` always requires a key. A convenience flag must not
> unlock an irreversible endpoint.

## Contradictions

| Variable | Default | Notes |
|---|---|---|
| `CONTRADICTION_JUDGE` | `auto` | `auto` · `llm` · `off`. `auto` = no judge while `LLM_PROVIDER=mock`, hence no automatic archiving. |
| `CONTRADICTION_SIM_THRESHOLD` | `0.8` | **Pre-filter only** — it bounds how many candidates reach the judge. |

Similarity alone never archives anything. An earlier version treated "close" as
"contradictory" and silently destroyed perfectly compatible preferences ("short emails" vs.
"emails in French" sit around 0.85 cosine). Archiving now requires an explicit verdict, and
the judge is fail-closed: no judge configured → nothing is archived.

## Observability

| Variable | Default | Notes |
|---|---|---|
| `LOG_FORMAT` | `text` | `json` for structured logs. |
| `LOG_LEVEL` | `INFO` | |

## MCP server

See [`mcp-server.md`](mcp-server.md#2-configuration).
