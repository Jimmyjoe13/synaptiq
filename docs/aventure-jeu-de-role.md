# SynaptiQ Aventure · Jeu de rôle en cinq lots

> **Validé par Jimmy le 25/12/2026.** Chaque lot se joue seul, se teste en local et se montre avant toute mise en ligne.

| Lot | Contenu | État |
| :--- | :--- | :--- |
| 1. Niveaux, talents et classes | Points à placer, talents, quatre classes, équilibrage, décors des chapitres 4 à 6 | Codé en local, à montrer |
| 2. Butin et inventaire | Six emplacements (arme, masque, cape, gants, bottes, reliques), quatre raretés, butin des créatures, nids et quêtes, recyclage | Codé en local, à montrer |
| 3. Quêtes des nouveaux souvenirs | Type de quête selon la zone du souvenir, puis quêtes scénarisées en 3 à 5 actes avec boss et pièce unique | À faire |
| 4. Personnalisation | Nom, morphologie, couleurs par partie, motifs, équipement visible | À faire |
| 5. Rôle | Origine, choix de dialogue, penchant vers « détruire », « enfermer » ou « accepter » | À faire |

## Règles retenues

- Quêtes écrites à la main et remplies par des règles : aucune IA, aucun souvenir envoyé (ADR-012).
- Une défaite ne coûte rien, même dans une quête difficile.
- Le visage n'est pas personnalisable : Mike le retrouve chapitre après chapitre.
- Quête scénarisée déclenchée par classement dans chaque cerveau, pas par un seuil : aucun des 539 souvenirs mesurés n'atteint 0,8 d'importance. Au plus une par semaine et par cerveau.
- Les parties existantes restent lisibles.

## Lot 1 : niveaux et talents

- **Points** : un par niveau, 29 au total, 15 au plus par faculté. Par point : Raison +2 % aux pouvoirs et au bâton, +2 d'influx ; Instinct +2 % à la lame et à l'arbalète, parade +2 %, esquive −1,5 % ; Mémoire +1,5 % de vie, sève +2 %, lectures +3 %.
- **Talents** : un parmi trois aux niveaux 5, 10, 15, 20, 25 et 30, soit 18. Chacun change une règle.
- **Redistribution** des points et talents gratuite auprès de n'importe quelle Voix. La classe, elle, ne change pas.
- **Équilibrage** : la vie des créatures monte de 4,5 % par niveau au lieu de 6,5 %. Une ronce demandait 7 coups de lame du niveau 1 au niveau 20 ; il en faut 4 au niveau 30 avec 15 points en Instinct. Hérauts et généraux gardent leur courbe.
- **Ancienne partie** : elle reçoit tous ses points d'un coup, sans rien perdre. Une sauvegarde qui en a trop les rend à placer.
- **Code** : `talents.ts` (module pur, `profil` rassemble tous les chiffres), effets dans `combat.ts`, page dans `interface.ts`.

### Classes (demande de Jimmy du 25/12/2026)

La classe se choisit une fois, dans le carnet ou auprès d'une Voix. Seule une **Sève blanche** permet d'en changer : elle rend alors tous les points et tous les talents, à replacer avec les caractéristiques de la nouvelle classe.

| Classe | Points innés | Spécialité | Trait |
| :--- | :--- | :--- | :--- |
| Duelliste | Raison 1, Instinct 4 | Lame +10 % | Une parade parfaite rend 4 % de vie |
| Tisseur | Raison 4, Mémoire 1 | Bâton +10 % | Pouvoirs 20 % moins chers |
| Traqueur | Raison 2, Instinct 3 | Arbalète +10 % | Tirs +20 % au-delà de 9 m |
| Rempart | Instinct 1, Mémoire 4 | Vie +10 % | Coups reçus −25 % sous un tiers de vie |

- Les points innés s'ajoutent aux points placés, même au-delà de 15. Toutes les armes restent utilisables.
- **Sève blanche** : une tous les 10 hérauts vaincus et une tous les 3 généraux repris. Le compte part des totaux de la partie, donc une ancienne partie reçoit celles qu'elle a méritées.
- **Ancienne partie** : première classe offerte, points déjà placés conservés.
- **Code** : `classes.ts` (module pur), traits dans `combat.ts`.
- Au lot 5, l'origine (Archiviste, Veilleur, Bricoleur) ne donnera que des répliques : le bonus de départ vient de la classe.

**Vérifié en local** : 121 tests, typage, deux builds. Dans Chrome, l'effet des 18 talents et des 4 traits mesuré un par un ; choix, changement de classe, rechargement et redistribution au bureau et en 390 × 844. Pas encore jugé par un joueur humain.

## Lot 2 : butin et inventaire

- **Emplacements** : lame, bâton, arbalète, masque, cape, gants, bottes et deux reliques. Les reliques restent toutes légendaires.
- **Raretés** : commun (un chiffre), rare (plus le style de sa zone), épique (plus un second style, ou un élément un coup sur quatre pour une arme). Les 12 légendaires des hérauts restent au sommet : elles seules changent une règle.
- **Chutes** : créature 7 %, nid 30 %, quête toujours, et jamais commun pour une quête. La Mémoire et certaines pièces augmentent la chance. L'objet est ramassé aussitôt et porté si la place est vide.
- **Zones** : chaque zone donne son nom, son chiffre et son élément. Les Alertes, par exemple, donnent de la résistance et des armes qui brûlent.
- **Sac** : 40 objets. Plein, le moins bon devient de la résine, jamais ce que l'on porte.
- **Résine** : recycler rend 1, 3 ou 8 selon la rareté ; améliorer coûte autant, puis deux et trois fois plus, jusqu'à +3.
- **Carnet** : chaque objet est comparé à ce que l'on porte. Recycler demande deux appuis.
- **Sauvegarde** : un objet ne garde que son origine, ses chiffres se recalculent. On peut donc rééquilibrer sans toucher aux parties.
- **Code** : `objets.ts` (module pur). La somme de ce que l'on porte entre dans `profil`.

**Vérifié en local** : 135 tests, typage, deux builds. Dans Chrome, au bureau et en 390 × 844 : chutes, port, comparaison, amélioration, recyclage, effets mesurés en combat et rechargement. Fréquences et équilibrage pas encore jugés par un joueur humain.
