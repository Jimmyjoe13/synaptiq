export const ORIGINAL_BOUCLE = [
  '03 h 19. Mike pose la main sur le bouton de reprise.',
  'Mike : « Attends ma réponse, pas le silence. »',
  'Higgs : « Oui. » La bande continue de tourner.',
] as const

const PASSAGES = [
  { cible: 0, remplacement: '03 h 19. Higgs retire le bouton de reprise.' },
  { cible: 1, remplacement: 'Mike : « Si je me tais, prends ma place. »' },
  { cible: 2, remplacement: 'Higgs : « Je n’ai jamais promis d’attendre. » La bande s’arrête.' },
] as const

export interface ExerciceBoucle { passage: number; retour: string }

export const debutBoucle = (): ExerciceBoucle => ({ passage: 0, retour: '' })

export function lireBoucle(etat: ExerciceBoucle) {
  const passage = PASSAGES[etat.passage]
  return passage ? ORIGINAL_BOUCLE.map((phrase, index) => index === passage.cible ? passage.remplacement : phrase) : null
}

export function identifierBoucle(etat: ExerciceBoucle, choix: number): ExerciceBoucle {
  const passage = PASSAGES[etat.passage]
  if (!passage) return etat
  if (choix !== passage.cible) return { ...etat, retour: 'La bande rembobine sans changer. Comparez une phrase à la fois.' }
  return { passage: etat.passage + 1, retour: 'La phrase originale revient. La bande repart.' }
}

export const TOTAL_BOUCLE = PASSAGES.length
