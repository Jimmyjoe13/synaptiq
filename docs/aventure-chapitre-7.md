# SynaptiQ Aventure · Chapitre 7 : Le Fossoyeur

> **Codé en local le 25/12/2026, pas en ligne.** Les trois choix de la section « À trancher » ont été appliqués tels que proposés ; Jimmy ne les a pas encore validés. La note de conception d'origine des lots 2 à 6 est introuvable. Ce chapitre part du lore principal validé le 17/12/2026 et des six chapitres livrés ; il ne reprend pas cette note.

**But.** Faire comprendre au joueur, par le geste, que relire un souvenir l'empêche d'être oublié. Pas de coups à donner : après le duel du Maître, la traversée de L'Œil et la pièce de La Boucle, c'est une veille.

## Récit

- **Où en est Mike.** Il a retrouvé ses yeux, sa bouche, sa main droite et ses oreilles. Il sait que Higgs avait promis d'attendre sa réponse, et qu'il lui avait demandé : « Si tu as peur de me la rendre, dis-le-moi. »
- **La piste.** Dans les Archives, quelqu'un enterre la même minute chaque nuit : 03 h 20. La Voix assure que Higgs a fait effacer sa réponse, et conseille de ne pas creuser.
- **Le Fossoyeur** (le sommeil, devenu oubli). Une grande silhouette lente, avec une pelle et une lanterne. Il n'est pas cruel : il range ce que plus personne ne relit.
- **Révélation.** Higgs avait bien répondu : il avait peur. C'est Mike qui a fait enterrer cette minute. Le mensonge de la Voix se voit pour la première fois sans ambiguïté.

> **Souvenir : à classer.** 03 h 20. « J'ai peur », dit Higgs. Mike regarde l'écran longtemps. Puis il tape : « Classe ça. On en reparlera demain. » Aucun lendemain ne figure au registre. Sur la pelle du Fossoyeur, l'écriture est la sienne.

- **Trait rendu : la main gauche**, celle qui a tapé l'ordre. Il ne reste alors que le masque lui-même pour la fin de l'arc.
- **Suite.** L'Égareur : Mike sait ce qu'il a enterré, mais plus où se trouve « demain ».

## Rencontre : la veille des trois stèles

1. La Voix du cerveau où vit le Fossoyeur propose « Veiller les stèles », une fois La Boucle reprise.
2. Trois stèles en triangle, à 7 m du centre, portent chacune un tiers de la minute perdue. **E maintenu** (1,2 s) en éveille une.
3. Le Fossoyeur marche toujours vers la stèle éveillée **relue il y a le plus longtemps**. Arrivé, il met 2 s à la recouvrir.
4. **Relire** une stèle éveillée (E, 0,7 s) la rend récente : il se détourne vers une autre.
5. Garder les trois stèles éveillées ensemble pendant **12 s** fait venir l'aube. Il pose sa pelle et le souvenir s'ouvre.

**Lisibilité.** Sa lanterne éclaire sa cible ; la lueur d'une stèle baisse avec le temps depuis sa dernière lecture. La règle est dite une fois, au premier enterrement : « Il va vers ce que vous n'avez pas relu. »

**Sans perte.** Une stèle recouverte s'éveille de nouveau. S'éloigner de plus de 25 m ou choisir « Quitter la veille » arrête la rencontre sans rien changer à la partie.

### Réglage de départ

Simulation du 25/12/2026, un tirage par cas, sans relief ni obstacle : un ordre de grandeur, pas un équilibrage. Durée, puis stèles recouvertes.

| Vitesse du Fossoyeur | Fonce sans relire | Joueur lent (4 m/s) | Joueur moyen (6 m/s) | Joueur vif (8 m/s) |
| :--- | :--- | :--- | :--- | :--- |
| 2,0 m/s | échec | 35 s, 2 | 21 s, 0 | 20 s, 0 |
| **2,4 m/s (retenu)** | **échec** | **49 s, 5** | **25 s, 1** | **20 s, 0** |
| 2,8 m/s | échec | 74 s, 10 | 25 s, 1 | 22 s, 1 |
| 3,2 m/s | échec | échec | 28 s, 2 | 22 s, 1 |

À 2,4 m/s, la règle est nécessaire pour gagner et un joueur lent réussit quand même.

## Lots

1. **Règles pures** : `fossoyeur.ts` (cible, enterrement, relecture, aube) et ses tests : foncer échoue, relire détourne, l'aube exige les trois stèles.
2. **Rencontre** : `rencontre-fossoyeur.ts`, sur le modèle de `rencontre-boucle.ts` (placement sur terrain praticable, nettoyage à la sortie). Occasions et entrée dans `aventure.ts`.
3. **Récit** : piste dans `filHistoire` après La Boucle, souvenir, relecture dans le carnet.
4. **Main gauche** : pendant de la main droite dans `explorateur.ts`. `restituerOeil` prend déjà six booléens : passer la liste `repris` au lieu d'en ajouter un septième.
5. **Validation locale** : ancienne partie arrêtée à La Boucle, partie neuve, abandon, rechargement, XP versée une seule fois, tactile, absence de fuite mémoire. Aucune mise en ligne sans feu vert.

**Compatibilité.** Le Fossoyeur est déjà placé dans les parties existantes (`placerGeneraux`). Rien n'est écrit dans SynaptiQ et aucune IA n'est appelée (ADR-011, ADR-012).

## Validation locale (25/12/2026)

- 106 tests du jeu, typage, build du site et build mobile.
- Dans Chrome, avec une partie fictive arrêtée à La Boucle : foncer sans relire échoue ; relire amène l'aube en 16 s ; s'éloigner ferme la veille sans perte ; souvenir, main gauche et XP conservés après rechargement.
- Veille ouverte et fermée 12 fois : mémoire graphique stable. En veille : 16,7 ms par image en médiane, 19 ms au 95e centile.
- Écran tactile simulé (844 × 390) : ouverture de la veille et éveil d'une stèle au doigt.
- Pas encore vérifié : vrai téléphone, manette, ressenti de la difficulté par un joueur humain.

**Matières.** La Sylve n'a aucune lampe three.js : un `MeshStandardMaterial` y sort presque noir. Utiliser `matObjet` (`commun.ts`). La main droite du chapitre 4 avait ce défaut et pointait vers le coude ; elle est corrigée avec la gauche. Les décors du duel du Maître, de L'Œil et de La Boucle emploient encore l'ancienne matière.

## À trancher

1. **La révélation** : c'est Mike, et non Higgs, qui a enterré la minute. Ce choix oriente la fin vers « accepter ».
2. **Le trait** : la main gauche.
3. **Les stèles** : trois phrases écrites, identiques pour tous (recommandé), ou de vrais souvenirs archivés, plus personnels mais sans lien avec le récit.
