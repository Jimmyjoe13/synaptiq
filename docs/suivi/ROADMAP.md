# Feuille de route (Roadmap) — SynaptiQ

> **Mise à jour** : 18/12/2026 · Feuille de route consolidée.

---

## P0 — Actions immédiates (stabilisation & hygiène dépôt)

- [x] **Garde-fou HTTP MCP (`DELETE /mcp/`)**, committé le 25/12/2026 ; la prod porte déjà une version équivalente : vérifier `apps/mcp/server.py` + `tests/unit/test_mcp_server.py` (`proteger_transport_http_mcp`, incident `TaskGroup` sous `fastmcp`) puis livrer en prod.
- [ ] **Trier les scripts non suivis** : nettoyer les scripts de diagnostic temporaires à la racine et décider du suivi de `scripts/deploy_observatory.sh` / `scripts/start_oracle_tunnel.ps1`.

---

## P1 — Prochain lot prioritaire

- [ ] **Run LOCOMO complet (10 conversations, ~1 990 questions)** : obtenir la puissance statistique nécessaire (±2 pts) pour trancher l'apport mesuré de Q-EM vs baseline vectorielle (`make bench`).
- [ ] **Déploiement « stack ports internes »** : durcir l'exposition réseau des conteneurs prod après feu vert d'infrastructure.
- [ ] **Arbitrage récence sur `last_accessed_at`** : résoudre la boucle de rétroaction entre rappel et score de récence (`QEM_RECENCY_HALFLIFE_DAYS`).
- [ ] **Nettoyage compatibilité v0.4** : retirer les champs dépréciés `type` / `subtype` sur `POST /v1/memories` lorsque tous les clients sont sur `compartment`.

---

## P2 — Évolutions moyen terme

### Moteur, SDKs & Ops
- [ ] Profils Docker Compose `minimal` et `local-ai` (Ollama).
- [ ] Erreurs typées et pagination dans les SDKs Python et TypeScript.
- [ ] Traces OpenTelemetry et politiques automatisées de rétention/export.
- [ ] Exemples d'intégration prêts à l'emploi (LangGraph, MCP `stdio`).

### Observatoire des Cerveaux (`apps/observatory`)
- [x] Sylve, mode Aventure, étapes 1 et 2 : quêtes tirées des souvenirs, carnet, combat (en production depuis le 17/12/2026).
- [x] Chapitres 1–6, progression narrative, souvenirs et traits ; équipement et légendaires après les Hérauts. En production sur Oracle.
- [x] Aventure, chapitre 7 : [Le Fossoyeur](../aventure-chapitre-7.md), en production le 25/12/2026.
- [x] **Aventure : [cinq lots du jeu de rôle](../aventure-jeu-de-role.md)** (livrés le 25/12/2026, `7485cac`).
- [ ] **Aventure** : régler l’équilibrage d’après les retours de jeu, puis concevoir L’Égareur et Le Faux Prophète. Voir le [plan Aventure](../aventure-plan.md).
- [ ] Élargir le bestiaire et enrichir les quêtes au-delà des rencontres déjà livrées.
- [ ] Aventure, étape 4 : compétences par famille de régions, un gardien par zone, final au centre.
- [ ] Aventure, étape 5 : équilibrage (niveaux gagnés trop vite, fièvre sans danger à distance), manette et tactile, documentation, relecture complète.
- [x] Tests du jeu, typage et builds ajoutés à la CI le 25/12/2026 (premier passage à vérifier après le push).
- [ ] Sylve : essai sur un vrai téléphone et une vraie manette (les deux ne sont testés que simulés).
- [ ] Recherche sémantique vectorielle optionnelle côté BFF (en complément du plein texte FTS actuel).
- [ ] Visualisation des transitions de sommeil (`archives` et liens `supersedes_by`).

---

## Jalons livrés (historique)

| Jalon | Date | Résumé | Détails |
| :--- | :--- | :--- | :--- |
| **Observatoire · Sylve, mode Aventure (étapes 1 et 2)** | 17/12/2026 | Quêtes tirées des souvenirs sans IA, carnet, combat, trois armes, quatre créatures, en production | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **Observatoire · Graphismes et Sylve** | 15/12/2026 | Cerveaux anatomiques, synapses courbes, mode exploration à pied, BFF durci, mesures sur GPU réel, en production | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **Observatoire · Chantier E** | 03/12/2026 | Presets célestes, zoom amas 3D, liens profonds, frise chronologique, mode cinéma | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **Observatoire · Chantiers A–D** | 02/12/2026 | Refonte abyssale WCAG AA, gravité/orbites, mode 24 h, filtres, radar 2D, export PNG, thème Albâtre | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **Observatoire · UX 1–6** | 02/12/2026 | Lancement initial Three.js + BFF lecture seule, recherche clavier, tactile mobile | [`apps/observatory/README.md`](../../apps/observatory/README.md) |
| **v0.5.0** | 23/11/2026 | Sommeil nocturne (`archives`), `reinforce`, plasticité, rotation LLM OpenCode Go | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **v0.4.0** | 22/11/2026 | 9 compartiments cérébraux fixes remplaçant les collections libres | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **v0.3.0** | 01/08/2026 | Collections auto-organisées, benchmarks LOCOMO et comparatifs | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **v0.2.1 / v0.2.2** | 28/07/2026 | Audits P0/P1 (isolation F1, scopes MCP, juge contradiction, HNSW hors CTE) | [`CHANGELOG.md`](../../CHANGELOG.md) |
| **v0.2.0** | 24/07/2026 | Outbox transactionnel + relay Redis Streams, Alembic, auth, SDK TS | [`CHANGELOG.md`](../../CHANGELOG.md) |
