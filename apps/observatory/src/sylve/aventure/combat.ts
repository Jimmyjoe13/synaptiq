/* Le combat vu du joueur : frappes, pouvoir, relais, esquive, parade, coup de grâce, sève, élan, verrouillage, projectiles, vie et défaite.
   Les chiffres viennent de regles.ts. Les ennemis vivent ailleurs (creatures.ts, garde.ts, duel.ts) : ici, ils ne sont qu'une foule. */
import * as THREE from 'three'
import { regionColor } from '../../api'
import type { Geste } from '../explorateur'
import type { Monde } from '../monde'
import { NIVEAU_EAU } from '../terrain'
import { Armes } from './armes'
import type { Hote } from './aventure'
import { Creatures } from './creatures'
import { JaugeElan } from './elan.ts'
import { Foule, type Groupe } from './foule.ts'
import { GENERAUX } from './generaux.ts'
import { Herauts } from './garde'
import { FICHES, posterHerauts } from './herauts.ts'
import type { InterfaceAventure } from './interface'
import { bonusArme, bonusVie, porte } from './legendaires.ts'
import { placerNids } from './nids.ts'
import { Projectiles, type Tir } from './projectiles'
import { ARMES, ESPECES, ESQUIVE, EVEIL, FOUDRE, FROLE, FUSIONS, GRACE, HERAUT, influxMax, ONDE, ORDRE_ARMES, PARADE, puissance, REGEN, RELAIS, SEVE, vieMax, VISEE } from './regles.ts'
import type { Son, Sons } from './sons'
import { CADENCE_ELEMENT, habits, porteA, type Habits } from './objets.ts'
import { TRAIT } from './classes.ts'
import { profil, vierge, type Profil, type Talent } from './talents.ts'
import type { Adversaire, Choc, CoupRecu, Element, Espece, Evenement, General, Heraut, Legendaire, Nid, Poste, Proie, Reaction, Touche, TypeArme, Visee, Ombre } from './types.ts'

/** Ce que le combat impose au déplacement pendant une image. */
export interface Elan {
  frein: number // multiplie la vitesse voulue
  cap: number | null // orientation imposée
  impose: { x: number; z: number } | null // vitesse imposée (esquive)
  chute: number // vitesse de chute imposée (plongée de l'Onde), 0 sinon
}
/** Un général, vu par les armes du joueur. */
export interface Ennemi extends Groupe { readonly general: General }
interface Coup { t: number; duree: number; impact: number; k: number; pouvoir: boolean; relais: boolean; porte: boolean; cap: number; cible: number | null; elan: number }
type Intention = 'attaque' | 'pouvoir' | 'esquive' | 'parade' | 'grace' | 'seve'

const TENUE = 6 // secondes sans danger avant de ranger l'arme
const LACHE = 32 // une cible verrouillée plus loin que cela est perdue
const CENTRE = new THREE.Vector2(0, 0) // centre de l'écran
const tourner = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const PAGE = { repos: 120, vie: 0.22 } // Page Arrachée : délai avant qu'elle serve de nouveau, part de vie qu'elle laisse
const AIGUISE = 3.5 // Point Final : temps pendant lequel une esquive renforce le prochain carreau
const FIEVRE = { seuil: 1 / 3, vie: 0.02 } // Cœur de Fièvre
const GESTES_GRACE: Record<TypeArme, Geste> = { lame: 'graceLame', baton: 'graceBaton', arbalete: 'graceArbalete' }
/** Chiffres des talents ; ce qu'ils font est dit au joueur dans talents.ts. */
const TALENT = { fusion: 15, souffle: 0.015, course: 4, vitesse: 1.25, compagnon: { delai: 3.2, degats: 9, portee: 16 }, echo: 0.5, onde: { portee: 5.5, part: 0.5 }, garde: 30, passe: 0.5, seve: { portee: 5, degats: 8, recul: 8, etourdit: 1, rupture: 8 }, prolonge: 1.5, eveil: 1 / 3 }
/** Choc d'un orbe renvoyé : ses dégâts sont déjà infligés, il n'a ni arme ni élément. */
const NEUTRE: Choc = { degats: 0, recul: 0, etourdit: 0, rupture: 0, arme: null, element: null }

export class Combat {
  vie: number
  influx: number
  readonly creatures: Creatures
  readonly herauts: Herauts
  readonly jauge = new JaugeElan()
  private armes: Armes
  private tirs: Projectiles
  private monde: Monde | null = null
  nids: Nid[] = []
  private voiles = new Map<string, Nid>() // souvenirs voilés par un nid encore habité
  private coup: Coup | null = null
  private attente: { quoi: Intention; fin: number } | null = null // geste demandé un peu trop tôt
  private suite = 0 // rang de la prochaine frappe de l'enchaînement
  private finSuite = 0
  private esquive: { t: number; x: number; z: number; frole: boolean } | null = null
  private finEsquive = -9
  private parade: { t: number; parfaite: number } | null = null
  private finParade = -9
  private gorgee: { t: number; bue: boolean } | null = null // sève en train d'être bue
  private mise: { t: number; id: number; porte: boolean; x: number; z: number; cap: number } | null = null // coup de grâce en cours
  private serieMaitre = 0
  private dernierCoup = -9 // dernier coup porté : changer d'arme juste après lance un relais
  private finRelais = -9
  private aiguise = 0 // Point Final : temps restant
  private orbes = 0 // Longue Nuit : un orbe sur trois givre
  /** Ce que les points et les talents du joueur changent. Relu à chaque choix et à chaque niveau. */
  private profil: Profil = profil(vierge(), {})
  private habits: Habits = habits()
  private fixe: Element | null = null // Idée fixe : élément du dernier pouvoir
  private course = 0 // Prédateur : temps restant
  private finOrbe = 0 // Compagnon éveillé : prochain tir
  private finGarde = -1e9 // Souvenir gardien : instant où il servira de nouveau
  private echo: { t: number; jouer(): void } | null = null
  private finPage = -1e9 // Page Arrachée : instant où elle servira de nouveau
  private plongee: { y0: number; t: number } | null = null // chute de l'Onde
  private lourd = 0 // temps où l'on reste cloué au sol après l'Onde
  private frole = 0 // monde ralenti par une esquive parfaite : temps restant
  private contre = 0 // temps pendant lequel le prochain coup porte plus fort
  /** Vitesse du monde autour du joueur : 1, ou bien moins juste après une esquive parfaite. Le joueur, lui, garde la sienne. */
  ralenti = 1
  /** Part des dégâts reçus : la Voix l'adoucit après plusieurs échecs contre un général. */
  clemence = 1
  /** Général présent dans ce monde. */
  private gen: Ennemi | null = null
  get general() { return this.gen }
  set general(g: Ennemi | null) { if (this.gen) this.cibles.retirer(this.gen); this.gen = g; if (g) this.cibles.ajouter(g) }
  /** Où se relever après une défaite ; null : près du dernier portail. */
  retour: { x: number; z: number; cap: number } | null = null
  private alerte = false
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
  private elan: Elan = { frein: 1, cap: null, impose: null, chute: 0 }
  private p = new THREE.Vector3()
  private q = new THREE.Vector3()
  private r = new THREE.Vector3()
  private rayon = new THREE.Raycaster()
  readonly proie: Proie
  /** Créatures, hérauts et général vus comme une seule foule. */
  readonly cibles = new Foule()

  constructor(private h: Hote, private ui: InterfaceAventure, private sons: Sons, private on: { gagner(n: number, texte: string): void; emettre(e: Evenement): void; libere(n: Nid): void; defaite(de: Adversaire): void; heraut(p: Poste, x: number, z: number): void }) {
    this.habits = habits(h.partie.d.sac, h.partie.d.tenue)
    this.profil = profil(h.partie.d.attributs, h.partie.d.talents, h.partie.d.classe, this.habits)
    this.vie = this.vieMax
    this.influx = this.influxMax
    this.creatures = new Creatures(h.u, (x, z) => this.monde!.terrain.hauteur(x, z), (p, r) => this.monde!.contenir(p, r))
    this.herauts = new Herauts(h.u)
    this.cibles.ajouter(this.creatures)
    this.cibles.ajouter(this.herauts)
    this.armes = new Armes(h.u)
    this.tirs = new Projectiles(h.u)
    const j = h.joueur.position, c = this
    this.proie = {
      get x() { return j.x }, get y() { return j.y }, get z() { return j.z },
      get intouchable() { return c.chute || !!c.mise || c.grace > 0 || (!!c.esquive && c.esquive.t < ESQUIVE.intouchable) || !!h.glisse() },
      recevoir: r => this.recevoir(r),
    }
    this.jauge.onBeau = q => this.on.emettre({ type: 'geste', geste: q, cle: `g${this.serie++}` })
    this.creatures.onMort = m => {
      this.cote('mortCreature', m.x, m.z)
      this.h.joueur.trainee.eclat(this.p.set(m.x, m.y, m.z), 26, 0.9)
      this.on.gagner(ESPECES[m.espece].xp, ESPECES[m.espece].nom)
      this.on.emettre({ type: 'vaincu', espece: m.espece, comp: m.nid.comp, cle: `${m.nid.id}:${this.serie++}` })
      h.partie.d.vaincues++
      this.influx = Math.min(this.influxMax, this.influx + 6) // une victoire rend un peu d'influx
      this.jauge.beau('mort')
      this.vaincre()
    }
    this.creatures.onBrulure = t => this.ui.degats(t.x, t.y + 0.4, t.z, t.degats, 'feu')
    this.creatures.onNid = n => { if (n.garde) this.voiles.delete(n.garde); this.cote('nid', n.x, n.z); this.on.libere(n) }
    this.creatures.onRenaissance = n => { if (n.garde) this.voiles.set(n.garde, n) }
    this.creatures.onAnnonce = (_, x, __, z) => this.cote('annonce', x, z)
    this.creatures.onEclat = (x, z) => this.cote('eclat', x, z)
    this.creatures.onRenvoi = t => this.toucher(t, false, NEUTRE)
    this.creatures.onRupture = (x, y, z) => this.rompre(x, y, z)
    const r = this.herauts
    r.onSon = (s, x, z, force, hauteur) => this.cote(s, x, z, force, hauteur)
    r.onSecousse = (x, z, f) => { const d = Math.hypot(x - j.x, z - j.z); if (d < 26) this.h.secouer(f * (1 - d / 26)) }
    r.onRupture = (x, y, z) => this.rompre(x, y, z)
    r.onBrulure = t => this.ui.degats(t.x, t.y + 0.4, t.z, t.degats, 'feu')
    r.onRenvoi = (x, y, z, rayon, choc, vus) => { const t = this.cibles.percuter(x, y, z, rayon, choc, vus); if (t.length) this.toucher(t, false, choc); return t.length > 0 }
    r.onDefi = (id, nom, parole) => { this.creatures.calmer(); this.fixer(id); this.ui.parole(nom, parole); this.sons.jouer('defi') }
    r.onParole = (nom, texte) => this.ui.parole(nom, texte)
    r.onLache = () => { this.verrou = null; this.ui.taire() }
    r.onMort = (q, x, y, z) => {
      this.jauge.beau('mort')
      this.vaincre()
      this.verrou = null
      this.gel = 0.3
      this.h.secouer(0.5)
      this.h.joueur.trainee.eclat(this.p.set(x, y + 1.2, z), 90, 2)
      this.on.heraut(q, x, z)
    }
    this.tirs.onTouche = (t, q, tir) => { this.toucher(t, false, tir.choc); if (tir.scinde) this.diviser(t, q, tir) }
    this.tirs.onFin = p => { h.joueur.trainee.eclat(p, 6, 0.3); this.tirs.eclair(p, 0.5) }
  }
  private get niveau() { return this.h.partie.niveau.niveau }
  private get type() { return this.h.partie.d.arme }
  private get regle() { return ARMES[this.type] }
  private get equipement() { return this.h.partie.d.equipement }
  private a(p: Legendaire) { return porte(this.equipement, p) }
  /** Vie du joueur à pleine forme : son niveau, et les reliques qu'il porte. */
  get vieMax() { return Math.round(vieMax(this.niveau) * (1 + bonusVie(this.equipement, this.h.partie.d.pieces)) * this.profil.vie) }
  get influxMax() { return influxMax(this.niveau) + this.profil.influx }
  /** Part ajoutée à l'expérience des lectures. */
  get lecture() { return this.profil.lecture }
  /** Chance multipliée de trouver un objet. */
  get faveur() { return this.profil.butin }
  private sait(t: Talent) { return this.profil.talents.has(t) }
  /** Force d'un coup de cette arme : le niveau, la pièce portée et les points placés. */
  private force(a: TypeArme) { return puissance(this.niveau) * (1 + bonusArme(this.equipement, a, this.h.partie.d.pieces) + this.habits.arme[a]) * this.profil.arme[a] }
  /** Influx que demande le pouvoir de l'arme en main. */
  private get coutPouvoir() {
    if (this.jauge.enEveil && this.sait('raison30')) return 0
    return Math.round(this.regle.pouvoir.cout * (this.sait('raison15') && this.jauge.palier >= 2 ? 0.5 : 1) * (this.profil.classe === 'tisseur' ? TRAIT.cout : 1))
  }
  /** Un ennemi vient de tomber. */
  private vaincre() {
    if (this.sait('instinct15')) this.course = TALENT.course
    if (this.sait('instinct30')) this.jauge.prolonger(TALENT.prolonge)
  }
  get seveMax() { return SEVE.max + (this.a('gourde') ? 1 : 0) }
  /** Le joueur vient de changer de pièces, de points ou de talents : ses jauges suivent. */
  ajuster() {
    const d = this.h.partie.d
    this.habits = habits(d.sac, d.tenue)
    this.profil = profil(d.attributs, d.talents, d.classe, this.habits)
    this.vie = Math.min(this.vie, this.vieMax)
    this.influx = Math.min(this.influx, this.influxMax)
    this.h.partie.d.seve = Math.min(this.h.partie.d.seve, this.seveMax)
    this.jauge.tenace = this.a('masqueSansNom')
    this.rhabiller()
    this.h.habiller()
  }

  /** Fait venir les ombres des chroniques en cours, chacune près de son souvenir, là où le sol permet un duel. */
  convoquer(l: readonly { id: string; ombre: Ombre; comp: string }[]) {
    const m = this.monde
    if (!m) return
    this.herauts.ombres(l.map(o => {
      const s = m.souvenirs.find(s => s.node.id === o.ombre.pres) ?? m.souvenirs.find(s => s.comp === o.comp) ?? m.souvenirs[0], t = m.terrain, zone = t.secteurs.find(q => q.comp === s?.comp)
      const chezLui = (px: number, pz: number) => { if (!zone) return true; const tour = Math.PI * 2, a = ((Math.atan2(pz, px) - zone.debut) % tour + tour) % tour; return a < zone.fin - zone.debut }
      let x = s?.x ?? 0, z = s?.z ?? 0
      if (!this.herauts.aOmbre(o.id)) {
        let note = Infinity
        // spirale régulière : même souvenir, même endroit. D'abord un sol propre à un duel, ensuite la distance
        for (let i = 0; i < 260; i++) {
          const a = i * 2.4, r = 7 + i * 0.26, px = (s?.x ?? 0) + Math.cos(a) * r, pz = (s?.z ?? 0) + Math.sin(a) * r, c = Math.hypot(px, pz)
          if (c > t.limite - 10 || c < t.rayonCentre + 8 || Math.hypot(px - t.lave.x, pz - t.lave.z) < t.vide + 12 || m.portails.some(p => Math.hypot(p.x - px, p.z - pz) < 14) || this.herauts.postes.some(p => Math.hypot(p.x - px, p.z - pz) < 34)) continue
          const n = this.defaut(px, pz) + r * 0.03 + (chezLui(px, pz) ? 0 : 3) + (this.nids.some(q => Math.hypot(q.x - px, q.z - pz) < 16) ? 3 : 0)
          if (n < note) { note = n; x = px; z = pz }
        }
      }
      return { id: o.id, heraut: o.ombre.heraut, nom: o.ombre.nom, x, z, comp: o.comp, ombre: o.ombre }
    }))
  }
  /** Modèles et animations, chargés avec le mode Aventure seulement. */
  async charger() { await Promise.all([this.armes.charger(), this.h.joueur.armer(true)]) }

  entrer(m: Monde) {
    this.monde = m
    const t = m.terrain, lave = { x: t.lave.x, z: t.lave.z, r: t.vide } // l'arène d'un général reste libre de toute créature
    const arene = t.arene ? t.secteurs.find(s => Math.hypot(s.ancre.x - lave.x, s.ancre.z - lave.z) < 2)?.comp ?? null : null
    const postes = posterHerauts({
      agent: m.agent, total: m.souvenirs.length, rayonCentre: t.rayonCentre, limite: t.limite, secteurs: t.secteurs, exclue: arene,
      eviter: [...m.portails.map(p => ({ x: p.x, z: p.z, d: 20 })), { x: lave.x, z: lave.z, d: lave.r + 16 }],
      defaut: (x, z) => this.defaut(x, z),
    })
    this.nids = placerNids({
      souvenirs: m.souvenirs.map(s => ({ id: s.node.id, x: s.x, z: s.z, comp: s.comp, isole: s.isole, confiance: s.node.f, importance: s.node.i, ts: s.node.ts })),
      rayonCentre: t.rayonCentre, limite: t.limite, portails: m.portails, lave, graine: m.agent,
      libre: (x, z) => { const p = this.p.set(x, 0, z); m.contenir(p, 1); return Math.hypot(p.x - x, p.z - z) < 0.01 && !postes.some(q => Math.hypot(q.x - x, q.z - z) < 19) }, // un héraut se bat seul
    })
    const parId = new Map(m.souvenirs.map(s => [s.node.id, s]))
    this.creatures.limites(16, lave)
    this.creatures.peupler(this.nids, this.niveau, id => parId.get(id) ?? null)
    this.voiles = new Map(this.nids.filter(n => n.garde).map(n => [n.garde!, n]))
    this.herauts.peupler(m, postes, this.niveau, this.h.partie.d.herauts)
    m.scene.add(this.creatures.groupe, this.herauts.groupe, this.tirs.mesh, this.tirs.arcs, ...this.armes.objets)
    this.ajuster()
    this.ranger()
    this.reposer()
    this.grace = 1.5
  }
  /** Un duel demande de la place : pente, eau, arbres et roches comptent contre un endroit. */
  private defaut(x: number, z: number) {
    const m = this.monde!, t = m.terrain, h = t.hauteur(x, z), p = this.p
    if (h < NIVEAU_EAU + 0.35) return Infinity
    let d = 0
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 2 ? 4.5 : 9, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r, g = t.hauteur(qx, qz)
      d += Math.abs(g - h) * (r < 5 ? 0.5 : 0.26) + (g < NIVEAU_EAU ? 1.2 : 0)
      p.set(qx, 0, qz)
      m.contenir(p, 0.7)
      d += Math.min(1, Math.hypot(p.x - qx, p.z - qz)) * 0.8
    }
    return d
  }
  sortir() {
    this.creatures.groupe.removeFromParent()
    this.herauts.vider()
    this.herauts.groupe.removeFromParent()
    this.tirs.vider()
    this.tirs.mesh.removeFromParent()
    this.tirs.arcs.removeFromParent()
    for (const o of this.armes.objets) o.removeFromParent()
    this.verrou = null
    this.vue = null
    this.interrompre()
    this.general = null
    this.retour = null
    this.frole = this.contre = this.lourd = this.aiguise = this.course = 0
    this.fixe = this.echo = null
    this.jauge.vider()
    this.h.joueur.eveil.value = 0
    this.ralenti = this.clemence = 1
    this.alerte = false
    this.monde = null
  }
  /** Coupe le geste en cours, quel qu'il soit. */
  private interrompre() {
    this.coup = this.esquive = this.parade = this.gorgee = this.plongee = this.mise = null
    this.armes.trainer(false)
  }
  /** Pleine forme : nouveau monde, nouveau niveau ou retour après une défaite. */
  reposer() { this.vie = this.vieMax; this.influx = this.influxMax; this.depuisCoup = 99; this.h.partie.d.seve = this.seveMax }

  voile(id: string) { return this.voiles.has(id) }
  /** Où trouver les créatures d'un objectif de chasse. Si leurs nids sont tous vidés, ils se repeuplent. */
  chercher(espece: Espece | null, comp: string | null) {
    const convient = (n: Nid) => (!espece || n.espece === espece) && (!comp || n.comp === comp), l = this.creatures.habites().filter(convient)
    if (l.length) return l
    this.creatures.rappeler(convient)
    return this.nids.filter(convient)
  }
  /** Un adversaire nommé se bat contre le joueur : seule la sève soigne. */
  get duel() { return !!this.general?.actif || this.herauts.enDuel }
  get danger() { return this.duel ? 1 : this.creatures.danger }
  /** Niveau gagné : les ennemis suivent. */
  grandir() { this.creatures.niveau = this.niveau; this.herauts.niveau = this.niveau }
  /** En combat, les touches « agir » et « glisser » deviennent la parade et la sève. */
  get enCombat() { return this.alerte }
  get cible() { return this.verrou === null ? null : this.cibles.suivre(this.verrou) }
  /** Verrouille un général dès le début du combat. */
  fixer(id: number | null) { this.verrou = id; if (id !== null) this.degainer() }
  calmer() { this.creatures.calmer(); this.herauts.calmer() }
  /** Resserrement de la caméra pendant un coup de grâce, de 0 à 1. */
  get serre() { const t = this.mise?.t ?? -1; return t < 0 ? 0 : Math.min(1, t * 6) * Math.min(1, Math.max(0, (GRACE.duree - t) * 4)) }
  /** Recul de la caméra face à plus grand que soi, en mètres. */
  get champ() { const v = this.cible; return !v || v.espece in ESPECES ? 0 : v.espece in GENERAUX ? 3.2 : 1.3 }
  /** Ennemi à genoux, à portée d'un coup de grâce. */
  get achevable() { const p = this.h.joueur.position; return this.mise ? null : this.cibles.achever(p.x, p.z, GRACE.portee) }
  /** Arme à distance en main : la caméra se décale au-dessus de l'épaule. */
  get epaule() { return this.arme && this.type !== 'lame' }
  get occupe() { return this.chute }
  /** Cœur de Fièvre : sous un tiers de vie, les coups brûlent et soignent. */
  private get enFievre() { return this.vie < this.vieMax * FIEVRE.seuil && this.a('coeurFievre') }

  /* ── armes ── */
  private equiper(oui: boolean) {
    this.arme = oui
    this.h.joueur.enGarde = oui ? this.type : null
    this.armes.equiper(oui ? this.type : null, this.eclatArme(), !!this.equipement[this.type])
    if (oui) this.range = TENUE
  }
  /** Une arme trouvée brille de la couleur de sa zone, si l'équipement se montre. */
  private eclatArme() {
    const d = this.h.partie.d, o = this.h.prog.d.montrer ? porteA(d.sac, d.tenue, this.type) : null
    return o ? this.teinteArme.set(regionColor(o.zone)) : this.h.u.uEclatJoueur.value
  }
  private teinteArme = new THREE.Color()
  private ranger() { this.equiper(false) }
  private degainer() {
    this.range = TENUE
    if (this.arme) return
    this.equiper(true)
    this.h.joueur.trainee.eclat(this.armes.pointe(this.p), 10, 0.4)
  }
  changer(t: TypeArme) {
    if (t === this.type && this.arme) return
    // relais : changer d'arme juste après avoir touché lance aussitôt un coup de la nouvelle
    const relais = this.t - this.dernierCoup < RELAIS.fenetre && (this.t > this.finRelais || this.a('filAriane')) && t !== this.type && !this.mise && !this.esquive
    this.h.partie.d.arme = t
    this.h.partie.sauver()
    this.coup = null
    this.suite = 0
    this.equiper(true)
    if (relais && this.frapper(false, true)) {
      this.finRelais = this.t + RELAIS.pause
      if (this.sait('instinct25')) this.grace = Math.max(this.grace, TALENT.passe)
      this.attente = null
      this.jauge.beau('relais')
      this.h.joueur.trainee.eclat(this.armes.pointe(this.p), 26, 0.7)
      this.sons.jouer('relais')
      this.ui.marquer('Relais')
    } else this.sons.jouer('objet')
  }
  /** Couleur d'éclat changée dans l'atelier. */
  rhabiller() { this.equiper(this.arme) }

  /* ── intentions du joueur ── */
  private vouloir() {
    const c = this.h.cmd
    // la parade se joue à l'instant près : elle n'attend presque pas
    if (this.alerte && c.vient('agir')) this.attente = this.achevable ? { quoi: 'grace', fin: this.t + 0.5 } : { quoi: 'parade', fin: this.t + 0.1 }
    else if (this.alerte && c.vient('appel')) this.eveiller()
    else if (this.alerte && c.vient('glisser')) this.attente = { quoi: 'seve', fin: this.t + 0.4 }
    for (const q of ['esquive', 'pouvoir', 'attaque'] as const) if (c.vient(q)) { this.attente = { quoi: q, fin: this.t + 0.28 }; break }
    // garder le bouton enfoncé enchaîne les frappes
    if (!this.attente && c.tient('attaque') && (!this.coup || this.coup.t > this.coup.duree * 0.8)) this.attente = { quoi: 'attaque', fin: this.t + 0.1 }
    if (c.vient('viser')) this.verrouiller()
    ORDRE_ARMES.forEach((a, i) => { if (c.vient(`arme${i + 1}` as 'arme1')) this.changer(a) })
    if (c.vient('armeSuivante')) this.changer(ORDRE_ARMES[(ORDRE_ARMES.indexOf(this.type) + 1) % ORDRE_ARMES.length])
    const a = this.attente
    if (!a) return
    if (this.t > a.fin) { this.attente = null; return }
    if (a.quoi === 'esquive' ? this.esquiver() : a.quoi === 'parade' ? this.parer() : a.quoi === 'grace' ? this.achever() : a.quoi === 'seve' ? this.boire() : this.frapper(a.quoi === 'pouvoir')) this.attente = null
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
    return this.cibles.viser(p.x, p.z, this.h.lacet, 28, 0.9, oeil) ?? this.cibles.viser(p.x, p.z, this.h.lacet, 12, Math.PI, oeil)
  }

  /** Lance une frappe ; faux si le moment n'est pas venu (la demande reste en attente). */
  private frapper(pouvoir: boolean, relais = false) {
    if (this.esquive || this.gorgee || this.plongee || this.mise || this.lourd > 0 || this.h.glisse() || (this.coup && this.coup.t < this.coup.duree * 0.82)) return false
    const r = this.regle, j = this.h.joueur, p = j.position
    this.parade = null // une parade réussie s'enchaîne aussitôt sur un coup
    if (!pouvoir && !relais && this.plonger()) return true
    const cout = this.coutPouvoir
    if (pouvoir && this.influx < cout) { this.sons.jouer('refus'); this.ui.sansInflux(); return true }
    // au doigt, on ne peut pas viser en frappant : la première frappe verrouille la cible
    if (this.verrou === null && this.h.cmd.source === 'tactile') this.verrou = this.chercherCible()?.id ?? null
    const k = relais ? r.frappes.length - 1 : pouvoir || this.t > this.finSuite ? 0 : this.suite % r.frappes.length, f = pouvoir ? r.pouvoir : r.frappes[k]
    const vite = this.jauge.enEveil ? EVEIL.vitesse : 1, duree = f.duree / vite, impact = f.impact / vite, allonge = relais ? 5.5 : 2.6
    this.degainer()
    if (pouvoir) this.influx -= cout
    // vers la cible verrouillée, sinon vers ce que l'on regarde, sinon là où l'on marche
    const proche = this.type === 'lame'
    let v = this.cible
    // à la lame, une cible verrouillée hors de portée ne doit pas faire frapper dans le vide : ce qui est sous la main passe d'abord
    if (proche && (!v || Math.hypot(v.x - p.x, v.z - p.z) > f.portee + allonge)) v = this.cibles.viser(p.x, p.z, this.marche ?? this.h.lacet, f.portee + allonge, v ? 1.7 : 1.1) ?? v
    v ??= proche ? null : this.dansLeViseur() ?? (relais ? this.chercherCible() : null)
    const cap = v ? Math.atan2(v.x - p.x, v.z - p.z) : proche ? this.marche ?? this.h.lacet : this.h.lacet
    const d = v ? Math.hypot(v.x - p.x, v.z - p.z) : 0
    // à la lame, un relais fond sur la cible ; aux armes à distance, il recule en tirant
    const elan = pouvoir ? 0 : proche ? (v ? THREE.MathUtils.clamp(d - f.portee * 0.62, 0, allonge) : 0.5) : relais && v && d < 7 ? -3.2 : 0
    this.coup = { t: 0, duree, impact, k, pouvoir, relais, porte: false, cap, cible: v?.id ?? null, elan }
    this.suite = k + 1
    this.finSuite = this.t + duree + 0.5
    const gestes: Record<TypeArme, [Geste[], Geste]> = { lame: [['lame1', 'lame2', 'lame3'], 'tourbillon'], baton: [['sort'], 'floraison'], arbalete: [['tir'], 'trait'] }
    j.geste(pouvoir ? gestes[this.type][1] : gestes[this.type][0][k], duree, impact)
    if (pouvoir) this.sons.jouer('pouvoir')
    else if (proche) this.sons.jouer('coup', { force: k === 2 ? 1 : 0.8, hauteur: k })
    return true
  }
  private marche: number | null = null

  /** Créature sous le viseur, au centre de l'écran. */
  private dansLeViseur(): Visee | null {
    this.rayon.setFromCamera(CENTRE, this.h.camera)
    const { origin: o, direction: d } = this.rayon.ray, v = this.cibles.viser(o.x, o.z, Math.atan2(d.x, d.z), this.regle.projectile!.portee + 6, 0.11, o.y)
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
    const r = this.regle, p = this.h.joueur.position, f = c.pouvoir ? r.pouvoir : r.frappes[c.k], e = this.equipement, piece = e[this.type]
    let fort = (this.contre > 0 ? FROLE.force : 1) * (c.relais ? RELAIS.force : 1)
    const reponseMaitre = this.contre > 0 || c.relais
    if (this.contre > 0) { this.contre = 0; this.sons.jouer('contre') } // l'élan d'une esquive parfaite ne sert qu'une fois
    // l'élément vient du pouvoir, ou d'une pièce légendaire
    let element: Element | null = c.pouvoir ? r.pouvoir.element : c.relais && this.a('filAriane') ? 'foudre' : null
    if (piece === 'pointFinal' && this.aiguise > 0 && !c.pouvoir) { fort *= 1.9; element = 'brulure'; this.aiguise = 0 }
    if (piece === 'longueNuit' && !c.pouvoir && ++this.orbes % 3 === 0) element ??= 'givre'
    if (!piece && !c.pouvoir && this.habits.element[this.type] && ++this.orbes % CADENCE_ELEMENT === 0) element ??= this.habits.element[this.type]!
    if (this.enFievre) element ??= 'brulure'
    if (this.sait('raison5')) { if (c.pouvoir) this.fixe = element; else { element ??= this.fixe; this.fixe = null } }
    // Traqueur : un tir porte mieux de loin
    const loin = this.profil.classe === 'traqueur' && r.projectile && c.cible !== null ? this.cibles.suivre(c.cible) : null
    if (loin && Math.hypot(loin.x - p.x, loin.z - p.z) > TRAIT.loin.distance) fort *= TRAIT.loin.force
    const base = f.degats * (c.pouvoir ? this.force(this.type) / this.profil.arme[this.type] * this.profil.pouvoir : this.force(this.type)) * this.jauge.degats * fort
    const choc: Choc = { degats: Math.round(base * (0.93 + Math.random() * 0.14)), recul: f.recul, etourdit: c.pouvoir ? r.pouvoir.etourdit : 0.1, rupture: f.rupture * Math.min(fort, 1.7) + (c.relais ? RELAIS.rupture : 0), arme: this.type, element }
    if (this.gen?.general === 'maitre') choc.lectureMaitre = {
      id: ++this.serieMaitre, geste: reponseMaitre ? 'contre' : c.pouvoir ? 'feinte' : 'frappe',
    }
    if (r.projectile && f.demiAngle === 0) {
      const v = c.cible === null ? null : this.cibles.suivre(c.cible), depart = this.h.joueur.main ? this.armes.pointe(this.p) : this.p.copy(p).setY(p.y + 1.3), but = v ? this.q.set(v.x, v.y + v.haut * VISEE.haut, v.z) : this.pointVise(this.q)
      const baton = this.type === 'baton'
      const tir: Tir = { ...r.projectile, portee: f.portee, choc, perce: c.pouvoir, suit: baton ? 4.2 : 0.9, cible: c.cible, epais: baton ? 0.46 : c.pouvoir ? 0.42 : 0.26, scinde: piece === 'murmure' && !c.pouvoir }
      this.tirs.tirer(depart, but, tir)
      if (c.pouvoir && this.sait('raison20')) { const d = depart.clone(), b = but.clone(); this.echo = { t: 0.4, jouer: () => { this.tirs.tirer(d, b, { ...tir, choc: this.demi(choc) }); this.sons.jouer('tir', { force: 0.6 }) } } }
      if (piece === 'centReponses' && !c.pouvoir) for (const a of [-0.15, 0.15]) {
        const dx = but.x - depart.x, dz = but.z - depart.z, co = Math.cos(a), si = Math.sin(a)
        this.tirs.tirer(depart, this.r.set(depart.x + dx * co - dz * si, but.y, depart.z + dx * si + dz * co), { ...tir, choc: { ...choc, degats: Math.round(choc.degats * 0.5), rupture: choc.rupture * 0.5 }, suit: 0, cible: null })
      }
      this.tirs.eclair(depart, baton ? 0.75 : c.pouvoir ? 0.8 : 0.5)
      this.sons.jouer(baton ? 'sort' : 'tir')
      if (!baton) this.h.secouer(c.pouvoir ? 0.28 : 0.12)
      return
    }
    const t = this.cibles.frapper({ ...choc, x: p.x, y: p.y, z: p.z, cap: c.cap, portee: f.portee, demiAngle: f.demiAngle })
    // La Dernière Version : le dernier coup de l'enchaînement part en onde tranchante
    if (piece === 'derniereVersion' && !c.pouvoir && c.k === r.frappes.length - 1) {
      this.p.set(p.x + Math.sin(c.cap) * 1.4, p.y + 0.8, p.z + Math.cos(c.cap) * 1.4)
      this.tirs.tirer(this.p, this.q.set(p.x + Math.sin(c.cap) * 9, p.y + 0.8, p.z + Math.cos(c.cap) * 9), { choc: { ...choc, degats: Math.round(choc.degats * 0.7), rupture: choc.rupture * 0.6 }, vitesse: 21, rayon: 1.2, portee: 17, perce: true, suit: 0, cible: null, epais: 1.5, vague: true })
      this.sons.jouer('contre', { force: 0.7 })
    }
    if (c.pouvoir) {
      // onde visible au sol autour du joueur
      for (let i = 0; i < 3; i++) setTimeout(() => this.h.joueur.poserPas(p.x, p.z, p.y), i * 70)
      this.h.joueur.trainee.eclat(this.p.set(p.x, p.y + 0.5, p.z), 44, f.portee * 0.5)
      this.h.secouer(0.22)
      if (this.sait('raison20')) this.echo = { t: 0.5, jouer: () => {
        const demi = this.demi(choc), l = this.cibles.frapper({ ...demi, x: p.x, y: p.y, z: p.z, cap: 0, portee: f.portee, demiAngle: Math.PI })
        this.h.joueur.poserPas(p.x, p.z, p.y)
        this.sons.jouer('contre', { force: 0.6 })
        if (l.length) this.toucher(l, false, demi)
      } }
    }
    if (t.length) this.toucher(t, true, choc)
  }
  /** Écho : le même choc, moitié moins fort. */
  private demi(c: Choc): Choc { return { ...c, degats: Math.max(1, Math.round(c.degats * TALENT.echo)), rupture: c.rupture * TALENT.echo } }

  /** Des coups ont porté : nombres, élan, éléments, et ce que les pièces légendaires en tirent. */
  private toucher(l: Touche[], melee: boolean, c: Choc) {
    for (const t of l) {
      this.ui.degats(t.x, t.y + 0.4, t.z, t.degats, t.mort || t.fort ? 'fort' : t.faible ? 'faible' : '')
      this.h.joueur.trainee.eclat(this.p.set(t.x, t.y, t.z), 9, 0.35)
      this.vue = { id: t.id, fin: this.t + 3 }
    }
    if (c.arme) {
      this.dernierCoup = this.t
      this.jauge.frapper(c.arme + (c.element ?? ''))
      if (c.element && c.etourdit > 0.3) this.jauge.beau('pouvoir')
      const soin = (this.jauge.enEveil ? EVEIL.vie : 0) + (this.enFievre ? FIEVRE.vie : 0)
      if (soin) this.vie = Math.min(this.vieMax, this.vie + this.vieMax * soin)
      this.influx = Math.min(this.influxMax, this.influx + 0.8 * this.jauge.influx + (this.a('longueNuit') && l.some(t => this.cibles.suivre(t.id)?.element === 'givre') ? 4 : 0))
    }
    // les suites viennent après : elles frappent à leur tour
    for (const t of l) {
      if (t.fusion) this.fondre(t, c)
      else if (c.element === 'foudre') this.foudroyer(t, c)
    }
    this.cote('touche', l[0].x, l[0].z, l.some(t => t.mort) ? 1 : 0.8)
    this.range = TENUE
    // l'image se fige un instant : le coup pèse
    if (melee) { this.gel = l.some(t => t.mort) ? 0.085 : 0.05; this.h.secouer(0.12) }
  }

  /** Murmure : l'orbe se divise en deux, vers d'autres ennemis s'il y en a. */
  private diviser(t: Touche[], p: THREE.Vector3, tir: Tir) {
    const vus = t.map(x => x.id), autres = this.cibles.autour(p.x, p.z, 13).filter(v => !vus.includes(v.id)), cap = Math.atan2(p.x - this.h.joueur.position.x, p.z - this.h.joueur.position.z), depart = p.clone()
    for (const k of [0, 1]) {
      const v = autres[k] ?? autres[0] ?? null, a = cap + (k ? 0.9 : -0.9)
      this.tirs.tirer(depart, v ? this.q.set(v.x, v.y + v.haut * 0.6, v.z) : this.q.set(p.x + Math.sin(a) * 5, p.y + 0.4, p.z + Math.cos(a) * 5), { ...tir, choc: { ...tir.choc, degats: Math.max(1, Math.round(tir.choc.degats * 0.5)), rupture: tir.choc.rupture * 0.5, element: null }, portee: 12, cible: v?.id ?? null, suit: 7, epais: 0.32, scinde: false, sauf: vus[0] })
    }
  }

  /** Deux éléments se rencontrent sur un ennemi. */
  private fondre(t: Touche, c: Choc) {
    const F = FUSIONS[t.fusion!]
    this.ui.fusion(t.x, t.y + 0.9, t.z, F.nom, t.fusion!)
    this.jauge.beau('fusion')
    if (this.sait('raison10')) this.influx = Math.min(this.influxMax, this.influx + TALENT.fusion)
    const rayon = Math.max(F.rayon, this.sait('raison25') ? FUSIONS.embrasement.rayon : 0.3)
    this.tirs.eclair(this.p.set(t.x, t.y, t.z), F.rayon ? 3.4 : 2.2)
    this.h.joueur.trainee.eclat(this.p, F.rayon ? 60 : 34, F.rayon ? F.rayon * 0.45 : 0.9)
    this.h.secouer(F.rayon ? 0.3 : 0.2)
    this.cote('fusion', t.x, t.z, 1, t.fusion === 'thermique' ? 0 : t.fusion === 'embrasement' ? -2 : 2)
    if (t.fusion !== 'thermique') for (let i = 0; i < 3; i++) this.tirs.foudroyer(t.x + (i - 1) * 1.6, t.y + 6, t.z + (i % 2) - 0.5, t.x, t.y, t.z)
    for (const q of this.cibles.percuter(t.x, t.y, t.z, rayon, { degats: Math.round(c.degats * F.degats), recul: F.rayon ? 4 : 1, etourdit: F.etourdit, rupture: F.rupture, arme: null, element: null })) this.ui.degats(q.x, q.y + 0.9, q.z, q.degats, 'fusion')
  }
  /** La foudre saute d'un ennemi à ses voisins. */
  private foudroyer(t: Touche, c: Choc) {
    const l = this.cibles.autour(t.x, t.z, FOUDRE.portee).filter(v => v.id !== t.id).slice(0, 3)
    if (!l.length) this.tirs.foudroyer(t.x + 0.6, t.y + 5, t.z, t.x, t.y, t.z)
    this.cote('foudre', t.x, t.z, 0.8)
    for (const v of l) {
      const y = v.y + v.haut * 0.5
      this.tirs.foudroyer(t.x, t.y, t.z, v.x, y, v.z)
      for (const q of this.cibles.percuter(v.x, y, v.z, 0.15, { degats: Math.max(1, Math.round(c.degats * FOUDRE.part)), recul: 0.6, etourdit: 0.25, rupture: c.rupture * 0.4, arme: null, element: null })) this.ui.degats(q.x, q.y + 0.4, q.z, q.degats, 'fusion')
    }
  }

  /* ── coup de grâce et Éveil ── */
  private achever() {
    if (this.esquive || this.plongee || this.lourd > 0 || this.h.glisse()) return false
    const v = this.achevable
    if (!v) return true // il s'est relevé entre-temps
    this.interrompre()
    const j = this.h.joueur, p = j.position, cap = Math.atan2(v.x - p.x, v.z - p.z), d = v.rayon + (this.type === 'lame' ? 1.15 : 1.5)
    this.mise = { t: 0, id: v.id, porte: false, x: v.x - Math.sin(cap) * d, z: v.z - Math.cos(cap) * d, cap }
    this.verrou = v.id
    this.degainer()
    j.cap = cap
    j.geste(GESTES_GRACE[this.type], GRACE.duree, GRACE.impact)
    this.sons.jouer('arme')
    return true
  }
  private porterGrace(m: { id: number; cap: number }) {
    const v = this.cibles.suivre(m.id), j = this.h.joueur
    this.jauge.beau('grace')
    this.vie = Math.min(this.vieMax, this.vie + this.vieMax * GRACE.vie)
    this.influx = Math.min(this.influxMax, this.influx + GRACE.influx)
    this.h.secouer(0.5)
    this.sons.jouer('grace')
    this.ui.marquer('Coup de grâce')
    if (!v) return
    const y = v.y + v.haut * 0.55, c: Choc = { degats: Math.round(GRACE.degats * this.force(this.type) * this.jauge.degats), recul: 3, etourdit: 0, rupture: 0, arme: this.type, element: ARMES[this.type].pouvoir.element, grace: true }
    const x = v.x, z = v.z, sol = v.y
    this.tirs.eclair(this.p.set(x, y, z), 3)
    j.trainee.eclat(this.p, 70, 1.4)
    for (let i = 0; i < 3; i++) setTimeout(() => j.poserPas(x, z, sol), i * 80)
    const t = this.cibles.percuter(x, y, z, 0.2, c)
    if (t.length) this.toucher(t, false, c)
    if (this.sait('instinct20')) for (const q of this.cibles.autour(x, z, TALENT.onde.portee)) {
      if (q.id === m.id) continue
      for (const w of this.cibles.percuter(q.x, q.y + q.haut * 0.5, q.z, 0.15, { degats: Math.round(c.degats * TALENT.onde.part), recul: 5, etourdit: 0.6, rupture: 10, arme: null, element: null })) this.ui.degats(w.x, w.y + 0.4, w.z, w.degats, 'fusion')
    }
    this.gel = 0.16
  }
  /** Élan plein : quelques secondes où tout va plus vite et plus fort. */
  private eveiller() {
    if (!this.jauge.eveiller()) { if (!this.jauge.enEveil) { this.sons.jouer('refus'); this.ui.sansElan() } return }
    const j = this.h.joueur, p = j.position, s = EVEIL.souffle
    this.degainer()
    this.grace = Math.max(this.grace, 0.6)
    this.gel = 0.14
    this.h.secouer(0.45)
    j.geste('eveil', 0.7)
    for (let i = 0; i < 4; i++) setTimeout(() => j.poserPas(p.x, p.z, p.y), i * 70)
    j.trainee.eclat(this.p.set(p.x, p.y + 1, p.z), 90, 1.6)
    this.tirs.eclair(this.p, 4)
    this.sons.jouer('eveil')
    this.ui.marquer('Éveil')
    if (this.sait('memoire30')) { this.vie = Math.min(this.vieMax, this.vie + this.vieMax * TALENT.eveil); this.ui.soin() }
    const c: Choc = { degats: Math.round(s.degats * puissance(this.niveau)), recul: s.recul, etourdit: s.etourdit, rupture: s.rupture, arme: null, element: null }
    const t = this.cibles.frapper({ ...c, x: p.x, y: p.y, z: p.z, cap: 0, portee: s.portee, demiAngle: Math.PI })
    if (t.length) this.toucher(t, false, c)
  }

  private esquiver() {
    if (this.esquive || this.plongee || this.mise || this.lourd > 0 || this.t < this.finEsquive + (this.sait('instinct5') ? 0 : ESQUIVE.pause) || this.h.glisse() || !this.h.auSol()) return false
    const cout = ESQUIVE.cout * this.profil.esquive * (this.sait('instinct5') && this.t < this.finEsquive + 0.6 ? 0.5 : 1)
    if (this.influx < cout) { this.sons.jouer('refus'); this.ui.sansInflux(); return true }
    this.influx -= cout
    const j = this.h.joueur, v = this.cible
    // sans direction, on recule
    const cap = this.marche ?? j.cap + Math.PI, face = v ? Math.atan2(v.x - j.position.x, v.z - j.position.z) : this.marche === null ? j.cap : cap, e = tourner(cap - face)
    this.interrompre() // l'esquive coupe tout, même une gorgée de sève
    this.esquive = { t: 0, x: Math.sin(cap), z: Math.cos(cap), frole: false }
    this.aiguise = AIGUISE
    j.cap = face
    j.geste(Math.abs(e) < 0.8 ? 'esquiveAvant' : Math.abs(e) > 2.35 ? 'esquiveArriere' : e > 0 ? 'esquiveGauche' : 'esquiveDroite', ESQUIVE.duree)
    j.trainee.eclat(j.position, 14, 0.5)
    this.sons.jouer('esquive')
    return true
  }

  /* ── parade, sève, plongée ── */
  private parer() {
    if (this.esquive || this.parade || this.gorgee || this.plongee || this.mise || this.lourd > 0 || this.h.glisse() || this.t < this.finParade + PARADE.pause) return false
    const j = this.h.joueur, v = this.cible ?? this.cibles.viser(j.position.x, j.position.z, this.h.lacet, 12, Math.PI)
    // marteler la touche réduit la marge : la parade récompense celui qui regarde
    const presse = this.t < this.finParade + PARADE.pause + 0.35
    this.interrompre()
    this.parade = { t: 0, parfaite: PARADE.parfaite * (presse ? 0.5 : 1) * (this.jauge.enEveil ? EVEIL.parade : 1) * this.profil.parade }
    this.degainer()
    if (v) j.cap = Math.atan2(v.x - j.position.x, v.z - j.position.z)
    j.geste('parade', PARADE.duree)
    this.sons.jouer('garde', { force: 0.5 })
    return true
  }

  private boire() {
    if (this.esquive || this.parade || this.gorgee || this.plongee || this.mise || this.lourd > 0 || this.h.glisse() || (this.coup && this.coup.t < this.coup.duree * 0.82)) return false
    const d = this.h.partie.d
    if (d.seve <= 0) { this.sons.jouer('refus'); this.ui.sansSeve(); return true }
    if (this.vie >= this.vieMax) { this.sons.jouer('refus'); return true }
    this.interrompre()
    this.gorgee = { t: 0, bue: false }
    this.h.joueur.geste('boire', SEVE.duree)
    this.sons.jouer('boire')
    return true
  }

  /** L'Onde : frapper en l'air fait retomber droit, l'arme la première. */
  private plonger() {
    const p = this.h.joueur.position
    if (!this.h.partie.d.dons.includes('onde') || this.h.auSol() || p.y - this.monde!.terrain.hauteur(p.x, p.z) < 1) return false
    this.interrompre()
    this.degainer()
    this.plongee = { y0: p.y, t: 0 }
    this.h.joueur.geste('plonge', 0.9)
    this.sons.jouer('coup', { force: 1, hauteur: 0 })
    return true
  }
  private ecraser() {
    const j = this.h.joueur, p = j.position, k = Math.min(1, (this.plongee!.y0 - p.y) / ONDE.hauteurPleine), portee = ONDE.portee * (0.7 + 0.3 * k)
    this.plongee = null
    this.lourd = ONDE.pause * 0.7
    for (let i = 0; i < 3; i++) setTimeout(() => j.poserPas(p.x, p.z, p.y), i * 70)
    j.trainee.eclat(this.p.set(p.x, p.y + 0.3, p.z), 60, portee * 0.5)
    this.h.secouer(0.3 + 0.2 * k)
    this.sons.jouer('onde', { force: 0.7 + 0.3 * k })
    const c: Choc = { degats: Math.round(ONDE.degats * puissance(this.niveau) * this.jauge.degats * (0.6 + 0.8 * k)), recul: ONDE.recul, etourdit: ONDE.etourdit, rupture: ONDE.rupture, arme: null, element: null }
    const t = this.cibles.frapper({ ...c, x: p.x, y: p.y, z: p.z, cap: 0, portee, demiAngle: Math.PI })
    if (t.length) this.toucher(t, true, c)
  }

  /* ── coups reçus ── */
  /** Tout ce qui frappe le joueur passe ici ; la réponse dit à l'attaquant ce qu'il en a fait. */
  private recevoir(c: CoupRecu): Reaction {
    if (this.chute || this.mise || this.grace > 0 || this.h.glisse()) return 'rien'
    if (this.esquive && this.esquive.t < ESQUIVE.intouchable) { this.froler(); return 'esquive' }
    const q = this.parade
    if (q && c.parable) {
      if (q.t <= q.parfaite) { this.renvoyer(c); return 'pare' }
      this.encaisser(c, PARADE.amorti)
      return 'garde'
    }
    this.encaisser(c, 1)
    return 'touche'
  }
  /** Coup frôlé pendant une esquive : le monde ralentit, et le prochain coup portera plus fort. */
  private froler() {
    if (this.esquive!.frole) return
    this.esquive!.frole = true
    this.frole = FROLE.duree * (this.a('sablier') ? 1.9 : 1)
    this.contre = FROLE.contre + (this.a('sablier') ? 0.9 : 0)
    this.influx = Math.min(this.influxMax, this.influx + FROLE.influx)
    this.jauge.beau('frole')
    this.sons.jouer('frole')
    this.h.joueur.trainee.eclat(this.h.joueur.position, 20, 0.7)
  }
  /** Parade parfaite : le coup repart d'où il vient, et l'on peut frapper aussitôt. */
  private renvoyer(c: CoupRecu) {
    const j = this.h.joueur, main = j.main ? this.armes.pointe(this.p) : this.p.copy(j.position).setY(j.position.y + 1.3)
    this.parade = null
    this.finParade = -9
    this.grace = Math.max(this.grace, 0.25)
    this.gel = 0.1
    this.influx = Math.min(this.influxMax, this.influx + PARADE.influx)
    this.tirs.eclair(main, 1.5)
    j.trainee.eclat(main, 30, 0.8)
    this.h.secouer(0.2)
    this.sons.jouer('parade')
    this.jauge.beau('parade')
    if (this.profil.classe === 'duelliste' && this.vie < this.vieMax) { this.vie = Math.min(this.vieMax, this.vie + this.vieMax * TRAIT.parade); this.ui.soin() }
    if (this.sait('instinct10')) this.contre = Math.max(this.contre, FROLE.contre)
    if (this.type === 'lame' && this.a('contretemps')) this.entailler(c.x, c.z)
  }
  /** Contretemps : trois entailles fantômes répondent à une parade parfaite. */
  private entailler(x: number, z: number) {
    const p = this.h.joueur.position, id = this.cibles.viser(p.x, p.z, Math.atan2(x - p.x, z - p.z), 11, 0.9)?.id ?? null, monde = this.monde
    const choc: Choc = { degats: Math.round(9 * this.force('lame') * this.jauge.degats), recul: 0.5, etourdit: 0.1, rupture: 5, arme: 'lame', element: null }
    for (let i = 0; i < 3; i++) setTimeout(() => {
      if (this.monde !== monde || this.chute) return
      const b = id === null ? null : this.cibles.suivre(id), cap = (b ? Math.atan2(b.x - p.x, b.z - p.z) : Math.atan2(x - p.x, z - p.z)) + (i - 1) * 0.12
      this.tirs.tirer(new THREE.Vector3(p.x, p.y + 0.9, p.z), new THREE.Vector3(p.x + Math.sin(cap) * 6, p.y + 0.9, p.z + Math.cos(cap) * 6), { choc, vitesse: 30, rayon: 0.9, portee: 12, perce: true, suit: 0, cible: null, epais: 1.1, vague: true })
      this.sons.jouer('coup', { force: 0.7, hauteur: 2 + i })
    }, 90 + i * 110)
  }
  /** Une créature ou un général tombe à genoux : c'est le moment de frapper. */
  rompre(x: number, y: number, z: number) {
    this.h.joueur.trainee.eclat(this.p.set(x, y, z), 60, 1.6)
    this.cote('rupture', x, z)
    this.gel = 0.12
    this.h.secouer(0.35)
  }

  private encaisser(c: CoupRecu, garde: number) {
    if (garde === 1 && this.sait('memoire20') && this.t > this.finGarde) {
      // Souvenir gardien : ce coup-là ne compte pas
      const j = this.h.joueur.position
      this.finGarde = this.t + TALENT.garde
      this.grace = 0.5
      this.h.joueur.trainee.eclat(this.p.set(j.x, j.y + 1, j.z), 50, 1)
      this.sons.jouer('garde')
      this.ui.marquer('Souvenir gardien')
      return
    }
    const mur = this.profil.classe === 'rempart' && this.vie < this.vieMax * TRAIT.mur.seuil ? TRAIT.mur.part : 1
    const degats = Math.max(1, Math.round(c.degats * garde * this.clemence * mur * (1 - this.profil.resistance))), pare = garde < 1
    const p = this.h.joueur.position, dx = p.x - c.x, dz = p.z - c.z, d = Math.max(0.1, Math.hypot(dx, dz)), part = degats / this.vieMax
    this.vie = Math.max(0, this.vie - degats)
    if (!pare) this.jauge.perdre()
    if (this.vie <= 0 && this.a('pageArrachee') && this.t > this.finPage) {
      // Page Arrachée : le coup fatal laisse debout
      this.finPage = this.t + PAGE.repos
      this.vie = this.vieMax * PAGE.vie
      this.grace = 1.4
      this.gel = 0.2
      this.h.joueur.trainee.eclat(this.p.set(p.x, p.y + 1, p.z), 80, 1.2)
      this.h.secouer(0.5)
      this.sons.jouer('seve')
      this.ui.marquer('La page vous retient')
      return
    }
    this.depuisCoup = 0
    this.grace = pare ? 0.3 : 0.5
    this.ui.blesse(part * 2.5)
    this.h.secouer(0.25 + part)
    this.h.pousser((dx / d) * (6 + part * 30), (dz / d) * (6 + part * 30), c.lance ?? 0)
    this.sons.jouer(pare ? 'garde' : 'blesse', { force: 0.7 + part })
    this.degainer()
    // un coup lourd interrompt le geste en cours ; la sève se renverse au moindre choc, sans être perdue
    if (!pare && !this.jauge.enEveil && (part > 0.12 || !this.coup) && !(this.gorgee && this.sait('memoire5'))) { this.interrompre(); this.h.joueur.geste('touche', 0.4) }
    if (this.vie <= 0) this.tomber(c.de)
  }

  private tomber(de: Adversaire) {
    this.chute = true
    this.interrompre()
    this.verrou = null
    this.frole = this.contre = 0
    this.jauge.vider()
    this.h.partie.d.chutes++
    this.h.partie.sauver()
    this.h.joueur.tomber()
    this.sons.jouer('defaite')
    const nom = this.nomDe(de)
    this.calmer()
    this.on.defaite(de)
    void this.h.reapparaitre(() => {
      this.reposer()
      this.ranger()
      this.chute = false
      this.grace = 2
      this.h.joueur.relever()
      this.sons.jouer('retour')
      this.h.hud.noter(`${nom} a eu raison de vous. La dernière synapse vous ramène : rien n’est perdu.`)
    }, this.retour)
  }

  private nomDe(a: Adversaire) { return a in ESPECES ? `${a === 'mirage' ? 'Un' : 'Une'} ${ESPECES[a as Espece].nom.toLowerCase()}` : a in GENERAUX ? GENERAUX[a as General].nom : this.herauts.adversaire ? this.herauts.nomDe(this.herauts.adversaire.id) : 'Un héraut' }

  /* ── déplacement ── */
  /** Consulté par le jeu avant de déplacer le joueur. `dx, dz` : direction voulue dans le monde. */
  mouvement(dx: number, dz: number): Elan {
    const e = this.elan
    e.frein = 1
    e.cap = null
    e.impose = null
    e.chute = 0
    this.marche = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : null
    if (this.chute || this.lourd > 0) { e.frein = 0; return e }
    if (this.mise) {
      // se place devant l'ennemi à genoux, puis ne bouge plus
      const m = this.mise, p = this.h.joueur.position, reste = GRACE.impact * 0.75 - m.t, k = reste > 0.02 ? 1 / reste : 0, v = Math.hypot(m.x - p.x, m.z - p.z) * k, b = v > 16 ? 16 / v : 1
      e.frein = 0
      e.cap = m.cap
      e.impose = { x: (m.x - p.x) * k * b, z: (m.z - p.z) * k * b }
      return e
    }
    e.frein = (this.jauge.enEveil ? EVEIL.vitesse : 1) * (this.course > 0 ? TALENT.vitesse : 1)
    if (this.plongee) { e.chute = ONDE.vitesse; e.frein = 0.3; return e }
    if (this.esquive) {
      // départ vif, fin amortie : l'intégrale donne exactement la distance voulue
      const s = this.esquive.t / ESQUIVE.duree, v = (ESQUIVE.distance / ESQUIVE.duree) * 1.5 * Math.max(0, 1 - s * s)
      e.impose = { x: this.esquive.x * v, z: this.esquive.z * v }
      e.cap = this.h.joueur.cap
      return e
    }
    if (this.parade) { e.frein = 0.16; e.cap = this.h.joueur.cap; return e }
    if (this.gorgee) { e.frein = this.a('gourde') ? 1 : 0.42; return e }
    const c = this.coup
    if (c) {
      e.cap = c.cap
      e.frein = this.type === 'lame' ? 0.34 : 0.5
      if (Math.abs(c.elan) > 0.05 && c.t < c.impact) { const v = (c.elan / c.impact) * 0.95; e.impose = { x: Math.sin(c.cap) * v, z: Math.cos(c.cap) * v } }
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
    // le monde ralentit d'un coup et revient en douceur
    this.frole = Math.max(0, this.frole - dt)
    this.contre = Math.max(0, this.contre - dt)
    this.lourd = Math.max(0, this.lourd - dt)
    this.aiguise = Math.max(0, this.aiguise - dt)
    this.course = Math.max(0, this.course - dt)
    const lent = this.mise ? GRACE.lent : this.frole > 0 ? FROLE.vitesse : 1
    this.ralenti += (lent - this.ralenti) * Math.min(1, dt * (lent < 1 ? 30 : 7))
    if (this.ralenti > 0.99) this.ralenti = 1
    const avant = this.alerte
    this.alerte = this.alerte ? this.danger > 0.05 || this.verrou !== null : this.danger > 0.12
    if (this.alerte && !avant) this.jauge.entrer()
    if (!fige) this.jauge.maj(dt)
    const ev = this.h.joueur.eveil
    ev.value += ((this.jauge.enEveil ? 1 : 0) - ev.value) * Math.min(1, dt * 6)
    if (!fige && !this.chute) this.vouloir()
    const mi = this.mise
    if (mi) {
      mi.t += dt
      if (!mi.porte && mi.t >= GRACE.impact) { mi.porte = true; this.porterGrace(mi) }
      if (mi.t >= GRACE.duree) { if (this.mise === mi) this.mise = null; this.grace = Math.max(this.grace, 0.35) }
    }
    const g = this.gorgee
    if (g && (g.t += dt) >= SEVE.effet && !g.bue) {
      g.bue = true
      this.h.partie.d.seve--
      this.h.partie.sauver()
      this.vie = Math.min(this.vieMax, this.vie + Math.round(this.vieMax * SEVE.part * this.profil.soin))
      if (this.sait('memoire25')) {
        const s = TALENT.seve, choc: Choc = { degats: Math.round(s.degats * puissance(this.niveau)), recul: s.recul, etourdit: s.etourdit, rupture: s.rupture, arme: null, element: null }
        const l = this.cibles.frapper({ ...choc, x: p.x, y: p.y, z: p.z, cap: 0, portee: s.portee, demiAngle: Math.PI })
        this.h.joueur.poserPas(p.x, p.z, p.y)
        if (l.length) this.toucher(l, false, choc)
      }
      this.h.joueur.trainee.eclat(this.p.copy(p).setY(p.y + 1.1), 46, 0.8)
      this.sons.jouer('seve')
      this.ui.soin()
    }
    if (g && g.t >= SEVE.duree) this.gorgee = null
    if (this.parade && (this.parade.t += dt) >= PARADE.duree) { this.parade = null; this.finParade = this.t }
    if (this.plongee && ((this.plongee.t += dt) > 2.5 || this.h.auSol())) { if (this.plongee.t > 2.5) this.plongee = null; else this.ecraser() }
    if (this.esquive && (this.esquive.t += dt) >= ESQUIVE.duree) { this.esquive = null; this.finEsquive = this.t }
    const c = this.coup
    if (c) {
      c.t += dt
      if (this.type !== 'arbalete') this.armes.trainer(c.t > c.impact - 0.12 && c.t < c.impact + (c.pouvoir || c.relais ? 0.3 : 0.12))
      const v = c.cible === null ? null : this.cibles.suivre(c.cible)
      if (v && !c.porte) c.cap = Math.atan2(v.x - p.x, v.z - p.z) // reste tourné vers une cible qui bouge
      if (!c.porte && c.t >= c.impact) this.porter(c)
      if (c.t >= c.duree && this.coup === c) { this.coup = null; this.armes.trainer(false) }
    }
    if (!fige) {
      this.grace = Math.max(0, this.grace - dt)
      this.creatures.tenir = this.duel
      this.creatures.maj(dt * this.ralenti, this.proie, this.h.camera)
      this.herauts.maj(dt * this.ralenti, this.proie, this.h.camera)
      if (!this.esquive) this.herauts.ecarter(p)
      this.tirs.maj(dt, this.cibles, (x, z) => m.terrain.hauteur(x, z))
      if (this.echo && (this.echo.t -= dt) <= 0) { const e = this.echo; this.echo = null; if (!this.chute) e.jouer() }
      if (this.alerte && !this.chute && this.sait('memoire15') && this.t > this.finOrbe) this.epauler()
      this.puiser()
      this.depuisCoup += dt
      const calme = this.danger < 0.05
      // face à un général, seule la sève soigne
      if (!this.chute && !this.duel && this.depuisCoup > REGEN.repos) this.vie = Math.min(this.vieMax, this.vie + REGEN.vie * (calme ? 2.4 : 1) * dt)
      else if (this.duel && !this.chute && this.sait('memoire10') && this.vie < this.vieMax / 3) this.vie = Math.min(this.vieMax / 3, this.vie + this.vieMax * TALENT.souffle * dt)
      this.influx = Math.min(this.influxMax, this.influx + (calme ? REGEN.influx : REGEN.influxCombat * this.jauge.influx) * this.profil.regen * dt)
      if (!calme) this.range = TENUE
      else if (this.arme && this.verrou === null && (this.range -= dt) <= 0) this.ranger()
    } else this.grace = Math.max(this.grace, 0.8)
    // cible morte ou trop loin : on passe à la plus proche, sinon on relâche
    if (this.verrou !== null) {
      const v = this.cibles.suivre(this.verrou)
      if (!v || Math.hypot(v.x - p.x, v.z - p.z) > LACHE) this.verrou = this.cibles.viser(p.x, p.z, this.h.lacet, 14, Math.PI, p.y + 1.3)?.id ?? null
    }
    this.h.joueur.viser(this.epaule && this.type === 'arbalete' && !this.esquive && !this.parade && !this.gorgee && !this.plongee && !this.mise, -this.h.tangage * 0.8)
    this.armes.attacher(this.h.joueur.main) // l'os change avec la silhouette
    this.armes.maj(dt)
    this.afficher(fige || this.chute)
  }
  private afficher(masque: boolean) {
    const v = this.cible ?? (this.vue && this.t < this.vue.fin ? this.cibles.suivre(this.vue.id) : null) ?? this.herauts.adversaire
    const rang = !v || v.espece in ESPECES ? '' : v.espece in GENERAUX ? 'general' : 'heraut'
    this.ui.ennemi(masque ? null : v, !v ? '' : rang === '' ? ESPECES[v.espece as Espece].nom : rang === 'general' ? GENERAUX[v.espece as General].nom : this.herauts.nomDe(v.id), this.verrou !== null, rang)
    const h = this.herauts.adversaire
    if (!this.general?.actif) this.ui.duel(h && !masque ? { nom: this.herauts.nomDe(h.id), titre: this.herauts.titreDe(h.id), vie: h.vie / h.vieMax, seuils: [HERAUT.phase], rupture: h.rupture, genou: h.rupture >= 1, heraut: true, faible: h.faible, element: h.element } : null)
    this.ui.seve(this.h.partie.d.seve, this.seveMax)
    this.ui.elan(this.jauge.part, this.jauge.palier, this.jauge.enEveil, this.alerte || this.jauge.part > 0.02)
    this.ui.frole(1 - this.ralenti, this.contre > 0)
    this.ui.mire(!masque && this.epaule && this.verrou === null, !masque && this.epaule && !!this.dansLeViseur())
    this.ui.armes(this.type, this.influx >= this.coutPouvoir, this.arme)
  }

  /** Compagnon éveillé : il tire sur la cible, ou sur ce qui est le plus proche. */
  private epauler() {
    const T = TALENT.compagnon, p = this.h.joueur.position, v = this.cible ?? this.cibles.autour(p.x, p.z, T.portee).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
    if (!v || Math.hypot(v.x - p.x, v.z - p.z) > T.portee) return
    this.finOrbe = this.t + T.delai
    const depart = this.p.copy(this.h.compagnon.groupe.position)
    this.tirs.tirer(depart, this.q.set(v.x, v.y + v.haut * VISEE.haut, v.z), { choc: { ...NEUTRE, degats: Math.round(T.degats * puissance(this.niveau)), rupture: 2 }, vitesse: 26, rayon: 0.5, portee: 24, perce: false, suit: 5, cible: v.id, epais: 0.3 })
    this.tirs.eclair(depart, 0.4)
    this.sons.jouer('sort', { force: 0.4 })
  }

  /** Les portails et le grand tronc rendent la sève. */
  private puiser() {
    const d = this.h.partie.d, p = this.h.joueur.position, m = this.monde!
    if (d.seve >= this.seveMax || this.alerte || this.chute) return
    if (Math.hypot(p.x, p.z) > 12 && !m.portails.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 7)) return
    d.seve = this.seveMax
    this.h.partie.sauver()
    this.h.joueur.trainee.eclat(this.p.copy(p).setY(p.y + 1), 30, 0.7)
    this.sons.jouer('seve')
    this.h.hud.noter('La sève remonte : vos soins sont de nouveau pleins')
  }

  /** Son placé autour du joueur, selon la caméra. */
  cote(s: Son, x: number, z: number, force = 1, hauteur = 0) {
    const p = this.h.joueur.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), l = this.h.lacet
    this.sons.jouer(s, { force, hauteur, cote: d < 0.5 ? 0 : THREE.MathUtils.clamp((-Math.cos(l) * dx + Math.sin(l) * dz) / d, -1, 1) * 0.8, loin: Math.min(1, d / 40) })
  }

  dispose() {
    this.sortir()
    void this.h.joueur.armer(false)
    this.creatures.dispose()
    this.herauts.dispose()
    this.armes.dispose()
    this.tirs.dispose()
  }
}
