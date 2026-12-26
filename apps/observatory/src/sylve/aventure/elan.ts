/* La jauge d'élan : elle récompense le beau jeu et se dépense, une fois pleine, en un Éveil. Module pur, testé par `npm test`. */
import { ELAN, EVEIL, palier } from './regles.ts'

/** Ce qui fait monter l'élan, en plus des coups portés. */
export type Beau = 'pouvoir' | 'parade' | 'frole' | 'relais' | 'fusion' | 'mort' | 'grace'

export class JaugeElan {
  valeur = 0
  /** Temps d'Éveil restant. */
  eveil = 0
  /** Relique « Masque sans Nom » : un palier d'élan dès l'entrée en combat, et il retombe deux fois moins vite. */
  tenace = false
  private repos = 0 // temps depuis la dernière belle action
  private dernier = ''

  get enEveil() { return this.eveil > 0 }
  get palier() { return this.enEveil ? ELAN.paliers.length : palier(this.valeur) }
  get plein() { return this.valeur >= ELAN.max }
  /** Ce par quoi se multiplient les dégâts. */
  get degats() { return (1 + ELAN.degats[this.palier]) * (this.enEveil ? EVEIL.degats : 1) }
  get influx() { return ELAN.influx[this.palier] }
  /** Part de la jauge à montrer : l'élan, ou ce qui reste de l'Éveil. */
  get part() { return this.enEveil ? this.eveil / EVEIL.duree : this.valeur / ELAN.max }

  private gagner(n: number) {
    this.repos = 0
    if (!this.enEveil) this.valeur = Math.min(ELAN.max, this.valeur + n)
  }
  /** Un coup a porté. `cle` dit lequel : varier rapporte plus que répéter. */
  frapper(cle: string) { this.gagner(cle === this.dernier ? ELAN.coup : ELAN.varie); this.dernier = cle }
  /** Prévenu de chaque belle action : les épreuves de gestes les comptent. */
  onBeau: (q: Beau) => void = () => {}
  beau(q: Beau) { this.gagner(ELAN[q]); this.onBeau(q) }
  /** Un coup reçu de plein fouet. */
  perdre() { this.valeur = Math.max(0, this.valeur - ELAN.perte) }
  /** Le combat commence. */
  entrer() { this.repos = 0; if (this.tenace) this.valeur = Math.max(this.valeur, ELAN.paliers[0]) }
  /** Dépense l'élan plein. Faux s'il ne l'est pas. */
  eveiller() {
    if (!this.plein || this.enEveil) return false
    this.valeur = 0
    this.eveil = EVEIL.duree
    return true
  }
  /** Allonge l'Éveil en cours, sans dépasser sa durée pleine. */
  prolonger(s: number) { if (this.enEveil) this.eveil = Math.min(EVEIL.duree, this.eveil + s) }
  maj(dt: number) {
    if (this.enEveil) { this.eveil = Math.max(0, this.eveil - dt); return }
    this.repos += dt
    if (this.repos > ELAN.repos) this.valeur = Math.max(0, this.valeur - ELAN.baisse * (this.tenace ? 0.5 : 1) * dt)
  }
  vider() { this.valeur = this.eveil = this.repos = 0; this.dernier = '' }
}
