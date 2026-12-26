# Aventure de la Sylve — état et plan de reprise

**18/12/2026.** La production Oracle sert l’Observatoire du commit `0f5f9ff` de la branche locale `feat/aventure-lot1`. Cette livraison du front ne constitue ni une fusion sur `main`, ni un push, ni une mise à jour de l’API.

- **Balade** : exploration libre, distincte de l’Aventure.
- **Aventure** : fil rouge facultatif dans le carnet, sans bloquer l’exploration. Les duels contre les Hérauts de Higgs donnent du butin, dont des objets légendaires. Ramassage avec **E**, équipement dans le carnet. Aucun équipement garanti dès le prologue.
- **Récit** : Mike Sanders reconstitue la séquence des événements que Higgs lui a cachés. Lors d’une première victoire, le souvenir et le trait physique reviennent ensemble ; pas de doublon en revanche.

| Chapitre | Livraison | Trait rendu / reprise |
| --- | --- | --- |
| 1. Le Tocsin | En prod, `0fdbbb0` | Œil droit. Duel gagné manuellement par Jimmy ; prologue interrompu et XP de victoire corrigés dans `67e914b`. |
| 2. Le Dilemme | En prod, `14e8faa` | Œil gauche. Duel, rechargement et revanche sans XP en double vérifiés en local. |
| 3. Le Savant Creux | En prod, `8dacae4` | Bouche. Copie du registre ramassée avec E, résolution et rechargement vérifiés en local. |
| 4. Le Maître d’Armes | En prod, `cfa0d28` | Main droite. Répétition bloquée, garde rouverte en variant, et sauvegarde testées ; ressenti et difficulté encore à juger à la main. |
| 5. L’Œil | En prod, `5411581` | Oreille gauche. Dernier abri, bobine et rechargement vérifiés dans Chrome local. |
| 6. La Boucle | En prod, `0f5f9ff` | Oreille droite. Salle à trois passages ; erreur = retour au seuil du même passage. Souvenir, XP et trait vérifiés après rechargement. Le prototype `ace911d` reste un exercice facultatif et la version précédente est sauvegardée. |
| 7. Le Fossoyeur | En prod, `f0b2ac6` | Main gauche. [Veille des trois stèles](aventure-chapitre-7.md) vérifiée dans Chrome local ; choix de récit validés. |
| 8. L’Égareur | À valider | [Marche des trois réverbères](aventure-chapitre-8.md) : proposition écrite, rien de codé. |
| 9. Le Faux Prophète | À faire | Rencontre autour de la confiance ; conclusion de l’arc Mike-Higgs à concevoir. |

**Validation du chapitre 6.** Les 98 tests et TypeScript passent. Dans Chrome local, avec une partie fictive, les trois passages de La Boucle, le retour au seuil après erreur et la relecture du souvenir ont été vérifiés. Les deux oreilles et les XP de victoire sont conservés après rechargement. En production, la page et les fichiers compilés ont été vérifiés, ainsi que l’état de l’API. Il n’y a pas eu de partie complète du prologue à La Boucle en production. Pas besoin de conserver les sauvegardes de test ; prévoir une partie neuve pour le contrôle global.

**Reprise.** Les [cinq lots du jeu de rôle](aventure-jeu-de-role.md) sont en ligne (`7485cac`). Recueillir les retours de jeu, puis concevoir L’Égareur et Le Faux Prophète. Garder la progression et les récompenses compatibles avec les parties existantes. Tester en local avant de proposer un commit ou une mise en ligne. L’équilibrage général, le test sur vrai tactile/manette et la validation complète en production restent ouverts.
