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
