/* Classe du joueur : choisie une fois, elle ne change qu'en buvant une Sève blanche, qui rend aussi tous les points et talents.
   Module pur, testé par `npm test`. Les chiffres passent par `profil` (talents.ts), les traits sont appliqués dans combat.ts. */
import type { TypeArme } from './types.ts'
import type { Attribut, Attributs, Choisis } from './talents.ts'

export type Classe = 'duelliste' | 'tisseur' | 'traqueur' | 'rempart'
export interface FicheClasse {
  nom: string
  dit: string
  principal: Attribut
  /** Points innés : ils s'ajoutent à ceux que l'on place, même au-delà du plafond. */
  innes: Attributs
  /** Arme mieux maîtrisée ; le Rempart n'en a pas, il a plus de vie. */
  arme: TypeArme | null
  affinite: string
  trait: string
  effet: string
}
export const ORDRE_CLASSES: readonly Classe[] = ['duelliste', 'tisseur', 'traqueur', 'rempart']
export const CLASSES: Record<Classe, FicheClasse> = {
  duelliste: {
    nom: 'Duelliste', dit: 'Au plus près, à la lame, en lisant chaque geste', principal: 'instinct', innes: { raison: 1, instinct: 4, memoire: 0 },
    arme: 'lame', affinite: 'Lame +10\u00a0%', trait: 'Sang-froid', effet: 'Chaque parade parfaite vous rend un peu de vie',
  },
  tisseur: {
    nom: 'Tisseur', dit: 'Au bâton, en enchaînant pouvoirs et éléments', principal: 'raison', innes: { raison: 4, instinct: 0, memoire: 1 },
    arme: 'baton', affinite: 'Bâton +10\u00a0%', trait: 'Pensée légère', effet: 'Vos pouvoirs coûtent un cinquième d’influx en moins',
  },
  traqueur: {
    nom: 'Traqueur', dit: 'À distance, à l’arbalète, toujours en mouvement', principal: 'instinct', innes: { raison: 2, instinct: 3, memoire: 0 },
    arme: 'arbalete', affinite: 'Arbalète +10\u00a0%', trait: 'Longue vue', effet: 'Vos tirs blessent plus fort un ennemi éloigné',
  },
  rempart: {
    nom: 'Rempart', dit: 'Debout quand les autres tombent, avec n’importe quelle arme', principal: 'memoire', innes: { raison: 0, instinct: 1, memoire: 4 },
    arme: null, affinite: 'Vie +10\u00a0%', trait: 'Dernier mur', effet: 'Sous un tiers de votre vie, les coups vous blessent un quart de moins',
  },
}
export const AFFINITE = 1.1
export const TRAIT = { parade: 0.04, cout: 0.8, loin: { distance: 9, force: 1.2 }, mur: { seuil: 1 / 3, part: 0.75 } }

export const SEVE_BLANCHE = { nom: 'Sève blanche', duels: 10, generaux: 3 }

/** Ce qui, dans une partie, décide de la classe. */
export interface EtatClasse { classe: Classe | null; mues: number; attributs: Attributs; talents: Choisis; duels: number; repris: readonly unknown[] }

/** Sèves blanches gagnées depuis le début : une tous les dix hérauts vaincus, une tous les trois généraux repris. */
export const sevesGagnees = (d: Pick<EtatClasse, 'duels' | 'repris'>) => Math.floor(d.duels / SEVE_BLANCHE.duels) + Math.floor(d.repris.length / SEVE_BLANCHE.generaux)
export const sevesBlanches = (d: Pick<EtatClasse, 'duels' | 'repris' | 'mues'>) => Math.max(0, sevesGagnees(d) - d.mues)

/** Prend une classe. La première est offerte et ne touche à rien ; en changer boit une Sève blanche et rend tout à placer. */
export function prendreClasse(d: EtatClasse, k: Classe): boolean {
  if (d.classe === k) return false
  if (d.classe) {
    if (sevesBlanches(d) < 1) return false
    d.mues++
    d.attributs = { raison: 0, instinct: 0, memoire: 0 }
    d.talents = {}
  }
  d.classe = k
  return true
}
