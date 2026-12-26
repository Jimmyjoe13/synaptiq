/* Altérations et fusions : ce que les éléments font à un ennemi. Module pur, testé par `npm test`. */
import { ALTERATIONS, BRULURE, FUSIONS } from './regles.ts'
import type { Element, Fusion } from './types.ts'

/** Une seule altération à la fois par ennemi. `feu` : dégâts de brûlure par seconde ; `horloge` : temps depuis la dernière perte. */
export interface Alteration { el: Element | null; reste: number; feu: number; horloge: number }
export const indemne = (): Alteration => ({ el: null, reste: 0, feu: 0, horloge: 0 })
export function guerir(a: Alteration) { a.el = null; a.reste = a.feu = a.horloge = 0 }

/** Fusion de deux éléments différents, dans un sens ou dans l'autre. */
export const fusionDe = (a: Element, b: Element): Fusion | null => (Object.keys(FUSIONS) as Fusion[]).find(f => FUSIONS[f].de.includes(a) && FUSIONS[f].de.includes(b) && a !== b) ?? null

/** Pose un élément. S'il en rencontre un autre encore actif, les deux disparaissent dans une fusion ; le même élément se renouvelle. */
export function alterer(a: Alteration, el: Element, degats: number): Fusion | null {
  if (a.el && a.reste > 0 && a.el !== el) { const f = fusionDe(a.el, el); guerir(a); return f }
  const feu = el === 'brulure' ? degats * BRULURE.part : 0
  a.feu = a.el === el ? Math.max(a.feu, feu) : feu
  a.el = el
  a.reste = ALTERATIONS[el].duree
  return null
}

/** Fait passer le temps. Rend les dégâts de brûlure à infliger maintenant : un nombre entier, le plus souvent 0. */
export function consumer(a: Alteration, dt: number): number {
  if (!a.el) return 0
  a.reste -= dt
  let perdu = 0
  if (a.el === 'brulure') {
    a.horloge += dt
    while (a.horloge >= BRULURE.tic) { a.horloge -= BRULURE.tic; perdu += Math.max(1, Math.round(a.feu * BRULURE.tic)) }
  }
  if (a.reste <= 0) guerir(a)
  return perdu
}
