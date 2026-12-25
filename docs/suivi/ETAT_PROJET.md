# État du projet SynaptiQ

> **Date de référence** : 18/12/2026 · **Moteur** : `v0.5.0` · **Front Oracle** : `0f5f9ff` depuis `feat/aventure-lot1` (branche locale, sans fusion ni push de ce lot).

---

## 1. État par composant

| Composant | Emplacement | Version / État | Statut | Documentation |
| :--- | :--- | :--- | :--- | :--- |
| **Cœur Q-EM** | [`packages/core`](../../packages/core) | `v0.5.0` · 9 compartiments fixes + sommeil/plasticité | ✅ Production | [`DECISIONS.md`](DECISIONS.md) |
| **API REST** | [`apps/api`](../../apps/api/README.md) | `v0.5.0` · `/v1/*`, auth Bearer + scopes, `/metrics` | ✅ Production | [`apps/api/README.md`](../../apps/api/README.md) |
| **Worker & Sommeil** | [`apps/worker`](../../apps/worker/README.md) | `v0.5.0` · Redis Streams + DLQ, `sommeil.py` nocturne | ✅ Production | [`apps/worker/README.md`](../../apps/worker/README.md) |
| **Relay Outbox** | [`apps/relay`](../../apps/relay) | `v0.5.0` · publication transactionnelle outbox → Redis | ✅ Production | [`EXPLOITATION.md`](EXPLOITATION.md) |
| **Serveur MCP** | [`apps/mcp`](../../apps/mcp/server.py) | `v0.5.0` · `stdio` + `streamable-http` | ✅ Production | [`docs/mcp-server.md`](../mcp-server.md) |
| **Observatoire 3D** | [`apps/observatory`](../../apps/observatory/README.md) | Balade et Aventure, chapitres 1–7 et jeu de rôle, front `7485cac` | ✅ Production | [Plan Aventure](../aventure-plan.md) |
| **SDK Python & TS** | [`packages/`](../../packages) | `synaptiq-sdk` · `@synaptiq/sdk` | ✅ Maintenu | [`docs/agent-integration.md`](../agent-integration.md) |

---

## 2. Repères qualité et volumétrie observés

- **Tests automatisés (v0.5.0, au 23/11/2026)** : 589 tests verts (508 unitaires + 81 intégration), couverture `packages/core` 95 % (seuil CI 90 %), `mypy` et `ruff` propres.
- **Suite complète (CI de `main`, au 17/12/2026)** : 602 tests verts (521 unitaires + 81 intégration). S'y ajoutent 44 tests des règles du jeu, lancés à la main (`npm test` dans `apps/observatory`), pas encore dans la CI.
- **Observatoire (prod, au 17/12/2026)** : parcours rejoué en balade et en aventure, sur ordinateur et au doigt (simulé), aucune réponse en erreur, console propre ; 60 images/s après un combat et au doigt. Les creux relevés ce jour-là dans la clairière (45, puis 5 images/s) ne sont pas concluants : un autre onglet 3D prenait alors 84 à 92 % de la carte graphique du PC. À remesurer au calme. Volumétrie : **4 424 souvenirs · 10 cerveaux · 5 260 synapses**.
- **Observatoire (au 15/12/2026)** : 58 à 60 images/s en plein écran 1080p sur GPU intégré, constellation et dix zones de la Sylve.
- **Observatoire des Cerveaux, version précédente (au 03/12/2026)** :
  - Validé Playwright desktop `1440×900` + mobile `390×844`, **0 erreur console**, zones saturées mesurées entre `0,0015 %` et `0,0164 %` (`< 0,1 %`), `0` chevauchement d'étiquettes 3D.
  - Volumétrie observée sur la prod : **~3 971 souvenirs · 8 cerveaux · ~4 934 synapses**.

---

## 3. Chantiers ouverts et points d'attention

| Priorité | Sujet | État exact | Action attendue |
| :---: | :--- | :--- | :--- |
| **P1** | API de l'Observatoire | Reprise après un redémarrage de Postgres corrigée et testée, pas encore déployée | Livrer `server/graph_api.py`, puis le front (faute corrigée dans la piste du Maître d'Armes) |
| **P1** | Déploiement stack « ports internes » | En attente côté infra | Arbitrage avant bascule |
| **P1** | Scripts ad hoc non suivis | Scripts de diagnostic à la racine et dans `scripts/` | Trier / archiver ou committer le nécessaire |
| **P1** | Sylve, mode Aventure | Sept chapitres et les cinq lots du jeu de rôle en production | Retours de jeu sur les [lots 1 à 5](../aventure-jeu-de-role.md), puis L’Égareur et Le Faux Prophète. Partie complète en prod et équilibrage encore à vérifier. |
| **P1** | Connexion agent | Codex CLI : Oracle via Tailscale, lecture MCP confirmée ; Dot : pas de connecteur direct | Écriture non testée ; aucune migration de mémoire Dot. |
| **P1** | Observatoire sur vrai matériel | Téléphone et manette testés en simulation seulement | Essai réel |
| **P1** | Benchmark LOCOMO complet | 10 conversations (~1 990 questions) non exécuté | Exécuter `make bench` avec endpoint LLM joignable |
