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
  private attente = 6 // fenêtres fluides exigées avant de retenter un palier jugé trop lourd
  private depuisMontee = 99
  private dernier = 0
  private chauffe = 40 // premières images ignorées : compilation des shaders
  private cadence = 1000 / 60 // intervalle propre au navigateur : 33 ms quand il économise la batterie
  private sonde: number[] | null = null // horodatages relevés sans rien dessiner
  private sondeLe = -1e9
  private lenteur = 0 // moyenne trop lente, en attente du verdict de la sonde
  private courtes = 0 // images plus rapides que la cadence : le navigateur ne se limite plus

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

  /**
   * Vrai quand l'image doit être sautée : écran rapide (120 Hz et plus, l'appareil chauffe moins),
   * ou sonde en cours. La sonde laisse passer quelques images sans rien dessiner : si elles arrivent
   * aussi lentement, c'est le navigateur qui se limite et baisser la résolution n'y changerait rien.
   */
  tropTot(maintenant: number) {
    if (this.sonde) {
      this.sonde.push(maintenant)
      if (this.sonde.length < 9) return true
      // les trois premiers intervalles attendent encore la carte graphique
      const ecarts = this.sonde.slice(1).map((t, i) => t - this.sonde![i]).slice(3).sort((x, y) => x - y)
      this.cadence = Math.max(1000 / 60, Math.min(ecarts[2], 50))
      this.sonde = null
      this.dernier = this.sondeLe = maintenant
      this.cumul = this.images = this.courtes = 0
      this.chauffe = 3
      if (this.lenteur > this.cadence * 1.17) this.baisser(this.lenteur)
    }
    // 9,5 ms : un écran 90 Hz (11,1 ms) garde toutes ses images
    return this.mode === 'auto' && maintenant - this.dernier < 9.5 && maintenant > this.dernier
  }

  private baisser(moy: number) {
    // un palier qui échoue aussitôt remonté sera retenté de plus en plus tard
    this.attente = this.depuisMontee < 8 ? Math.min(360, this.attente * 3) : 6
    this.plafond = Math.max(0, this.palier - 1)
    this.stable = 0
    this.aller(this.palier - (moy > this.cadence * 1.8 ? 2 : 1))
  }

  /** À appeler à chaque image avec l'horodatage du navigateur. */
  mesurer(maintenant: number) {
    const dt = maintenant - this.dernier
    this.dernier = maintenant
    if (this.mode !== 'auto' || document.hidden || dt > 250 || dt <= 0) return
    if (this.chauffe > 0) { this.chauffe--; return }
    this.cumul += dt
    if (dt < this.cadence * 0.75) this.courtes++
    if (++this.images < 50) return
    const moy = this.cumul / this.images
    if (this.courtes > 5) this.cadence = 1000 / 60 // chargeur rebranché, autre programme fermé
    this.cumul = this.images = this.courtes = 0
    this.depuisMontee++
    if (moy > this.cadence * 1.17 && this.palier > 0) {
      // trop lent : est-ce notre rendu ? La sonde tranche, son verdict vaut huit secondes.
      if (maintenant - this.sondeLe < 8000) this.baisser(moy)
      else { this.lenteur = moy; this.sonde = [maintenant] }
    } else if (moy < this.cadence * 1.045 && PALIERS[this.palier] < this.max) {
      // fluide : on remonte, y compris après un creux passager du PC (bridage, autre programme)
      if (++this.stable <= (this.palier < this.plafond ? 4 : this.attente)) return
      this.stable = this.depuisMontee = 0
      this.plafond = Math.max(this.plafond, this.palier + 1)
      this.aller(this.palier + 1)
    }
  }
}
