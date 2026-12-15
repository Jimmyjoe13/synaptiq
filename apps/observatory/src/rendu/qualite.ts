/* Qualité adaptative : ajuste la résolution interne pour rester fluide sur GPU intégré. */
export type ModeQualite = 'auto' | 'basse' | 'moyenne' | 'haute'

const PALIERS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2]

export class Qualite {
  private mode: ModeQualite = 'auto'
  private palier: number
  private plafond = PALIERS.length - 1
  private cumul = 0
  private images = 0
  private stable = 0
  private dernier = 0
  private chauffe = 40 // premières images ignorées : compilation des shaders

  constructor(private appliquer: (ratio: number) => void, private max = Math.min(devicePixelRatio, 1.5)) {
    this.palier = this.palierPour(Math.min(this.max, 1.15))
    this.appliquer(this.ratio)
  }

  get ratio() { return Math.min(PALIERS[this.palier], this.max) }

  private palierPour(r: number) {
    let i = 0
    while (i < PALIERS.length - 1 && PALIERS[i] < r) i++
    return i
  }

  setMode(m: ModeQualite) {
    this.mode = m
    this.plafond = PALIERS.length - 1
    const cible = { auto: Math.min(this.max, 1.15), basse: 0.65, moyenne: 0.9, haute: Math.max(this.max, 1) }[m]
    this.aller(this.palierPour(cible))
  }

  private aller(p: number) {
    this.palier = Math.max(0, Math.min(p, this.plafond))
    this.cumul = this.images = 0
    this.chauffe = 12 // laisse le changement de taille se digérer
    this.appliquer(this.ratio)
  }

  /** À appeler à chaque image avec l'horodatage du navigateur. */
  mesurer(maintenant: number) {
    const dt = maintenant - this.dernier
    this.dernier = maintenant
    if (this.mode !== 'auto' || document.hidden || dt > 250 || dt <= 0) return
    if (this.chauffe > 0) { this.chauffe--; return }
    this.cumul += dt
    if (++this.images < 50) return
    const moy = this.cumul / this.images
    this.cumul = this.images = 0
    if (moy > 19.5 && this.palier > 0) {
      // trop lent : on descend et on retient ce palier comme plafond
      this.plafond = Math.max(0, this.palier - 1)
      this.stable = 0
      this.aller(this.palier - (moy > 30 ? 2 : 1))
    } else if (moy < 17.4 && PALIERS[this.palier] < this.max && this.palier < this.plafond && ++this.stable > 4) {
      this.stable = 0
      this.aller(this.palier + 1)
    }
  }
}
