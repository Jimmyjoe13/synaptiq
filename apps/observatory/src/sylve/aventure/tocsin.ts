/* Le Tocsin : premier général de Higgs, la vigilance de Mike devenue panique.
   Un géant d'armure enfoncé dans le lac de lave des Alertes, refermé sur une cloche de bronze.
   Chaque attaque est un générateur (Script) qui rend la main à chaque image ; les chiffres viennent de regles.ts.
   Trois phases : la lave monte et mange la terrasse, le rythme accélère, la cloche finit par se fêler. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { alterer, consumer, guerir, indemne } from './alterations.ts'
import { DecorArene } from './arene'
import type { Ennemi } from './combat'
import { NUM_ELEMENT, viseeVide } from './creatures'
import { ID_GENERAL } from './foule.ts'
import { GENERAUX, multZoneTocsin, phaseTocsin } from './generaux.ts'
import type { EtatDuel } from './interface'
import { BLANC, Menaces, PREVIENT, ROUGE, type Signal } from './menaces'
import { degatsGeneral, GIVRE, niveauGeneral, PARADE, RUPTURE, TOCSIN, vieGeneral } from './regles.ts'
import type { Son } from './sons'
import { CorpsTocsin, TAILLE, Z } from './tocsin-corps'
import type { Choc, Coup, Element, Proie, Reaction, Touche, Visee } from './types.ts'

type Script<T = void> = Generator<void, T, number>
export type ModeTocsin = 'dort' | 'reveil' | 'duel' | 'genou' | 'mort' | 'apaise'

const tourner = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const OR_BRAISE = new THREE.Color(1.0, 0.56, 0.16)
const OR_PAIX = new THREE.Color(1.0, 0.84, 0.45)

export class Tocsin implements Ennemi {
  readonly general = 'tocsin' as const
  readonly depuis = ID_GENERAL
  readonly groupe = new THREE.Group()
  readonly corps: CorpsTocsin
  readonly decor: DecorArene
  readonly menaces: Menaces

  mode: ModeTocsin = 'dort'
  phase: 1 | 2 | 3 = 1
  vie = 1
  vieMax = 1
  rupture = 0
  capacite = TOCSIN.rupture
  niveau = TOCSIN.niveauMin

  onSon: (s: Son, x: number, z: number, force?: number, hauteur?: number) => void = () => {}
  onSecousse: (f: number) => void = () => {}
  onRupture: (x: number, y: number, z: number) => void = () => {}
  onBrulure: (t: Touche) => void = () => {}
  onParole: (nom: string, texte: string) => void = () => {}
  onPhase: (phase: 1 | 2 | 3) => void = () => {}
  onPret: () => void = () => {}
  onVictoire: () => void = () => {}

  readonly alt = indemne()
  private monde: Monde
  private proie: Proie | null = null
  private script: Script | null = null
  private signaux: Signal[] = []
  private plantee: [boolean, boolean] = [false, false]
  private repit = 0
  private genou = 0
  private acheve = false
  private invincible = false
  private laveCible = TOCSIN.lave[0]
  private lave = TOCSIN.lave[0]
  private brulureLave = 0
  private derniere = ''
  private t = 0
  private capVoulu = 0
  private tour = 2.4
  private posVoulue = new THREE.Vector2()
  private pTmp = new THREE.Vector3()
  private qTmp = new THREE.Vector3()
  private vis1 = viseeVide()
  private vis2 = viseeVide()
  private toucheTmp: Touche = { id: ID_GENERAL, espece: 'tocsin', x: 0, y: 0, z: 0, degats: 0, mort: false, fort: false, faible: false, fusion: null }

  constructor(u: UniformesMonde, monde: Monde, dejaRepris: boolean) {
    this.monde = monde
    this.corps = new CorpsTocsin(u)
    this.decor = new DecorArene(u, monde)
    this.menaces = new Menaces(u)
    this.menaces.sol = (x, z) => this.sol(x, z)
    this.menaces.onSon = (s, x, z, f, h) => this.onSon(s, x, z, f, h)
    this.groupe.add(this.decor.groupe, this.corps.maille, this.menaces.groupe)
    this.installer(dejaRepris)
  }

  private get L() { return this.monde.terrain.lave }
  private get A() { return this.monde.terrain.arene ?? TOCSIN.arene }
  private sol(x: number, z: number) { return this.monde.terrain.hauteur(x, z) }
  private deg(k: keyof typeof TOCSIN.degats) { return degatsGeneral(TOCSIN.degats[k], this.niveau) }

  /** Actif pour les armes du joueur pendant le duel ou à genoux. */
  get actif() { return this.mode === 'duel' || this.mode === 'genou' }
  /** Rayon du cercle de flammes pendant le combat, 0 sinon. */
  get enclos() { return this.mode === 'reveil' || this.mode === 'duel' || this.mode === 'genou' || this.mode === 'mort' ? this.A.rayon - 0.5 : 0 }
  /** Position de la cloche de défi (pour les repères et l'interaction). */
  get clocheDefi() { return this.decor.cloche }
  /** Peut-on sonner la cloche pour lancer (ou rejouer) le duel ? */
  get appelable() { return this.mode === 'dort' || this.mode === 'apaise' }

  /** Place le Tocsin au repos (enfoui avant sa chute, ou cloche apaisée au milieu du lac après victoire). */
  installer(apaise: boolean) {
    this.nettoyer()
    this.menaces.vider()
    this.script = null
    this.phase = 1
    this.rupture = this.genou = this.repit = 0
    this.capacite = TOCSIN.rupture
    this.acheve = this.invincible = false
    this.plantee[0] = this.plantee[1] = false
    guerir(this.alt)
    this.lave = this.laveCible = TOCSIN.lave[0]
    this.monde.terrain.monterLave(this.lave)
    this.monde.terrain.pouls.value = 0
    this.decor.feu = 0
    this.decor.appel = 1
    const c = this.corps
    c.pos.set(this.L.x, this.lave, this.L.z)
    this.posVoulue.set(this.L.x, this.L.z)
    c.cap = this.capVoulu = Math.PI / 2 - this.monde.terrain.entree
    c.penche = c.roule = c.epaules = 0
    c.regard.lacet = c.regard.tangage = 0
    c.halo = 0.2
    c.etat.uEl.value = c.etat.uFele.value = c.etat.uPouls.value = 0
    for (const m of c.mains) m.libre = true
    if (apaise) {
      this.mode = 'apaise'
      c.defaire(0)
      c.leve = -0.35
      c.ouvert = 1
      c.braise = 0.2
      c.etat.uPaix.value = 1
      c.etat.uYeux.value = 0
      c.maille.visible = true
    } else {
      this.mode = 'dort'
      c.recomposer()
      c.leve = -8.5
      c.ouvert = 0
      c.braise = 0.1
      c.etat.uPaix.value = 0
      c.etat.uYeux.value = 1
      c.maille.visible = false
    }
    for (const i of [0, 1]) { c.repos(i, c.mains[i].but); c.mains[i].poser() }
    c.maj(0.016)
  }

  /** Déclenche le combat (quand le joueur sonne la cloche de défi). */
  lancer(niveauJoueur: number, sansIntro = false) {
    if (!this.appelable) return false
    this.niveau = niveauGeneral(niveauJoueur)
    this.vie = this.vieMax = vieGeneral(TOCSIN.vie, this.niveau)
    this.phase = 1
    this.rupture = this.genou = this.repit = 0
    this.capacite = TOCSIN.rupture
    this.acheve = this.invincible = false
    this.plantee[0] = this.plantee[1] = false
    this.derniere = ''
    guerir(this.alt)
    this.menaces.vider()
    this.lave = this.laveCible = TOCSIN.lave[0]
    this.monde.terrain.monterLave(this.lave)
    this.decor.appel = 0
    this.decor.feu = 1
    this.decor.sonner(1.4)
    const c = this.corps
    c.recomposer()
    c.etat.uPaix.value = 0
    c.etat.uYeux.value = 1
    c.etat.uFele.value = 0
    c.etat.uEl.value = 0
    c.pos.set(this.L.x, this.lave, this.L.z)
    this.posVoulue.set(this.L.x, this.L.z)
    c.cap = this.capVoulu = this.proie ? Math.atan2(this.proie.x - this.L.x, this.proie.z - this.L.z) : Math.PI / 2 - this.monde.terrain.entree
    c.maille.visible = true
    if (sansIntro) {
      c.leve = 0
      c.ouvert = 0
      c.braise = 0.25
      for (const i of [0, 1]) { c.mains[i].libre = true; c.repos(i, c.mains[i].but); c.mains[i].poser() }
      this.mode = 'duel'
      this.onPhase(1)
      this.onPret()
      this.jouer(this.vivre())
    } else {
      c.leve = -6.8
      c.ouvert = 0
      c.braise = 0.35
      for (const i of [0, 1]) { c.mains[i].libre = true; c.repos(i, c.mains[i].but); c.mains[i].poser() }
      this.mode = 'reveil'
      this.onPhase(1)
      this.jouer(this.reveiller())
    }
    return true
  }

  /** Fin forcée (défaite du joueur ou sortie du monde). */
  abandonner(dejaRepris: boolean) {
    if (this.mode === 'dort' || this.mode === 'apaise') return
    this.installer(dejaRepris)
  }

  /** État pour la grande barre en haut de l'écran, ou null hors duel. */
  etatBarre(): EtatDuel | null {
    if (this.mode !== 'duel' && this.mode !== 'genou') return null
    return {
      nom: GENERAUX.tocsin.nom,
      titre: GENERAUX.tocsin.titre,
      vie: this.vie / this.vieMax,
      seuils: TOCSIN.seuils,
      rupture: this.mode === 'genou' ? 1 : this.rupture / this.capacite,
      genou: this.mode === 'genou',
      element: this.alt.el as Element | null,
    }
  }

  private nettoyer() {
    for (const s of this.signaux) s.lever()
    this.signaux.length = 0
    this.plantee[0] = this.plantee[1] = false
  }
  private jouer(g: Script) { this.nettoyer(); this.script = g }
  private signal(o: Parameters<Menaces['signaler']>[0]) { const s = this.menaces.signaler(o); this.signaux.push(s); return s }

  /* ── boucle par image ── */
  maj(dt: number, proie: Proie) {
    dt = Math.min(dt, 0.05)
    this.proie = proie
    this.t += dt
    this.decor.maj(dt)
    this.monde.terrain.pouls.value *= Math.exp(-2.4 * dt)

    // montée / descente fluide de la lave entre les phases
    if (Math.abs(this.laveCible - this.lave) > 1e-4) {
      this.lave += (this.laveCible - this.lave) * (1 - Math.exp(-1.5 * dt))
      this.monde.terrain.monterLave(this.lave)
    }

    if (this.mode === 'dort') return

    // brûlure si le joueur met le pied dans le magma pendant le combat
    if (this.brulureLave > 0) this.brulureLave -= dt
    if (this.enclos > 0 && this.brulureLave <= 0 && !proie.intouchable) {
      const dl = Math.hypot(proie.x - this.L.x, proie.z - this.L.z)
      if (dl < this.monde.terrain.rive && proie.y < this.lave + 0.35) {
        this.brulureLave = 0.85
        this.menaces.frapper(proie, { degats: this.deg('lave'), x: this.L.x, z: this.L.z, de: 'tocsin', parable: false })
        this.onSon('lave', proie.x, proie.z, 0.9)
      }
    }

    // altérations (givre ralentit moins un géant)
    let dtBoss = dt
    if (this.alt.el && this.actif) {
      const feu = consumer(this.alt, dt)
      if (feu) this.ronger(feu)
      if (this.alt.el === 'givre') dtBoss *= 0.65 + GIVRE * 0.35
    }
    this.corps.etat.uEl.value = this.alt.el ? NUM_ELEMENT[this.alt.el] : 0

    if (this.repit > 0) this.repit -= dtBoss
    else if (this.rupture > 0 && this.mode === 'duel') this.rupture = Math.max(0, this.rupture - RUPTURE.baisse * dtBoss)

    if (this.script?.next(dtBoss).done) this.script = this.mode === 'duel' ? this.vivre() : null

    // déplacement doux dans le lac et rotation vers le joueur
    const c = this.corps, kPos = 1 - Math.exp(-2.6 * dtBoss)
    c.pos.x += (this.posVoulue.x - c.pos.x) * kPos
    c.pos.z += (this.posVoulue.y - c.pos.z) * kPos
    c.pos.y = this.lave
    const e = tourner(this.capVoulu - c.cap)
    c.cap += borner(e, -this.tour * dtBoss, this.tour * dtBoss)

    c.maj(dtBoss)
    this.menaces.maj(dt, proie)
  }

  /* ── aides d'orientation et de placement ── */
  private face(vitesse = 2.6) {
    const p = this.proie
    if (!p) return
    this.capVoulu = Math.atan2(p.x - this.corps.pos.x, p.z - this.corps.pos.z)
    this.tour = vitesse
  }
  /** Glisse vers le bord du lac face au joueur, sans jamais sortir du magma. */
  private approcherRive(part = 0.62) {
    const p = this.proie
    if (!p) return
    const a = Math.atan2(p.z - this.L.z, p.x - this.L.x), rMax = Math.max(0.5, this.A.lac - 2.9) * part
    this.posVoulue.set(this.L.x + Math.cos(a) * rMax, this.L.z + Math.sin(a) * rMax)
  }
  /** Place un point sûr sur la terrasse (entre la rive et le mur de flammes). */
  private surTerrasse(x: number, z: number, margeRive = 2.2, margeBord = 2.4) {
    const dx = x - this.L.x, dz = z - this.L.z, d = Math.hypot(dx, dz) || 1
    const rMin = this.monde.terrain.rive + margeRive, rMax = this.A.rayon - margeBord
    const r = borner(d, Math.min(rMin, rMax), rMax)
    return { x: this.L.x + (dx / d) * r, z: this.L.z + (dz / d) * r }
  }
  private *attendre(s: number, vise = 2.4, approche = false): Script {
    for (let t = 0; t < s;) {
      if (vise > 0) this.face(vise)
      if (approche) this.approcherRive(0.58)
      t += yield
    }
  }
  private glasVisuel(force = 1.3) {
    const c = this.corps
    c.balancer(2.4 * force)
    c.etat.uPouls.value = Math.max(c.etat.uPouls.value, force)
    this.monde.terrain.pouls.value = Math.max(this.monde.terrain.pouls.value, force)
    this.decor.sonner(force * 0.8)
    this.onSecousse(0.28 * force)
    this.onSon(this.phase === 3 ? 'glasFele' : 'glas', c.pos.x, c.pos.z, Math.min(1, 0.75 * force))
  }

  /* ── scénarios de combat ── */
  private *reveiller(): Script {
    const c = this.corps
    this.invincible = true
    this.onSon('lave', this.L.x, this.L.z, 1)
    this.onSon('grince', this.L.x, this.L.z, 0.9)
    this.onSecousse(0.45)
    c.leve = 0
    c.vif = 1.9
    for (let t = 0, b = 0; t < 1.9;) {
      const dt = yield
      t += dt
      this.face(2)
      if ((b += dt) > 0.09) { b = 0; this.menaces.jaillir(this.L.x, this.lave + 0.4, this.L.z, 10, { coul: OR_BRAISE, vitesse: 6, monte: 4.5, duree: 1.1, taille: 0.14, etendue: 3.5 }) }
    }
    c.vif = 4
    c.ouvert = 1
    yield* this.attendre(0.35, 3)
    this.glasVisuel(1.3)
    this.menaces.onduler({ x: c.pos.x, z: c.pos.z, de: 'tocsin', degats: Math.round(this.deg('anneau') * 0.7), vitesse: TOCSIN.anneau.vitesse[0], depuis: this.A.lac - 1.5, portee: this.A.rayon + 2, marche: TOCSIN.anneau.marche, coul: OR_BRAISE })
    this.onParole(GENERAUX.tocsin.nom, 'Alerte. Alerte. Rien ne doit dormir ici.')
    yield* this.attendre(0.8, 3)
    c.ouvert = 0
    this.invincible = false
    this.mode = 'duel'
    this.onPret()
  }

  /** Choisit l'attaque suivante selon la phase, sans répéter deux fois la même. */
  private *vivre(): Script {
    const p = this.phase
    const d = this.proie ? Math.hypot(this.proie.x - this.L.x, this.proie.z - this.L.z) : 14
    const choix: string[] = p === 1
      ? ['ecrasement', 'balayage', 'glas', 'ecrasement']
      : p === 2
        ? ['ecrasement', 'balayage', 'glas', 'geysers', 'double']
        : ['double', 'balayage', 'glas', 'geysers', 'ecrasement']
    // si le joueur reste loin au bord, favorise glas et geysers
    if (d > this.A.rayon - 5) choix.push('glas', p >= 2 ? 'geysers' : 'ecrasement')
    const filtre = choix.filter(k => k !== this.derniere)
    const nom = filtre[Math.floor(Math.random() * filtre.length)] ?? 'ecrasement'
    this.derniere = nom
    const main = Math.random() < 0.5 ? 0 : 1

    if (nom === 'ecrasement') yield* this.ecrasement(main, false)
    else if (nom === 'balayage') yield* this.balayage(main)
    else if (nom === 'glas') yield* this.glas()
    else if (nom === 'geysers') yield* this.geysers()
    else yield* this.doubleMartele(main)

    // vérification d'un changement de phase après une séquence
    const cible = phaseTocsin(this.vie / this.vieMax)
    if (cible !== 1 && cible > this.phase && this.mode === 'duel') yield* this.transition(cible)
    else yield* this.attendre(p === 1 ? 0.95 : p === 2 ? 0.72 : 0.52, 2.8, true)
  }

  /** 1. Écrasement de main : cercle rouge au sol, puis main plantée vulnérable (1,25×) sur la terrasse. */
  private *ecrasement(i: number, rapide: boolean): Script {
    const c = this.corps, m = c.mains[i], g = i ? -1 : 1
    this.approcherRive(0.68)
    this.face(3.4)
    c.epaules = 1
    c.braise = Math.max(c.braise, 0.55)
    m.libre = false
    m.vif = 7
    m.poing = 0.85
    m.ecart = 0.1
    const annonce = rapide ? 0.85 : this.phase === 3 ? 0.92 : 1.08, verrou = 0.36, rayon = 3.2
    let cible = this.surTerrasse(this.proie?.x ?? this.L.x + 12, this.proie?.z ?? this.L.z)
    const sig = this.signal({ forme: 'cercle', x: cible.x, z: cible.z, portee: rayon, duree: annonce, verrou })
    this.onSon('grince', c.pos.x, c.pos.z, 0.65)

    for (let t = 0; t < annonce;) {
      t += yield
      if (t < annonce - verrou && this.proie) {
        cible = this.surTerrasse(this.proie.x, this.proie.z)
        sig.placer(cible.x, cible.z)
        this.face(3.6)
      }
      // lève la main au-dessus de la cible
      const y = this.sol(cible.x, cible.z) + 5.6 + Math.sin(Math.min(1, t / annonce) * Math.PI * 0.5) * 1.4
      m.but.set(cible.x * 0.65 + c.pos.x * 0.35 + g * 0.6, y, cible.z * 0.65 + c.pos.z * 0.35)
      c.orienter(i, c.cap, -0.55, g * 0.2)
    }

    // impact brutal
    const ySol = this.sol(cible.x, cible.z)
    m.vif = 26
    m.but.set(cible.x, ySol + 0.55, cible.z)
    c.orienter(i, c.cap, 0.15, 0)
    c.epaules = 0
    c.penche = 0.16
    yield* this.attendre(0.11, 0)

    this.onSon('marteau', cible.x, cible.z, 1)
    this.onSecousse(0.55)
    this.menaces.jaillir(cible.x, ySol + 0.4, cible.z, 55, { coul: OR_BRAISE, vitesse: 8.5, monte: 3.5, duree: 0.9, taille: 0.14, etendue: 1.2 })
    if (this.proie && Math.hypot(this.proie.x - cible.x, this.proie.z - cible.z) <= rayon + 0.35 && this.proie.y - ySol < 2.2) {
      this.menaces.frapper(this.proie, { degats: this.deg('ecrasement'), x: cible.x, z: cible.z, de: 'tocsin', parable: false })
    }
    if (this.phase >= 2 && !rapide) {
      this.menaces.onduler({ x: cible.x, z: cible.z, de: 'tocsin', degats: Math.round(this.deg('anneau') * 0.75), vitesse: TOCSIN.anneau.vitesse[this.phase - 1] * 0.85, depuis: 1.2, portee: 11, marche: TOCSIN.anneau.marche, coul: OR_BRAISE })
    }

    // main plantée : fenêtre de punition pour les armes de mêlée !
    this.plantee[i] = true
    m.poing = 0.25
    m.ecart = 0.7
    m.vif = 8
    const pause = rapide ? 0.45 : this.phase === 1 ? 2.15 : this.phase === 2 ? 1.8 : 1.45
    yield* this.attendre(pause, 0.6)
    this.plantee[i] = false
    c.penche = 0
    m.libre = true
    m.vif = 5
  }

  /** 2. Balayage rasant de la terrasse : éclat blanc → PARABLE. Une parade parfaite rompt et plante la main ! */
  private *balayage(i: number): Script {
    const c = this.corps, m = c.mains[i], g = i ? -1 : 1
    this.approcherRive(0.72)
    this.face(4.2)
    m.libre = false
    m.vif = 8
    m.poing = 0.1
    m.ecart = 0.9
    const annonce = this.phase === 3 ? 0.86 : 1.02, verrou = 0.28, rDedans = this.monde.terrain.rive - 0.5, rDehors = Math.min(this.A.rayon - 1, this.monde.terrain.rive + 7.5), demi = 0.95
    const sig = this.signal({ forme: 'arc', x: this.L.x, z: this.L.z, cap: c.cap, dedans: rDedans, portee: rDehors, demi, duree: annonce, verrou, coul: BLANC })
    let capFig = c.cap, luit = false

    for (let t = 0; t < annonce;) {
      t += yield
      if (t < annonce - verrou) { this.face(4); capFig = c.cap; sig.placer(this.L.x, this.L.z, capFig) }
      const r = (rDedans + rDehors) * 0.5, a = capFig + g * (demi + 0.2)
      const hx = this.L.x + Math.sin(a) * r, hz = this.L.z + Math.cos(a) * r
      m.but.set(hx, this.sol(hx, hz) + 1.5, hz)
      c.orienter(i, a - g * 1.1, 0.1, g * 0.4)
      if (!luit && t >= annonce - PREVIENT) { luit = true; this.menaces.luire(() => c.bout(i, this.pTmp), 1.5) }
    }

    // passage du balayage
    this.onSon('balai', c.pos.x, c.pos.z, 1)
    m.vif = 22
    const duree = 0.32
    let touche = false, pare = false
    for (let t = 0; t < duree;) {
      t += yield
      const u = Math.min(1, t / duree), a = capFig + g * (demi - u * demi * 2), r = (rDedans + rDehors) * 0.52
      const hx = this.L.x + Math.sin(a) * r, hz = this.L.z + Math.cos(a) * r, hy = this.sol(hx, hz) + 1.1
      m.but.set(hx, hy, hz)
      c.orienter(i, a - g * 1.4, 0.05, g * 0.2)
      if (!touche && this.proie) {
        const pdx = this.proie.x - this.L.x, pdz = this.proie.z - this.L.z, pd = Math.hypot(pdx, pdz)
        const pa = Math.atan2(pdx, pdz), eMain = Math.abs(tourner(pa - a))
        if (pd >= rDedans - 0.5 && pd <= rDehors + 0.6 && eMain < 0.38 && this.proie.y - this.sol(this.proie.x, this.proie.z) < 2.2) {
          touche = true
          const rep = this.menaces.frapper(this.proie, { degats: this.deg('balayage'), x: hx, z: hz, de: 'tocsin', parable: true, lance: 5.5 })
          if (rep === 'pare') { pare = true; break }
        }
      }
    }

    if (pare) {
      // parade parfaite : main repoussée et plantée, forte rupture !
      this.onSon('bronze', m.p.x, m.p.z, 1)
      this.onSecousse(0.42)
      c.frapper(i ? Z.mainD : Z.mainG, 1)
      this.menaces.jaillir(m.p.x, m.p.y, m.p.z, 45, { coul: BLANC, vitesse: 7, monte: 3, duree: 0.9 })
      const pPose = this.surTerrasse(m.p.x, m.p.z, 2.5, 2.5)
      m.vif = 10
      m.but.set(pPose.x, this.sol(pPose.x, pPose.z) + 0.5, pPose.z)
      this.plantee[i] = true
      this.user(PARADE.rupture * 1.4)
      if (this.mode === 'duel') yield* this.attendre(1.6, 0.4)
      this.plantee[i] = false
    } else {
      yield* this.attendre(0.35, 1.5)
    }
    m.libre = true
    m.vif = 5
  }

  /** 3. Le Glas : le plastron s'ouvre (cloche vulnérable 1,15×) et la cloche envoie 1 à 3 anneaux à sauter. */
  private *glas(): Script {
    const c = this.corps, n = this.phase
    this.posVoulue.set(this.L.x, this.L.z)
    this.face(3)
    c.ouvert = 1
    c.epaules = 0.7
    c.braise = Math.max(c.braise, 0.7)
    this.onSon('grince', c.pos.x, c.pos.z, 0.8)
    yield* this.attendre(0.65, 3)

    for (let k = 0; k < n; k++) {
      this.glasVisuel(1 + 0.15 * k)
      const vit = TOCSIN.anneau.vitesse[this.phase - 1]
      this.menaces.onduler({
        x: c.pos.x, z: c.pos.z, de: 'tocsin', degats: this.deg('anneau'),
        vitesse: vit, depuis: this.A.lac - 1.2, portee: this.A.rayon + 2, marche: TOCSIN.anneau.marche, coul: OR_BRAISE,
      })
      const g = c.gueule(this.pTmp)
      this.menaces.jaillir(g.x, g.y, g.z, 32, { coul: OR_BRAISE, vitesse: 7, monte: 1, duree: 0.8, taille: 0.12 })
      if (k < n - 1) yield* this.attendre(this.phase === 3 ? 0.74 : 0.9, 2.2)
    }

    // laisse la cloche exposée un court instant après l'effort
    c.epaules = 0
    yield* this.attendre(this.phase === 1 ? 1.15 : 0.85, 1.4)
    c.ouvert = 0
  }

  /** 4. Geysers de magma (Phases 2 & 3) : les poings plongent dans le lac, des cercles éclatent sous le joueur. */
  private *geysers(): Script {
    const c = this.corps, n = this.phase === 3 ? 5 : 3
    this.posVoulue.set(this.L.x, this.L.z)
    this.face(2.5)
    c.penche = 0.22
    c.braise = 0.9
    for (const i of [0, 1]) {
      const m = c.mains[i], g = i ? -1 : 1
      m.libre = false; m.vif = 10; m.poing = 1
      c.placer(g * 2.8, -0.4, 2.4, m.but)
      c.orienter(i, c.cap, 0.8, 0)
    }
    this.onSon('lave', c.pos.x, c.pos.z, 1)
    this.onSecousse(0.32)
    yield* this.attendre(0.55, 2)

    const rayon = 2.7, delai = 0.95, verrou = 0.42
    for (let k = 0; k < n; k++) {
      const p = this.proie ? this.surTerrasse(this.proie.x + (Math.random() - 0.5) * 1.4, this.proie.z + (Math.random() - 0.5) * 1.4) : this.surTerrasse(this.L.x + 14, this.L.z)
      const sig = this.signal({ forme: 'cercle', x: p.x, z: p.z, portee: rayon, duree: delai, verrou })
      let cx = p.x, cz = p.z
      for (let t = 0; t < delai;) {
        t += yield
        if (t < delai - verrou && this.proie) { const q = this.surTerrasse(this.proie.x, this.proie.z); cx = q.x; cz = q.z; sig.placer(cx, cz) }
      }
      const hy = this.sol(cx, cz)
      this.onSon('geyser', cx, cz, 0.95)
      this.onSecousse(0.28)
      this.menaces.jaillir(cx, hy + 0.2, cz, 65, { coul: OR_BRAISE, vitesse: 5.5, monte: 9.5, pesanteur: 9, duree: 1.1, taille: 0.16, etendue: 1.3 })
      if (this.proie && Math.hypot(this.proie.x - cx, this.proie.z - cz) <= rayon + 0.3 && this.proie.y - hy < 4.5) {
        this.menaces.frapper(this.proie, { degats: this.deg('geyser'), x: cx, z: cz, de: 'tocsin', parable: false, lance: 8.5 })
      }
      if (k < n - 1) yield* this.attendre(this.phase === 3 ? 0.22 : 0.34, 2)
    }

    c.penche = 0
    for (const m of c.mains) { m.libre = true; m.vif = 5 }
    c.ouvert = 0.9
    yield* this.attendre(1.05, 1.4)
    c.ouvert = 0
  }

  /** 5. Double martèlement (Phases 2 & 3) : frappe rapide d'une main, puis écrasement lourd de l'autre. */
  private *doubleMartele(i: number): Script {
    yield* this.ecrasement(i, true)
    yield* this.ecrasement(1 - i, false)
  }

  /** Changement de phase : la lave monte et mange la terrasse, la cloche sonne plus fort (et se fêle en phase 3). */
  private *transition(p: 2 | 3): Script {
    const c = this.corps
    this.phase = p
    this.invincible = true
    this.onPhase(p)
    this.posVoulue.set(this.L.x, this.L.z)
    c.ouvert = 1
    c.epaules = 1
    c.halo = p === 3 ? 0.95 : 0.55
    c.braise = p === 3 ? 1 : 0.65
    for (const m of c.mains) { m.libre = true; m.vif = 6 }
    this.onSon('rale', c.pos.x, c.pos.z, 0.95)
    this.onSon('flammes', c.pos.x, c.pos.z, 0.85)
    this.laveCible = TOCSIN.lave[p - 1]
    this.onParole(GENERAUX.tocsin.nom, p === 2 ? 'La veille ne suffit pas. Que le feu garde les bords.' : 'Impossible de se taire… Même fêlée, la cloche sonnera.')
    for (let t = 0; t < 1.1;) {
      t += yield
      this.face(2)
      if (p === 3) c.etat.uFele.value = Math.min(1, t / 0.8)
    }
    this.glasVisuel(1.5)
    this.menaces.onduler({ x: c.pos.x, z: c.pos.z, de: 'tocsin', degats: this.deg('anneau'), vitesse: TOCSIN.anneau.vitesse[p - 1], depuis: this.A.lac - 1, portee: this.A.rayon + 2, marche: TOCSIN.anneau.marche, coul: OR_BRAISE })
    this.menaces.jaillir(c.pos.x, this.lave + 2, c.pos.z, 90, { coul: OR_BRAISE, vitesse: 11, monte: 5, duree: 1.3, taille: 0.16, etendue: 3 })
    yield* this.attendre(0.75, 2)
    c.epaules = 0
    c.ouvert = 0
    this.invincible = false
  }

  /** Rupture pleine : le Tocsin s'affaisse sur la rive, mains plantées et cloche grande ouverte. */
  private user(n: number) {
    if (n <= 0 || this.mode !== 'duel' || this.invincible) return
    this.repit = RUPTURE.repit
    if ((this.rupture += n) < this.capacite) return
    this.rupture = this.capacite
    this.mode = 'genou'
    const coeur = this.corps.coeur(this.pTmp)
    this.onRupture(coeur.x, coeur.y, coeur.z)
    this.jouer(this.ployer())
  }

  private *ployer(): Script {
    const c = this.corps, G = TOCSIN.genou
    this.genou = G.duree
    this.acheve = false
    this.approcherRive(0.85)
    c.leve = -1.55
    c.penche = 0.34
    c.ouvert = 1
    c.epaules = 0
    c.regard.tangage = 0.42
    this.onSon('genou', c.pos.x, c.pos.z, 1)
    this.onSecousse(0.5)
    // plante les deux mains sur la terrasse devant lui pour qu'elles soient accessibles à pied (lame + coup de grâce)
    const rPose = this.monde.terrain.rive + 2.3
    for (const i of [0, 1]) {
      const m = c.mains[i], g = i ? -1 : 1, a = c.cap + g * 0.32
      const x = this.L.x + Math.sin(a) * rPose, z = this.L.z + Math.cos(a) * rPose
      m.libre = false; m.vif = 10; m.poing = 0.1; m.ecart = 0.9
      m.but.set(x, this.sol(x, z) + 0.55, z)
      c.orienter(i, c.cap - g * 0.25, 0.05, 0)
    }
    yield* this.attendre(G.chute, 0)
    this.plantee[0] = this.plantee[1] = true
    while (this.genou > 0) this.genou -= yield
    // relèvement avec onde de repoussement
    this.plantee[0] = this.plantee[1] = false
    c.leve = 0
    c.penche = 0
    c.ouvert = 0
    c.regard.tangage = 0
    for (const m of c.mains) { m.libre = true; m.vif = 5 }
    this.rupture = 0
    this.capacite *= TOCSIN.durcit
    this.mode = 'duel'
    yield* this.attendre(G.releve, 2)
    const cible = phaseTocsin(this.vie / this.vieMax)
    if (cible !== 1 && cible > this.phase) yield* this.transition(cible)
  }

  private ronger(degats: number) {
    if (!this.actif) return
    this.vie = Math.max(0, this.vie - degats)
    const coeur = this.corps.coeur(this.pTmp)
    this.onBrulure(Object.assign(this.toucheTmp, { x: coeur.x, y: coeur.y, z: coeur.z, degats, mort: this.vie <= 0, fort: false, faible: false, fusion: null }))
    if (this.vie <= 0) this.tomber()
  }

  private tomber() {
    if (this.mode === 'mort' || this.mode === 'apaise') return
    this.mode = 'mort'
    guerir(this.alt)
    this.menaces.vider()
    this.decor.feu = 0
    this.laveCible = TOCSIN.lave[0]
    this.jouer(this.finir())
  }

  private *finir(): Script {
    const c = this.corps
    this.onSon('brise', c.pos.x, c.pos.z, 1)
    this.onSon('apaise', c.pos.x, c.pos.z, 0.9)
    this.onSecousse(0.65)
    c.ouvert = 1
    c.leve = -0.35
    c.penche = 0
    c.halo = 0.05
    c.braise = 0.2
    c.etat.uYeux.value = 0
    c.defaire(2.2)
    const coeur = c.coeur(this.pTmp)
    this.menaces.jaillir(coeur.x, coeur.y, coeur.z, 120, { coul: OR_PAIX, vitesse: 8, monte: 4.5, duree: 1.8, taille: 0.14, etendue: 2 })
    for (let t = 0; t < 2.3;) {
      t += yield
      c.etat.uPaix.value = Math.min(1, t / 1.8)
    }
    this.mode = 'apaise'
    this.decor.appel = 1
    this.onVictoire()
  }

  /* ── hitboxes et interface Cibles / Ennemi ── */
  private parties() {
    const c = this.corps
    const coeur = c.coeur(this.pTmp).clone()
    const casque = c.casque.clone()
    return [
      { nom: 'main' as const, zone: Z.mainG, plantee: this.plantee[0], p: c.mains[0].p, r: 1.75 },
      { nom: 'main' as const, zone: Z.mainD, plantee: this.plantee[1], p: c.mains[1].p, r: 1.75 },
      { nom: 'cloche' as const, zone: Z.cloche, plantee: false, p: coeur, r: 1.95 },
      { nom: 'casque' as const, zone: Z.corps, plantee: false, p: casque, r: 1.45 },
      { nom: 'corps' as const, zone: Z.corps, plantee: false, p: this.qTmp.set(c.pos.x, c.pos.y + 2.4 * TAILLE, c.pos.z), r: 2.6 },
    ]
  }

  /** Point d'accroche de visée : préfère une main plantée accessible sur la terrasse, sinon la cloche. */
  private ancre(out: Visee, refX?: number, refZ?: number) {
    const c = this.corps
    let ax = c.pos.x, ay = c.pos.y, az = c.pos.z, haut = 6.2, rayon = 2.6
    // si au moins une main est plantée, on propose la plus proche du joueur (ou la gauche par défaut)
    const plantees = [0, 1].filter(i => this.plantee[i])
    if (plantees.length) {
      const i = plantees.length === 2 && refX !== undefined && refZ !== undefined
        ? (Math.hypot(c.mains[0].p.x - refX, c.mains[0].p.z - refZ) <= Math.hypot(c.mains[1].p.x - refX, c.mains[1].p.z - refZ) ? 0 : 1)
        : plantees[0]
      const m = c.mains[i].p
      ax = m.x; ay = Math.max(this.sol(m.x, m.z), m.y - 0.55); az = m.z; haut = 1.6; rayon = 1.45
    } else {
      const coeur = c.coeur(this.pTmp)
      ax = coeur.x; ay = c.pos.y; az = coeur.z; haut = 5.6; rayon = 2.5
    }
    out.id = ID_GENERAL
    out.espece = 'tocsin'
    out.x = ax; out.y = ay; out.z = az; out.haut = haut; out.rayon = rayon
    out.vie = this.vie; out.vieMax = this.vieMax
    out.rupture = this.mode === 'genou' ? 1 : this.rupture / this.capacite
    out.achevable = this.mode === 'genou' && !this.acheve && this.genou > 0.1 && (this.plantee[0] || this.plantee[1])
    out.element = this.alt.el as Element | null
    out.faible = null
    return out
  }

  private subir(c: Choc, partie: { nom: 'corps' | 'casque' | 'cloche' | 'main'; zone: number; plantee: boolean; p: THREE.Vector3 }): Touche {
    const ouverte = this.corps.ouverture > 0.35
    const mult = multZoneTocsin(partie.nom, ouverte, partie.plantee)
    const genou = this.mode === 'genou'
    const fort = genou || mult >= 1.1
    let degats = this.invincible ? 0 : Math.max(1, Math.round(c.degats * mult * (genou ? TOCSIN.genou.fort : 1)))
    if (c.grace && genou) {
      this.acheve = true
      degats = Math.max(degats, Math.round(c.degats * TOCSIN.genou.fort))
      this.genou = Math.min(this.genou, 0.55)
      this.onSon('bronze', partie.p.x, partie.p.z, 1)
    }
    const fusion = !this.invincible && c.element ? alterer(this.alt, c.element, degats) : null
    if (degats > 0) {
      this.vie = Math.max(0, this.vie - degats)
      this.corps.frapper(partie.zone, 1)
      if (partie.zone === Z.cloche && ouverte) { this.corps.balancer(1.2); this.onSon('bronze', partie.p.x, partie.p.z, 0.85) }
      if (!c.grace) this.user(c.rupture * (mult >= 1.1 ? 1.35 : mult < 0.5 ? 0.5 : 1))
      if (this.vie <= 0) this.tomber()
    }
    return {
      id: ID_GENERAL, espece: 'tocsin', x: partie.p.x, y: partie.p.y, z: partie.p.z,
      degats, mort: this.vie <= 0, fort, faible: false, fusion,
    }
  }

  viser(x: number, z: number, cap: number, portee: number, demiAngle: number) {
    if (!this.actif) return null
    const v = this.ancre(this.vis1, x, z)
    const dx = v.x - x, dz = v.z - z, d = Math.hypot(dx, dz), e = Math.abs(tourner(Math.atan2(dx, dz) - cap))
    return d <= portee + v.rayon + 12 && e <= demiAngle + 0.5 ? v : null
  }
  suivre(id: number) { return id === ID_GENERAL && this.actif ? this.ancre(this.vis2, this.proie?.x, this.proie?.z) : null }

  frapper(c: Coup): Touche[] {
    if (!this.actif) return []
    // choisit la partie la plus avantageuse dans l'arc de frappe
    let mieux: { nom: 'corps' | 'casque' | 'cloche' | 'main'; zone: number; plantee: boolean; p: THREE.Vector3; note: number } | null = null
    for (const q of this.parties()) {
      const dx = q.p.x - c.x, dz = q.p.z - c.z, d = Math.hypot(dx, dz)
      if (d > c.portee + q.r || Math.abs(q.p.y - (c.y + 1)) > 3.6 + q.r) continue
      if (d > q.r + 0.4 && Math.abs(tourner(Math.atan2(dx, dz) - c.cap)) > c.demiAngle + 0.35) continue
      const note = multZoneTocsin(q.nom, this.corps.ouverture > 0.35, q.plantee) * 10 - d * 0.2
      if (!mieux || note > mieux.note) mieux = { ...q, note }
    }
    return mieux ? [this.subir(c, mieux)] : []
  }

  percuter(x: number, y: number, z: number, rayon: number, c: Choc, dejaVus?: Set<number>): Touche[] {
    if (!this.actif || dejaVus?.has(ID_GENERAL)) return []
    let mieux: { nom: 'corps' | 'casque' | 'cloche' | 'main'; zone: number; plantee: boolean; p: THREE.Vector3; mult: number } | null = null
    for (const q of this.parties()) {
      const d = Math.hypot(x - q.p.x, y - q.p.y, z - q.p.z)
      if (d > q.r + rayon) continue
      const mult = multZoneTocsin(q.nom, this.corps.ouverture > 0.35, q.plantee)
      if (!mieux || mult > mieux.mult) mieux = { ...q, mult }
    }
    if (!mieux) return []
    dejaVus?.add(ID_GENERAL)
    return [this.subir(c, mieux)]
  }

  achever(x: number, z: number, portee: number) {
    if (this.mode !== 'genou' || this.acheve || this.genou <= 0.1 || (!this.plantee[0] && !this.plantee[1])) return null
    const v = this.ancre(this.vis1, x, z)
    return Math.hypot(v.x - x, v.z - z) < portee + v.rayon + 0.8 ? v : null
  }

  autour(x: number, z: number, portee: number) {
    if (!this.actif) return []
    const v = this.ancre(viseeVide(), x, z)
    return Math.hypot(v.x - x, v.z - z) < portee + v.rayon ? [v] : []
  }

  dispose() {
    this.nettoyer()
    this.menaces.dispose()
    this.decor.dispose()
    this.corps.dispose()
    this.groupe.removeFromParent()
  }
}
