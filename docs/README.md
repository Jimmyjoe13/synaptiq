# Carte documentaire de SynaptiQ

Point d'entrée unique pour naviguer dans la documentation du workspace **SynaptiQ** (*1 sujet = 1 source de vérité*).

---

## 1. Vitrine, journal et gouvernance du dépôt

| Document | Rôle | Public |
| :--- | :--- | :--- |
| [README.md](../README.md) | Présentation produit, démarrage rapide, architecture et benchmarks | Utilisateurs & contributeurs |
| [JOURNAL.md](../JOURNAL.md) | Journal chronologique des sessions, jalons et incidents résolus | Équipe & suivi quotidien |
| [CHANGELOG.md](../CHANGELOG.md) | Notes de version détaillées (`0.2.0` → `0.5.0` + Observatoire) | Utilisateurs & ops |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Règles de contribution et tests | Contributeurs |
| [SECURITY.md](../SECURITY.md) | Politique de signalement sécurité | Sécurité |

---

## 2. Suivi et pilotage (`docs/suivi/`)

| Document | Rôle | Quand le lire / mettre à jour |
| :--- | :--- | :--- |
| [ETAT_PROJET.md](suivi/ETAT_PROJET.md) | Tableau de bord vivant des composants, métriques et chantiers ouverts | Début de session ou fin de livraison |
| [ROADMAP.md](suivi/ROADMAP.md) | Feuille de route priorisée (`P0` / `P1` / `P2` et jalons livrés) | Arbitrage de priorités |
| [DECISIONS.md](suivi/DECISIONS.md) | Registre des décisions d'architecture (`ADR-001` → `ADR-012`) | Avant de toucher un invariant cœur |
| [EXPLOITATION.md](suivi/EXPLOITATION.md) | Runbook dev/prod, santé, déploiement, sommeil nocturne et dépannage | Déploiement ou diagnostic incident |

---

## 3. Guides techniques et composants

| Document | Périmètre |
| :--- | :--- |
| [configuration.md](configuration.md) | Référence complète des variables `.env` (stockage, Q-EM, compartiments v0.4, sommeil/LLM v0.5) |
| [agent-integration.md](agent-integration.md) | Contrat d'intégration pour agents autonomes (écriture, rappel, budget tokens) |
| [mcp-server.md](mcp-server.md) | Installation, transports (`stdio` / `streamable-http`) et outils du serveur MCP |
| [apps/api/README.md](../apps/api/README.md) | API FastAPI `/v1/*`, authentification Bearer/scopes et observabilité |
| [apps/worker/README.md](../apps/worker/README.md) | Worker de consolidation Redis Streams, embeddings et sommeil nocturne (`sommeil.py`) |
| [aventure-plan.md](aventure-plan.md) | État par chapitre, vérifications et plan de reprise de la Sylve |
| [aventure-jeu-de-role.md](aventure-jeu-de-role.md) | Niveaux, butin, quêtes, personnage et rôle : les cinq lots validés le 25/12/2026 |
| [aventure-chapitre-7.md](aventure-chapitre-7.md) | Chapitre 7, Le Fossoyeur : conception, réglages et validation locale |
| [aventure-chapitre-8.md](aventure-chapitre-8.md) | Chapitre 8, L’Égareur : proposition à valider |
| [apps/observatory/README.md](../apps/observatory/README.md) | Observatoire des Cerveaux (frontend 3D lecture seule : constellation de cerveaux et Sylve Synaptique, le monde à explorer en balade ou en aventure) |
| [benchmarks/README.md](../benchmarks/README.md) | Protocole LOCOMO, rappel hybride et comparaison avec recherche statique |
| [benchmarks/EXPLAIN_retrieval.md](../benchmarks/EXPLAIN_retrieval.md) | Plans d'exécution `EXPLAIN ANALYZE` PostgreSQL/HNSW |

---

## 4. Documents locaux de travail et archives historiques

### Fichiers locaux (non versionnés, listés dans `.gitignore`)
- `AGENTS.md` — Registre des agents virtuels mobilisés sur le projet.
- `CLAUDE.md` — Règles techniques et pièges opérationnels détaillés pour les agents de code.
- `handoff.md` — Passage de relais opérationnel entre sessions (contexte d'instance privé).
- `SynaptiQ_Audit_et_Roadmap_15072026.md` — Audit technique fondateur du 15/07/2026 (archivé, conservé localement).

### Archive historique versionnée
- [synaptiq-blueprint.md](../synaptiq-blueprint.md) — Blueprint théorique initial du 08/07/2026 (vision 8 couches d'origine ; la référence technique courante est dans `README.md` et `docs/suivi/DECISIONS.md`).

---

## 5. Règles de mise à jour (hygiène documentaire)

1. **Fin de session significative** : ajouter une entrée datée en tête de [JOURNAL.md](../JOURNAL.md) et actualiser `handoff.md`.
2. **Livraison d'une fonctionnalité ou d'un correctif majeur** : mettre à jour [CHANGELOG.md](../CHANGELOG.md) et le tableau de [ETAT_PROJET.md](suivi/ETAT_PROJET.md).
3. **Décision d'architecture ou invariant modifié** : ajouter un ADR dans [DECISIONS.md](suivi/DECISIONS.md).
4. **Nouvelle variable d'environnement** : documenter dans [`.env.example`](../.env.example) **et** dans [configuration.md](configuration.md).
5. **Aucun secret ni chemin privé** (clés API, IP/FQDN privés d'instance, clés SSH) dans les fichiers versionnés ; ces éléments restent exclusivement dans les fichiers locaux gitignorés (`handoff.md`, `CLAUDE.md`).
