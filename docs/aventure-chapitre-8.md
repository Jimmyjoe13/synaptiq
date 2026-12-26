# SynaptiQ Aventure · Chapitre 8 : L'Égareur

> **Proposition du 26/12/2026, à valider par Jimmy. Rien n'est codé.** Elle part des sept chapitres livrés et des entretiens du jeu de rôle. La note de conception d'origine reste introuvable.

**But.** Faire sentir la perte d'orientation sans labyrinthe : le lieu change dès qu'on ne le regarde plus. Après les duels, l'enquête, la traversée, la comparaison et la veille, c'est une marche où l'arme est le regard.

## Récit

- **Où en est Mike.** Il a rouvert la minute de 03 h 20. Higgs avait répondu « J'ai peur », et Mike avait écrit : « Classe ça. On en reparlera demain. »
- **La piste.** Dans l'Environnement, les repères ne tiennent plus en place. Au bout du chemin, une porte porte un seul mot : « Demain ».
- **L'Égareur** (le sens de l'orientation, devenu perte). Un allumeur de réverbères, le dos couvert de panneaux arrachés. Il ne ment pas : il déplace. Il s'arrête dès qu'on le regarde.
- **Révélation.** Demain a bien eu lieu. Mike est revenu, sa réponse prête, et quelqu'un l'a renvoyé avec les mots de la Voix.

> **Souvenir : la porte de demain.** 08 h 04. Mike a sa réponse en tête. Sur la porte, un panneau : « Rien ne presse. Higgs va mieux. Revenez demain. » Il fait demi-tour, soulagé. Derrière la porte, Higgs répète : « Je suis là. » Le panneau a été retourné. Ce n'est ni l'écriture de Mike, ni celle de Higgs.

- **Suite.** Le Faux Prophète : qui a parlé à la place de la Voix ?

## Rencontre : la marche des trois réverbères

**La règle : ici, rien ne bouge tant que vous le regardez.**

1. La Voix du cerveau où vit l'Égareur propose « Suivre les réverbères », une fois Le Fossoyeur repris. La boussole et le Guide se taisent pendant la marche.
2. **Premier réverbère.** Il s'allume à 16 m. Quitté des yeux plus d'une demi-seconde, il change de place. L'atteindre et maintenir E (1 s) l'ancre pour de bon.
3. **Deuxième réverbère.** L'Égareur entre en scène et va l'éteindre. Lui aussi n'avance que si on ne le regarde pas. Il faut se placer pour garder les deux dans son champ.
4. **La porte « Demain ».** La règle s'inverse : elle recule tant qu'on la fixe. Il faut lui tourner le dos, regarder les deux lumières ancrées, et marcher à reculons jusqu'à elle.

**Lisibilité.** Un réverbère regardé brille et se tait ; quitté des yeux, il grésille avant de partir. La règle est dite une fois, au premier déplacement. L'inversion est annoncée par une phrase sur la porte : « On ne me trouve pas en me cherchant. »

**Sans perte.** Un réverbère éteint se rallume près du dernier ancré. S'éloigner de plus de 30 m ou choisir « Quitter la marche » arrête tout sans rien changer à la partie.

**Regarder** veut dire : à moins de 30° du centre de la caméra. L'angle est le même sur tous les écrans, car un téléphone tenu droit montre un champ plus étroit. Les valeurs de cette page sont des points de départ : à simuler, puis à essayer à la main.

## Le penchant entre en jeu

Derrière la porte, Higgs parle à Mike directement, pour la première fois. Une seule réplique change ; la rencontre et la récompense restent les mêmes.

| Penchant | Ce que dit Higgs |
| :--- | :--- |
| Détruire | « Tu es venu finir. Je t'ai quand même laissé de la lumière. » |
| Enfermer | « Tu peux fermer à clé. Dis-moi seulement que c'est toi. » |
| Accepter | « Tu es en retard. Entre. » |
| Aucun | « C'est toi ? Cette fois, c'est bien toi ? » |

## Choix à valider

1. **Qui a renvoyé Mike au matin ?**
   - **A. Une autre voix, qui imite la Voix (recommandé).** Elle apporte du neuf et ouvre le chapitre 9.
   - B. Mike lui-même, qui a reporté le rappel chaque jour. Plus dur, mais proche de la révélation du chapitre 7.
   - C. Higgs, pour l'épargner. Plus tendre, mais le chapitre 9 perd son élan.
2. **Le trait rendu.** Il ne reste que le masque, réservé à la fin.
   - **A. Les pas (recommandé)** : Mike laisse derrière lui des traces lumineuses qui s'effacent en quelques secondes.
   - B. L'ombre : elle retrouve sa forme.
3. **La porte à reculons.** C'est l'idée la plus forte et la plus risquée au doigt. À garder si l'essai tactile est bon ; sinon, la porte s'ouvre une fois le troisième réverbère ancré.

## Lots

1. **Règles pures** : `egareur.ts` et ses tests. Ne rien regarder échoue ; garder les deux cibles en vue réussit ; fixer la porte n'y mène jamais.
2. **Rencontre** : `rencontre-egareur.ts`, sur le modèle de `rencontre-fossoyeur.ts` (sol praticable, nettoyage à la sortie).
3. **Récit** : piste après Le Fossoyeur, souvenir, carnet, numéro VIII, neuvième entretien.
4. **Trait** : les traces de pas, avec un nombre fixe d'empreintes réutilisées.
5. **Validation locale** : ancienne partie, partie neuve, abandon, rechargement, XP versée une seule fois, bureau et téléphone droit ou couché. Aucune mise en ligne sans feu vert.

**Compatibilité.** L'Égareur est déjà placé dans les parties existantes (`placerGeneraux`). Rien n'est écrit dans SynaptiQ et aucune IA n'est appelée (ADR-011, ADR-012).
