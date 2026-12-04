# État du projet SynaptiQ

> **Date de référence** : 04/12/2026 · **Version moteur** : `v0.5.0` · **Branche** : `main` (`39f2275` en local)

---

## 1. État par composant

| Composant | Emplacement | Version / État | Statut | Documentation |
| :--- | :--- | :--- | :--- | :--- |
| **Cœur Q-EM** | [`packages/core`](../../packages/core) | `v0.5.0` · 9 compartiments fixes + sommeil/plasticité | ✅ Production | [`DECISIONS.md`](DECISIONS.md) |
| **API REST** | [`apps/api`](../../apps/api/README.md) | `v0.5.0` · `/v1/*`, auth Bearer + scopes, `/metrics` | ✅ Production | [`apps/api/README.md`](../../apps/api/README.md) |
| **Worker & Sommeil** | [`apps/worker`](../../apps/worker/README.md) | `v0.5.0` · Redis Streams + DLQ, `sommeil.py` nocturne | ✅ Production | [`apps/worker/README.md`](../../apps/worker/README.md) |
| **Relay Outbox** | [`apps/relay`](../../apps/relay) | `v0.5.0` · publication transactionnelle outbox → Redis | ✅ Production | [`EXPLOITATION.md`](EXPLOITATION.md) |
| **Serveur MCP** | [`apps/mcp`](../../apps/mcp/server.py) | `v0.5.0` · `stdio` + `streamable-http` | ⚠️ Correctif local en attente | [`docs/mcp-server.md`](../mcp-server.md) |
| **Observatoire 3D** | [`apps/observatory`](../../apps/observatory/README.md) | Chantiers UX 1-6 + A-E (`39f2275`), lecture seule | ✅ Production | [`apps/observatory/README.md`](../../apps/observatory/README.md) |
| **SDK Python & TS** | [`packages/`](../../packages) | `synaptiq-sdk` · `@synaptiq/sdk` | ✅ Maintenu | [`docs/agent-integration.md`](../agent-integration.md) |

---

## 2. Repères qualité et volumétrie observés

- **Tests automatisés (v0.5.0, au 23/11/2026)** : 589 tests verts (508 unitaires + 81 intégration), couverture `packages/core` 95 % (seuil CI 90 %), `mypy` et `ruff` propres.
- **Observatoire des Cerveaux (prod, au 03/12/2026)** :
  - Validé Playwright desktop `1440×900` + mobile `390×844`, **0 erreur console**, zones saturées mesurées entre `0,0015 %` et `0,0164 %` (`< 0,1 %`), `0` chevauchement d'étiquettes 3D.
  - Volumétrie observée sur la prod : **~3 971 souvenirs · 8 cerveaux · ~4 934 synapses**.

---

## 3. Chantiers ouverts et points d'attention

| Priorité | Sujet | État exact | Action attendue |
| :---: | :--- | :--- | :--- |
| **P0** | Garde-fou MCP `DELETE /mcp/` | Modifications locales non commitées dans `apps/mcp/server.py` et `tests/unit/test_mcp_server.py` | Lancer les tests ciblés puis committer séparément |
| **P0** | Synchronisation GitHub (`origin/main`) | Commits Observatoire (`ec346e6`..`39f2275`) et refonte doc en local | Attendre validation explicite avant `git push` |
| **P1** | Déploiement stack « ports internes » | En attente côté infra | Arbitrage avant bascule |
| **P1** | Scripts ad hoc non suivis | Scripts de diagnostic à la racine et dans `scripts/` | Trier / archiver ou committer le nécessaire |
| **P1** | Benchmark LOCOMO complet | 10 conversations (~1 990 questions) non exécuté | Exécuter `make bench` avec endpoint LLM joignable |
