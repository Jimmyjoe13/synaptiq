# SynaptiQ · Observatoire des Cerveaux

Frontend **lecture seule** des cerveaux SynaptiQ (Three.js + Vite + TypeScript), en deux modes :

- **la constellation** : chaque agent est un cerveau anatomique, chaque compartiment une région
  du cortex, chaque souvenir un neurone et chaque intrication une synapse courbe parcourue d'influx ;
- **la Sylve Synaptique** : on entre à pied dans un cerveau, devenu une forêt bioluminescente de
  nuit. Chaque plante est un souvenir, chaque filament une intrication, chaque portail un autre agent.

Première version déployée le **02/12/2026**, refonte graphique et Sylve le **15/12/2026**, mode Aventure (quêtes et combat)
le **17/12/2026**. Le front Oracle du **18/12/2026** (`0f5f9ff`) incluait les six premiers chapitres ; celui du **25/12/2026** (`7485cac`) ajoute Le Fossoyeur et le [jeu de rôle](../../docs/aventure-jeu-de-role.md). Voir le [plan Aventure](../../docs/aventure-plan.md) pour les validations et la prochaine rencontre.

En Aventure, les Hérauts de Higgs peuvent lâcher de l’équipement, y compris légendaire. Ramasser avec **E** puis ouvrir le carnet pour équiper. Aucun équipement n’est garanti au prologue.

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
│   │               nebula.ts (constellation : cerveaux, orbites, caméra, sélection)
│   │               minimap.ts (radar tactique 2D) · icons.ts (SVG inline)
│   │               style.css (thèmes Abyssal & Albâtre) · api.ts
│   ├── rendu/      briques communes : chaine (rendu, halo et ACES en une passe), qualite (résolution
│   │               adaptative), ciel (cubemap cuite), cortex, neurones, synapses (rubans courbes instanciés)
│   └── sylve/      mode exploration, chargé à la demande (voir plus bas)
├── public/         cerveau.bin (anatomie cuite) · sylve/ (personnages et animations CC0)
├── scripts/        bake-cerveau.mjs (fabrique cerveau.bin, à relancer si l'anatomie change)
├── index.html      coquille : dock unifié, barre historique, radar, réglages, onboarding
├── server/
│   ├── graph_api.py   BFF FastAPI lecture seule, accès Postgres direct (pool 1-4, les demandes
│   │                  en trop attendent ; écriture refusée et requêtes coupées à 15 s par Postgres)
│   └── Dockerfile     python:3.12-alpine
├── Caddyfile.web   edge : /v1/* → observatory-api, reste → dist statique
└── docker-compose.yml
```

- **`synaptiq-observatory-api`** : BFF graphe, aucun port publié, atteint seulement par le web.
  Endpoints : `/v1/graph/overview`, `/v1/graph/brain/{agent}`, `/v1/graph/memory/{id}`, `/v1/graph/search`, `/health`.
  Aucun CORS : la page et l'API partagent la même origine. Le graphe ne contient que des extraits, le texte
  complet d'un souvenir n'est lu qu'à son ouverture.
- **`synaptiq-observatory-web`** : Caddy, `127.0.0.1:8081→80`, exposé au tailnet par
  `tailscale serve --https=8443` (n'a pas touché au serve 443 existant).
- Réseau Docker externe `synaptiq_synaptiq-network` ; `.env` serveur dérivé du conteneur
  `synaptiq-api` existant (jamais de secret en clair dans le dépôt).
- Déploiement sur l'instance OCI : `/opt/synaptiq-observatory` (voir `scripts/deploy_observatory.sh`).

## La Sylve Synaptique (bouton « Explorer », ou `#sylve=<agent>`)

Dix zones par cerveau, une par compartiment, dont la surface suit le nombre de souvenirs : Réflexes au
centre (le tronc cérébral et les portails), puis en couronne Décisions, Alertes (caldeira), Savoirs,
Épisodes (rivière chronologique), Savoir-faire, Observations, Archives, Environnement et Croyances.

| Action | Clavier et souris | Manette | Tactile |
| :--- | :--- | :--- | :--- |
| Se déplacer / courir | ZQSD ou flèches / Maj | stick gauche / gâchette droite | pouce gauche, plus loin pour courir |
| Regarder / distance | souris / molette | stick droit / croix bas | pouce droit |
| Sauter, planer (maintenir) | Espace | A | bouton |
| Lire, réveiller une graine (maintenir) | E | X | bouton |
| Glisser le long d'une intrication | F | B | bouton |
| Demander une graine au compagnon | C | Y | bouton |
| Carte / atelier / pause | M / P / Échap | Select / croix haut / Start | icônes en haut |

- **Graine** = souvenir isolé, sans intrication. La réveiller fait pousser sa plante.
- **Atelier** : silhouette, étoffe, éclat, masque, motif de cape, traînée et compagnon. Une partie se débloque
  en jouant.
- **La progression reste dans le navigateur** (`localStorage`, clé `synaptiq-sylve:v1`). Le jeu n'écrit jamais
  dans SynaptiQ (ADR-010 et ADR-011).
- Un même agent donne toujours le même monde : tout le hasard part de son nom.

| Fichier de `src/sylve/` | Rôle |
| :--- | :--- |
| `jeu.ts` | boucle, déplacement, caméra, interactions, portails |
| `monde.ts` · `terrain.ts` · `formes.ts` | plantation des souvenirs, relief et textures de sol cuites, géométries générées |
| `commun.ts` · `matieres.ts` · `bruit.ts` | lumière et brume partagées, texture de replis, hasard reproductible |
| `explorateur.ts` · `cape.ts` · `compagnon.ts` | personnage, masques, tissu simulé, créature guide |
| `commandes.ts` · `hud.ts` · `progression.ts` · `tenue.ts` | clavier, souris, manette, tactile ; interface ; déblocages ; personnalisation |
| `index.ts` | point d'entrée, chargé à la demande par `main.ts` |

### Mode Aventure (`#sylve=<agent>&mode=aventure`)

À l'entrée, on choisit « Balade » (exploration libre, sans combat ni objectif) ou « Aventure ». On change de mode dans la pause.

- **La Voix** de chaque cerveau, au pied du grand tronc, confie des quêtes tirées des souvenirs par des règles, sans IA :
  suivre un projet, réveiller des graines, relier un souvenir isolé à celui qui lui ressemble, remettre des épisodes dans
  l'ordre, porter un savoir à un autre agent, rejoindre un souvenir de filament en filament, chasser l'Oubli.
- **Les créatures** naissent de l'état du cerveau : brumelles près des souvenirs isolés, mirages près des moins sûrs, ronces
  près des plus anciens, fièvres dans les Alertes. Chaque nid voile un souvenir, illisible tant que le nid n'est pas vidé.
- **Chaque attaque s'annonce** par un signal au sol : le temps de l'esquiver. Une défaite ramène au dernier portail, sans perte.
- **La partie reste dans le navigateur** (`synaptiq-sylve-aventure:v1`) ; la pause permet de l'exporter et de l'importer.

| Action | Clavier et souris | Manette | Tactile |
| :--- | :--- | :--- | :--- |
| Attaquer / pouvoir | clic gauche / clic droit | RB / RT | « Frapper » / « Pouvoir » |
| Esquiver | A (position physique du Q américain) | LB | « Esquive » |
| Verrouiller une cible | R ou clic molette | LT | au premier coup |
| Changer d'arme | 1, 2, 3 | croix droite | « Arme » |
| Carnet (quêtes, recueil des lectures) | J | croix gauche | icône en haut |

| Fichier de `src/sylve/aventure/` | Rôle |
| :--- | :--- |
| `aventure.ts` | chef d'orchestre : relie quêtes, Voix, repères, expérience et combat au monde exploré |
| `quetes.ts` · `chroniques.ts` · `nids.ts` · `regles.ts` · `talents.ts` · `classes.ts` · `objets.ts` · `role.ts` · `partie.ts` | modules purs : quêtes, placement des créatures, équilibrage, sauvegarde (testés par `npm test`) |
| `combat.ts` · `projectiles.ts` · `armes.ts` | frappes, esquive, verrouillage, tirs, modèles et sillages |
| `creatures.ts` · `creatures-formes.ts` | comportement et rendu des quatre espèces, signaux au sol |
| `voix.ts` · `reperes.ts` · `interface.ts` · `accueil.ts` | personnage qui confie les quêtes, colonnes de lumière, interface, écran d'entrée |
| `sons.ts` | tous les sons, synthétisés avec Web Audio |

#### Enrichir l'aventure

Ajouter le nom dans `types.ts`, puis lancer `npx tsc --noEmit` : le compilateur cite l'essentiel de ce qui manque, pas tout.

| Ajout | Le compilateur réclame | À faire sans son aide |
| :--- | :--- | :--- |
| Créature (`Espece`) | `regles.ts`, `nids.ts` (nombre, lieu de vie), `creatures.ts` (réglages, signal au sol), `creatures-formes.ts` (corps, mouvement, couleurs), `quetes.ts` (nom, niveau, récit, expérience) | `ESPECES_LISTE` et l'attaque dans `creatures.ts`, l'ordre de pose dans `nids.ts`, les détails de matière (`#if ESP`) |
| Arme (`TypeArme`) | `regles.ts`, `combat.ts` (gestes), `interface.ts` (icône) | son modèle dans `armes.glb`, nommé comme elle ; `combat.ts` ne connaît qu'une arme de contact, la lame (`type === 'lame'`), toutes les autres tirent |
| Genre de quête (`GenreQuete`) | `quetes.ts` (niveau requis), `interface.ts` (nom, icône) | son générateur et sa place dans `proposer` |
| Étape de quête (`Etape`, `Evenement`) | `partie.ts` (contrôle à la lecture), `quetes.ts` (`avancer`, `reperes`) | `compte`, et `reparer` si elle cite des souvenirs |
| Donnée de partie (inventaire, équipement) | sa valeur par défaut dans `lirePartie`, qui garde lisibles les parties existantes | après un retour en arrière du site, l'ancienne version efface les champs qu'elle ne connaît pas |

Un butin a déjà ses trois moments : `onMort` (créature vaincue, `combat.ts`), `libere` (nid vidé) et `terminer` (quête finie)
dans `aventure.ts`.

`scripts/prepare-personnages.mjs` refabrique les personnages, les animations (`combat.glb` n'est chargé qu'en aventure) et
les armes ; son en-tête dit comment installer ses outils.

**Crédits** : personnages et animations *KayKit Adventurers* de Kay Lousberg, domaine public (CC0), voir
`public/sylve/LICENCE-personnages-KayKit.txt`. Tout le reste du décor est généré par code.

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

6. **Refonte graphique et Sylve** (15/12/2026) :
   - Cerveaux anatomiques (cortex plissé par région), synapses en rubans courbes, influx animés, ciel cuit.
   - Résolution adaptative (`src/rendu/qualite.ts`) : en une seconde elle vise directement la résolution qui redevient
     fluide, puis remonte une fois le creux passé. Un palier qui a fait décrocher la machine n'est retenté que bien
     plus tard. Elle ne bouge pas quand c'est le navigateur qui se limite (économie d'énergie à 30 images/s). La
     constellation garde au moins 0,7 pixel par pixel CSS, sauf si la lenteur dure plus de dix secondes.
   - Chaîne de rendu maison (`src/rendu/chaine.ts`) : scène anticrénelée, halo et conversion ACES, la scène n'étant
     résolue qu'une fois.
   - Mode exploration à pied, voir la section dédiée.

## Développement

```bash
cd apps/observatory
npm install
npm run dev      # dev local (proxy /v1 → http://127.0.0.1:8010)
OBS_API=https://<FQDN_TAILNET>:8443 npm run dev   # dev contre une instance distante, en lecture (bash)
$env:OBS_API='https://<FQDN_TAILNET>:8443'; npm run dev   # même chose sous PowerShell
npm run build    # → dist/ (ignoré par git, artefact de build)
npm test         # règles de l'aventure : quêtes, nids, équilibrage, sauvegarde (Node 22.18 ou plus récent)
node scripts/bake-cerveau.mjs                     # refabrique public/cerveau.bin
```

En développement seulement, `window.sylve` expose de quoi piloter le jeu dans les essais automatisés.

Livraison sur l'instance (procédure complète, avec retour en arrière : `docs/suivi/EXPLOITATION.md` § 4.2 ;
`scripts/deploy_observatory.sh` ne sert qu'à la première installation) :

```bash
ssh <USER>@<HOST_OCI> "rm -rf /opt/synaptiq-observatory/dist-new"   # sinon scp crée dist-new/dist
scp -r dist <USER>@<HOST_OCI>:/opt/synaptiq-observatory/dist-new
# puis sur le serveur : l'ancien front reste dans dist-prev
cd /opt/synaptiq-observatory && sudo rm -rf dist-prev && mv dist dist-prev && mv dist-new dist && docker restart synaptiq-observatory-web
# retour en arrière : sudo rm -rf dist && mv dist-prev dist && docker restart synaptiq-observatory-web
```

Si `Caddyfile.web` change, l'envoyer aussi (le `docker restart` le recharge). Si `server/graph_api.py` change :
étiqueter l'ancienne image (`docker tag`, nom lu par `docker inspect`) puis `docker compose up -d --build observatory-api`.

## Pièges connus (leçons de la session)

- `PickResult` s'exporte depuis `nebula.ts`, pas `api.ts`.
- Le tiroir mobile était bloqué par un ancien `@media (max-width:900px){#brains{display:none}}` : supprimé.
- Le swipe se teste avec `new Touch` / `TouchEvent` synthétiques, jamais la souris.
- Éditions de fichiers côté Windows : `[IO.File]::ReadAllText/WriteAllText` UTF8 **sans BOM** ;
  ne jamais réparer un mojibake par boucle de réencodage — réécrire le fichier proprement.
- `dist/` et `node_modules/` sont ignorés (`d808197`) : ne pas les remettre sous suivi.
- **Passe de profondeur d'un cortex** : opaque, elle est dessinée avant tous les cortex, et un voisin découpe alors un
  trou dans le cerveau étudié derrière lui. En vue étudiée elle passe donc en transparent, triée avec son groupe, et le
  cerveau étudié est dessiné en premier.
- **Ne pas revenir à `EffectComposer`** : il refond le halo dans la cible anticrénelée et la fait résoudre deux fois par
  image. `rendu/chaine.ts` fait le même calcul, sans ce coût.
- **Au doigt, il n'y a pas de survol** : le neurone visé se cherche à l'endroit où le doigt se lève, pas au dernier
  mouvement.
- **Un seul pixel NaN noircit l'écran** : le bloom l'étale en grand rectangle. Borner la base des `pow` et la
  sortie des shaders (`clamp(…, 0.0, 40.0)`).
- **L'anticrénelage peut extrapoler une valeur interpolée hors de ses bornes** : `pow(1.0 - v, 3.0)` devient invalide dès
  que `v` dépasse 1 d'un cheveu, au bord d'un triangle. Borner aussi ce que l'on croit toujours positif.
- **`AnimationMixer` n'écrit un os que si sa valeur change** : une retouche faite après `mixer.update` s'ajoute à
  elle-même sur une pose immobile. Remettre l'os dans son état brut avant chaque mise à jour (`defaireRetouches`).
- **Phase d'une animation** : jamais « temps × fréquence » si la fréquence varie, chaque accélération ferait un saut.
  Avancer la phase avec la distance parcourue.
- **Un tissu plié ne se déplie pas seul** : ses liens résistent à la compression, le pli est stable. `cape.ts` relâche
  cette résistance une fraction de seconde à l'arrêt.
- **Tailles en pixels** (`gl_PointSize`) : toujours relatives à `uHauteur`, sinon tout grossit quand la résolution baisse.
- **Bruit dans un shader** : lire `uReplis` (`bruitSol`, `repli`) plutôt que le calculer, c'est plus rapide et
  sans scintillement au loin. `repli` projette sur trois axes : rien ne s'étire sur une pente.
- **Le portable de développement se bride tout seul** quand sa batterie est faible (relevé entre 8 et 35 %, branché ou
  non) : son processeur tombe à 20 % de sa fréquence pendant 5 s, d'autant plus souvent que la carte graphique
  travaille (compteur Windows `PercentProcessorPerformance`). Comparer avec une page vide avant d'accuser le code.
- **Chrome limite toute page à 30 images/s**, même vide, sous 20 % de batterie non branchée.
- **Qualité automatique** : avant de baisser la résolution, `Qualite` saute 8 images et relève la cadence propre du
  navigateur. Sans cette sonde, une limite à 30 images/s rendait l'image floue pour rien.

## Tests

**Mode Aventure, étapes 1 et 2 (17/12/2026)**, données réelles en lecture seule :
- `npm test` : 44 tests des règles (quêtes, nids, équilibrage, sauvegarde) sur des données inventées ;
- joueur automatique, au clavier et à la souris : les neuf genres de quêtes menés à leur terme, combats contre les
  quatre espèces avec les trois armes, esquive, défaite et retour au portail, export puis import de la partie ;
- au doigt, simulé en 844×390 et 390×844 : une quête acceptée et un nid vidé avec les seuls boutons ;
- coût mesuré en alternance : environ 1 ms de carte graphique et moins de 1 ms de processeur par image en combat ;
- trois tours de quatre cerveaux avec combats et défaites : mémoire et ressources graphiques stables ;
- 564 images inspectées pixel par pixel, dont 264 en plein combat : aucune valeur invalide ;
- balade comparée à la version précédente, encore en ligne à ce moment-là : mêmes requêtes, même aspect ;
- version construite, puis production, par l'interface seule : quête, carnet, voyage par la carte, combat, export, retour en
  balade, lien direct ; sur ordinateur et au doigt (simulé), aucune réponse en erreur.

**Refonte graphique et Sylve (15/12/2026)**, Chrome avec GPU intégré Radeon, sur batterie, données réelles
(4 387 souvenirs, 10 cerveaux, 5 249 synapses) :
- constellation : 59 à 60 images/s en 1920×1080 ; mobile émulé 390×844 : 59 à 60 images/s ;
- Sylve : 58 à 60 images/s dans les dix zones, sur `claude_code_orchestrator` comme sur `master` (2 302 souvenirs),
  en 1766×993 agrandi à l'écran ;
- parcours automatisés : graine, lecture, 28 glissades sur 28, carte, portails, souris capturée, manette et tactile
  simulés, API coupée pendant un passage, ressources absentes, 8 passages de portail sans fuite mémoire ;
- version construite (`dist`) testée par l'interface seule : zéro erreur console, zéro réponse en erreur.
- **Reste à essayer sur du vrai matériel** : une manette et un téléphone.

**Version précédente** : validé en conditions réelles via Playwright sur la prod déployée (`https://<FQDN_TAILNET>:8443/`),
zéro erreur console ni pageerror sur tout le parcours :
- **Desktop 1440×900** : 3 924 souvenirs / 8 cerveaux / 4 879 synapses, onboarding 3 étapes,
  mode 24 h (0,0025 % saturés), constellation sombre (0,0092 % saturés), zoom `master`
  (0,0102 % saturés, 0 chevauchement d'étiquettes), filtres combinés + état vide, radar 2D,
  recherche clavier + détail, historique Précédent/Suivant, export PNG (596 Ko), thème clair Albâtre.
- **Mobile 390×844** : onboarding, cibles tactiles ≥ 44 px, tiroir + backdrop, bottom sheet
  + swipe `TouchEvent`, pinch à deux doigts, accès aux réglages et outils.