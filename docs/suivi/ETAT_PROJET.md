# État du projet SynaptiQ

> **Date de référence** : 15/12/2026 · **Version moteur** : `v0.5.0` · **Branches** : `main` (`3a004e9`, poussée) et `feat/sylve` (Observatoire, à déployer)

---

## 1. État par composant

| Composant | Emplacement | Version / État | Statut | Documentation |
| :--- | :--- | :--- | :--- | :--- |
| **Cœur Q-EM** | [`packages/core`](../../packages/core) | `v0.5.0` · 9 compartiments fixes + sommeil/plasticité | ✅ Production | [`DECISIONS.md`](DECISIONS.md) |
| **API REST** | [`apps/api`](../../apps/api/README.md) | `v0.5.0` · `/v1/*`, auth Bearer + scopes, `/metrics` | ✅ Production | [`apps/api/README.md`](../../apps/api/README.md) |
| **Worker & Sommeil** | [`apps/worker`](../../apps/worker/README.md) | `v0.5.0` · Redis Streams + DLQ, `sommeil.py` nocturne | ✅ Production | [`apps/worker/README.md`](../../apps/worker/README.md) |
| **Relay Outbox** | [`apps/relay`](../../apps/relay) | `v0.5.0` · publication transactionnelle outbox → Redis | ✅ Production | [`EXPLOITATION.md`](EXPLOITATION.md) |
| **Serveur MCP** | [`apps/mcp`](../../apps/mcp/server.py) | `v0.5.0` · `stdio` + `streamable-http` | ⚠️ Correctif local en attente | [`docs/mcp-server.md`](../mcp-server.md) |
| **Observatoire 3D** | [`apps/observatory`](../../apps/observatory/README.md) | En production : UX 1-6 + A-E (`39f2275`). Prêt sur `feat/sylve` : refonte graphique, Sylve Synaptique, BFF durci | ⚠️ Nouvelle version à déployer | [`apps/observatory/README.md`](../../apps/observatory/README.md) |
| **SDK Python & TS** | [`packages/`](../../packages) | `synaptiq-sdk` · `@synaptiq/sdk` | ✅ Maintenu | [`docs/agent-integration.md`](../agent-integration.md) |

---

## 2. Repères qualité et volumétrie observés

- **Tests automatisés (v0.5.0, au 23/11/2026)** : 589 tests verts (508 unitaires + 81 intégration), couverture `packages/core` 95 % (seuil CI 90 %), `mypy` et `ruff` propres.
- **Suite complète (branche `feat/sylve`, au 15/12/2026)** : 593 tests verts (512 unitaires + 81 intégration), dont 1 du garde-fou MCP pas encore commité.
- **Observatoire, nouvelle version (au 15/12/2026, non déployée)** : 58 à 60 images/s en plein écran 1080p sur GPU intégré, constellation et dix zones de la Sylve ; 0 erreur console. Volumétrie : **4 387 souvenirs · 10 cerveaux · 5 249 synapses**.
- **Observatoire des Cerveaux (prod, au 03/12/2026)** :
  - Validé Playwright desktop `1440×900` + mobile `390×844`, **0 erreur console**, zones saturées mesurées entre `0,0015 %` et `0,0164 %` (`< 0,1 %`), `0` chevauchement d'étiquettes 3D.
  - Volumétrie observée sur la prod : **~3 971 souvenirs · 8 cerveaux · ~4 934 synapses**.

---

## 3. Chantiers ouverts et points d'attention

| Priorité | Sujet | État exact | Action attendue |
| :---: | :--- | :--- | :--- |
| **P0** | Garde-fou MCP `DELETE /mcp/` | Modifications locales non commitées dans `apps/mcp/server.py` et `tests/unit/test_mcp_server.py` | Lancer les tests ciblés puis committer séparément |
| **P0** | Déploiement de l'Observatoire (`feat/sylve`) | Version testée en local. **La prod garde un CORS ouvert tant que `observatory-api` n'est pas reconstruit.** La CI de `main` reste rouge (ruff) jusqu'à la fusion | Feu vert, puis [`EXPLOITATION.md`](EXPLOITATION.md) § 4.2 |
| **P1** | Déploiement stack « ports internes » | En attente côté infra | Arbitrage avant bascule |
| **P1** | Scripts ad hoc non suivis | Scripts de diagnostic à la racine et dans `scripts/` | Trier / archiver ou committer le nécessaire |
| **P1** | Benchmark LOCOMO complet | 10 conversations (~1 990 questions) non exécuté | Exécuter `make bench` avec endpoint LLM joignable |
