/* La veille des trois stèles : règles pures du chapitre 7, sans rendu ni sauvegarde.
   Le Fossoyeur va toujours vers la stèle éveillée relue il y a le plus longtemps. La relire le détourne. */
export const VEILLE = {
  rayon: 7, // distance des stèles au centre
  vitesse: 2.4, // pas du Fossoyeur
  contact: 1.5, // distance à laquelle il creuse
  portee: 1.9, // distance à laquelle Mike lit
  eveil: 1.2, // secondes pour éveiller une stèle recouverte
  relire: 0.7, // secondes pour relire une stèle éveillée
  enterre: 2, // secondes pour recouvrir une stèle
  aube: 12, // secondes à tenir les trois stèles éveillées
  loin: 25, // au-delà, la veille s'interrompt
} as const

export interface PointVeille { x: number; z: number }
export type EvenementVeille = { type: 'eveillee' | 'relue' | 'enterree'; i: number } | { type: 'aube' }

export class Veille {
  /** Instant de la dernière lecture de chaque stèle ; null : recouverte. */
  readonly lues: (number | null)[]
  readonly fossoyeur: PointVeille
  readonly steles: readonly PointVeille[]
  temps = 0
  tenue = 0 // secondes passées avec toutes les stèles éveillées
  creuse = 0 // secondes passées à recouvrir la cible
  cible: number | null = null
  lecture: { i: number; reste: number; duree: number } | null = null
  finie = false

  constructor(steles: readonly PointVeille[], depart: PointVeille) {
    this.steles = steles
    this.lues = steles.map(() => null)
    this.fossoyeur = { x: depart.x, z: depart.z }
  }

  /** Stèle à portée de lecture, la plus proche d'abord ; -1 si aucune. */
  proche(p: PointVeille) {
    let i = -1, mieux: number = VEILLE.portee
    this.steles.forEach((s, k) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < mieux) { mieux = d; i = k } })
    return i
  }
  /** Commence une lecture ; il faut rester près de la stèle jusqu'au bout. */
  lire(p: PointVeille) {
    const i = this.proche(p)
    if (i < 0 || this.finie || this.lecture?.i === i) return false
    const duree = this.lues[i] === null ? VEILLE.eveil : VEILLE.relire
    this.lecture = { i, reste: duree, duree }
    return true
  }
  /** Fraîcheur d'une stèle : 1 à l'instant où on la lit, 0 quand elle est recouverte ou près de l'être. */
  eclat(i: number) { const lue = this.lues[i]; return lue === null ? 0 : Math.max(0.2, 1 - (this.temps - lue) / 14) }

  private viser() {
    let i: number | null = null
    this.lues.forEach((lue, k) => { if (lue !== null && (i === null || lue < this.lues[i]!)) i = k })
    if (i !== this.cible) { this.cible = i; this.creuse = 0 }
  }

  maj(dt: number, joueur: PointVeille): EvenementVeille[] {
    if (this.finie) return []
    const l: EvenementVeille[] = []
    this.temps += dt
    if (this.lecture) {
      const { i } = this.lecture, s = this.steles[i]
      if (Math.hypot(joueur.x - s.x, joueur.z - s.z) >= VEILLE.portee) this.lecture = null
      else if ((this.lecture.reste -= dt) <= 0) {
        l.push({ type: this.lues[i] === null ? 'eveillee' : 'relue', i })
        this.lues[i] = this.temps
        if (this.cible === i) this.creuse = 0
        this.lecture = null
      }
    }
    this.viser()
    if (this.cible !== null) {
      const s = this.steles[this.cible], f = this.fossoyeur, dx = s.x - f.x, dz = s.z - f.z, d = Math.hypot(dx, dz)
      if (d > VEILLE.contact) {
        const pas = Math.min(VEILLE.vitesse * dt, d - VEILLE.contact + 1e-3)
        f.x += dx / d * pas; f.z += dz / d * pas
      } else if ((this.creuse += dt) >= VEILLE.enterre) {
        const i = this.cible
        this.lues[i] = null
        l.push({ type: 'enterree', i })
        this.viser()
      }
    }
    if (this.lues.every(lue => lue !== null)) {
      if ((this.tenue += dt) >= VEILLE.aube) { this.finie = true; l.push({ type: 'aube' }) }
    } else this.tenue = 0
    return l
  }
}
