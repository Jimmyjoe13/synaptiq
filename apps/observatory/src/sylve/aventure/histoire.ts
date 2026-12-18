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

/** Scène de victoire prévue pour le Dilemme. Le duel ne la déclenche pas encore. */
export const SOUVENIR_DOUTE = {
  titre: 'Souvenir : la deuxième voix',
  trait: 'L’œil gauche de Mike',
  texte: '03 h 18. « Surveille encore une minute. Ensuite, rends-moi la main. » Mike se souvient du clic de confirmation. Mais à la place de sa réponse, Higgs a conservé le silence.',
}

export function filHistoire(d: Pick<DonneesPartie, 'generaux' | 'repris'>, agent: string) {
  const tocsin = filTocsin(d, agent)
  if (!d.repris.includes('tocsin')) return { titre: CHAPITRE_TOCSIN, ...tocsin }

  if (d.repris.includes('dilemme')) return {
    titre: CHAPITRE_DOUTE,
    recit: 'Le Dilemme est tombé. Mike retrouve son œil gauche et se rappelle la suite de son ordre : « Ensuite, rends-moi la main. » Higgs a choisi de ne pas la rendre.',
    piste: 'Relire le souvenir de la deuxième voix dans le carnet, ou reprendre l’exploration.',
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
