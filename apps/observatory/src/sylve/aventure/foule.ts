/* Plusieurs groupes d'ennemis vus comme une seule foule : les armes du joueur n'ont pas à savoir qui est en face.
   Chaque groupe possède une plage d'identifiants : les créatures à partir de 0, les hérauts de ID_HERAUT, les généraux de ID_GENERAL. */
import type { Choc, Cibles, Coup, Touche, Visee } from './types.ts'

export const ID_HERAUT = 1e5
export const ID_GENERAL = 1e6
export interface Groupe extends Cibles { readonly depuis: number; readonly actif: boolean }

const ecart = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))

export class Foule implements Cibles {
  private l: Groupe[] = []
  ajouter(g: Groupe) { if (!this.l.includes(g)) { this.l.push(g); this.l.sort((a, b) => b.depuis - a.depuis) } }
  retirer(g: Groupe) { this.l = this.l.filter(x => x !== g) }
  private *presents() { for (const g of this.l) if (g.actif) yield g }

  viser(x: number, z: number, cap: number, portee: number, angle: number, oeil?: number | null) {
    let mieux: Visee | null = null, note = Infinity
    for (const g of this.presents()) {
      const v = g.viser(x, z, cap, portee, angle, oeil)
      if (!v) continue
      // ce qui est devant passe avant ce qui est près
      const n = ecart(Math.atan2(v.x - x, v.z - z) - cap) * 12 + Math.hypot(v.x - x, v.z - z) * 0.5
      if (n < note) { note = n; mieux = v }
    }
    return mieux
  }
  suivre(id: number) {
    const g = this.l.find(g => id >= g.depuis)
    return g?.actif ? g.suivre(id) : null
  }
  /** Les touches rendues sont des copies : un coup peut en déclencher d'autres sans écraser les premières. */
  frapper(c: Coup): Touche[] { const l: Touche[] = []; for (const g of this.presents()) for (const t of g.frapper(c)) l.push({ ...t }); return l }
  percuter(x: number, y: number, z: number, rayon: number, c: Choc, vus?: Set<number>): Touche[] {
    let l: Touche[] | null = null
    for (const g of this.presents()) for (const t of g.percuter(x, y, z, rayon, c, vus)) (l ??= []).push({ ...t })
    return l ?? RIEN
  }
  achever(x: number, z: number, portee: number) {
    for (const g of this.presents()) { const v = g.achever(x, z, portee); if (v) return v }
    return null
  }
  autour(x: number, z: number, portee: number) { const l: Visee[] = []; for (const g of this.presents()) l.push(...g.autour(x, z, portee)); return l }
}
const RIEN: Touche[] = []
