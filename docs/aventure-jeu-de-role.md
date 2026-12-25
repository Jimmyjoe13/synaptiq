# SynaptiQ Aventure · Jeu de rôle en cinq lots

> **Validé par Jimmy le 25/12/2026.** Chaque lot se joue seul, se teste en local et se montre avant toute mise en ligne.
> **En ligne depuis le 25/12/2026 (`7485cac`)**, sur accord de Jimmy. Équilibrage et vrai téléphone restent à juger par un joueur.

| Lot | Contenu | État |
| :--- | :--- | :--- |
| 1. Niveaux, talents et classes | Points à placer, talents, quatre classes, équilibrage, décors des chapitres 4 à 6 | En prod, `7485cac` |
| 2. Butin et inventaire | Six emplacements (arme, masque, cape, gants, bottes, reliques), quatre raretés, butin des créatures, nids et quêtes, recyclage | En prod, `7485cac` |
| 3. Quêtes des nouveaux souvenirs | Type de quête selon la zone du souvenir, puis chroniques : quêtes longues avec un choix, un boss et une pièce unique | En prod, `7485cac` |
| 4. Personnalisation | Nom, morphologie, couleurs par partie, motifs, équipement visible | En prod, `7485cac` |
| 5. Rôle | Origine, choix de dialogue, penchant vers « détruire », « enfermer » ou « accepter » | En prod, `7485cac` |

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

## Lot 3 : quêtes des nouveaux souvenirs

À l'entrée dans un cerveau, le jeu compare ses souvenirs à la dernière visite et annonce ce qui est arrivé. La première fois, seuls les sept derniers jours comptent. Douze arrivées au plus sont gardées, pendant trente jours ; la Voix en propose deux à la fois.

| Zone du souvenir | Quête |
| :--- | :--- |
| Alertes | Traque : le lire, puis repousser quatre créatures |
| Décisions, Croyances | Dilemme : le défendre par des gestes, ou l'éprouver en relisant ce qui l'entoure |
| Savoir-faire, Réflexes | Épreuve : trois gestes précis (parade, esquive, relais ou fusion) |
| Autres | Enquête : lire ce qui l'entoure, puis répondre à une question |

### Chroniques

- **Déclenchement** : niveau 3, souvenir arrivé et classé dans les 15 % les plus importants de son cerveau. Une par semaine et par cerveau ; l'abandonner n'impose pas d'attendre.
- **Quatre trames** écrites à la main : « Ce qui a failli casser », « Le chemin que l'on n'a pas pris », « La main qui se trompe », « La version de Higgs ». Enquête, combat, choix, duel contre l'ombre du souvenir, retour à la Voix.
- **Le choix** : détruire (duel immédiat, ombre à 1,7 fois la vie d'un héraut, une arme), enfermer (un combat de plus, 1,35 fois, une cape), accepter (d'autres lectures, 1,35 fois, un masque). Il est retenu pour le lot 5.
- **L'ombre** reprend le corps et les coups d'un héraut. Elle n'est là que pendant son étape, sur un sol propre à un duel proche du souvenir. Au relief serré, elle peut déborder sur la zone voisine. Une défaite ne coûte rien.
- **Pièce unique** : rareté au-dessus d'épique, au nom du souvenir. Elle ne tombe jamais au hasard et ne fond jamais d'elle-même.
- **Code** : `chroniques.ts` (module pur), étapes `geste` et `dilemme` dans `quetes.ts`, ombres dans `garde.ts` et `combat.ts`. Rien n'est écrit dans SynaptiQ.

**Vérifié en local** : 147 tests, typage, deux builds. Dans Chrome, une chronique (« La version de Higgs ») menée au bout au bureau et en 390 × 844, rechargement compris. Seul le duel et l'interface y sont joués ; lectures et créatures des étapes sont simulées. Duels d'un robot au niveau 12 : 31 à 57 s, gagnés. Équilibrage pas encore jugé par un joueur humain.

## Lot 4 : personnalisation

Tout se règle dans l'Atelier. Sans rien toucher, l'apparence reste celle d'avant.

- **Nom** : il remplace « Mike » dans l'histoire, élision comprise (« la main d'Alice »). Les vrais souvenirs ne sont jamais modifiés. Les accords restent au masculin.
- **Corps** : trois tailles et trois carrures, à l'œil seulement. Les coups portent pareil.
- **Couleurs** : tunique, gants, bottes et cape se teignent à part, ou suivent la tunique. Trois teintes de plus pour les pièces (encre, ocre, lagon).
- **Motifs** : galons, losanges ou nervures sur la tunique, en plus des cinq motifs de cape.
- **Équipement visible** : en Aventure, gants, bottes et cape prennent la couleur de leur zone, plus vive avec la rareté. Le masque prend une forme selon sa zone et l'arme brille de sa couleur. Une case de l'Atelier garde l'apparence choisie.
- **Visage** : non modifiable.
- **Code** : `tenue.ts` (module pur) ; gants et bottes sont repérés par les os du modèle dans `explorateur.ts`.

**Vérifié en local** : 152 tests, typage, deux builds. Dans Chrome, au bureau et en 390 × 844 : chaque réglage, rechargement, équipement montré ou caché, nom dans un dialogue. Les quatre silhouettes ont été photographiées.

## Lot 5 : rôle

- **Origine** : Archiviste, Veilleur ou Bricoleur, à dire à une Voix après les premiers gestes. Elle ne change que des répliques.
- **Entretiens** : huit conversations sur Higgs, une au début puis une après chaque général repris. Les textes n'annoncent rien des chapitres 8 et 9.
- **Creuser** : dans chaque entretien, une réplique propre à l'origine et une autre qui demande assez de Raison, d'Instinct ou de Mémoire (de 2 à 10, points innés compris). Hors de portée, elle se montre grisée avec ce qu'il manque.
- **Prendre position** : détruire, enfermer ou accepter. Aucune réponse n'est fausse. Les choix faits dans les chroniques comptent aussi.
- **Penchant** : affiché dans le carnet à partir de deux choix, s'il y a une majorité. La Voix y fait parfois allusion. Il servira aux chapitres 8 et 9 ; il ne change rien aux combats.
- **Code** : `role.ts` (module pur) ; champs `origine`, `entretiens`, `sondes` et `penchants` de la partie.

**Vérifié en local** : 157 tests, typage, deux builds. Dans Chrome, au bureau et en 390 × 844 : origine, deux entretiens sur huit, réponse fermée puis ouverte, penchant dans le carnet, rechargement. Les six autres entretiens sont contrôlés par les tests, pas joués.
