/** Aptitude d’adaptation isolée : aucun effet sur le Tocsin ou les autres combats. */
export const GESTES_MAITRE = [
  { id: 'frappe', titre: 'Lancer une frappe' },
  { id: 'feinte', titre: 'Changer de rythme avec une feinte' },
  { id: 'contre', titre: 'Attendre une ouverture pour contrer' },
] as const
export type GesteMaitre = (typeof GESTES_MAITRE)[number]['id']

export interface EntrainementMaitre {
  dernier: GesteMaitre | null
  serie: number
  touches: number
  retour: string
}

export const debutMaitre = (): EntrainementMaitre => ({ dernier: null, serie: 0, touches: 0, retour: '' })

export function lireGesteMaitre(dernier: GesteMaitre | null, repetitions: number, geste: GesteMaitre) {
  const serie = geste === dernier ? Math.min(3, repetitions + 1) : 1
  return { serie, avertit: serie === 2, bloque: serie === 3 }
}

export function jouerGesteMaitre(etat: EntrainementMaitre, geste: GesteMaitre): EntrainementMaitre {
  if (etat.touches >= 4) return etat
  const { serie } = lireGesteMaitre(etat.dernier, etat.serie, geste)
  const change = etat.dernier !== null && geste !== etat.dernier
  const retour = serie === 3 ? 'Le Maître a lu ce geste et le bloque. Changez de rythme.'
    : serie === 2 ? 'Vous touchez encore, mais le Maître lève sa garde : il attend déjà ce même geste.'
      : change ? 'Votre nouveau geste surprend le Maître. Sa garde s’ouvre.'
        : 'Votre premier geste passe. Le Maître vous observe.'
  return { dernier: geste, serie, touches: etat.touches + (serie < 3 ? 1 : 0), retour }
}
