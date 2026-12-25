# SynaptiQ Aventure · Jeu de rôle en cinq lots

> **Validé par Jimmy le 25/12/2026.** Chaque lot se joue seul, se teste en local et se montre avant toute mise en ligne.

| Lot | Contenu | État |
| :--- | :--- | :--- |
| 1. Niveaux et talents | Points à placer, talents, équilibrage, décors des chapitres 4 à 6 | Codé en local, à montrer |
| 2. Butin et inventaire | Six emplacements (arme, masque, cape, gants, bottes, reliques), quatre raretés, butin des créatures, nids et quêtes, recyclage | À faire |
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
- **Redistribution** gratuite auprès de n'importe quelle Voix.
- **Équilibrage** : la vie des créatures monte de 4,5 % par niveau au lieu de 6,5 %. Une ronce demandait 7 coups de lame du niveau 1 au niveau 20 ; il en faut 4 au niveau 30 avec 15 points en Instinct. Hérauts et généraux gardent leur courbe.
- **Ancienne partie** : elle reçoit tous ses points d'un coup, sans rien perdre. Une sauvegarde qui en a trop les rend à placer.
- **Code** : `talents.ts` (module pur, `profil` rassemble tous les chiffres), effets dans `combat.ts`, page dans `interface.ts`.

**Vérifié en local** : 114 tests, typage, deux builds. Dans Chrome, l'effet des 18 talents mesuré un par un sur des ennemis d'essai ; choix, rechargement et redistribution au bureau et en 390 × 844. Pas encore jugé par un joueur humain.
