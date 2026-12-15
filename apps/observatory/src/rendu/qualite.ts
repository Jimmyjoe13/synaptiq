/* Qualité adaptative : ajuste la résolution interne pour rester fluide sur GPU intégré. */
export type ModeQualite = 'auto' | 'basse' | 'moyenne' | 'haute'

const PALIERS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2]
const SOIXANTE = 1000 / 60

export class Qualite {
  private mode: ModeQualite = 'auto'
  private palier: number
  private plafond: number // palier le plus haut jugé tenable ; on ne le dépasse qu'après une longue attente
  private attente = 6 // fenêtres fluides exigées avant de dépasser le plafond
  private fenetre: number[] = [] // durées des images de la fenêtre en cours (une seconde au plus)
  private duree = 0
  private stable = 0 // fenêtres fluides d'affilée
  private depuisMontee = 99
  private depuisBaisse = 99
  private essai = false // dernière montée : une tentative au-dessus du plafond
  private dernier = 0
  private chauffe = 40 // premières images ignorées : compilation des shaders
  private cadence = SOIXANTE // intervalle propre au navigateur : 33 ms quand il économise la batterie
  private sonde: number[] | null = null // horodatages relevés sans rien dessiner
  private sondeLe = -1e9
  private lenteur = 0 // moyenne trop lente, en attente du verdict de la sonde
  private plancher: number // palier le plus bas accepté ; il cède si la lenteur dure
  private subies = 0 // fenêtres lentes d'affilée au plancher

  constructor(private appliquer: (ratio: number) => void, private max = Math.min(devicePixelRatio, 1.5), private min = 0.5) {
    this.plafond = this.palierPour(this.max)
    this.plancher = this.palierPour(this.min)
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
    if (m === this.mode) return // garde ce que le mode automatique a appris de la machine
    this.mode = m
    this.sonde = null
    this.subies = 0
    this.plafond = this.palierPour(this.max)
    this.plancher = this.palierPour(this.min)
    this.attente = 6
    const cible = { auto: Math.min(this.max, 1.15), basse: 0.65, moyenne: 0.9, haute: Math.max(this.max, 1) }[m]
    this.aller(this.palierPour(cible))
  }

  private aller(p: number) {
    this.palier = Math.max(0, Math.min(p, this.plafond))
    this.vider(6) // laisse le changement de taille se digérer
    this.appliquer(this.ratio)
  }

  private vider(chauffe: number) {
    this.fenetre.length = this.duree = 0
    this.chauffe = chauffe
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
      this.cadence = Math.max(SOIXANTE, Math.min(ecarts[2], 50))
      this.sonde = null
      this.dernier = this.sondeLe = maintenant
      this.vider(3)
      if (this.lenteur > this.cadence * 1.17) this.baisser(this.lenteur)
    }
    // 9,5 ms : un écran 90 Hz (11,1 ms) garde toutes ses images ; la qualité maximale ne saute rien
    return this.mode !== 'haute' && maintenant - this.dernier < 9.5 && maintenant > this.dernier
  }

  private baisser(moy: number) {
    // décroche juste après une montée : ce palier est trop lourd (seule la première baisse qui suit compte)
    const tropLourd = this.depuisMontee < 8 && this.depuisMontee < this.depuisBaisse
    if (tropLourd || this.depuisBaisse >= 8) {
      // Sinon, décrochage après un long moment fluide : la machine s'essouffle et se bride quelques secondes.
      // Dans les deux cas on ne retentera ce palier que bien plus tard, de plus en plus tard.
      this.plafond = Math.max(tropLourd ? 0 : Math.min(this.plafond, this.palierPour(1)), this.palier - 1)
      this.attente = Math.min(240, Math.max(30, this.attente * 3))
    }
    this.essai = false
    this.depuisBaisse = this.stable = 0
    // le coût suit le nombre de pixels : on vise directement la résolution qui redevient fluide
    const vise = this.ratio * Math.sqrt((this.cadence * 0.95) / moy)
    let p = this.palier - 1
    while (p > this.plancher && PALIERS[p] > vise) p--
    this.aller(p)
  }

  /** À appeler à chaque image avec l'horodatage du navigateur. */
  mesurer(maintenant: number) {
    const dt = maintenant - this.dernier
    this.dernier = maintenant
    if (this.mode !== 'auto' || document.hidden || dt > 250 || dt <= 0) return
    if (this.chauffe > 0) { this.chauffe--; return }
    this.fenetre.push(dt)
    this.duree += dt
    // une fenêtre dure 50 images, ou une seconde si elles sont lentes : on réagit aussi vite dans les deux cas
    if (this.fenetre.length < 50 && (this.duree < 1000 || this.fenetre.length < 8)) return
    const tri = this.fenetre.sort((a, b) => a - b), n = tri.length - 2 // deux à-coups isolés ne comptent pas
    let moy = 0
    for (let i = 0; i < n; i++) moy += tri[i] / n
    // des images plus rapides que la cadence : le navigateur ne se limite plus (chargeur rebranché)
    if (tri[5] < this.cadence * 0.75) this.cadence = SOIXANTE
    this.vider(0)
    this.depuisMontee++
    this.depuisBaisse++
    if (this.essai && this.depuisMontee > 20) { // tentative réussie : on redevient confiant
      this.essai = false
      this.attente = Math.max(30, this.attente / 3)
    }
    const lent = moy > this.cadence * 1.17
    // au plancher, un creux de quelques secondes se supporte ; une lenteur qui dure le fait céder
    this.subies = lent && this.palier <= this.plancher ? this.subies + 1 : 0
    if (this.subies > 10 && this.plancher > 0) { this.plancher--; this.subies = 0 }
    if (lent && this.palier > this.plancher) {
      // trop lent : est-ce notre rendu ? La sonde tranche, son verdict vaut huit secondes.
      if (maintenant - this.sondeLe < 8000) this.baisser(moy)
      else { this.lenteur = moy; this.sonde = [maintenant] }
    } else if (moy < this.cadence * 1.045 && PALIERS[this.palier] < this.max) {
      // fluide : retour direct au plafond après un creux, ou prudente tentative au-dessus
      const retour = this.palier < this.plafond
      if (++this.stable <= (retour ? 5 : this.attente)) return
      this.stable = this.depuisMontee = 0
      if (!retour) { this.plafond = this.palier + 1; this.essai = true }
      this.aller(this.plafond)
    }
  }
}
