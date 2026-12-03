# SynaptiQ · Observatoire des Cerveaux

Frontend de visualisation **lecture seule** des cerveaux SynaptiQ : une nébuleuse 3D
(Three.js + Vite + TypeScript) où chaque agent est une galaxie, chaque compartiment un
amas coloré par région cérébrale, chaque souvenir un point et chaque intrication une
synapse. Livré et déployé le **02/12/2026**.

## Accès

```
https://<FQDN_TAILNET>:8443
```

Tailnet uniquement (tous les appareils de l'utilisateur, téléphone compris).
Le FQDN est obligatoire (certificat Tailscale) ; l'IP `<IP_TAILNET>` ne suffit pas en HTTPS.

## Architecture

```
apps/observatory/
├── src/            main.ts (UI + historique + onboarding + export)
│                   nebula.ts (moteur 3D, mécanique céleste, LOD, shaders)
│                   minimap.ts (radar tactique 2D) · icons.ts (SVG inline)
│                   style.css (thèmes Abyssal & Albâtre) · api.ts
├── index.html      coquille : dock unifié, barre historique, radar, réglages, onboarding
├── server/
│   ├── graph_api.py   BFF FastAPI lecture seule, accès Postgres direct (pool 1-4), aucune écriture
│   └── Dockerfile     python:3.12-alpine
├── Caddyfile.web   edge : /v1/* → observatory-api, reste → dist statique
└── docker-compose.yml
```

- **`synaptiq-observatory-api`** : BFF graphe, aucun port publié, atteint seulement par le web.
  Endpoints : `/v1/overview`, `/v1/brains/{agent}`, `/v1/memories/{id}`, `/v1/search`, `/health`.
- **`synaptiq-observatory-web`** : Caddy, `127.0.0.1:8081→80`, exposé au tailnet par
  `tailscale serve --https=8443` (n'a pas touché au serve 443 existant).
- Réseau Docker externe `synaptiq_synaptiq-network` ; `.env` serveur dérivé du conteneur
  `synaptiq-api` existant (jamais de secret en clair dans le dépôt).
- Déploiement sur l'instance OCI : `/opt/synaptiq-observatory` (voir `scripts/deploy_observatory.sh`).

## Fonctionnalités (chantiers UX 1-6, commits `a9ab7ef` + `d808197`)

1. **Lisibilité** : étiquettes 3D des cerveaux (sprites) dans la constellation ; au survol
   d'un amas, compartiment + région + volume.
2. **Navigation** : fil d'Ariane constellation → cerveau → souvenir, chaque maillon
   cliquable, transitions de caméra douces, molette progressive.
3. **Panneau détail** : date lisible, région en toutes lettres, jauges importance /
   confiance / récompense, compteur de liens, souvenirs liés navigables au clavier.
4. **Recherche** : plein texte, surbrillance du terme, flèches + entrée, fermeture échap.
5. **Mobile** : tiroir cerveaux (`#brains-toggle`), détail en bottom sheet plein largeur
   avec grip, swipe bas pour fermer (événements **touch**, pas souris), pinch pour zoomer.
6. **Réglages** (`#settings-toggle`) : bloom, densité de points, vitesse de rotation —
   persistés en localStorage.

Contraste calibré : bloom ÷2 avec seuil relevé, points et halos atténués, zones saturées
< 0,1 % de l'écran mesurées au rendu réel.

## Refonte UI/UX — Chantiers A à D (02/12/2026)

1. **Chantier A — Identité abyssale, dock unifié & accessibilité WCAG AA** (`ec346e6`) :
   - Typographie `Syne` + `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), vignettage,
     grain léger, icônes SVG inline (`icons.ts`) sans glyphes bruts.
   - Dock gauche repliable sur desktop (onglets Cerveaux / Filtres), skeleton loaders
     au chargement du détail, bouton « Copier l'ID », états vides et erreurs avec réessai.
   - Boutons natifs, `:focus-visible`, cibles tactiles ≥ 44 px, support
     `prefers-reduced-motion` et `prefers-reduced-transparency`.
2. **Chantier B — Mécanique céleste, motion design & LOD** (`be6be79`) :
   - Réglages physiques persistés : **Gravité**, **Orbite des étoiles**, **Orbite des amas**,
     **Orbite des galaxies** et **Tracés orbitaux** (géométrie indexée partagée entre
     étoiles et synapses, suivi caméra verrouillé au focus).
   - Transitions caméra `easeInOutCubic` indépendantes du framerate, hover magnétique
     shader (`uHovered` + tooltip ancré), anneaux de cœur `InstancedMesh`, LOD synapses
     et déconfliction verticale des étiquettes 3D (zéro chevauchement).
3. **Chantier C — Exploration avancée** (`da25e05`) :
   - Mode **Activité récente (24 h)** (`#recent-toggle`, onde pulsée ambre-cyan via `aAgeHours`).
   - Filtres combinés : régions cérébrales + fenêtre temporelle (`Tout` / `24 h` / `7 j` / `30 j`)
     + seuil d'importance minimale (`0 %` – `100 %`) avec résumé temps réel.
   - **Minimap / Radar tactique 2D** (`minimap.ts`) avec cône caméra et vol au clic.
   - **Historique de navigation** Précédent / Suivant (`Alt+←` / `Alt+→`).
4. **Chantier D — Finitions produit** (`48b2967`) :
   - **Onboarding discret** en 3 étapes au premier lancement (réouvrable via `?`).
   - **Export PNG** synchrone de la vue 3D avec cartouche daté.
   - **Thème clair optionnel (*Albâtre Minéral*)** basculable dans Réglages (`NormalBlending`,
     bloom désactivé et sprites adaptés pour un contraste élevé sur fond clair).
5. **Chantier E — Exploration temporelle, partage & immersion** (03/12/2026) :
   - **Presets de mécanique céleste** (*Calme*, *Vivant*, *Vortex*, *Apesanteur*) dans Réglages.
   - **Zoom par région 3D** : clic direct sur n'importe quelle étiquette d'amas `.comp-label`
     pour voler vers son centroïde et suivre son orbite.
   - **Liens profonds URL** (`#brain=...&mem=...`) synchronisés + bouton « Lien » dans le détail.
   - **Frise chronologique** (`#timeline`) pour rejouer la naissance des souvenirs dans le temps
     (lecture 1× / 2× / 5× + curseur).
   - **Mode Cinéma** (touche `C` ou outil dédié) masquant tout le HUD pour l'immersion pure.

## Développement

```bash
cd apps/observatory
npm install
npm run dev      # dev local (proxy /v1 → API)
npm run build    # → dist/ (ignoré par git, artefact de build)
```

Livraison sur l'instance :

```bash
scp -r dist <USER>@<HOST_OCI>:/opt/synaptiq-observatory/dist-new
# puis sur le serveur :
sudo rm -rf dist && mv dist-new dist && docker restart synaptiq-observatory-web
```

## Pièges connus (leçons de la session)

- `PickResult` s'exporte depuis `nebula.ts`, pas `api.ts`.
- Le tiroir mobile était bloqué par un ancien `@media (max-width:900px){#brains{display:none}}` : supprimé.
- Le swipe se teste avec `new Touch` / `TouchEvent` synthétiques, jamais la souris.
- Éditions de fichiers côté Windows : `[IO.File]::ReadAllText/WriteAllText` UTF8 **sans BOM** ;
  ne jamais réparer un mojibake par boucle de réencodage — réécrire le fichier proprement.
- `dist/` et `node_modules/` sont ignorés (`d808197`) : ne pas les remettre sous suivi.

## Tests

Validé en conditions réelles via Playwright sur la prod déployée (`https://<FQDN_TAILNET>:8443/`),
zéro erreur console ni pageerror sur tout le parcours :
- **Desktop 1440×900** : 3 924 souvenirs / 8 cerveaux / 4 879 synapses, onboarding 3 étapes,
  mode 24 h (0,0025 % saturés), constellation sombre (0,0092 % saturés), zoom `master`
  (0,0102 % saturés, 0 chevauchement d'étiquettes), filtres combinés + état vide, radar 2D,
  recherche clavier + détail, historique Précédent/Suivant, export PNG (596 Ko), thème clair Albâtre.
- **Mobile 390×844** : onboarding, cibles tactiles ≥ 44 px, tiroir + backdrop, bottom sheet
  + swipe `TouchEvent`, pinch à deux doigts, accès aux réglages et outils.