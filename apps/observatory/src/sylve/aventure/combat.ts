/* Le combat : frappes, pouvoir, esquive, verrouillage, projectiles, vie et défaite.
   Les chiffres viennent de regles.ts, les créatures de creatures.ts ; ici, seulement le corps à corps entre les deux. */
import * as THREE from 'three'
import type { Geste } from '../explorateur'
import type { Monde } from '../monde'
import { Armes } from './armes'
import type { Hote } from './aventure'
import { Creatures, type Visee } from './creatures'
import type { InterfaceAventure } from './interface'
import { placerNids } from './nids.ts'
import { Projectiles } from './projectiles'
import { ARMES, ESPECES, ESQUIVE, influxMax, ORDRE_ARMES, puissance, REGEN, vieMax, VISEE } from './regles.ts'
import type { Sons } from './sons'
import type { Espece, Evenement, Nid, Proie, Touche, TypeArme } from './types.ts'

/** Ce que le combat impose au déplacement pendant une image. */
export interface Elan {
  frein: number // multiplie la vitesse voulue
  cap: number | null // orientation imposée
  impose: { x: number; z: number } | null // vitesse imposée (esquive)
}
interface Coup { t: number; duree: number; impact: number; k: number; pouvoir: boolean; porte: boolean; cap: number; cible: number | null; elan: number }
type Intention = 'attaque' | 'pouvoir' | 'esquive'

const TENUE = 6 // secondes sans danger avant de ranger l'arme
const LACHE = 32 // une cible verrouillée plus loin que cela est perdue
const CENTRE = new THREE.Vector2(0, 0) // centre de l'écran
const tourner = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export class Combat {
  vie: number
  influx: number
  readonly creatures: Creatures
  private armes: Armes
  private tirs: Projectiles
  private monde: Monde | null = null
  nids: Nid[] = []
  private voiles = new Map<string, Nid>() // souvenirs voilés par un nid encore habité
  private coup: Coup | null = null
  private attente: { quoi: Intention; fin: number } | null = null // geste demandé un peu trop tôt
  private suite = 0 // rang de la prochaine frappe de l'enchaînement
  private finSuite = 0
  private esquive: { t: number; x: number; z: number } | null = null
  private finEsquive = -9
  private verrou: number | null = null
  private vue: { id: number; fin: number } | null = null // dernière créature touchée, dont la vie reste affichée
  private arme = false // en main, ou rangée
  private range = 0
  private t = 0
  private depuisCoup = 99
  private grace = 0
  private gel = 0
  private chute = false
  private serie = 0
  private elan: Elan = { frein: 1, cap: null, impose: null }
  private p = new THREE.Vector3()
  private q = new THREE.Vector3()
  private rayon = new THREE.Raycaster()
  private proie: Proie

  constructor(private h: Hote, private ui: InterfaceAventure, private sons: Sons, private on: { gagner(n: number, texte: string): void; emettre(e: Evenement): void; libere(n: Nid): void }) {
    this.vie = vieMax(this.niveau)
    this.influx = influxMax(this.niveau)
    this.creatures = new Creatures(h.u, (x, z) => this.monde!.terrain.hauteur(x, z), (p, r) => this.monde!.contenir(p, r))
    this.armes = new Armes(h.u)
    this.tirs = new Projectiles(h.u)
    const j = h.joueur.position, c = this
    this.proie = {
      get x() { return j.x }, get y() { return j.y }, get z() { return j.z },
      get intouchable() { return c.chute || c.grace > 0 || (!!c.esquive && c.esquive.t < ESQUIVE.intouchable) || !!h.glisse() },
      blesser: (d, x, z, e) => this.blesser(d, x, z, e),
    }
    this.creatures.onMort = m => {
      this.cote('mortCreature', m.x, m.z)
      this.h.joueur.trainee.eclat(this.p.set(m.x, m.y, m.z), 26, 0.9)
      this.on.gagner(ESPECES[m.espece].xp, ESPECES[m.espece].nom)
      this.on.emettre({ type: 'vaincu', espece: m.espece, comp: m.nid.comp, cle: `${m.nid.id}:${this.serie++}` })
      h.partie.d.vaincues++
      this.influx = Math.min(influxMax(this.niveau), this.influx + 6) // une victoire rend un peu d'influx
    }
    this.creatures.onNid = n => { if (n.garde) this.voiles.delete(n.garde); this.cote('nid', n.x, n.z); this.on.libere(n) }
    this.creatures.onRenaissance = n => { if (n.garde) this.voiles.set(n.garde, n) }
    this.creatures.onAnnonce = (_, x, __, z) => this.cote('annonce', x, z)
    this.tirs.onTouche = t => this.toucher(t, false)
    this.tirs.onFin = p => { h.joueur.trainee.eclat(p, 6, 0.3); this.tirs.eclair(p, 0.5) }
  }
  private get niveau() { return this.h.partie.niveau.niveau }
  private get type() { return this.h.partie.d.arme }
  private get regle() { return ARMES[this.type] }

  /** Modèles et animations, chargés avec le mode Aventure seulement. */
  async charger() { await Promise.all([this.armes.charger(), this.h.joueur.armer(true)]) }

  entrer(m: Monde) {
    this.monde = m
    const t = m.terrain
    this.nids = placerNids({
      souvenirs: m.souvenirs.map(s => ({ id: s.node.id, x: s.x, z: s.z, comp: s.comp, isole: s.isole, confiance: s.node.f, importance: s.node.i, ts: s.node.ts })),
      rayonCentre: t.rayonCentre, limite: t.limite, portails: m.portails, lave: t.lave, graine: m.agent,
      libre: (x, z) => { const p = this.p.set(x, 0, z); m.contenir(p, 1); return Math.hypot(p.x - x, p.z - z) < 0.01 },
    })
    const parId = new Map(m.souvenirs.map(s => [s.node.id, s]))
    this.creatures.limites(16, t.lave)
    this.creatures.peupler(this.nids, this.niveau, id => parId.get(id) ?? null)
    this.voiles = new Map(this.nids.filter(n => n.garde).map(n => [n.garde!, n]))
    m.scene.add(this.creatures.groupe, this.tirs.mesh, ...this.armes.objets)
    this.ranger()
    this.reposer()
    this.grace = 1.5
  }
  sortir() {
    this.creatures.groupe.removeFromParent()
    this.tirs.vider()
    this.tirs.mesh.removeFromParent()
    for (const o of this.armes.objets) o.removeFromParent()
    this.verrou = null
    this.coup = this.esquive = this.vue = null
    this.monde = null
  }
  /** Pleine forme : nouveau monde, nouveau niveau ou retour après une défaite. */
  reposer() { this.vie = vieMax(this.niveau); this.influx = influxMax(this.niveau); this.depuisCoup = 99 }

  voile(id: string) { return this.voiles.has(id) }
  /** Où trouver les créatures d'un objectif de chasse. Si leurs nids sont tous vidés, ils se repeuplent. */
  chercher(espece: Espece | null, comp: string | null) {
    const convient = (n: Nid) => (!espece || n.espece === espece) && (!comp || n.comp === comp), l = this.creatures.habites().filter(convient)
    if (l.length) return l
    this.creatures.rappeler(convient)
    return this.nids.filter(convient)
  }
  get danger() { return this.creatures.danger }
  get cible() { return this.verrou === null ? null : this.creatures.suivre(this.verrou) }
  /** Arme à distance en main : la caméra se décale au-dessus de l'épaule. */
  get epaule() { return this.arme && this.type !== 'lame' }
  get occupe() { return this.chute }

  /* ── armes ── */
  private equiper(oui: boolean) {
    this.arme = oui
    this.h.joueur.enGarde = oui ? this.type : null
    this.armes.equiper(oui ? this.type : null, this.h.u.uEclatJoueur.value)
    if (oui) this.range = TENUE
  }
  private ranger() { this.equiper(false) }
  private degainer() {
    this.range = TENUE
    if (this.arme) return
    this.equiper(true)
    this.h.joueur.trainee.eclat(this.armes.pointe(this.p), 10, 0.4)
  }
  changer(t: TypeArme) {
    if (t === this.type && this.arme) return
    this.h.partie.d.arme = t
    this.h.partie.sauver()
    this.coup = null
    this.suite = 0
    this.equiper(true)
    this.sons.jouer('objet')
  }
  /** Couleur d'éclat changée dans l'atelier. */
  rhabiller() { this.equiper(this.arme) }

  /* ── intentions du joueur ── */
  private vouloir() {
    const c = this.h.cmd
    for (const q of ['esquive', 'pouvoir', 'attaque'] as const) if (c.vient(q)) { this.attente = { quoi: q, fin: this.t + 0.28 }; break }
    // garder le bouton enfoncé enchaîne les frappes
    if (!this.attente && c.tient('attaque') && (!this.coup || this.coup.t > this.coup.duree * 0.8)) this.attente = { quoi: 'attaque', fin: this.t + 0.1 }
    if (c.vient('viser')) this.verrouiller()
    ORDRE_ARMES.forEach((a, i) => { if (c.vient(`arme${i + 1}` as 'arme1')) this.changer(a) })
    if (c.vient('armeSuivante')) this.changer(ORDRE_ARMES[(ORDRE_ARMES.indexOf(this.type) + 1) % ORDRE_ARMES.length])
    const a = this.attente
    if (!a) return
    if (this.t > a.fin) { this.attente = null; return }
    if (a.quoi === 'esquive' ? this.esquiver() : this.frapper(a.quoi === 'pouvoir')) this.attente = null
  }

  private verrouiller() {
    if (this.verrou !== null) { this.verrou = null; return }
    const v = this.chercherCible()
    if (!v) { this.sons.jouer('refus'); return }
    this.verrou = v.id
    this.sons.jouer('choix')
    this.degainer()
  }

  /** Cible la plus naturelle : devant soi et en vue, sinon la plus proche tout autour. */
  private chercherCible() {
    const p = this.h.joueur.position, oeil = p.y + 1.3
    return this.creatures.viser(p.x, p.z, this.h.lacet, 28, 0.9, oeil) ?? this.creatures.viser(p.x, p.z, this.h.lacet, 12, Math.PI, oeil)
  }

  /** Lance une frappe ; faux si le moment n'est pas venu (la demande reste en attente). */
  private frapper(pouvoir: boolean) {
    if (this.esquive || this.h.glisse() || (this.coup && this.coup.t < this.coup.duree * 0.82)) return false
    const r = this.regle, j = this.h.joueur, p = j.position
    if (pouvoir && this.influx < r.pouvoir.cout) { this.sons.jouer('refus'); this.ui.sansInflux(); return true }
    // au doigt, on ne peut pas viser en frappant : la première frappe verrouille la cible
    if (this.verrou === null && this.h.cmd.source === 'tactile') this.verrou = this.chercherCible()?.id ?? null
    const k = pouvoir || this.t > this.finSuite ? 0 : this.suite % r.frappes.length, f = pouvoir ? r.pouvoir : r.frappes[k]
    this.degainer()
    if (pouvoir) this.influx -= r.pouvoir.cout
    // vers la cible verrouillée, sinon vers ce que l'on regarde, sinon là où l'on marche
    const proche = this.type === 'lame', v = this.cible ?? (proche ? this.creatures.viser(p.x, p.z, this.marche ?? this.h.lacet, f.portee + 2.6, 1.1) : this.dansLeViseur())
    const cap = v ? Math.atan2(v.x - p.x, v.z - p.z) : proche ? this.marche ?? this.h.lacet : this.h.lacet
    const d = v ? Math.hypot(v.x - p.x, v.z - p.z) : 0
    this.coup = { t: 0, duree: f.duree, impact: f.impact, k, pouvoir, porte: false, cap, cible: v?.id ?? null, elan: proche && !pouvoir ? (v ? THREE.MathUtils.clamp(d - f.portee * 0.62, 0, 2.6) : 0.5) : 0 }
    this.suite = k + 1
    this.finSuite = this.t + f.duree + 0.5
    const gestes: Record<TypeArme, [Geste[], Geste]> = { lame: [['lame1', 'lame2', 'lame3'], 'tourbillon'], baton: [['sort'], 'floraison'], arbalete: [['tir'], 'trait'] }
    j.geste(pouvoir ? gestes[this.type][1] : gestes[this.type][0][k], f.duree)
    if (pouvoir) this.sons.jouer('pouvoir')
    else if (proche) this.sons.jouer('coup', { force: k === 2 ? 1 : 0.8, hauteur: k })
    return true
  }
  private marche: number | null = null

  /** Créature sous le viseur, au centre de l'écran. */
  private dansLeViseur(): Visee | null {
    this.rayon.setFromCamera(CENTRE, this.h.camera)
    const { origin: o, direction: d } = this.rayon.ray, v = this.creatures.viser(o.x, o.z, Math.atan2(d.x, d.z), this.regle.projectile!.portee + 6, 0.11, o.y)
    if (!v) return null
    // entre la caméra et le joueur, ou loin au-dessus ou au-dessous du regard : ce n'est pas elle que l'on vise
    const e = this.q.set(v.x, v.y + v.haut * 0.5, v.z).sub(o)
    return e.length() > o.distanceTo(this.h.joueur.position) && e.angleTo(d) < 0.17 ? v : null
  }
  /** Point visé quand aucune créature n'est dans le viseur : le relief, ou le lointain. */
  private pointVise(out: THREE.Vector3) {
    this.rayon.setFromCamera(CENTRE, this.h.camera)
    const { origin: o, direction: d } = this.rayon.ray, t = this.monde!.terrain
    for (let l = 7; l < 60; l += 1.5) { out.copy(o).addScaledVector(d, l); if (out.y < t.hauteur(out.x, out.z)) { out.y += 0.4; return out } }
    return out
  }

  private porter(c: Coup) {
    c.porte = true
    const r = this.regle, p = this.h.joueur.position, f = c.pouvoir ? r.pouvoir : r.frappes[c.k], degats = Math.round(f.degats * puissance(this.niveau) * (0.93 + Math.random() * 0.14))
    const etourdit = c.pouvoir ? r.pouvoir.etourdit : 0.1
    if (r.projectile && f.demiAngle === 0) {
      const v = c.cible === null ? null : this.creatures.suivre(c.cible), depart = this.h.joueur.main ? this.armes.pointe(this.p) : this.p.copy(p).setY(p.y + 1.3), but = v ? this.q.set(v.x, v.y + v.haut * VISEE.haut, v.z) : this.pointVise(this.q)
      const baton = this.type === 'baton'
      this.tirs.tirer(depart, but, { ...r.projectile, portee: f.portee, degats, recul: f.recul, etourdit, perce: c.pouvoir, suit: baton ? 4.2 : 0.9, cible: c.cible, epais: baton ? 0.46 : c.pouvoir ? 0.42 : 0.26 })
      this.tirs.eclair(depart, baton ? 0.75 : c.pouvoir ? 0.8 : 0.5)
      this.sons.jouer(baton ? 'sort' : 'tir')
      if (!baton) this.h.secouer(c.pouvoir ? 0.28 : 0.12)
      return
    }
    const t = this.creatures.frapper({ x: p.x, y: p.y, z: p.z, cap: c.cap, portee: f.portee, demiAngle: f.demiAngle, degats, recul: f.recul, etourdit })
    if (c.pouvoir) {
      // onde visible au sol autour du joueur
      for (let i = 0; i < 3; i++) setTimeout(() => this.h.joueur.poserPas(p.x, p.z, p.y), i * 70)
      this.h.joueur.trainee.eclat(this.p.set(p.x, p.y + 0.5, p.z), 44, f.portee * 0.5)
      this.h.secouer(0.22)
    }
    if (t.length) this.toucher(t, true)
  }

  private toucher(l: Touche[], melee: boolean) {
    for (const t of l) {
      this.ui.degats(t.x, t.y + 0.4, t.z, t.degats, t.mort)
      this.h.joueur.trainee.eclat(this.p.set(t.x, t.y, t.z), 9, 0.35)
      this.vue = { id: t.id, fin: this.t + 3 }
    }
    this.cote('touche', l[0].x, l[0].z, l.some(t => t.mort) ? 1 : 0.8)
    this.range = TENUE
    // l'image se fige un instant : le coup pèse
    if (melee) { this.gel = l.some(t => t.mort) ? 0.085 : 0.05; this.h.secouer(0.12) }
  }

  private esquiver() {
    if (this.esquive || this.t < this.finEsquive + ESQUIVE.pause || this.h.glisse() || !this.h.auSol()) return false
    if (this.influx < ESQUIVE.cout) { this.sons.jouer('refus'); this.ui.sansInflux(); return true }
    this.influx -= ESQUIVE.cout
    const j = this.h.joueur, v = this.cible
    // sans direction, on recule
    const cap = this.marche ?? j.cap + Math.PI, face = v ? Math.atan2(v.x - j.position.x, v.z - j.position.z) : this.marche === null ? j.cap : cap, e = tourner(cap - face)
    this.esquive = { t: 0, x: Math.sin(cap), z: Math.cos(cap) }
    this.coup = null
    this.armes.trainer(false)
    j.cap = face
    j.geste(Math.abs(e) < 0.8 ? 'esquiveAvant' : Math.abs(e) > 2.35 ? 'esquiveArriere' : e > 0 ? 'esquiveGauche' : 'esquiveDroite', ESQUIVE.duree)
    j.trainee.eclat(j.position, 14, 0.5)
    this.sons.jouer('esquive')
    return true
  }

  /* ── coups reçus ── */
  private blesser(degats: number, x: number, z: number, espece: Espece) {
    if (this.chute || this.proie.intouchable) return
    const p = this.h.joueur.position, dx = p.x - x, dz = p.z - z, d = Math.max(0.1, Math.hypot(dx, dz)), part = degats / vieMax(this.niveau)
    this.vie = Math.max(0, this.vie - degats)
    this.depuisCoup = 0
    this.grace = 0.5
    this.ui.blesse(part * 2.5)
    this.h.secouer(0.25 + part)
    this.h.pousser((dx / d) * (6 + part * 30), (dz / d) * (6 + part * 30))
    this.sons.jouer('blesse', { force: 0.7 + part })
    this.degainer()
    // un coup lourd interrompt le geste en cours
    if (part > 0.12 || !this.coup) { this.coup = null; this.armes.trainer(false); this.h.joueur.geste('touche', 0.4) }
    if (this.vie <= 0) this.tomber(espece)
  }

  private tomber(espece: Espece) {
    this.chute = true
    this.coup = this.esquive = null
    this.verrou = null
    this.armes.trainer(false)
    this.h.partie.d.chutes++
    this.h.partie.sauver()
    this.h.joueur.tomber()
    this.sons.jouer('defaite')
    this.creatures.calmer()
    void this.h.reapparaitre(() => {
      this.reposer()
      this.ranger()
      this.chute = false
      this.grace = 2
      this.h.joueur.relever()
      this.sons.jouer('retour')
      this.h.hud.noter(`${espece === 'mirage' ? 'Un' : 'Une'} ${ESPECES[espece].nom.toLowerCase()} a eu raison de vous. Rien n’est perdu.`)
    })
  }

  /* ── déplacement ── */
  /** Consulté par le jeu avant de déplacer le joueur. `dx, dz` : direction voulue dans le monde. */
  mouvement(dx: number, dz: number): Elan {
    const e = this.elan
    e.frein = 1
    e.cap = null
    e.impose = null
    this.marche = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : null
    if (this.chute) { e.frein = 0; return e }
    if (this.esquive) {
      // départ vif, fin amortie : l'intégrale donne exactement la distance voulue
      const s = this.esquive.t / ESQUIVE.duree, v = (ESQUIVE.distance / ESQUIVE.duree) * 1.5 * Math.max(0, 1 - s * s)
      e.impose = { x: this.esquive.x * v, z: this.esquive.z * v }
      e.cap = this.h.joueur.cap
      return e
    }
    const c = this.coup
    if (c) {
      e.cap = c.cap
      e.frein = this.type === 'lame' ? 0.34 : 0.5
      if (c.elan > 0.05 && c.t < c.impact) { const v = (c.elan / c.impact) * 0.95; e.impose = { x: Math.sin(c.cap) * v, z: Math.cos(c.cap) * v } }
    }
    return e
  }
  /** Temps du jeu ralenti pendant l'arrêt sur image. */
  rythme(brut: number) { if (this.gel <= 0) return 1; this.gel -= brut; return 0.06 }

  /* ── à chaque image ── */
  /** `fige` : panneau ouvert ou transition. Rien n'attaque, rien ne bouge : lire ne met jamais en danger. */
  maj(dt: number, fige: boolean) {
    const m = this.monde
    if (!m) return
    const p = this.h.joueur.position
    this.t += dt
    if (!fige && !this.chute) this.vouloir()
    if (this.esquive && (this.esquive.t += dt) >= ESQUIVE.duree) { this.esquive = null; this.finEsquive = this.t }
    const c = this.coup
    if (c) {
      c.t += dt
      if (this.type !== 'arbalete') this.armes.trainer(c.t > c.impact - 0.12 && c.t < c.impact + (c.pouvoir ? 0.3 : 0.12))
      const v = c.cible === null ? null : this.creatures.suivre(c.cible)
      if (v && !c.porte) c.cap = Math.atan2(v.x - p.x, v.z - p.z) // reste tourné vers une cible qui bouge
      if (!c.porte && c.t >= c.impact) this.porter(c)
      if (c.t >= c.duree && this.coup === c) { this.coup = null; this.armes.trainer(false) }
    }
    if (!fige) {
      this.grace = Math.max(0, this.grace - dt)
      this.creatures.maj(dt, this.proie, this.h.camera)
      this.tirs.maj(dt, this.creatures, (x, z) => m.terrain.hauteur(x, z))
      this.depuisCoup += dt
      const calme = this.creatures.danger < 0.05, n = this.niveau
      if (!this.chute && this.depuisCoup > REGEN.repos) this.vie = Math.min(vieMax(n), this.vie + REGEN.vie * (calme ? 2.4 : 1) * dt)
      this.influx = Math.min(influxMax(n), this.influx + (calme ? REGEN.influx : REGEN.influxCombat) * dt)
      if (!calme) this.range = TENUE
      else if (this.arme && this.verrou === null && (this.range -= dt) <= 0) this.ranger()
    } else this.grace = Math.max(this.grace, 0.8)
    // cible morte ou trop loin : on passe à la plus proche, sinon on relâche
    if (this.verrou !== null) {
      const v = this.creatures.suivre(this.verrou)
      if (!v || Math.hypot(v.x - p.x, v.z - p.z) > LACHE) this.verrou = this.creatures.viser(p.x, p.z, this.h.lacet, 14, Math.PI, p.y + 1.3)?.id ?? null
    }
    this.h.joueur.viser(this.epaule && this.type === 'arbalete' && !this.esquive, -this.h.tangage * 0.8)
    this.armes.attacher(this.h.joueur.main) // l'os change avec la silhouette
    this.armes.maj(dt)
    this.afficher(fige || this.chute)
  }
  private afficher(masque: boolean) {
    const v = this.cible ?? (this.vue && this.t < this.vue.fin ? this.creatures.suivre(this.vue.id) : null)
    this.ui.ennemi(masque ? null : v, v ? ESPECES[v.espece].nom : '', this.verrou !== null)
    this.ui.mire(!masque && this.epaule && this.verrou === null, !masque && this.epaule && !!this.dansLeViseur())
    this.ui.armes(this.type, this.influx >= this.regle.pouvoir.cout, this.arme)
  }

  /** Son placé autour du joueur, selon la caméra. */
  private cote(s: 'touche' | 'annonce' | 'mortCreature' | 'nid', x: number, z: number, force = 1) {
    const p = this.h.joueur.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), l = this.h.lacet
    this.sons.jouer(s, { force, cote: d < 0.5 ? 0 : THREE.MathUtils.clamp((-Math.cos(l) * dx + Math.sin(l) * dz) / d, -1, 1) * 0.8, loin: Math.min(1, d / 40) })
  }

  dispose() {
    this.sortir()
    void this.h.joueur.armer(false)
    this.creatures.dispose()
    this.armes.dispose()
    this.tirs.dispose()
  }
}
