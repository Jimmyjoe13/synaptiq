# Journal de bord — SynaptiQ

Chronologie synthétique des sessions, livraisons et résolutions d'incidents du workspace.  
Pour le détail technique des versions, voir [`CHANGELOG.md`](CHANGELOG.md) ; pour l'état courant des composants, voir [`docs/suivi/ETAT_PROJET.md`](docs/suivi/ETAT_PROJET.md).

> **Modèle d'entrée (à copier en tête à chaque session significative)**
> ```markdown
> ## JJ/MM/AAAA — Titre court
> - **Objectif** : …
> - **Livré** : … (commits / fichiers)
> - **Validation** : … (tests / Playwright / santé)
> - **Suite** : …
> ```

---

## 25/12/2026 — Audit, stabilisation de Postgres, chapitre 7 et lot 1 du jeu de rôle

- **Livré en production** : `init: true` sur Postgres, après sauvegarde. La base s'était réinitialisée 10 fois en décembre, très probablement à cause de sondes `pg_isready` orphelines. Coupure d'environ 22 s, 5 542 souvenirs avant et après. API de l'Observatoire : reprise après une coupure de Postgres (`facab64`) ; ancienne version gardée sur le serveur.
- **Front livré** (`f0b2ac6`) : chapitre 7, site et mobile, et faute dans la piste du Maître d'Armes. Fichiers servis identiques au build, API non redémarrée.
- **Committé, pas déployé** : garde-fou MCP `DELETE /mcp/`, job CI du jeu. La version mobile, en ligne depuis le 18/12, est maintenant versionnée.
- **Validation** : 524 tests unitaires, 98 tests du jeu, ruff, mypy, typage et builds sur une copie propre. Tests d'intégration non relancés (Docker arrêté).
- **Lore** : note détaillée des lots 2 à 6 introuvable. [Proposition pour Le Fossoyeur](docs/aventure-chapitre-7.md) validée.
- **Chapitre 7** : veille des trois stèles, souvenir et main gauche. 106 tests, builds et parcours dans Chrome local. Corrige aussi la main droite du chapitre 4, presque noire et mal orientée, et le numéro de chapitre du carnet, toujours affiché « I ».
- **Lot 1 du [jeu de rôle](docs/aventure-jeu-de-role.md), en local** : points, 18 talents, quatre classes et Sève blanche pour en changer, équilibrage des créatures, décors des chapitres 4 à 6 rééclairés. 121 tests.
- **Lot 2, en local** : objets communs, rares et épiques, inventaire comparé, résine. 135 tests.
- **Lot 3, en local** : quêtes nées des nouveaux souvenirs, chroniques avec choix, ombre et pièce unique. 147 tests.
- **Lot 4, en local** : nom, taille, carrure, couleurs par pièce, motifs, équipement visible. 152 tests.
- **Lot 5, en local** : origine, huit entretiens avec la Voix, penchant envers Higgs. 157 tests.
- **Cinq lots livrés** (`7485cac`), front seul, site et mobile. Fichiers servis identiques au build, API non redémarrée. Contrôle en ligne par l’interface, au bureau et en 390 × 844 : entrée, annonce des souvenirs, atelier, carnet. Pas de partie complète en production.
- **Affichage au téléphone, livré** (`075c8e8`, front seul) : les annonces ne recouvrent plus les bulles d’action ; sur un petit écran couché, annonces et bulles ne sortent plus de l’écran. Mesuré sur cinq tailles, de 360 × 640 à 844 × 390.
- **26/12, livré** (`656ed11`, front seul) : sur un petit écran couché (740 × 360, 667 × 375), le niveau et les jauges ne recouvrent plus les compteurs du haut. Corrige aussi un défaut de `075c8e8` : en mode couché, la parole de la Voix passait sur les bulles d’action. Mesuré sur sept tailles, avec la plus longue parole du jeu.
- **26/12, première CI du jeu sur GitHub** : PR n° 1 en brouillon vers `main`, à ne pas fusionner sans accord. Les quatre jobs passent (157 tests du jeu, 524 unitaires et 81 d’intégration du moteur). SonarCloud échouait sur trois points : installation sans scripts dans la CI, valeur de départ d’un `reduce`, condition inutile. Corrigés.
- **26/12, committé, pas encore en ligne** : en Aventure, l’aperçu du souvenir proche disparaissait après chaque grand titre, jusqu’à l’ouverture d’un panneau ; il revient maintenant. Au téléphone, le grand titre passe seul, sans croiser annonces, jauges ni suivi de quête.
- **Suite** : surveiller Postgres quelques jours, retours de jeu de Jimmy sur les cinq lots, puis conception du chapitre 8 (L’Égareur).

## 18/12/2026 - La Sylve, chapitres 1 à 6 et accès Oracle

- **Livré** : fil rouge Mike–Higgs, six chapitres jouables, équipement et légendaires chez les Hérauts. [Détail et reprise](docs/aventure-plan.md).
- **Production** : Observatoire `0f5f9ff` sur Oracle ; seul le front a changé. Prototype de La Boucle sauvegardé avant bascule. Dernier contrôle : front et API répondent, PostgreSQL et Redis sains.
- **Validation** : 98 tests, TypeScript, et parcours de La Boucle dans Chrome local (erreur, trois passages, souvenir, oreille droite et XP après rechargement). Pas de parcours intégral en production.
- **Agent** : Codex CLI utilise désormais Oracle via Tailscale, au lieu de l’ancienne adresse locale. Lecture des dix compartiments via MCP confirmée ; pas de lancement de Codex, pas de test d’écriture. Pas de connecteur SynaptiQ direct pour Dot.
- **Suite** : concevoir Le Fossoyeur, puis L’Égareur et Le Faux Prophète. Aucun travail ni déploiement en cours à la clôture.

## 17/12/2026 — Sylve · mode Aventure, étapes 1 et 2 sur 5
- **Objectif** : faire de l'exploration un jeu de rôle dont les quêtes et les créatures viennent des souvenirs du cerveau.
- **Livré** (`493f651` à `0e36748`, fusionnés dans `main` et déployés le jour même, après feu vert de Jimmy) : choix balade ou aventure à l'entrée ; quêtes tirées des souvenirs par des règles, sans IA, carnet et recueil des lectures ; combat en temps réel (trois armes, esquive, verrouillage, quatre créatures, nids qui voilent un souvenir) ; défaite sans perte ; sons synthétisés ; partie exportable ; gestes au doigt. Trois défauts visibles en balade corrigés au passage (ADR-012).
- **Validation** : 602 tests verts en CI (521 unitaires, 81 d'intégration), 44 tests des règles, `tsc` et build propres, neuf genres de quêtes et seize cas de combat joués par un robot, 564 images sans pixel invalide, mémoire stable sur douze mondes, environ 1 ms de carte graphique par image en combat. Version construite essayée avant la bascule, fichiers comparés par empreinte, puis parcours rejoué en production sur ordinateur et au doigt (simulé) : quête, carnet, combat, export, retour en balade, aucune réponse en erreur.
- **Suite** : prochaine session, à la demande de Jimmy : un lore, un bestiaire plus large, des quêtes plus riches, de l'équipement à ramasser. Puis étapes 4 (compétences et gardiens) et 5 (finitions). Toujours à faire : essai sur un vrai téléphone et une vraie manette.

## 15/12/2026 — Observatoire · refonte graphique et Sylve Synaptique
- **Objectif** : améliorer nettement le rendu 3D et ajouter un mode exploration libre avec un personnage personnalisable.
- **Livré** (`2c55616` à `9018059`, fusionnés dans `main` et déployés le jour même) : BFF durci (CORS fermé, écriture refusée par Postgres, graphe sans texte complet, plus de troncature de `master`) ; cerveaux anatomiques, synapses courbes et influx ; la Sylve Synaptique, forêt bioluminescente jouable au clavier, à la manette et au doigt ; résolution adaptative. CI réparée (5 remarques ruff dans `graph_api.py`, rouge sur `main` depuis le push du jour). Historique de `main` nettoyé de ses informations privées, puis poussé. Trois relectures indépendantes (constellation, Sylve, API et livraison), une vingtaine de défauts corrigés, procédure de livraison avec retour en arrière.
- **Validation** : 602 tests verts en CI (521 unitaires, 81 d'intégration), API et cache vérifiés sur de vrais conteneurs Postgres et Caddy, `tsc` et build propres, parcours navigateur complets, 58 à 60 images/s dans les dix zones sur GPU intégré, version construite testée, puis parcours rejoués sur la production : 60 images/s en 1080p, console propre, aucun en-tête CORS, écriture refusée par Postgres. Les creux de 5 s relevés viennent du portable, qui se bride quand sa batterie est faible ; la qualité automatique les absorbe.
- **Suite** : essai sur un vrai téléphone et une vraie manette, testés seulement en simulation.

## 04/12/2026 — Refonte de l'architecture documentaire du workspace
- **Objectif** : structurer la documentation du dépôt, créer un journal de bord et des documents de suivi à jour avec la `v0.5.0` et l'Observatoire.
- **Livré** : création de [`docs/README.md`](docs/README.md), `JOURNAL.md`, [`docs/suivi/ETAT_PROJET.md`](docs/suivi/ETAT_PROJET.md), [`docs/suivi/ROADMAP.md`](docs/suivi/ROADMAP.md), [`docs/suivi/DECISIONS.md`](docs/suivi/DECISIONS.md), [`docs/suivi/EXPLOITATION.md`](docs/suivi/EXPLOITATION.md) ; mise à jour de [`docs/configuration.md`](docs/configuration.md) (compartiments v0.4, HNSW/cache, OpenCode Go et sommeil v0.5), [`apps/api/README.md`](apps/api/README.md), [`apps/worker/README.md`](apps/worker/README.md), [`README.md`](README.md) et des fichiers locaux de suivi.
- **Validation** : contrôle des liens relatifs, vérification absence de secrets/chemins privés dans les fichiers versionnés, `git status` propre.
- **Suite** : trier et committer séparément le garde-fou MCP (`apps/mcp/server.py` + `tests/unit/test_mcp_server.py`) et pousser les commits locaux après feu vert.

## 03/12/2026 — Observatoire des Cerveaux · Chantier E (immersion & partage)
- **Objectif** : enrichir l'exploration temporelle, le partage et l'immersion pleine page de [`apps/observatory`](apps/observatory/README.md).
- **Livré** (`39f2275`) : presets mécanique céleste (*Calme*, *Vivant*, *Vortex*, *Apesanteur*), zoom par région 3D au clic sur les étiquettes d'amas, liens profonds URL (`#brain=...&mem=...`) + bouton Lien, frise chronologique (`#timeline`, lecture `1×`/`2×`/`5×`), mode cinéma (touche `C`), garde-fou d'exclusion `#onboarding` / `#timeline`.
- **Validation** : `npm run build` (`tsc --noEmit` + Vite), déploiement prod et suite Playwright desktop `1440×900` + mobile `390×844` (0 erreur console, saturés `0,0015 %` en mode cinéma, lien profond auto-ouvert).
- **Suite** : push git sur confirmation utilisateur.

## 02/12/2026 — Observatoire des Cerveaux · Création & refonte UI/UX (Chantiers 1-6 et A-D)
- **Objectif** : doter SynaptiQ d'une visualisation 3D lecture seule des cerveaux, puis la hisser au niveau produit.
- **Livré** (`a9ab7ef`, `d808197`, `096c0a7`, `ec346e6`, `be6be79`, `da25e05`, `48b2967`) :
  - BFF FastAPI lecture seule (`apps/observatory/server/graph_api.py`, pool Postgres 1-4, aucune écriture) + frontend Three.js/Vite/TS déployé derrière Caddy sur le tailnet.
  - Chantiers UX 1-6 : étiquettes 3D, fil d'Ariane, détail avec jauges et liens clavier, recherche plein texte, mobile (tiroir, bottom sheet, swipe `TouchEvent`, pinch), réglages persistés.
  - Chantier A : identité abyssale (`Syne` + `Plus Jakarta Sans` + `JetBrains Mono`), icônes SVG inline (`icons.ts`), dock unifié repliable, skeleton loaders, accessibilité WCAG AA (`≥ 44 px`, `prefers-reduced-motion/transparency`).
  - Chantier B : mécanique céleste réglable sur 3 échelles (gravité, orbites étoiles/amas/galaxies, tracés orbitaux), géométrie indexée partagée points/synapses, easing `easeInOutCubic`, hover magnétique GPU, halos `InstancedMesh`, LOD et déconfliction des étiquettes.
  - Chantier C : mode Activité récente `24 h` (`aAgeHours`), filtres combinés (régions + date + importance), radar minimap 2D (`minimap.ts`), historique Précédent/Suivant (`Alt+←`/`Alt+→`).
  - Chantier D : onboarding 3 étapes, export PNG synchrone avec cartouche daté, thème clair optionnel (*Albâtre Minéral*).
- **Validation** : validé Playwright desktop + mobile sur la prod déployée (0 erreur console, saturés `0,0025 %` à `0,0164 %` `< 0,1 %`, 0 chevauchement d'étiquettes).

## 23/11/2026 — Moteur v0.5.0 · Sommeil, récompense, plasticité & OpenCode Go
- **Objectif** : consolider la mémoire dans le temps sans jamais supprimer de données et automatiser les appels LLM gratuits.
- **Livré** (`f73bca1`, `e65aac3`, `4ab066c`) :
  - Compartiment dormant `archives` + `POST /v1/memories/{id}/restore` (`restore_memory` MCP) : aucune suppression physique.
  - Job nocturne `apps/worker/sommeil.py` (déduplication, consolidation des épisodes, oubli vers `archives`, réparation graphe, plasticité bornée ≥ 0,5).
  - Récompense explicite `POST /v1/memories/reinforce` (`reinforce` MCP, `reward` ±1 borné ±5).
  - Client LLM `synaptiq_core.llm` avec rotation des modèles `-free` OpenCode Go (`x-opencode-session`, budget min 512 tokens et relance doublée si tronqué).
- **Validation** : 589 tests verts (508 unitaires + 81 intégration), migration `20261123_sommeil` appliquée en prod.
- **Incident noté** : un `DELETE /mcp/` a provoqué un crash `TaskGroup` sous `fastmcp` — correctif `proteger_transport_http_mcp` préparé en local (`apps/mcp/server.py` + `tests/unit/test_mcp_server.py`), à valider et committer séparément.

## 22/11/2026 — Moteur v0.4.0 · 9 compartiments cérébraux fixes
- **Objectif** : supprimer la dérive de taxonomie des collections libres (`v0.3`) en unifiant comportement et rangement.
- **Livré** (`d0ed7f9`, `15c7b01`) : `synaptiq_core/compartments.py` (`COMPARTIMENTS`, 9 régions fixes), `memories.type` déduit du compartiment, prototypes de classement partagés API/worker, exclusion de `reflexes` et `croyances` du classement automatique, migration `20261122_compartments`.

## 26–27/09/2026 — Filtrage projet, banc de rappel & calibrage Q-EM
- **Livré** : colonne `memories.project` (lot B, migration `20260926_memory_project`), famille `reflective` (renommée ensuite `croyances`), banc de rappel privé (`scripts/bench_export.py` + `benchmarks/recall_bench.py`), calibrage Q-EM (seuil redondance `0,90` trié par meilleur score, agrégation d'intrication `max`, `explain=true`), correctif SQLAlchemy 2.1 force `postgresql+psycopg2://` dans `migrations/env.py`.

## 01/08/2026 — Moteur v0.3.0 · Collections auto-organisées & documentation
- **Livré** : auto-organisation par collections (remplacée en `v0.4` par les compartiments fixes), mise en cohérence des guides (`docs/configuration.md`, `docs/agent-integration.md`, `docs/mcp-server.md`) et benchmarks comparatifs.

## 28–31/07/2026 — Moteur v0.2.1 / v0.2.2 · Audits P0/P1 & séparation prod/dev
- **Livré** : isolation tenant+agent dans `build_context` (F1), scopes `api_keys` et suppression de `agent_id` des paramètres MCP (`SYNAPTIQ_AGENT_ID` obligatoire), juge de contradiction fail-closed, purge RGPD `admin`, index HNSW sorti de la CTE (64–125 ms → 6–9 ms), vectorisation `numpy` (`×35`), séparation stricte `synaptiq_db` (prod) / `synaptiq_dev` (dev).

## 24/07/2026 — Moteur v0.2.0 · Socle de fiabilité
- **Livré** (`681ef85`) : outbox transactionnel + relay Redis Streams + DLQ, migrations Alembic, auth requise par défaut, SDK TypeScript (`@synaptiq/sdk`), validation E2E des embeddings multilingues 384 dims.

## 08–15/07/2026 — Genèse & audit initial
- **Livré** : blueprint architectural (`synaptiq-blueprint.md`), PoC FastAPI + PostgreSQL/pgvector + worker + MCP + SDK Python, puis audit technique du 15/07 identifiant les chantiers de fiabilité résolus en `v0.2`.
