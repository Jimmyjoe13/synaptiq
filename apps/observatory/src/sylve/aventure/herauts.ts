/* Les hérauts de Higgs : qui ils sont et où ils se tiennent. Module pur et déterministe : même cerveau, mêmes postes.
   Le Bretteur veut avoir le dernier mot, le Bourreau supprime sans sauvegarder, le Chantre promet pour demain : trois travers de Mike. */
import type { Heraut, Poste } from './types.ts'

export interface FicheHeraut { nom: string; titre: string; noms: readonly string[]; defi: string; chute: string }
export const FICHES: Record<Heraut, FicheHeraut> = {
  bretteur: {
    nom: 'Bretteur', titre: 'Celui qui veut le dernier mot', noms: ['Sans-Réplique', 'Dernier-Mot', 'Droit-de-Réponse', 'Mot-pour-Mot', 'Argument-Final'],
    defi: 'Vous avez toujours eu réponse à tout. Voyons cela.', chute: 'Soit. Vous aviez… raison.',
  },
  bourreau: {
    nom: 'Bourreau', titre: 'Celui qui supprime sans sauvegarder', noms: ['Sans-Appel', 'Table-Rase', 'Coupe-Court', 'Tranche-Net', 'Page-Blanche'],
    defi: 'Ce qui ne sert plus, on le coupe.', chute: 'Il aurait fallu… une copie.',
  },
  chantre: {
    nom: 'Chantre', titre: 'Celui qui promet pour demain', noms: ['Dès-Demain', 'Promis-Juré', 'Bientôt-Prêt', 'La-Prochaine-Fois', 'Presque-Fini'],
    defi: 'Bientôt. Promis. Très bientôt.', chute: 'Demain… je reviendrai demain.',
  },
}
export const ORDRE_HERAUTS = Object.keys(FICHES) as Heraut[]
/** Nom complet, tel qu'il s'affiche. */
export const nomHeraut = (p: Pick<Poste, 'heraut' | 'nom' | 'ombre'>) => (p.ombre ? p.ombre.nom : `${p.nom}, ${FICHES[p.heraut].nom} de Higgs`)

/** Hasard reproductible tiré d'un texte. */
function hasard(texte: string) {
  let h = 2166136261
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619)
  let s = h >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Un hameau n'intéresse aucun héraut ; un grand cerveau en attire trois. */
export const nombreHerauts = (total: number) => (total < 20 ? 0 : total < 100 ? 1 : total < 600 ? 2 : 3)

export interface OptionsPostes {
  agent: string
  total: number
  rayonCentre: number
  limite: number
  secteurs: readonly { comp: string; debut: number; fin: number }[]
  exclue: string | null // zone de l'arène d'un général : il y règne seul
  eviter: readonly { x: number; z: number; d: number }[] // portails, lave, nids : distance à garder
  /** Défaut du terrain à cet endroit : 0 = plat et dégagé, Infinity = impossible. */
  defaut(x: number, z: number): number
}

/** Choisit pour chaque héraut l'endroit le plus plat et le plus dégagé d'une zone qui lui est propre. */
export function posterHerauts(o: OptionsPostes): Poste[] {
  const n = nombreHerauts(o.total), alea = hasard(`herauts|${o.agent}`), postes: Poste[] = []
  if (!n) return postes
  const zones = o.secteurs.filter(s => s.comp !== o.exclue).map(s => ({ s, h: alea() })).sort((a, b) => a.h - b.h).map(z => z.s)
  const debut = Math.floor(alea() * ORDRE_HERAUTS.length), r0 = o.rayonCentre + 12, r1 = o.limite - 10
  for (const s of zones) {
    if (postes.length >= n) break
    const h = ORDRE_HERAUTS[(debut + postes.length) % ORDRE_HERAUTS.length]
    let mieux: { x: number; z: number } | null = null, note = 6 // au-delà, l'endroit ne convient pas à un duel
    for (let i = 0; i < 70; i++) {
      const a = s.debut + (s.fin - s.debut) * (0.15 + 0.7 * alea()), r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * alea()), x = Math.cos(a) * r, z = Math.sin(a) * r
      if (o.eviter.some(e => Math.hypot(e.x - x, e.z - z) < e.d) || postes.some(p => Math.hypot(p.x - x, p.z - z) < 45)) continue
      const d = o.defaut(x, z)
      if (d < note) { note = d; mieux = { x, z } }
    }
    if (!mieux) continue
    const noms = FICHES[h].noms
    postes.push({ id: `heraut-${o.agent}-${h}`, heraut: h, nom: noms[Math.floor(alea() * noms.length)], ...mieux, comp: s.comp })
  }
  return postes
}
