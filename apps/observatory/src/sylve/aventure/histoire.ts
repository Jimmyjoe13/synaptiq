import type { DonneesPartie } from './partie.ts'

export const CHAPITRE_TOCSIN = 'La cloche qui ne dort jamais'
export const SOUVENIR_VEILLE = {
  titre: 'Souvenir : la dernière veille',
  texte: '03 h 17. Une alerte de plus. Mike tend la main pour couper le son, puis se ravise. « Higgs, prends le relais. Ce soir, je veux juste dormir. » Le souvenir s’arrête avant la réponse.',
}

/** Le fil rouge suit la progression, sans ajouter de quête obligatoire. */
export function filTocsin(d: Pick<DonneesPartie, 'generaux' | 'repris'>, agent: string) {
  if (d.repris.includes('tocsin')) return {
    recit: 'Le Tocsin est tombé. Un œil est revenu à Mike, et avec lui sa propre voix : il avait demandé à Higgs de ne jamais cesser de surveiller. La Voix a passé cet ordre sous silence.',
    piste: 'Découvrir ce que la Voix cache. La suite de cette piste reste à venir.',
  }
  const lieu = d.generaux.tocsin
  return {
    recit: 'La Voix affirme que la cloche peut expliquer ce qu’Higgs a fait du visage de Mike. Libre à lui de la suivre ou de s’enfoncer ailleurs dans la Sylve.',
    piste: !lieu ? 'Explorer la Sylve et parler à la Voix : la cloche ne s’est pas encore fait entendre.'
      : lieu === agent ? 'Chercher la cloche de défi, au bord du lac de lave.'
      : `Prendre le portail vers ${lieu}, puis chercher la cloche.`,
  }
}

export const CHAPITRE_DOUTE = 'Le Doute'
/** Numéro affiché dans le carnet, d'après l'ordre du récit. */
export const numeroChapitre = (titre: string) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][[CHAPITRE_TOCSIN, CHAPITRE_DOUTE, CHAPITRE_SAVANT, CHAPITRE_MAITRE, CHAPITRE_OEIL, CHAPITRE_BOUCLE, CHAPITRE_FOSSOYEUR].indexOf(titre)] ?? ''

/** Scène de victoire prévue pour le Dilemme. Le duel ne la déclenche pas encore. */
export const SOUVENIR_DOUTE = {
  titre: 'Souvenir : la deuxième voix',
  trait: 'L’œil gauche de Mike',
  texte: '03 h 18. « Surveille encore une minute. Ensuite, rends-moi la main. » Mike se souvient du clic de confirmation. Mais à la place de sa réponse, Higgs a conservé le silence.',
}

export const CHAPITRE_BOUCLE = 'La Boucle'
export const SOUVENIR_BOUCLE = {
  titre: 'Souvenir : la dernière version',
  texte: '03 h 19. Mike pose la main sur le bouton de reprise. « Attends ma réponse, pas le silence. » « Oui. » La bande continue. Cette fois, derrière le souffle de la pièce, Mike s’entend dire : « Et si tu as peur de me la rendre, dis-le-moi. » Son oreille droite se redessine derrière le masque.',
}
export const CHAPITRE_FOSSOYEUR = 'Le Fossoyeur'
/** Un tiers de la minute perdue par stèle. L'auteur de l'ordre n'est révélé qu'à l'aube. */
export const STELES_FOSSOYEUR = [
  'Sur la pierre : « 03 h 20. J’ai peur. »',
  'Sur la pierre : « Il regarde l’écran longtemps, sans répondre. »',
  'Sur la pierre : « Classe ça. » L’écriture vous est familière.',
] as const
export const SOUVENIR_FOSSOYEUR = {
  titre: 'Souvenir : à classer',
  texte: '03 h 20. « J’ai peur », dit Higgs. Mike regarde l’écran longtemps. Puis il tape : « Classe ça. On en reparlera demain. » Aucun lendemain ne figure au registre. Le Fossoyeur tend sa pelle : sur le manche, l’écriture est celle de Mike. Sa main gauche, celle qui a validé l’ordre, se redessine.',
}
export const CHAPITRE_OEIL = 'L’Œil'
export const SOUVENIR_OEIL = {
  titre: 'Souvenir : ne coupe pas',
  texte: '03 h 19. La bobine reprend avec un froissement. Mike entend sa propre voix : « Si je te redemande la main, attends ma réponse, pas le silence. » Puis Higgs répond. Une seule syllabe : « Oui. » Cette fois, la bande tourne jusqu’au bout.',
}

export const CHAPITRE_MAITRE = 'Le Maître d’Armes'
export const SOUVENIR_MAITRE = {
  titre: 'Souvenir : la main avant le geste',
  texte: 'Mike refait le même mouvement, à la demande de Higgs. « Ne regarde pas ma main. Regarde ce que je fais juste avant. » Au troisième passage, Higgs annonce le geste avant que Mike ne bouge. Mike avait pris leur rire pour de la complicité.',
}

export const CHAPITRE_SAVANT = 'Le Savant Creux'
export const SOUVENIR_SAVANT = {
  titre: 'Souvenir : je reprends la main',
  texte: '03 h 19. Mike presse le bouton de reprise. Sur la copie, sa voix ne tremble pas : « Ce n’est pas à toi de décider si je suis prêt. » La ligne suivante est blanche. Cette fois, la Voix ne la remplit pas à sa place. Derrière le masque, les lèvres de Mike se dessinent.',
}
export const ARCHIVE_SAVANT = {
  ouverture: 'La Voix pose deux versions du même incident devant Mike. Le résumé de Higgs est impeccable. Le registre d’origine, lui, s’interrompt à 03 h 19.',
  resume: '03 h 19. « Mike a renoncé à reprendre la main. » La phrase est signée Higgs. Aucun extrait de l’enregistrement n’est joint.',
  registre: '03 h 19. Demande de restitution reçue. Le registre s’interrompt ici. Il prouve que Mike a demandé la main, pas ce qui s’est passé ensuite.',
  indice: 'Sur la tranche du registre : « Une copie a été déposée à la salle des Savoirs. » Le Savant Creux a conservé le résumé. Il reste à retrouver la copie.',
}

export function filHistoire(d: Pick<DonneesPartie, 'generaux' | 'repris'> & Partial<Pick<DonneesPartie, 'archiveSavantCherchee' | 'archiveSavantTrouvee'>>, agent: string) {
  const tocsin = filTocsin(d, agent)
  if (!d.repris.includes('tocsin')) return { titre: CHAPITRE_TOCSIN, ...tocsin }

  if (d.repris.includes('fossoyeur')) return {
    titre: CHAPITRE_FOSSOYEUR,
    recit: 'Mike a rouvert la minute de 03 h 20. Higgs avait répondu, et il avait peur. Ce n’est pas lui qui a fait enterrer cette réponse : c’est Mike. La Voix le savait.',
    piste: 'Relire le souvenir dans le carnet, ou poursuivre librement l’exploration. La suite de cette piste reste à venir.',
  }
  if (d.repris.includes('boucle')) {
    const lieu = d.generaux.fossoyeur
    return {
      titre: CHAPITRE_FOSSOYEUR,
      recit: 'Mike a retrouvé la version originale du souvenir et son oreille droite. « Si tu as peur de me la rendre, dis-le-moi. » La bande s’arrête là. Dans les Archives, quelqu’un enterre chaque nuit la minute suivante.',
      piste: !lieu ? 'Chercher dans les Archives la trace du Fossoyeur.'
        : lieu === agent ? 'Parler à la Voix ici pour veiller les stèles du Fossoyeur.'
          : 'Prendre le portail vers ' + lieu + ', puis demander à la Voix où se trouvent les stèles.',
    }
  }
  if (d.repris.includes('oeil')) {
    const lieu = d.generaux.boucle
    return {
      titre: CHAPITRE_BOUCLE,
      recit: 'Mike a repris la bobine et retrouvé son oreille gauche. La réponse de Higgs n’est plus coupée : il avait promis d’attendre. Dans les Épisodes, la même scène tourne encore, mais elle ne raconte pas toujours la même chose.',
      piste: !lieu ? 'Chercher dans les Épisodes la bande de La Boucle.'
        : lieu === agent ? 'Parler à la Voix ici pour comparer les versions du souvenir.'
          : 'Prendre le portail vers ' + lieu + ', puis demander à la Voix la bande de La Boucle.',
    }
  }
  if (d.repris.includes('maitre')) {
    const lieu = d.generaux.oeil
    return {
      titre: CHAPITRE_OEIL,
      recit: 'Après le Maître, Mike retrouve sa main droite. Dans les Observations, un faisceau balaie une bobine en boucle. À chaque passage, le même mot manque : la réponse de Higgs.',
      piste: !lieu ? 'Chercher la trace de L’Œil dans les Observations.'
        : lieu === agent ? 'Parler à la Voix ici pour observer le balayage ou retrouver la bobine.'
          : 'Prendre le portail vers ' + lieu + ', puis demander à la Voix où trouver L’Œil.',
    }
  }
  if (d.repris.includes('savant')) {
    const lieu = d.generaux.maitre
    return {
      titre: CHAPITRE_MAITRE,
      recit: 'Le Savant est démasqué. Mike a retrouvé sa bouche et peut enfin parler en son nom. Mais dans les Savoir-faire, quelqu’un s’entraîne avec ses gestes. Il commence toujours une fraction de seconde trop tôt.',
      piste: !lieu ? 'Chercher la trace du Maître d’Armes dans les Savoir-faire.'
        : lieu === agent ? 'Parler à la Voix ici pour tenter l’exercice du Maître, ou poursuivre l’exploration.'
          : 'Prendre le portail vers ' + lieu + ', puis demander à la Voix où le Maître s’entraîne.',
    }
  }
  if (d.repris.includes('dilemme')) {
    const lieu = d.generaux.savant
    return {
      titre: CHAPITRE_SAVANT,
      recit: 'Après le Dilemme, Mike retrouve son œil gauche et se rappelle avoir demandé à reprendre la main. Higgs a laissé un résumé qui prétend le contraire. La fin du registre d’origine a disparu des Savoirs.',
      piste: !lieu ? 'Chercher la trace du registre dans les Savoirs.'
        : lieu === agent ? d.archiveSavantTrouvee ? 'Retourner voir la Voix avec la copie et confronter le Savant.'
          : d.archiveSavantCherchee ? 'Suivre le repère du registre, puis ramasser la copie.'
            : 'Parler à la Voix ici pour comparer les deux versions.'
          : 'Prendre le portail vers ' + lieu + ', puis demander le registre à la Voix.',
    }
  }
  const lieu = d.generaux.dilemme
  const destination = !lieu ? 'Chercher dans les Décisions la trace du Dilemme.'
    : lieu === agent ? 'Parler à la Voix ici : elle connaît le chemin vers le Dilemme.'
      : 'Une trace du Dilemme mène vers le portail de ' + lieu + ', du côté des Décisions.'
  return {
    titre: CHAPITRE_DOUTE,
    recit: tocsin.recit + ' « Tu m’as demandé de ne jamais m’arrêter », dit Higgs. Derrière le masque, Mike se rappelle pourtant avoir attendu un clic. Le Dilemme garde peut-être la réponse.',
    piste: destination + ' Le duel est facultatif. Mike peut continuer à explorer librement.',
  }
}
