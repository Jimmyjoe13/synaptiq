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
├── src/            main.ts (UI, ~445 l) · nebula.ts (moteur 3D, ~560 l) · style.css · api.ts
├── index.html      coquille : tiroir cerveaux, réglages, bottom sheet mobile, grip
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

Validé en conditions réelles via Playwright (MCP navigateur), zéro erreur console :
desktop 3 924 souvenirs / 8 cerveaux / 4 879 synapses, recherche 25 résultats + 25 marques,
détail ouvert, fil d'Ariane OK ; mobile 390×844 : tiroir, bottom sheet, swipe, pinch, réglages.
Captures : `observatoire-constellation.png`, `observatoire-master.png`, `observatoire-detail.png`.