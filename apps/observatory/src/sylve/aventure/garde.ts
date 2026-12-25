/* La garde de Higgs : les hérauts postés dans un monde, leur duel et leur chute.
   Chaque attaque est un petit scénario (un générateur) qui rend la main à chaque image : un duel se lit de haut en bas.
   Les trois styles se jouent autrement. Le Bretteur enchaîne et feinte : on le pare. Le Bourreau écrase des zones : on l'esquive et on saute.
   Le Chantre tient à distance et disparaît : on lui renvoie ses orbes. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import type { Allure, Animation, Explorateur } from '../explorateur'
import type { Monde } from '../monde'
import { alterer, consumer, guerir, indemne } from './alterations.ts'
import { Armes } from './armes'
import { NUM_ELEMENT, viseeVide } from './creatures'
import { ID_HERAUT, type Groupe } from './foule.ts'
import { FICHES, nomHeraut } from './herauts.ts'
import { ALLURES, creerCorps, formerEtendard, matEtendard, type AllureHeraut, type UniformesHeraut } from './herauts-corps'
import { BLANC, Menaces, PREVIENT, type Signal } from './menaces'
import { degatsGeneral, FAIBLESSE, GIVRE, HERAUT, HERAUTS, niveauHeraut, PARADE, RUPTURE, vieGeneral, VISEE, type RegleHeraut } from './regles.ts'
import type { Son } from './sons'
import type { Choc, Coup, Element, Poste, Proie, Reaction, Touche, Visee } from './types.ts'

type Script<T = void> = Generator<void, T, number>
type Mode = 'absent' | 'poste' | 'duel' | 'genou' | 'retour' | 'mort'
const tourner = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const alea = (a: number, b: number) => a + Math.random() * (b - a)
const VU = 95, VIF = 70 // distances où un héraut se voit, et où il s'anime
const RENVOI = 3 // un orbe renvoyé frappe bien plus fort que celui qui l'a lancé
const NEUTRE = { arme: null, element: null } as const

/** Un coup annoncé : l'animation, l'instant où il porte, la zone qu'il couvre. */
interface OptionsCoup extends Animation {
  clip: string
  impact: number
  portee: number
  demi: number
  force?: number // multiplie les dégâts du héraut
  parable?: boolean
  avance?: number // mètres parcourus juste avant l'impact
  vise?: number // vitesse à laquelle il suit le joueur avant de se figer
  verrou?: number // temps avant l'impact où sa direction est fixée
  lance?: number // projette le joueur en l'air
  signal?: boolean
}

/** Ce qu'un héraut demande au monde. */
interface Scene { menaces: Menaces; proie: Proie; monde: Monde; niveau: number; son(s: Son, x: number, z: number, force?: number, hauteur?: number): void; secousse(x: number, z: number, f: number): void; rupture(x: number, y: number, z: number): void; parole(nom: string, texte: string): void; defi(g: Garde): void; lache(g: Garde): void; mort(g: Garde): void; brule(g: Garde, degats: number): void }

class Garde {
  readonly regle: RegleHeraut
  readonly allure: AllureHeraut
  readonly corps: Explorateur
  readonly armes: Armes
  readonly etendard: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  mode: Mode = 'absent'
  pret = false // modèles chargés
  vie = 1; vieMax = 1
  rupture = 0; capacite = 1; repit = 0; genou = 0
  acheve = false
  readonly alt = indemne()
  d = 999 // distance au joueur
  private etat: UniformesHeraut
  private habiller: () => Promise<void>
  private charge = false
  private script: Script | null = null
  private phase = 1
  private v = new THREE.Vector3()
  private voulu = { x: 0, z: 0 }
  private vif = 8 // réactivité de la vitesse
  private cap = 0 // direction où il veut regarder
  private tour = 6
  private hy = 0
  private air = 0 // hauteur au-dessus du sol pendant un bond
  private invincible = false
  private enGarde = 0 // le Bretteur pare pendant ce temps
  private coups: number[] = [] // instants des derniers coups reçus
  private t = 0
  private presse = 0 // temps passé avec le joueur contre lui
  private derniere = ''
  private aura = 0
  private signaux: Signal[] = []
  private braise = 0
  private pointe = new THREE.Vector3()

  constructor(readonly poste: Poste, readonly id: number, private s: Scene, u: UniformesMonde) {
    const h = poste.heraut
    this.regle = HERAUTS[h]
    this.allure = ALLURES[h]
    const c = creerCorps(u, h)
    this.corps = c.corps
    this.etat = c.etat
    this.habiller = c.habiller
    this.armes = new Armes(u)
    this.armes.echelle = this.regle.taille * (h === 'bourreau' ? 1.12 : 1.06)
    this.corps.cape.mesh.material.uniforms.uDiss = this.etat.uDiss
    this.etendard = new THREE.Mesh(formerEtendard(), matEtendard(u, h))
    const a = Math.atan2(poste.x, poste.z), ex = poste.x + Math.sin(a) * 3.2 + Math.cos(a) * 2.2, ez = poste.z + Math.cos(a) * 3.2 - Math.sin(a) * 2.2
    this.etendard.position.set(ex, s.monde.terrain.hauteur(ex, ez) - 0.2, ez)
    this.etendard.rotation.y = a + Math.PI
    this.montrer(false)
  }
  get x() { return this.corps.position.x }
  get z() { return this.corps.position.z }
  get y() { return this.hy + this.air }
  get haut() { return 2.05 * this.regle.taille }
  get rayon() { return 0.5 * this.regle.taille }
  get nom() { return nomHeraut(this.poste) }
  get vivant() { return this.mode !== 'absent' && this.mode !== 'mort' }
  /** Peut être touché en ce moment. */
  get vulnerable() { return this.vivant && this.mode !== 'retour' && this.etat.uDiss.value < 0.5 && this.d < VIF }
  get enDuel() { return this.mode === 'duel' || this.mode === 'genou' }
  get objets() { return [this.corps.racine, this.corps.cape.mesh, ...this.armes.objets, this.etendard] }
  private get degats() { return degatsGeneral(this.regle.degats, this.s.niveau) * (this.phase > 1 ? HERAUT.durcit : 1) * (this.poste.ombre?.degats ?? 1) }

  montrer(oui: boolean) { this.corps.racine.visible = this.corps.cape.mesh.visible = oui; for (const o of this.armes.objets) o.visible = oui }

  /** Remet le héraut à son poste, en pleine forme. */
  installer(present: boolean) {
    const n = this.s.niveau
    this.nettoyer()
    this.script = null
    this.mode = present ? 'poste' : 'absent'
    this.phase = 1
    this.vie = this.vieMax = Math.round(vieGeneral(this.regle.vie, n) * (this.poste.ombre?.vie ?? 1))
    this.rupture = this.genou = this.repit = this.air = this.enGarde = this.aura = 0
    this.capacite = this.regle.rupture
    this.acheve = this.invincible = false
    guerir(this.alt)
    for (const k of Object.values(this.etat)) k.value = 0
    this.hy = this.s.monde.terrain.hauteur(this.poste.x, this.poste.z)
    this.cap = Math.atan2(-this.poste.x, -this.poste.z) // tourné vers le grand tronc, d'où l'on vient
    this.v.set(0, 0, 0)
    this.voulu.x = this.voulu.z = 0
    this.corps.teleporter(new THREE.Vector3(this.poste.x, this.hy, this.poste.z), this.cap)
    this.corps.relacher()
    this.etendard.material.uniforms.uVif.value = present ? 1 : 0.12
    if (!present) this.montrer(false)
  }
  private async charger() {
    this.charge = true
    try {
      await Promise.all([this.habiller(), this.armes.charger()])
      this.armes.attacher(this.corps.main)
      this.armes.equiper(this.allure.arme, this.allure.eclat, false)
      this.corps.enGarde = this.poste.heraut === 'chantre' ? 'baton' : this.poste.heraut === 'bretteur' ? 'lame' : null
      this.pret = true
    } catch { this.charge = false } // réseau capricieux : on réessaiera
  }
  /** Coupe ce qu'il faisait : ses signaux s'effacent avec lui. */
  private nettoyer() {
    for (const s of this.signaux) s.lever()
    this.signaux.length = 0
    this.armes.trainer(false)
    this.etat.uChant.value = 0
    this.vif = 8
  }
  private jouer(g: Script) { this.nettoyer(); this.script = g }

  /* ── à chaque image ── */
  maj(dt: number) {
    const s = this.s, p = s.proie
    this.d = Math.hypot(p.x - this.x, p.z - this.z)
    if (!this.charge && this.d < VU + 25 && this.mode !== 'absent') void this.charger()
    const vu = this.pret && this.mode !== 'absent' && this.d < VU
    if (this.corps.racine.visible !== vu) this.montrer(vu)
    if (!vu || this.d > VIF) return
    this.t += dt
    this.etat.uImpact.value = Math.max(0, this.etat.uImpact.value - dt * 5)
    // givré, il ralentit moins qu'une créature ; une brûlure le ronge
    if (this.alt.el && this.vivant) {
      const feu = consumer(this.alt, dt)
      if (feu) this.ronger(feu)
      if (this.alt.el === 'givre') dt *= 0.5 + GIVRE / 2
    }
    this.etat.uEl.value = this.alt.el ? NUM_ELEMENT[this.alt.el] : 0
    this.enGarde = Math.max(0, this.enGarde - dt)
    if (this.repit > 0) this.repit -= dt
    else if (this.rupture > 0 && this.mode === 'duel') this.rupture = Math.max(0, this.rupture - RUPTURE.baisse * dt)

    if (this.mode === 'poste') {
      // il attend ; on le réveille en approchant, ou en le frappant de loin
      this.cap = this.d < HERAUT.vue * 2 ? Math.atan2(p.x - this.x, p.z - this.z) : Math.atan2(-this.poste.x, -this.poste.z)
      this.tour = 2
      if (this.d < HERAUT.vue && !p.intouchable) this.defier()
      if ((this.braise += dt) > 0.22) { this.braise = 0; s.menaces.jaillir(this.x, this.hy + 0.2, this.z, 1, { coul: this.allure.eclat, vitesse: 0.5, monte: 1.1, pesanteur: -0.3, duree: 2.6, taille: 0.07, etendue: 1.4 }) }
    } else if (this.enDuel && Math.hypot(p.x - this.poste.x, p.z - this.poste.z) > (this.poste.ombre ? HERAUT.laisseOmbre : HERAUT.laisse)) this.lacher()
    if (this.script?.next(dt).done) this.script = this.mode === 'duel' ? this.vivre() : null
    this.bouger(dt)
  }
  private bouger(dt: number) {
    const c = this.corps, p = c.position, t = this.s.monde.terrain, k = 1 - Math.exp(-this.vif * dt)
    this.v.x += (this.voulu.x - this.v.x) * k
    this.v.z += (this.voulu.z - this.v.z) * k
    p.x += this.v.x * dt; p.z += this.v.z * dt
    if (this.air <= 0) this.s.monde.contenir(p, this.rayon)
    const h = t.hauteur(p.x, p.z)
    this.hy += (h - this.hy) * (1 - Math.exp(-16 * dt))
    p.y = this.hy + this.air
    const e = tourner(this.cap - c.cap)
    c.cap += borner(e, -this.tour * dt, this.tour * dt)
    const vh = Math.hypot(this.v.x, this.v.z) / this.regle.taille, allure: Allure = this.air > 0.1 ? 'saut' : vh > 4.4 ? 'course' : vh > 0.4 ? 'marche' : 'repos'
    c.maj(dt, allure, this.v, false, (x, z) => t.hauteur(x, z))
    this.armes.attacher(c.main)
    this.armes.maj(dt)
    this.etat.uAura.value += (this.aura - this.etat.uAura.value) * Math.min(1, dt * 9)
    if (this.vivant) this.s.menaces.ombrer(p.x, p.z, 2.4 * this.regle.taille, 1 - this.etat.uDiss.value)
    c.cape.mesh.visible = this.etat.uDiss.value < 0.98
  }

  /* ── le duel commence, se suspend, finit ── */
  defier() {
    if (this.mode !== 'poste' || !this.pret) return
    this.mode = 'duel'
    this.s.defi(this)
    this.jouer(this.entree())
  }
  /** Le joueur s'éloigne trop, ou tombe : le héraut reprend son poste. */
  lacher() {
    if (!this.enDuel) return
    this.mode = 'retour'
    this.s.lache(this)
    this.jouer(this.retour())
  }
  private *retour(): Script {
    this.voulu.x = this.voulu.z = 0
    this.corps.relacher()
    yield* this.fondre(1, 0.5)
    this.installer(true)
    this.etat.uDiss.value = 1
    this.mode = 'retour'
    yield* this.fondre(0, 0.6)
    this.mode = 'poste'
  }
  private *entree(): Script {
    const h = this.poste.heraut, c = this.corps
    this.face(8)
    this.voulu.x = this.voulu.z = 0
    this.aura = 1
    if (h === 'bretteur') c.animer('1H_Melee_Attack_Slice_Diagonal', { duree: 1.1, debut: 0, fin: 0.95, tout: true })
    else if (h === 'bourreau') c.animer('2H_Melee_Attack_Chop', { duree: 1.5, debut: 0.1, pic: 0.45, impact: 0.5, fin: 0.1, tout: true })
    else { c.animer('Spellcast_Raise', { duree: 1.4, tout: true }); this.etat.uChant.value = 1 }
    this.s.menaces.jaillir(this.x, this.hy + 0.6, this.z, 40, { coul: this.allure.eclat, vitesse: 5, monte: 3, duree: 1.2 })
    yield* this.attendre(1.5)
    this.etat.uChant.value = 0
    this.aura = 0
  }

  /* ── briques des scénarios ── */
  private *attendre(s: number, vise = 4): Script { for (let t = 0; t < s;) { this.face(vise); t += yield } }
  /** Se tourne vers le joueur. */
  private face(vise: number) { const p = this.s.proie; this.cap = Math.atan2(p.x - this.x, p.z - this.z); this.tour = vise }
  private avancer(cap: number, v: number) { this.voulu.x = Math.sin(cap) * v; this.voulu.z = Math.cos(cap) * v }
  private *fondre(vers: number, s: number): Script {
    const u = this.etat.uDiss, de = u.value
    this.s.menaces.jaillir(this.x, this.hy + 1.2, this.z, 40, { coul: this.allure.eclat, vitesse: 2.5, monte: 2, duree: 1, etendue: 0.5 })
    for (let t = 0; t < s;) { t += yield; u.value = de + (vers - de) * Math.min(1, t / s) }
    u.value = vers
  }
  private signal(o: Parameters<Menaces['signaler']>[0]) { const s = this.s.menaces.signaler({ coul: this.allure.signal, ...o }); this.signaux.push(s); return s }
  /** Point d'où part un éclat : la pointe de l'arme. */
  private bout = () => this.armes.pointe(this.pointe)

  /** Le joueur est-il dans ce secteur ? Il y répond par une esquive, une parade ou un coup reçu. */
  private porter(portee: number, demi: number, o: { force?: number; parable?: boolean; lance?: number; x?: number; z?: number; cap?: number; haut?: number }): Reaction | null {
    const p = this.s.proie, x = o.x ?? this.x, z = o.z ?? this.z, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz)
    if (d > portee + 0.35 || (d > 0.8 && Math.abs(tourner(Math.atan2(dx, dz) - (o.cap ?? this.corps.cap))) > demi)) return null
    if (p.y - this.s.monde.terrain.hauteur(p.x, p.z) > (o.haut ?? 2.6)) return null // au-dessus du coup
    return this.s.menaces.frapper(p, { degats: Math.round(this.degats * (o.force ?? 1)), x: this.x, z: this.z, de: this.poste.heraut, parable: !!o.parable, lance: o.lance })
  }

  /** Joue un coup annoncé du début à la fin. Rend ce que le joueur en a fait. */
  private *coup(o: OptionsCoup): Script<Reaction | null> {
    const c = this.corps, verrou = o.verrou ?? 0.16, prevenir = Math.max(0.02, o.impact - PREVIENT), elan = Math.min(0.22, o.impact * 0.5), avance = o.avance ?? 0
    c.animer(o.clip, { tout: true, ...o })
    this.voulu.x = this.voulu.z = 0
    this.aura = 0.7
    let t = 0, luit = false, r: Reaction | null = null, s: Signal | null = null
    if (o.signal) s = this.signal({ forme: 'arc', x: this.x, z: this.z, cap: c.cap, portee: o.portee + avance * 0.6, demi: o.demi, duree: o.impact, verrou, coul: o.parable ? BLANC : undefined })
    while (t < o.impact) {
      const avant = t
      t += yield
      if (t < o.impact - verrou) { this.face(o.vise ?? 5); s?.placer(this.x, this.z, c.cap) }
      if (o.parable && !luit && t >= prevenir) { luit = true; this.s.menaces.luire(this.bout, 1.1) }
      if (t > o.impact - elan) { this.vif = 30; this.avancer(c.cap, borner(avance, 0, Math.max(0, this.d - 1.5)) / elan); if (avant <= o.impact - elan) this.s.son('coup', this.x, this.z, 0.8, -2) }
      this.armes.trainer(t > o.impact - 0.14)
    }
    this.vif = 14
    this.voulu.x = this.voulu.z = 0
    r = this.porter(o.portee, o.demi, o)
    if (r === 'pare') this.pare()
    for (; t < o.duree;) { t += yield; if (t > o.impact + 0.12) this.armes.trainer(false) }
    this.armes.trainer(false)
    this.aura = 0
    this.vif = 8
    return r
  }
  /** Le joueur a paré à l'instant juste : la garde du héraut cède un peu. */
  private pare() {
    const b = this.bout()
    this.s.menaces.jaillir(b.x, b.y, b.z, 34, { coul: BLANC, vitesse: 8, duree: 0.5 })
    this.user(PARADE.rupture)
    this.vif = 20
    this.avancer(this.corps.cap + Math.PI, 2.4)
  }
  /** Choc au sol : braises, secousse, dégâts autour d'un point. */
  private fracasser(x: number, z: number, r: number, force: number, lance = 0) {
    const y = this.s.monde.terrain.hauteur(x, z)
    this.s.menaces.jaillir(x, y + 0.3, z, 46, { coul: this.allure.eclat, vitesse: 9, monte: 4, duree: 0.9, taille: 0.13, etendue: r * 0.4 })
    this.s.son('marteau', x, z, 0.9)
    this.s.secousse(x, z, 0.45)
    return this.porter(r, Math.PI, { x, z, force, lance, haut: 1.5 })
  }

  /* ── choix de la prochaine attaque ── */
  private *vivre(): Script {
    while (true) {
      const l = this.repertoire().filter(([n, p]) => p > 0 && n !== this.derniere), total = l.reduce((s, [, p]) => s + p, 0)
      let k = Math.random() * total, choix = l[0]
      for (const a of l) if ((k -= a[1]) <= 0) { choix = a; break }
      this.derniere = choix[0]
      yield* choix[2]()
      yield* this.souffler()
    }
  }
  /** Entre deux attaques : il tourne autour du joueur à sa bonne distance. C'est le moment de frapper. */
  private *souffler(): Script {
    const h = this.poste.heraut, rage = this.phase > 1 ? 0.72 : 1, fin = { bretteur: alea(0.5, 0.95), bourreau: alea(0.75, 1.3), chantre: alea(0.65, 1.1) }[h] * rage, ideal = { bretteur: 3.6, bourreau: 3.8, chantre: 10.5 }[h], sens = Math.random() < 0.5 ? 1 : -1
    for (let t = 0; t < fin;) {
      this.face(6)
      const v = this.regle.vitesse * 0.55, e = borner((this.d - ideal) / 1.5, -1, 1), cap = this.cap
      this.voulu.x = Math.sin(cap) * e * v + Math.cos(cap) * sens * v * 0.6 * (1 - Math.abs(e) * 0.6)
      this.voulu.z = Math.cos(cap) * e * v - Math.sin(cap) * sens * v * 0.6 * (1 - Math.abs(e) * 0.6)
      const dt = yield
      t += dt
      this.presse = this.d < 4 ? this.presse + dt : 0
    }
    this.voulu.x = this.voulu.z = 0
  }
  /** S'approche jusqu'à `d` mètres, en courant s'il le faut. */
  private *approcher(d: number, max = 2.4): Script {
    for (let t = 0; t < max && this.d > d; t += yield) { this.face(8); this.avancer(this.cap, this.regle.vitesse * (this.d > d + 4 ? 1.7 : 1.15)) }
    this.voulu.x = this.voulu.z = 0
  }
  private repertoire(): [string, number, () => Script][] {
    const d = this.d, p2 = this.phase > 1
    switch (this.poste.heraut) {
      case 'bretteur': return [
        ['suite', d < 9 ? 5 : 1, () => this.suite(p2)],
        ['estoc', d > 4.5 ? 5 : 1, () => this.estoc()],
        ['feinte', d < 8 ? 2.5 : 0, () => this.feinte()],
        ['repliques', p2 ? 3.5 : 0, () => this.repliques()],
        ['retrait', d < 3.2 ? 2 : 0, () => this.retrait()],
      ]
      case 'bourreau': return [
        ['fendoir', 4, () => this.fendoir(p2)],
        ['faux', d < 7 ? 4 : 0, () => this.faux(p2)],
        ['toupie', p2 ? 3 : 1.4, () => this.toupie(p2)],
        ['bond', d > 7 ? 7 : 0.8, () => this.bond()],
        ['fissures', p2 ? 3.5 : 0, () => this.fissures()],
      ]
      case 'chantre': return [
        ['litanie', 5, () => this.litanie(p2)],
        ['refrain', d < 14 ? 3.5 : 1, () => this.refrain(p2)],
        ['promesse', 3.5, () => this.promesse(p2)],
        ['demain', d < 5 ? 6 + this.presse * 4 : 0, () => this.demain()],
        ['choeur', p2 ? 4 : 0, () => this.choeur()],
      ]
    }
  }

  /* ── le Bretteur : il veut avoir le dernier mot ── */
  private *suite(p2: boolean): Script {
    yield* this.approcher(4.4)
    const l: OptionsCoup[] = [
      { clip: '1H_Melee_Attack_Slice_Horizontal', duree: 0.66, impact: 0.46, debut: 0.02, pic: 0.27, fin: 0.42, portee: 2.9, demi: 1.15, parable: true, avance: 1.9 },
      { clip: '1H_Melee_Attack_Slice_Diagonal', duree: 0.62, impact: 0.42, debut: 0.16, pic: 0.43, fin: 0.55, portee: 2.9, demi: 1.1, parable: true, avance: 1.5 },
      { clip: '1H_Melee_Attack_Chop', duree: 1.0, impact: 0.56, debut: 0.2, pic: 0.6, fin: 0.95, portee: 3.1, demi: 0.8, parable: true, avance: 1.9, force: 1.25 },
    ]
    // il double un coup au hasard dans la seconde moitié du duel : le rythme ne s'apprend pas tout à fait par cœur
    if (p2) { const k = Math.random() < 0.5 ? 0 : 1; l.splice(k + 1, 0, { ...l[k], duree: l[k].duree + 0.16, impact: l[k].impact + 0.16 }) }
    for (const c of l) { const r = yield* this.coup(c); if (r === 'pare') yield* this.attendre(0.12) }
    if (p2 && Math.random() < 0.6) yield* this.tourbillon()
    yield* this.attendre(0.75, 2) // le bras retombe : c'est à vous
  }
  /** Fin d'enchaînement qui ne se pare pas. */
  private *tourbillon(): Script {
    const s = this.signal({ forme: 'cercle', x: this.x, z: this.z, portee: 3.7, duree: 0.62, verrou: 0.1 })
    this.corps.animer('2H_Melee_Attack_Spinning', { duree: 0.95, impact: 0.62, debut: 0, pic: 0.12, fin: 0.66, tout: true })
    this.aura = 1
    for (let t = 0; t < 0.62;) { t += yield; s.placer(this.x, this.z) }
    this.armes.trainer(true)
    this.s.son('balai', this.x, this.z, 0.7, 2)
    this.porter(3.7, Math.PI, { force: 1.15 })
    yield* this.attendre(0.35, 0)
    this.armes.trainer(false)
    this.aura = 0
  }
  private *estoc(): Script {
    const long = 9.5, t0 = this.phase > 1 ? 0.72 : 0.86
    this.corps.animer('1H_Melee_Attack_Stab', { duree: t0 + 0.75, impact: t0, debut: 0.12, pic: 0.66, fin: 1.3, tout: true })
    this.aura = 1
    const s = this.signal({ forme: 'ligne', x: this.x, z: this.z, cap: this.corps.cap, portee: long, largeur: 1.7, duree: t0, verrou: 0.2, coul: BLANC })
    let luit = false
    for (let t = 0; t < t0;) {
      t += yield
      if (t < t0 - 0.2) { this.face(5); s.placer(this.x, this.z, this.corps.cap) } else this.tour = 0
      if (!luit && t > t0 - PREVIENT * 0.85) { luit = true; this.s.menaces.luire(this.bout, 1.3) }
    }
    // fonce droit : le coup porte en croisant le joueur
    const cap = this.corps.cap
    this.vif = 60
    this.s.son('balai', this.x, this.z, 0.8, 4)
    this.armes.trainer(true)
    let touche: Reaction | null = null
    for (let t = 0; t < 0.26;) {
      this.avancer(cap, long / 0.26)
      t += yield
      if (!touche && this.d < 1.9) { touche = this.porter(2.4, 1.5, { parable: true, force: 1.3, cap }); if (touche === 'pare') { this.pare(); break } }
    }
    this.armes.trainer(false)
    this.vif = 12
    this.voulu.x = this.voulu.z = 0
    this.aura = 0
    yield* this.attendre(touche === 'pare' ? 1.2 : 0.7, 3)
    this.vif = 8
  }
  /** Lève le bras, attend… et frappe quand on ne l'attend plus. */
  private *feinte(): Script {
    yield* this.approcher(4)
    this.corps.animer('1H_Melee_Attack_Chop', { duree: 0.3, debut: 0.1, fin: 0.4, tout: true, tenue: true })
    this.aura = 0.5
    const fin = alea(0.4, 0.95)
    for (let t = 0; t < fin; t += yield) { this.face(6); this.avancer(this.cap + Math.PI / 2, 1.2) }
    this.corps.relacher()
    yield* this.coup({ clip: '1H_Melee_Attack_Chop', duree: 0.95, impact: 0.4, debut: 0.36, pic: 0.6, fin: 0.95, portee: 3.1, demi: 0.85, parable: true, avance: 2.6, force: 1.35 })
    yield* this.attendre(0.5, 2)
  }
  private *retrait(): Script {
    this.reculer(4.6)
    yield* this.attendre(0.42, 10)
    this.voulu.x = this.voulu.z = 0
    yield* this.phase > 1 && Math.random() < 0.5 ? this.repliques() : this.estoc()
  }
  private reculer(m: number) {
    this.corps.animer('Dodge_Backward', { duree: 0.42, tout: true })
    this.vif = 40
    this.avancer(this.corps.cap + Math.PI, m / 0.4)
    this.s.son('esquive', this.x, this.z, 0.8, -2)
  }
  /** Deux ondes tranchantes au ras du sol : elles se sautent. */
  private *repliques(): Script {
    this.vif = 8
    for (const [clip, pic, fin] of [['1H_Melee_Attack_Slice_Horizontal', 0.27, 0.5], ['1H_Melee_Attack_Slice_Diagonal', 0.43, 0.62]] as const) {
      this.corps.animer(clip, { duree: 0.8, impact: 0.5, debut: 0, pic, fin, tout: true })
      this.aura = 1
      for (let t = 0; t < 0.5; t += yield) this.face(6)
      this.armes.trainer(true)
      const cap = this.corps.cap
      this.s.menaces.onduler({ x: this.x, z: this.z, de: 'bretteur', degats: Math.round(this.degats * 0.9), vitesse: 15, depuis: 1.2, portee: 20, coul: this.allure.signal, trou: { cap: cap + Math.PI, demi: Math.PI - 0.55 } })
      this.s.son('contre', this.x, this.z, 0.8, -3)
      yield* this.attendre(0.3, 6)
      this.armes.trainer(false)
    }
    this.aura = 0
    yield* this.attendre(0.6)
  }

  /* ── le Bourreau : il supprime sans sauvegarder ── */
  private *fendoir(p2: boolean): Script {
    yield* this.approcher(5.4)
    const r = 3.2, t0 = p2 ? 0.95 : 1.12, c = this.corps, devant = () => borner(this.d, 1.8, 4.4)
    c.animer('2H_Melee_Attack_Chop', { duree: t0 + 1.0, impact: t0, debut: 0.08, pic: 0.83, fin: 1.25, tout: true })
    this.aura = 1
    this.s.son('grince', this.x, this.z, 0.6)
    let l = devant()
    const s = this.signal({ forme: 'cercle', x: this.x + Math.sin(c.cap) * l, z: this.z + Math.cos(c.cap) * l, portee: r, duree: t0, verrou: 0.3 })
    for (let t = 0; t < t0;) {
      t += yield
      if (t < t0 - 0.3) { this.face(4); l = devant(); s.placer(this.x + Math.sin(c.cap) * l, this.z + Math.cos(c.cap) * l) } else { this.tour = 0; this.armes.trainer(true) }
    }
    this.armes.trainer(false)
    const { x, z } = s.o
    this.fracasser(x, z, r, 1.15)
    this.s.menaces.onduler({ x, z, de: 'bourreau', degats: Math.round(this.degats * 0.55), vitesse: 10.5, depuis: 2, portee: p2 ? 15 : 10, coul: this.allure.signal })
    this.aura = 0
    yield* this.attendre(p2 ? 0.75 : 1.05, 0) // le fer reste planté un instant
  }
  private *faux(p2: boolean): Script {
    yield* this.approcher(4.6)
    yield* this.coup({ clip: '2H_Melee_Attack_Slice', duree: p2 ? 0.95 : 1.35, impact: 0.78, debut: 0.02, pic: 0.38, fin: 0.8, portee: 4.2, demi: 1.5, parable: true, avance: 1.8, signal: true, vise: 4, lance: 4 })
    if (p2) yield* this.coup({ clip: '2H_Melee_Attack_Slice', duree: 1.25, impact: 0.62, debut: 0.04, pic: 0.38, fin: 1.0, portee: 4.2, demi: 1.5, parable: true, avance: 1.8, signal: true, vise: 4, lance: 4 })
    yield* this.attendre(0.6, 2)
  }
  /** Tourne sur lui-même en avançant, puis titube : il faut fuir, puis revenir vite. */
  private *toupie(p2: boolean): Script {
    const total = p2 ? 3.2 : 2.3, c = this.corps
    c.animer('2H_Melee_Attack_Spin', { duree: 0.7, debut: 0, fin: 0.45, tout: true, tenue: true })
    this.aura = 1
    const s = this.signal({ forme: 'cercle', x: this.x, z: this.z, portee: 3.5, duree: 0.7 + total, verrou: 0 })
    for (let t = 0; t < 0.7;) { this.face(4); t += yield; s.placer(this.x, this.z) }
    c.relacher()
    this.armes.trainer(true)
    let t = 0, tours = 0, prochain = 0.1
    this.vif = 3.5
    while (t < total) {
      if (t >= tours * 0.5) { tours++; c.animer('2H_Melee_Attack_Spinning', { duree: 0.58, debut: 0, fin: 0.66, tout: true }); this.s.son('balai', this.x, this.z, 0.6, -2) }
      const p = this.s.proie, cap = Math.atan2(p.x - this.x, p.z - this.z)
      this.avancer(cap, p2 ? 5.2 : 4.4)
      this.tour = 0
      const dt = yield
      t += dt
      s.placer(this.x, this.z)
      if ((prochain -= dt) <= 0) { const r = this.porter(3.4, Math.PI, { force: 0.55 }); prochain = r && r !== 'rien' ? 0.55 : 0.08 }
    }
    this.armes.trainer(false)
    this.voulu.x = this.voulu.z = 0
    this.vif = 8
    this.aura = 0
    // la tête lui tourne
    c.animer('Hit_B', { duree: 1.7, fin: 0.85, tout: true })
    yield* this.attendre(1.7, 0.6)
  }
  private *bond(): Script {
    const c = this.corps, p = this.s.proie, r = 3.5
    c.animer('2H_Melee_Attack_Chop', { duree: 1.75, impact: 1.12, debut: 0.08, pic: 0.83, fin: 1.3, tout: true })
    this.aura = 1
    yield* this.attendre(0.3, 8)
    const x0 = this.x, z0 = this.z
    let x = p.x, z = p.z
    const s = this.signal({ forme: 'cercle', x, z, portee: r, duree: 0.82, verrou: 0.42 })
    this.s.son('balai', this.x, this.z, 0.8, -4)
    for (let t = 0; t < 0.82;) {
      t += yield
      if (t < 0.4) { const d = Math.hypot(p.x - x0, p.z - z0), k = Math.min(1, 15 / Math.max(d, 0.1)); x = x0 + (p.x - x0) * k; z = z0 + (p.z - z0) * k; s.placer(x, z) }
      const k = Math.min(1, t / 0.82), o = this.corps.position
      o.x = x0 + (x - x0) * k; o.z = z0 + (z - z0) * k
      this.air = Math.sin(k * Math.PI) * 4.2
      this.cap = Math.atan2(x - x0, z - z0)
      this.v.set(0, 0, 0)
    }
    this.air = 0
    this.hy = this.s.monde.terrain.hauteur(this.x, this.z)
    this.fracasser(this.x, this.z, r, 1.3, 5)
    this.s.menaces.onduler({ x: this.x, z: this.z, de: 'bourreau', degats: Math.round(this.degats * 0.55), vitesse: 11, depuis: 2.5, portee: 13, coul: this.allure.signal })
    this.aura = 0
    yield* this.attendre(1.0, 0)
  }
  /** Frappe le sol : trois lignes s'ouvrent vers le joueur. */
  private *fissures(): Script {
    const c = this.corps, long = 15
    c.animer('2H_Melee_Attack_Chop', { duree: 1.7, impact: 0.75, debut: 0.15, pic: 0.83, fin: 1.35, tout: true })
    this.aura = 1
    for (let t = 0; t < 0.75; t += yield) this.face(5)
    this.fracasser(this.x + Math.sin(c.cap) * 2.4, this.z + Math.cos(c.cap) * 2.4, 2.4, 1)
    const l = [-0.5, 0, 0.5].map(a => this.signal({ forme: 'ligne', x: this.x, z: this.z, cap: c.cap + a, portee: long, largeur: 2, duree: 0.78, verrou: 0.78 }))
    yield* this.attendre(0.78, 0)
    let touche = false
    for (const s of l) {
      const cap = s.o.cap!, p = this.s.proie, dx = p.x - s.o.x, dz = p.z - s.o.z, u = dx * Math.sin(cap) + dz * Math.cos(cap), w = Math.abs(dx * Math.cos(cap) - dz * Math.sin(cap)), t = this.s.monde.terrain
      for (let i = 1; i < 8; i++) { const q = (i / 8) * long, x = s.o.x + Math.sin(cap) * q, z = s.o.z + Math.cos(cap) * q; this.s.menaces.jaillir(x, t.hauteur(x, z), z, 9, { coul: this.allure.eclat, vitesse: 3, monte: 9, duree: 0.8, taille: 0.15, etendue: 0.5 }) }
      if (!touche && u > 0 && u < long && w < 1.15 && p.y - t.hauteur(p.x, p.z) < 2) { touche = true; this.s.menaces.frapper(p, { degats: Math.round(this.degats * 0.9), x: this.x, z: this.z, de: 'bourreau', parable: false, lance: 8 }) }
    }
    this.s.son('geyser', this.x, this.z, 0.9)
    this.s.secousse(this.x, this.z, 0.35)
    this.aura = 0
    yield* this.attendre(0.8, 1)
  }

  /* ── le Chantre : il promet pour demain ── */
  private orbe(cap: number, v: number, o: { suit?: number; vie?: number; rayon?: number; haut?: number } = {}) {
    const b = this.bout()
    this.s.menaces.lancer({ x: b.x, y: b.y - 0.2, z: b.z, vx: Math.sin(cap) * v, vy: o.haut ?? -0.6, vz: Math.cos(cap) * v, de: 'chantre', degats: Math.round(this.degats), coul: this.allure.eclat, emetteur: () => (this.vulnerable ? { x: this.x, y: this.y + this.haut * 0.55, z: this.z } : null), ...o })
  }
  private *litanie(p2: boolean): Script {
    const n = p2 ? 3 : 2
    for (let k = 0; k < n; k++) {
      this.corps.animer('Spellcast_Shoot', { duree: 0.85, impact: 0.5, debut: 0, pic: 0.3, fin: 0.9, tout: true })
      this.etat.uChant.value = this.aura = 1
      for (let t = 0; t < 0.5; t += yield) this.face(6)
      const m = k % 2 ? 4 : 5
      for (let i = 0; i < m; i++) this.orbe(this.corps.cap + (i - (m - 1) / 2) * 0.24, 11.5)
      this.s.son('sort', this.x, this.z, 0.8, -3 + k)
      this.etat.uChant.value = this.aura = 0
      yield* this.attendre(0.34, 5)
    }
    yield* this.attendre(0.5)
  }
  /** Trois notes tenues : trois anneaux à sauter. */
  private *refrain(p2: boolean): Script {
    this.corps.animer('Spellcast_Raise', { duree: 0.6, debut: 0, fin: 0.6, tout: true, tenue: true })
    this.etat.uChant.value = this.aura = 1
    this.s.son('annonce', this.x, this.z, 1, 3)
    yield* this.attendre(0.75, 4)
    for (let k = 0; k < (p2 ? 4 : 3); k++) {
      this.s.menaces.onduler({ x: this.x, z: this.z, de: 'chantre', degats: Math.round(this.degats * 0.85), vitesse: p2 && k % 2 ? 13 : 10.5, depuis: 0.8, portee: 19, coul: this.allure.signal })
      this.s.menaces.jaillir(this.x, this.hy + 0.4, this.z, 20, { coul: this.allure.eclat, vitesse: 7, monte: 1, duree: 0.6 })
      this.s.son('bronze', this.x, this.z, 1, k)
      yield* this.attendre(p2 ? 0.66 : 0.8, 4)
    }
    this.corps.relacher()
    this.etat.uChant.value = this.aura = 0
    yield* this.attendre(0.9)
  }
  /** « Bientôt » : des cercles s'ouvrent sous les pas du joueur, l'un après l'autre. */
  private *promesse(p2: boolean): Script {
    const n = p2 ? 6 : 4, r = 2.3, p = this.s.proie, l: Signal[] = []
    this.corps.animer('Spellcast_Long', { duree: 0.5 + n * 0.42, debut: 0.1, fin: 1.5, tout: true })
    this.etat.uChant.value = this.aura = 1
    let t = 0, pose = 0, tombes = 0
    while (tombes < n) {
      this.face(4)
      if (pose < n && t >= pose * 0.42) {
        // un peu en avant de la course du joueur : s'arrêter ou changer de cap, pas seulement courir
        const a = alea(0, 6.28), e = pose % 2 ? 1.3 : 0
        l.push(this.signal({ forme: 'cercle', x: p.x + Math.cos(a) * e, z: p.z + Math.sin(a) * e, portee: r, duree: 0.95, verrou: 0.95 }))
        this.s.son('choix', this.x, this.z, 0.6, pose)
        pose++
      }
      t += yield
      for (; tombes < pose && l[tombes].t >= 0.95; tombes++) {
        const { x, z } = l[tombes].o, y = this.s.monde.terrain.hauteur(x, z)
        this.s.menaces.jaillir(x, y + 0.2, z, 34, { coul: this.allure.eclat, vitesse: 3.5, monte: 10, duree: 0.8, taille: 0.13, etendue: 1 })
        this.s.son('geyser', x, z, 0.6, 2)
        this.porter(r, Math.PI, { x, z, lance: 5, haut: 2.2 })
      }
    }
    this.etat.uChant.value = this.aura = 0
    yield* this.attendre(0.8)
  }
  /** Serré de trop près, il disparaît. Ce qu'il laisse derrière lui explose. */
  private *demain(): Script {
    const x = this.x, z = this.z, t = this.s.monde.terrain
    this.signal({ forme: 'cercle', x, z, portee: 3.4, duree: 0.85, verrou: 0.85 })
    this.s.son('retour', x, z, 0.6, -3)
    this.invincible = true
    yield* this.fondre(1, 0.28)
    // réapparaît de l'autre côté, sur un sol dégagé, sans s'éloigner de son poste
    const p = this.s.proie, o = this.corps.position, q = new THREE.Vector3()
    let mieux = { x: this.poste.x, z: this.poste.z, n: 1e9 }
    for (let i = 0; i < 14; i++) {
      const a = alea(0, 6.28), d = alea(9, 12.5)
      q.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d)
      const ax = q.x, az = q.z
      this.s.monde.contenir(q, 0.8)
      const n = Math.hypot(q.x - ax, q.z - az) * 5 + Math.hypot(ax - this.poste.x, az - this.poste.z) * 0.3 + Math.abs(t.hauteur(ax, az) - t.hauteur(p.x, p.z)) * 2
      if (n < mieux.n) mieux = { x: ax, z: az, n }
    }
    this.hy = t.hauteur(mieux.x, mieux.z)
    this.corps.teleporter(o.set(mieux.x, this.hy, mieux.z).clone(), Math.atan2(p.x - mieux.x, p.z - mieux.z))
    this.v.set(0, 0, 0)
    for (let s = 0.28; s < 0.85;) { s += yield; this.etat.uDiss.value = Math.max(0, 1 - (s - 0.28) / 0.4) }
    this.etat.uDiss.value = 0
    this.invincible = false
    this.presse = 0
    this.s.menaces.jaillir(x, t.hauteur(x, z) + 0.3, z, 50, { coul: this.allure.eclat, vitesse: 8, monte: 4, duree: 0.8 })
    this.s.son('geyser', x, z, 0.8)
    this.porter(3.4, Math.PI, { x, z, lance: 5, haut: 2.4 })
    yield* this.litanie(false)
  }
  /** Six notes lentes qui cherchent le joueur. Autant d'occasions de les lui renvoyer. */
  private *choeur(): Script {
    this.corps.animer('Spellcast_Raise', { duree: 0.6, debut: 0, fin: 0.6, tout: true, tenue: true })
    this.etat.uChant.value = this.aura = 1
    yield* this.attendre(0.5)
    for (let i = 0; i < 6; i++) {
      this.orbe(this.corps.cap + (i % 2 ? 1 : -1) * (0.7 + i * 0.22), 7.5, { suit: 1.7, vie: 5.5, rayon: 0.42, haut: 1.4 })
      this.s.son('bronze', this.x, this.z, 0.8, i)
      yield* this.attendre(0.36)
    }
    this.corps.relacher()
    this.etat.uChant.value = this.aura = 0
    yield* this.attendre(1.1)
  }

  /* ── coups reçus ── */
  /** @returns ce qu'il faut afficher, ou null s'il ne sent rien */
  recevoir(c: Choc, ox: number, oz: number, t: Touche): Touche | null {
    if (!this.vulnerable) return null
    if (this.mode === 'poste') this.defier()
    const fort = this.mode === 'genou', faible = !!c.arme && c.arme === this.regle.faible, ecart = Math.abs(tourner(Math.atan2(ox - this.x, oz - this.z) - this.corps.cap))
    let degats = c.degats * (fort ? this.regle.fort : 1) * (faible ? FAIBLESSE.degats : 1), rupture = c.rupture * (faible ? FAIBLESSE.rupture : 1)
    // le Bretteur pare ce qui se répète de face ; un pouvoir, un relais ou un coup de côté passent
    const bloque = !fort && this.enGarde > 0 && ecart < 1.2 && !c.grace && !c.element
    if (this.invincible) degats = rupture = 0
    if (bloque) { degats *= 0.12; rupture *= 0.4 }
    degats = Math.max(this.invincible ? 0 : 1, Math.round(degats))
    this.vie = Math.max(0, this.vie - degats)
    this.etat.uImpact.value = bloque ? 0.3 : 1
    t.id = this.id; t.espece = this.poste.heraut; t.x = this.x; t.y = this.y + this.haut * 0.55; t.z = this.z
    t.degats = degats; t.fort = fort; t.faible = faible && !bloque; t.mort = this.vie <= 0; t.fusion = c.element && !t.mort ? alterer(this.alt, c.element, degats) : null
    if (bloque) {
      const b = this.bout()
      this.s.menaces.jaillir(b.x, b.y, b.z, 14, { coul: BLANC, vitesse: 7, duree: 0.35 })
      this.s.son('garde', this.x, this.z, 0.8, 2)
    } else if (c.recul > 2 && this.mode === 'duel' && !this.aura) { const d = Math.atan2(this.x - ox, this.z - oz); this.v.x += Math.sin(d) * c.recul * 0.7; this.v.z += Math.cos(d) * c.recul * 0.7 }
    if (t.mort) { this.tomber(); return t }
    if (c.grace && fort) { this.acheve = true; this.genou = Math.min(this.genou, 0.75) } else this.user(rupture)
    if (this.phase === 1 && this.vie < this.vieMax * HERAUT.phase && this.mode === 'duel') { this.phase = 2; this.jouer(this.rage()) }
    if (this.poste.heraut === 'bretteur' && this.mode === 'duel' && c.arme) this.surveiller()
    return t
  }
  /** Trois coups semblables coup sur coup : le Bretteur lève sa garde, puis riposte. */
  private surveiller() {
    this.coups = this.coups.filter(x => this.t - x < 1.7)
    this.coups.push(this.t)
    if (this.coups.length < (this.phase > 1 ? 4 : 5) || this.aura > 0 || this.enGarde > 0 || this.invincible) return
    this.coups.length = 0
    this.jouer(this.riposte())
  }
  private *riposte(): Script {
    this.enGarde = 0.75
    this.corps.animer('Blocking', { duree: 0.75, fin: 0.7, tout: true })
    this.voulu.x = this.voulu.z = 0
    yield* this.attendre(0.6, 12)
    this.reculer(2.2)
    yield* this.attendre(0.32, 12)
    yield* this.coup({ clip: '1H_Melee_Attack_Stab', duree: 1.05, impact: 0.44, debut: 0.3, pic: 0.66, fin: 1.2, portee: 3.3, demi: 0.6, parable: true, avance: 3.4, force: 1.3 })
    yield* this.attendre(0.5, 2)
  }
  private ronger(degats: number) {
    this.vie = Math.max(0, this.vie - degats)
    this.s.brule(this, degats)
    if (this.vie <= 0) this.tomber()
  }
  /** Sa garde s'use ; quand elle cède, il tombe à genoux. */
  private user(n: number) {
    if (n <= 0 || this.mode !== 'duel' || this.invincible) return
    this.repit = RUPTURE.repit
    if ((this.rupture += n) < this.capacite) return
    this.rupture = this.capacite
    this.mode = 'genou'
    this.s.rupture(this.x, this.y + this.haut * 0.5, this.z)
    this.jouer(this.ployer())
  }
  private *ployer(): Script {
    this.genou = this.regle.genou
    this.acheve = false
    this.air = this.aura = this.enGarde = 0
    this.voulu.x = this.voulu.z = 0
    this.tour = 0
    this.etat.uDiss.value = 0
    this.corps.relacher()
    this.corps.animer('Lie_StandUp', { duree: 0.35, debut: 1.32, fin: 1.22, tout: true, tenue: true })
    this.s.son('genou', this.x, this.z, 0.8)
    while (this.genou > 0) this.genou -= yield
    // se relève d'un bloc et repousse ce qui est contre lui
    this.corps.relacher()
    this.corps.animer('Lie_StandUp', { duree: 0.7, debut: 1.3, fin: 2.3, tout: true })
    this.rupture = 0
    this.capacite *= HERAUT.durcit
    this.mode = 'duel'
    yield* this.attendre(0.7, 6)
    if (this.phase === 1 && this.vie < this.vieMax * HERAUT.phase) { this.phase = 2; yield* this.rage() }
  }
  /** La moitié de sa vie est passée : le masque se fend, et il ne retient plus ses coups. */
  private *rage(): Script {
    this.invincible = true
    this.voulu.x = this.voulu.z = this.enGarde = 0
    this.aura = 1
    this.corps.relacher()
    this.corps.animer(this.poste.heraut === 'bourreau' ? '2H_Melee_Attack_Spin' : 'Spellcast_Raise', { duree: 1.25, fin: this.poste.heraut === 'bourreau' ? 0.55 : 1.2, tout: true })
    this.s.son('rale', this.x, this.z, 0.8, 3)
    this.s.menaces.jaillir(this.x, this.y + this.haut * 0.8, this.z, 60, { coul: BLANC, vitesse: 5, monte: 2, duree: 1 })
    for (let t = 0; t < 0.8;) { t += yield; this.face(5); this.etat.uFele.value = Math.min(1, t / 0.5); this.etat.uRage.value = Math.min(1, t / 0.8) }
    this.s.menaces.onduler({ x: this.x, z: this.z, de: this.poste.heraut, degats: Math.round(this.degats * 0.5), vitesse: 13, depuis: 1, portee: 14, coul: this.allure.signal })
    this.s.menaces.jaillir(this.x, this.hy + 0.6, this.z, 90, { coul: this.allure.eclat, vitesse: 10, monte: 3, duree: 1.1, taille: 0.14 })
    this.s.secousse(this.x, this.z, 0.5)
    this.s.son('rupture', this.x, this.z, 0.7)
    yield* this.attendre(0.45)
    this.invincible = false
    this.aura = 0
  }
  private tomber() {
    if (this.mode === 'mort') return
    this.mode = 'mort'
    guerir(this.alt)
    this.s.mort(this)
    this.jouer(this.finir())
  }
  private *finir(): Script {
    this.air = this.aura = 0
    this.voulu.x = this.voulu.z = 0
    this.tour = 0
    this.corps.tomber()
    this.s.menaces.jaillir(this.x, this.y + this.haut * 0.85, this.z, 70, { coul: BLANC, vitesse: 6, monte: 3, duree: 1.4, taille: 0.11 }) // le masque éclate
    this.s.son('brise', this.x, this.z, 0.8)
    this.s.parole(this.nom, this.poste.ombre?.chute ?? FICHES[this.poste.heraut].chute)
    for (let t = 0; t < 0.9; t += yield);
    for (let t = 0, b = 0; t < 1.8;) {
      const dt = yield
      t += dt
      this.etat.uDiss.value = t / 1.8
      if ((b += dt) > 0.03) { b = 0; this.s.menaces.jaillir(this.x, this.hy + 0.3, this.z, 3, { coul: this.allure.eclat, vitesse: 0.8, monte: 1.8, pesanteur: -0.6, duree: 1.8, taille: 0.09, etendue: 0.9 }) }
    }
    this.installer(false)
  }

  visee(v: Visee) {
    v.id = this.id; v.espece = this.poste.heraut; v.x = this.x; v.y = this.y; v.z = this.z; v.haut = this.haut; v.rayon = this.rayon; v.vie = this.vie; v.vieMax = this.vieMax
    v.rupture = this.mode === 'genou' ? 1 : this.rupture / this.capacite; v.achevable = this.mode === 'genou' && !this.acheve && this.genou > 0.1; v.element = this.alt.el as Element | null; v.faible = this.regle.faible
    return v
  }
  dispose() {
    this.nettoyer()
    for (const o of this.objets) o.removeFromParent()
    this.corps.dispose()
    this.armes.dispose()
    this.etendard.geometry.dispose()
    this.etendard.material.dispose()
  }
}

/** Les hérauts d'un monde, vus par les armes du joueur comme un groupe d'ennemis. */
export class Herauts implements Groupe {
  readonly depuis = ID_HERAUT
  readonly groupe = new THREE.Group()
  readonly menaces: Menaces
  niveau = 1
  postes: Poste[] = []
  onSon: (s: Son, x: number, z: number, force?: number, hauteur?: number) => void = () => {}
  onSecousse: (x: number, z: number, f: number) => void = () => {}
  onRupture: (x: number, y: number, z: number) => void = () => {}
  onBrulure: (t: Touche) => void = () => {}
  onRenvoi: (x: number, y: number, z: number, rayon: number, c: Choc, vus?: Set<number>) => boolean = () => false
  onDefi: (id: number, nom: string, parole: string) => void = () => {}
  onParole: (nom: string, texte: string) => void = () => {}
  onLache: () => void = () => {}
  onMort: (p: Poste, x: number, y: number, z: number) => void = () => {}
  private l: Garde[] = []
  private vaincus: Record<string, number> = {}
  private monde: Monde | null = null
  private proie: Proie | null = null
  private verif = 0
  private vis1 = viseeVide()
  private vis2 = viseeVide()
  private touche: Touche = { id: 0, espece: 'bretteur', x: 0, y: 0, z: 0, degats: 0, mort: false, fort: false, faible: false, fusion: null }

  constructor(private u: UniformesMonde) {
    this.menaces = new Menaces(u)
    this.groupe.add(this.menaces.groupe)
    this.menaces.onSon = (s, x, z, f, h) => this.onSon(s, x, z, f, h)
    this.menaces.onRenvoi = (x, y, z, degats) => this.onRenvoi(x, y, z, 0.55, { degats: degats * RENVOI, recul: 2, etourdit: 0.8, rupture: PARADE.rupture, ...NEUTRE })
  }
  get actif() { return this.l.some(g => g.vulnerable) }
  get enDuel() { return this.l.some(g => g.enDuel) }
  private get duelliste() { return this.l.find(g => g.enDuel) ?? null }
  /** Le héraut qui se bat en ce moment. */
  get adversaire() { const g = this.duelliste; return g ? g.visee(this.vis2) : null }
  nomDe(id: number) { return this.l.find(g => g.id === id)?.nom ?? 'Un héraut de Higgs' }
  /** Hérauts debout : les quêtes ne visent que ceux-là. */
  get debout() { return this.l.filter(g => g.vivant && !g.poste.ombre).map(g => g.poste) }
  titreDe(id: number) { const p = this.l.find(g => g.id === id)?.poste; return p ? p.ombre?.titre ?? FICHES[p.heraut].titre : '' }
  ou(id: string) { const g = this.l.find(g => g.poste.id === id); return g ? { x: g.vivant ? g.x : g.poste.x, y: g.etendard.position.y, z: g.vivant ? g.z : g.poste.z, haut: g.haut } : null }

  /** @param vaincus instant de la défaite de chaque héraut, gardé dans la sauvegarde */
  peupler(m: Monde, postes: Poste[], niveau: number, vaincus: Record<string, number>) {
    this.vider()
    this.monde = m
    this.niveau = niveau
    this.postes = postes
    this.vaincus = vaincus
    this.menaces.sol = (x, z) => m.terrain.hauteur(x, z)
    const moi = this
    const scene = {
      menaces: this.menaces, monde: m,
      get proie() { return moi.proie! },
      get niveau() { return niveauHeraut(moi.niveau) },
      son: (s: Son, x: number, z: number, f?: number, h?: number) => this.onSon(s, x, z, f, h),
      secousse: (x: number, z: number, f: number) => this.onSecousse(x, z, f),
      rupture: (x: number, y: number, z: number) => this.onRupture(x, y, z),
      parole: (n: string, t: string) => this.onParole(n, t),
      defi: (g: Garde) => this.onDefi(g.id, g.nom, g.poste.ombre?.defi ?? FICHES[g.poste.heraut].defi),
      lache: () => { this.menaces.vider(); this.onLache() },
      mort: (g: Garde) => { this.menaces.vider(); if (!g.poste.ombre) this.vaincus[g.poste.id] = Date.now(); this.onMort(g.poste, g.x, g.y, g.z) },
      brule: (g: Garde, n: number) => this.onBrulure(Object.assign(this.touche, { id: g.id, espece: g.poste.heraut, x: g.x, y: g.y + g.haut * 0.6, z: g.z, degats: n, mort: g.vie <= 0, fort: false, faible: false, fusion: null })),
    }
    this.poster = p => {
      const g = new Garde(p, ID_HERAUT + this.serie++, scene, this.u)
      g.installer(!this.parti(p.id))
      this.groupe.add(...g.objets)
      this.l.push(g)
      return g
    }
    this.serie = 0
    postes.forEach(p => {
      const g = this.poster!(p)
      m.obstacle(g.etendard.position.x, g.etendard.position.z, 0.25)
    })
  }
  private poster: ((p: Poste) => Garde) | null = null
  private serie = 0
  /** Les ombres des chroniques en cours : celles qui manquent apparaissent, les autres s'effacent. Une ombre qui tombe finit sa chute. */
  ombres(l: readonly Poste[]) {
    if (!this.monde) return
    for (const g of this.l.filter(g => g.poste.ombre && g.mode !== 'mort' && !l.some(p => p.id === g.poste.id))) this.effacer(g)
    for (const p of l) if (!this.l.some(g => g.poste.id === p.id)) this.poster!(p)
  }
  aOmbre(id: string) { return this.l.some(g => g.poste.id === id) }
  private effacer(g: Garde) {
    if (g.enDuel) { this.menaces.vider(); this.onLache() }
    g.dispose()
    this.l = this.l.filter(x => x !== g)
  }
  private parti(id: string) { return Date.now() - (this.vaincus[id] ?? -Infinity) < HERAUT.revient }
  vider() {
    this.menaces.vider()
    for (const g of this.l) g.dispose()
    this.l = []
    this.monde = null
  }
  calmer() { for (const g of this.l) g.lacher() }

  maj(dt: number, proie: Proie, _cam: THREE.Camera) {
    if (!this.monde) return
    dt = Math.min(dt, 0.05)
    this.proie = proie
    for (const g of this.l) g.maj(dt)
    this.menaces.maj(dt, proie)
    // un héraut revient à son poste quand le délai est passé et que personne ne regarde
    if ((this.verif -= dt) > 0) return
    this.verif = 5
    for (const g of this.l.filter(g => g.poste.ombre && g.mode === 'absent')) this.effacer(g) // une ombre vaincue ne revient pas
    for (const g of this.l) if (g.mode === 'absent' && g.d > VIF && !this.parti(g.poste.id)) g.installer(true)
  }
  /** Deux corps ne se traversent pas. */
  ecarter(p: THREE.Vector3) {
    for (const g of this.l) {
      if (!g.vulnerable || p.y - g.y > g.haut) continue
      const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz), r = g.rayon + 0.38
      if (d < r && d > 1e-4) { p.x = g.x + (dx / d) * r; p.z = g.z + (dz / d) * r }
    }
  }

  /* ── ce que voient les armes du joueur ── */
  viser(x: number, z: number, cap: number, portee: number, angle: number, oeil: number | null = null) {
    let mieux: Garde | null = null, note = 1e9
    for (const g of this.l) {
      if (!g.vulnerable) continue
      const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz), e = Math.abs(tourner(Math.atan2(dx, dz) - cap))
      if (d > portee + g.rayon || e > angle + Math.atan2(g.rayon, Math.max(d, 0.1)) * 0.6) continue
      const n = e * 12 + d * 0.5
      if (n < note && (oeil === null || this.enVue(x, oeil, z, g))) { note = n; mieux = g }
    }
    return mieux ? mieux.visee(this.vis1) : null
  }
  private enVue(x: number, y: number, z: number, g: Garde) {
    const t = this.monde!.terrain, hy = g.y + g.haut * VISEE.haut, n = Math.min(24, Math.ceil(Math.hypot(g.x - x, g.z - z) / 1.4))
    for (let i = 1; i < n; i++) { const u = i / n; if (t.hauteur(x + (g.x - x) * u, z + (g.z - z) * u) > y + (hy - y) * u + VISEE.rase) return false }
    return true
  }
  suivre(id: number) { const g = this.l.find(g => g.id === id); return g?.vulnerable ? g.visee(this.vis2) : null }
  frapper(c: Coup): Touche[] {
    const l: Touche[] = []
    for (const g of this.l) {
      if (!g.vulnerable) continue
      const dx = g.x - c.x, dz = g.z - c.z, d = Math.hypot(dx, dz)
      if (d > c.portee + g.rayon || c.y > g.y + g.haut + 0.6 || c.y < g.y - 2.4) continue
      if (d > g.rayon + 0.4 && Math.abs(tourner(Math.atan2(dx, dz) - c.cap)) > c.demiAngle + 0.25) continue
      const t = g.recevoir(c, c.x, c.z, { ...this.touche })
      if (t) l.push(t)
    }
    return l
  }
  percuter(x: number, y: number, z: number, rayon: number, c: Choc, vus?: Set<number>): Touche[] {
    const l: Touche[] = []
    for (const g of this.l) {
      if (!g.vulnerable || vus?.has(g.id)) continue
      const d = Math.hypot(x - g.x, z - g.z)
      if (d > g.rayon + rayon || y < g.y - rayon || y > g.y + g.haut + rayon) continue
      vus?.add(g.id)
      const p = this.proie, t = g.recevoir(c, p?.x ?? x, p?.z ?? z, { ...this.touche })
      if (t) l.push(t)
    }
    return l
  }
  achever(x: number, z: number, portee: number) {
    for (const g of this.l) if (g.vulnerable && g.visee(this.vis1).achevable && Math.hypot(g.x - x, g.z - z) < portee + g.rayon) return this.vis1
    return null
  }
  autour(x: number, z: number, portee: number) { return this.l.filter(g => g.vulnerable && Math.hypot(g.x - x, g.z - z) < portee).map(g => g.visee(viseeVide())) }

  dispose() { this.vider(); this.menaces.dispose(); this.groupe.removeFromParent() }
}
