/* Chef d'orchestre du mode Aventure : il relie quêtes, Voix, repères, expérience et interface au monde exploré.
   Chargé à la demande : en balade, rien de tout cela n'existe. */
import * as THREE from 'three'
import { regionColor, type BrainGraph } from '../../api'
import { Rubans } from '../../rendu/synapses'
import type { Commandes } from '../commandes'
import type { UniformesMonde } from '../commun'
import type { Compagnon } from '../compagnon'
import type { Explorateur } from '../explorateur'
import type { Hud, Invite, Panneau, ReperePose } from '../hud'
import type { Monde, Souvenir } from '../monde'
import type { Progression } from '../progression'
import type { Arene } from '../terrain'
import { Butins } from './butins'
import { Combat } from './combat'
import { ID_GENERAL } from './foule.ts'
import { DONS, GENERAUX, generalDe, placerGeneraux, type CerveauPese } from './generaux.ts'
import { FICHES, nomHeraut } from './herauts.ts'
import { CHAPITRE_BOUCLE, CHAPITRE_FOSSOYEUR, ARCHIVE_SAVANT, CHAPITRE_MAITRE, CHAPITRE_OEIL, CHAPITRE_SAVANT, filHistoire, SOUVENIR_BOUCLE, SOUVENIR_DOUTE, SOUVENIR_FOSSOYEUR, SOUVENIR_MAITRE, SOUVENIR_OEIL, SOUVENIR_SAVANT, SOUVENIR_VEILLE, STELES_FOSSOYEUR } from './histoire.ts'
import { debutDilemme, MANCHES, riposter, RIPOSTES, type DuelDilemme } from './dilemme.ts'
import { DuelMaitre } from './duel-maitre'
import { type Onglet, InterfaceAventure, pluriel, type Choix } from './interface'
import { equiper, lacher, LEGENDAIRES, NB_RELIQUES } from './legendaires.ts'
import { debutMaitre, GESTES_MAITRE, jouerGesteMaitre, type EntrainementMaitre } from './maitre.ts'
import { MusiqueDuel } from './musique'
import { debutOeil, avancerOeil, observatoireOeil, type ExerciceOeil } from './oeil.ts'
import { debutBoucle, lireBoucle, identifierBoucle, ORIGINAL_BOUCLE, TOTAL_BOUCLE, type ExerciceBoucle } from './boucle.ts'
import { RencontreBoucle, placerBoucle, OBJETS_BOUCLE } from './rencontre-boucle'
import { placerVeille, RencontreFossoyeur } from './rencontre-fossoyeur'
import { placerOeil, RencontreOeil } from './rencontre-oeil'
import type { ButinPose, Partie } from './partie.ts'
import { accepter, accorderGeneral, avancer, compte, reparer, reperes } from './quetes.ts'
import { niveauGeneral, niveauHeraut, TOCSIN, XP, xpGeneral, xpHeraut } from './regles.ts'
import { ACCUEIL, entretien, ENVERS, ORIGINES, PENCHANTS, tendance, XP_ENTRETIEN, type Entretien, type Origine } from './role.ts'
import { annonce, proposerTout, relever } from './chroniques.ts'
import { accorder, ameliorer, nomObjet, porterObjet, ranger, RARETES, recycler, tirer, zoneConnue, type Source } from './objets.ts'
import { prendreClasse, SEVE_BLANCHE, sevesBlanches } from './classes.ts'
import { apprendre, ATTRIBUTS, paliersLibres, placer, pointsLibres, totaux, vierge } from './talents.ts'
import { Reperes } from './reperes'
import { CATALOGUE_SCENES, Cinemas, type IdScene } from './scenes'
import { Sons, type Son } from './sons'
import { Tocsin } from './tocsin'
import type { Adversaire, Contexte, Evenement, Nid, Poste, Quete, QueteActive } from './types.ts'
import { Voix } from './voix'

/** Ce que l'aventure peut demander au jeu. */
export interface Hote {
  readonly u: UniformesMonde
  readonly camera: THREE.PerspectiveCamera
  readonly hud: Hud
  readonly cmd: Commandes
  readonly prog: Progression
  readonly partie: Partie
  readonly joueur: Explorateur
  habiller(): void // l'équipement porté a changé
  readonly compagnon: Compagnon
  readonly cerveaux: readonly CerveauPese[]
  readonly lacet: number // direction de la caméra
  readonly tangage: number
  glisse(): boolean
  auSol(): boolean
  secouer(force: number): void
  replacer(x: number, z: number, cap: number): void
  pousser(x: number, z: number, y?: number): void // recul d'un coup reçu ; `y` projette en l'air
  reapparaitre(puis: () => void, ou?: { x: number; z: number; cap: number } | null): Promise<void> // retour au dernier portail, ou ailleurs
  couleur(agent: string): string
  charger(agent: string): Promise<BrainGraph>
  panneau(ouvrir: () => void): void // bloque les commandes et rend la souris
  fermer(): void
  lire(s: Souvenir): void
}
export interface Occasion { texte: string; agir: (() => void) | null } // null : rien à faire ici, seulement une explication

const MAX_ACTIVES = 5
/** La Voix attend une réponse : épreuve ou dilemme. */
const interroge = (q: QueteActive) => q.etapes[q.etape].type === 'question' || q.etapes[q.etape].type === 'dilemme'
const PORTEE_VOIX = 3.4 // mètres
const PORTEE_CLOCHE = 3.6 // mètres
const OR = '#ffd36a'
const deAgent = (a: string) => (/^[aeiouyéèêàâîô]/i.test(a) ? `d’${a}` : `de ${a}`)
const SALUTS = [
  'Vous revoilà. Je reconnais votre pas : il hésite. Le sien, jamais.',
  'Rien à signaler, sinon le silence. Avec lui, ce n’est jamais bon signe.',
  'Une synapse est tombée cette nuit, loin d’ici. Je l’ai sentie passer.',
  'Il est repassé. J’ai fait semblant de dormir.',
  'Approchez. Tant que vous lisez, il ne peut pas tout prendre.',
  'Vous ne dormez toujours pas, n’est-ce pas ? Ici non plus, personne ne dort.',
]

export class Aventure {
  private ui: InterfaceAventure
  private reperes: Reperes
  private butins: Butins
  private voix: Voix | null = null
  private monde: Monde | null = null
  private graphe!: BrainGraph
  private parId = new Map<string, Souvenir>()
  private offres: Quete[] = []
  private autres: Contexte['autres'] = []
  private cibles: ReperePose[] = []
  private fil: { r: Rubans; de: Souvenir } | null = null // filament tiré derrière le joueur
  private ouvertes = new Set<string>() // épreuves déjà ouvertes d'office
  private apres: (() => void)[] = [] // à faire quand le panneau se ferme
  private horloge = 0
  private ping = 0
  private attente = 0
  private finie = false
  private zoneVue: string | null = null
  private sons = new Sons()
  private musique = new MusiqueDuel()
  private cinemas: Cinemas
  private tocsin: Tocsin | null = null
  private maitre: DuelMaitre | null = null
  private boucle: RencontreBoucle | null = null
  private oeil: RencontreOeil | null = null
  private veillee: RencontreFossoyeur | null = null
  private stelesLues = new Set<number>()
  private regleVeilleDite = false
  private echecsTocsin = 0
  private lancementTocsin = false
  readonly combat: Combat
  private fin = new AbortController()

  constructor(private h: Hote) {
    this.ui = new InterfaceAventure(h.hud, h.camera, () => this.carnet())
    this.reperes = new Reperes(h.u)
    this.butins = new Butins(h.u)
    this.cinemas = new Cinemas(h.hud, this.sons)
    this.combat = new Combat(h, this.ui, this.sons, { gagner: (n, t) => this.gagner(n, t), emettre: e => this.emettre(e), libere: n => this.libere(n), defaite: de => this.surDefaite(de), heraut: (p, x, z) => this.vaincre(p, x, z) })
    this.ui.calme = () => this.combat.danger < 0.12
    this.regler()
    // le navigateur n'autorise le son qu'après un geste du joueur
    this.sons.reveiller()
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.sons.reveiller(), { signal: this.fin.signal })
    document.addEventListener('visibilitychange', () => this.sons.suspendre(document.hidden), { signal: this.fin.signal })
  }
  /** Modèles et animations du combat : à attendre avant d'entrer dans un monde. */
  charger() { return this.combat.charger() }
  /** Grand titre venu du jeu (zone découverte) : il attend son tour avec ceux de l'aventure. */
  annoncer(montre: () => void | false) { this.ui.annoncer(montre) }
  /** Volumes changés dans la pause. */
  regler() { this.sons.regler(this.d.sons.effets, this.d.sons.ambiance) }
  son(s: Son) { this.sons.jouer(s) }
  private get d() { return this.h.partie.d }
  private get niveau() { return this.h.partie.niveau.niveau }
  private get agent() { return this.monde!.agent }
  /** Relief d'arène si un général prêt à combattre règne sur ce cerveau. Demandé par le jeu avant même de bâtir le monde. */
  arene(agent: string): Arene | null {
    this.d.generaux = placerGeneraux(this.h.cerveaux, this.d.generaux)
    return generalDe(agent, this.d.generaux) === 'tocsin' ? TOCSIN.arene : null
  }
  /** Rayon du cercle de flammes autour du joueur, 0 quand il est libre d'aller où il veut. */
  get enclos() { return this.tocsin?.enclos ?? 0 }
  /** Général installé dans ce cerveau (s'il y en a un). */
  get boss() { return this.tocsin }
  /** Vrai pendant qu'une cinématique joue. */
  get cinema() { return this.cinemas.actif }
  cadrerCinema(cam: THREE.PerspectiveCamera) { return this.cinemas.cadrer(cam) }
  passerCinema() { this.cinemas.passer() }
  private get suivie() { return this.d.actives.find(q => q.id === this.d.suivie) ?? null }

  /* ── mondes ── */
  async entrer(m: Monde, g: BrainGraph) {
    this.sortir()
    this.monde = m
    this.h.joueur.restituer(this.d.repris)
    this.graphe = g
    this.parId = new Map(m.souvenirs.map(s => [s.node.id, s]))
    m.relier(this.d.liens[m.agent] ?? [])
    this.voix = new Voix(this.h.u, m, new THREE.Color(this.h.couleur(m.agent)))
    m.scene.add(this.voix.groupe, this.reperes.groupe, this.butins.groupe)
    if (generalDe(m.agent, this.d.generaux) === 'tocsin' && m.terrain.arene) this.installerTocsin(m)
    this.combat.entrer(m)
    this.zoneVue = null
    // une pièce restée dans un cerveau disparu revient d'elle-même
    for (const b of this.d.butins.filter(b => !this.h.cerveaux.some(c => c.agent === b.agent) && b.agent !== m.agent)) this.ramasser(b)
    this.butins.poser(this.d.butins.filter(b => b.agent === m.agent), m)
    for (const q of [...this.d.actives]) {
      accorderGeneral(q, this.d.generaux, this.d.repris)
      const n = reparer(q, g, m.agent, this.combat.nids, this.combat.herauts.postes)
      if (n) this.h.hud.noter(n)
      if (q.etape >= q.etapes.length) this.terminer(q) // plus rien à y faire : elle est tenue pour accomplie
    }
    if (!this.d.cerveaux.includes(m.agent)) {
      this.d.cerveaux.push(m.agent)
      if (this.d.cerveaux.length > 1) this.gagner(XP.cerveau, 'nouveau cerveau')
    }
    // les autres cerveaux servent aux quêtes de messager ; un échec de chargement n'empêche rien
    this.autres = this.h.cerveaux.filter(c => c.agent !== m.agent).map(c => ({ agent: c.agent, graphe: null }))
    void Promise.all(this.autres.map(async a => { a.graphe = await this.h.charger(a.agent).catch(() => null) })).then(() => { if (this.monde === m) this.renouveler() })
    this.relever(m.agent, g.nodes)
    this.renouveler()
    this.convoquer()
    this.seves = sevesBlanches(this.d)
    if (!this.rappele && this.d.guideVu && this.aChoisir) this.h.hud.noter(`${this.aChoisir[0].toUpperCase()}${this.aChoisir.slice(1)} : ouvrez le carnet, onglet Talents`)
    this.rappele = true
    this.h.partie.sauver()
  }
  private seves = -1 // Sèves blanches déjà annoncées ; -1 tant que l'on n'est pas entré
  private rappele = false // le rappel des points à placer n'est dit qu'une fois par visite

  /** Retire tout ce que l'aventure a posé dans le monde. */
  sortir() {
    this.cinemas.arreter()
    this.lancementTocsin = false
    this.musique.arreter(0.4)
    this.sons.fond(1)
    this.fermerDuelMaitre()
    this.fermerBoucle()
    this.fermerOeil()
    this.fermerVeillee()
    this.tocsin?.dispose()
    this.tocsin = null
    this.voix?.dispose()
    this.voix = null
    this.combat.sortir()
    this.ui.duel(null)
    this.reperes.groupe.removeFromParent()
    this.butins.groupe.removeFromParent()
    this.lacherFil()
    this.monde?.relier([])
    this.h.hud.reperes = []
    this.apres = []
    this.monde = null
  }

  /** Joue une cinématique (ou la revoit depuis le carnet) et la marque comme vue. */
  async jouerScene(id: IdScene, revoir = false) {
    const m = this.monde
    if (!m || this.finie) return false
    this.h.fermer()
    this.ui.taire()
    this.combat.calmer()
    const j = this.h.joueur
    const terminee = await this.cinemas.jouer(id, { monde: m, joueur: { x: j.position.x, y: j.position.y, z: j.position.z, cap: j.cap }, tocsin: this.tocsin, revoir })
    if (!terminee || this.finie || this.monde !== m) return false
    if (!this.d.scenes.includes(id)) {
      this.d.scenes.push(id)
      this.h.partie.sauver()
    }
    return true
  }

  /** Première arrivée : prologue (une seule fois), puis la Voix appelle le joueur. */
  accueillir() {
    if (this.d.guideVu || this.cinemas.enCours === 'prologue') return
    const saluer = (terminee = true) => {
      if (!terminee || this.finie || !this.monde || this.d.guideVu) return
      this.d.guideVu = true
      this.h.partie.ecrire()
      this.ui.parole(`La Voix ${deAgent(this.agent)}`, 'Si vous voulez comprendre ce masque, suivez la cloche. Vous retrouverez la piste dans votre carnet.')
    }
    if (!this.d.scenes.includes('prologue')) void this.jouerScene('prologue').then(saluer)
    else saluer()
  }

  /* ── expérience ── */
  private gagner(n: number, texte: string) {
    if (n <= 0) return
    const avant = this.niveau
    this.d.xp += n
    this.ui.gain(`+${n} xp${texte ? ` · ${texte}` : ''}`)
    // hérauts et généraux passent tous par ici : c'est là qu'une Sève blanche gagnée s'annonce
    const seves = sevesBlanches(this.d)
    if (this.seves >= 0 && seves > this.seves) this.h.hud.noter(`${SEVE_BLANCHE.nom} trouvée : elle permet de changer de classe, dans le carnet, onglet Talents`)
    this.seves = seves
    const niv = this.niveau
    if (niv > avant) {
      this.combat.grandir()
      this.combat.reposer()
      this.ui.titre('Vous y voyez plus clair', `Niveau ${niv}`, `Vie ${this.combat.vieMax} · Influx ${this.combat.influxMax} · ${this.aChoisir}`, OR, () => this.sons.jouer('niveau'))
      const p = this.h.joueur.position
      this.h.joueur.trainee.eclat(p, 70, 1.4)
      for (let i = 0; i < 4; i++) setTimeout(() => this.h.joueur.poserPas(p.x, p.z, p.y), i * 130)
      this.offres = [] // un nouveau niveau ouvre d'autres quêtes
      this.renouveler()
    }
    this.h.partie.sauver()
  }

  /** Ce qui attend un choix du joueur dans le carnet. */
  private get aChoisir() {
    const n = pointsLibres(this.d.attributs, this.niveau), t = paliersLibres(this.d.talents, this.niveau).length
    return [!this.d.classe && 'une classe à choisir', n && `${pluriel(n, 'point')} à placer`, t && `${pluriel(t, 'talent')} à choisir`].filter(Boolean).join(', ')
  }
  /** Rend tous les points et tous les talents : la Voix ne fait rien payer. */
  private redistribuer() {
    const nom = `La Voix ${deAgent(this.agent)}`
    this.ui.dialogue(nom, 'Vous voulez vous y prendre autrement ? Vos points et vos talents seront de nouveau à choisir. Votre classe, elle, reste la vôtre : seule une Sève blanche la change.', [
      { texte: 'Tout reprendre à zéro', sous: 'Gratuit, votre niveau ne change pas', agir: () => {
        this.d.attributs = vierge(); this.d.talents = {}
        this.combat.ajuster(); this.sons.jouer('niveau'); this.h.partie.sauver()
        this.carnet('talents')
      } },
      { texte: 'Tout garder', agir: () => this.h.fermer() },
    ], { couleur: this.h.couleur(this.agent) })
  }

  /* ── ce que le joueur vient de faire ── */
  lu(s: Souvenir, nouveau: boolean) {
    this.sons.jouer('lire')
    if (nouveau) this.gagner(Math.round(XP.lire(s.node.i) * this.combat.lecture), 'souvenir lu')
    this.emettre({ type: 'lu', id: s.node.id })
  }
  eveille(s: Souvenir) {
    this.sons.jouer('reveil')
    this.gagner(XP.eveiller, 'graine réveillée')
    this.emettre({ type: 'eveille', id: s.node.id, comp: s.comp })
  }
  glisse(de: Souvenir, vers: Souvenir) {
    this.gagner(XP.glisser, '')
    this.emettre({ type: 'glisse', de: de.node.id, vers: vers.node.id })
  }
  zone(comp: string, nouvelle: boolean) {
    this.zoneVue = comp
    if (nouvelle) { this.sons.jouer('zone'); this.gagner(XP.zone, 'zone découverte') }
    this.emettre({ type: 'zone', comp })
  }

  /** Un nid est vidé : le souvenir qu'il voilait redevient lisible. */
  private libere(n: Nid) {
    const s = n.garde ? this.parId.get(n.garde) : undefined
    this.gagner(XP.nid, 'nid dissipé')
    this.trouver('nid', n.comp)
    if (s) this.h.hud.noter(s.eveille ? 'Un souvenir n’est plus voilé : vous pouvez le lire' : 'Une graine n’est plus voilée : vous pouvez la réveiller')
  }

  /* ── général : le Tocsin ── */
  private installerTocsin(m: Monde) {
    const t = new Tocsin(this.h.u, m, this.d.repris.includes('tocsin'))
    t.onSon = (s, x, z, f, h) => this.combat.cote(s, x, z, f, h)
    t.onSecousse = f => this.h.secouer(f)
    t.onRupture = (x, y, z) => this.combat.rompre(x, y, z)
    t.onBrulure = q => this.ui.degats(q.x, q.y + 0.4, q.z, q.degats, 'feu')
    t.onParole = (nom, texte) => this.ui.parole(nom, texte)
    t.onPhase = p => this.musique.intensite(p)
    t.onPret = () => this.combat.fixer(ID_GENERAL)
    t.onVictoire = () => this.vaincreTocsin()
    m.scene.add(t.groupe)
    this.tocsin = t
  }
  private presCloche(p: THREE.Vector3) {
    const c = this.tocsin?.appelable ? this.tocsin.clocheDefi : null
    return !!c && Math.hypot(c.x - p.x, c.z - p.z) < PORTEE_CLOCHE && Math.abs(c.y - p.y) < 3.5
  }
  /** Lance le duel contre le Tocsin (appelable depuis la cloche de défi ou un essai). */
  defierTocsin(sansIntro = false) {
    const t = this.tocsin, m = this.monde
    if (!t || !m || this.boucle || this.oeil || this.veillee || !t.appelable || this.lancementTocsin) return false
    const demarrer = (court: boolean) => {
      if (this.finie || this.monde !== m || this.tocsin !== t) return false
      this.combat.calmer()
      const L = m.terrain.lave, a = m.terrain.entree, d = TOCSIN.arene.rayon + 3.2
      const rx = L.x + Math.cos(a) * d, rz = L.z + Math.sin(a) * d
      this.combat.retour = { x: rx, z: rz, cap: Math.atan2(L.x - rx, L.z - rz) }
      // clémence progressive après plusieurs défaites dans cette session
      this.combat.clemence = this.echecsTocsin >= 2 ? Math.max(0.65, 1 - 0.1 * (this.echecsTocsin - 1)) : 1
      if (!t.lancer(this.niveau, court)) return false
      this.combat.general = t
      this.combat.fixer(ID_GENERAL)
      this.sons.fond(0.12)
      this.musique.demarrer(this.sons.pupitre, 1)
      if (this.echecsTocsin >= 2) this.ui.parole(`La Voix ${deAgent(this.agent)}`, 'Vous connaissez son rythme, maintenant. Je retiens un peu de sa brûlure.')
      return true
    }
    if (!sansIntro && !this.d.scenes.includes('tocsin_eveil')) {
      this.lancementTocsin = true
      void this.jouerScene('tocsin_eveil').then(terminee => { this.lancementTocsin = false; if (terminee) demarrer(true) })
      return true
    }
    return demarrer(sansIntro)
  }
  private surDefaite(de: Adversaire) {
    this.fermerOeil()
    if (this.maitre) { this.fermerDuelMaitre(true); return }
    if (!this.tocsin || (de !== 'tocsin' && this.tocsin.appelable)) return
    this.echecsTocsin++
    this.musique.arreter(0.8)
    this.sons.fond(1)
    this.tocsin.abandonner(this.d.repris.includes('tocsin'))
    this.combat.general = null
    this.ui.duel(null)
    if (this.echecsTocsin === 2) {
      this.ui.parole(`La Voix ${deAgent(this.agent)}`, 'Sautez ses anneaux, parez l’éclat blanc de sa main, puis frappez tant qu’elle reste plantée.')
    }
  }
  private vaincreTocsin() {
    const d = this.d, premiere = !d.repris.includes('tocsin'), n = niveauGeneral(this.niveau)
    this.echecsTocsin = 0
    this.musique.arreter(1.8)
    this.sons.fond(1)
    this.combat.general = null
    this.combat.retour = null
    this.combat.clemence = 1
    this.ui.duel(null)
    if (premiere) {
      d.repris.push('tocsin')
      this.h.joueur.restituer(this.d.repris)
      if (!d.dons.includes('onde')) d.dons.push('onde')
      this.emettre({ type: 'repris', general: 'tocsin' })
      this.renouveler()
      // La cinématique ne doit jamais séparer l’XP du reste de la victoire sauvegardée.
      this.gagner(xpGeneral(n), GENERAUX.tocsin.nom)
      this.h.partie.ecrire()
      const celebrer = (terminee = true) => {
        if (!terminee || this.finie || !this.monde) return
        this.ui.titre('Général repris à Higgs', GENERAUX.tocsin.nom, 'Votre œil droit réapparaît derrière le masque', OR, () => this.sons.jouer('visage'))
        this.ui.titre('Don retrouvé', DONS.onde.nom, DONS.onde.effet, OR)
      }
      if (!d.scenes.includes('tocsin_chute')) void this.jouerScene('tocsin_chute').then(celebrer)
      else celebrer()
    } else {
      this.ui.titre('Revanche remportée', GENERAUX.tocsin.nom, 'La cloche retombe dans le silence', OR)
      this.gagner(Math.round(xpGeneral(n) * 0.25), GENERAUX.tocsin.nom)
      this.h.partie.ecrire()
    }
  }

  /* ── hérauts et butin ── */
  /** Un héraut est tombé : il lâche une pièce légendaire à l'endroit du duel. */
  private vaincre(p: Poste, x: number, z: number) {
    const d = this.d, m = this.monde!, n = niveauHeraut(this.niveau)
    if (p.ombre) { // l'ombre d'une chronique : la récompense vient de la quête
      this.ui.titre('Ombre dissipée', p.ombre.nom, p.ombre.titre, '#ffb3c7')
      this.gagner(xpHeraut(n) * 2, p.ombre.nom)
      this.emettre({ type: 'defait', heraut: p.id })
      this.h.partie.ecrire()
      return
    }
    d.duels++
    // ce qui attend déjà au sol compte comme possédé : deux duels ne laissent pas deux fois la même pièce
    const b = lacher(p.heraut, { ...d.pieces, ...Object.fromEntries(d.butins.map(o => [o.piece, o.niveau])) })
    if (b) {
      d.butins.push({ piece: b.piece, niveau: b.niveau, agent: m.agent, x, z })
      this.butins.poser(d.butins.filter(o => o.agent === m.agent), m, true)
      this.combat.cote('butin', x, z)
    }
    this.ui.titre('Héraut vaincu', nomHeraut(p), FICHES[p.heraut].titre, '#ffd9d2')
    this.gagner(xpHeraut(n) * (b ? 1 : 2), FICHES[p.heraut].nom) // plus rien à prendre : l'expérience compte double
    this.emettre({ type: 'defait', heraut: p.id })
    this.renouveler()
    this.h.partie.ecrire() // un duel gagné ne se perd pas si l'onglet se ferme
  }
  private ramasser(b: ButinPose) {
    const d = this.d, F = LEGENDAIRES[b.piece], avant = d.pieces[b.piece] ?? 0, s = F.sorte
    d.butins = d.butins.filter(o => o !== b)
    d.pieces[b.piece] = Math.max(avant, b.niveau)
    // une place libre : la pièce se porte aussitôt
    const libre = s === 'relique' ? d.equipement.reliques.length < NB_RELIQUES : !d.equipement[s]
    if (!avant && libre) { d.equipement = equiper(d.equipement, b.piece); accorder(d) }
    this.combat.ajuster()
    this.butins.poser(d.butins.filter(o => o.agent === this.agent), this.monde!)
    this.ui.titre(avant ? `Pièce renforcée : niveau ${d.pieces[b.piece]}` : 'Pièce légendaire', F.nom, F.effet, OR, () => this.sons.jouer('trouvaille'))
    this.ui.parole(`La Voix ${deAgent(this.agent)}`, F.memoire)
    if (!avant && !libre) this.h.hud.noter(`${F.nom} vous attend dans le carnet, onglet Équipement`)
    this.h.partie.ecrire()
  }

  /* ── quêtes ── */
  /** Compare le cerveau à la dernière visite, et annonce ce qui est arrivé. */
  private relever(agent: string, noeuds: BrainGraph['nodes']) {
    const avant = Object.hasOwn(this.d.arrivees, agent) ? this.d.arrivees[agent] : undefined, r = relever(avant, noeuds, Date.now())
    this.d.arrivees = { ...this.d.arrivees, [agent]: r.etat }
    this.arrivees = r.etat.ids
    const dit = annonce(r.frais, noeuds, !avant)
    if (dit && this.d.faites.includes('eveil:gestes')) this.h.hud.noter(dit)
  }
  private arrivees: readonly string[] = []
  /** L'ombre d'une chronique n'est là que pendant son étape. */
  private convoquer() {
    this.combat.convoquer(this.d.actives.flatMap(q => { const e = q.etapes[q.etape]; return q.agent === this.agent && e?.type === 'defier' && e.ombre ? [{ id: e.heraut, ombre: e.ombre, comp: q.comp ?? 'archives' }] : [] }))
  }
  private emettre(e: Evenement) {
    if (e.type === 'vaincu') this.trouver('creature', e.comp)
    for (const q of [...this.d.actives]) this.appliquer(q, e)
  }
  /** Ce que laisse une créature, un nid ou une quête : ramassé aussitôt, sans rien à chercher au sol. */
  private trouver(source: Source, zone: string | null) {
    const t = tirer(source, zone, this.niveau, source === 'quete' ? 1 : this.combat.faveur)
    if (!t) return
    const r = ranger(this.d, t)
    if (r.porte) this.combat.ajuster()
    this.ui.gain(`${nomObjet(r.objet)}${r.porte ? ' · porté' : ''}`, r.objet.rarete)
    if (r.objet.rarete === 'epique') this.h.hud.noter(`${RARETES.epique.nom} : ${nomObjet(r.objet)}`)
    if (r.fondu) this.h.hud.noter(`Sac plein : ${nomObjet(r.fondu)} devient de la résine`)
    this.sons.jouer('objet')
    this.h.partie.sauver()
  }
  private appliquer(q: QueteActive, e: Evenement) {
    const a = avancer(q, e, this.agent)
    if (!a) return
    if (a.note) this.h.hud.noter(a.note)
    if (a.finie) this.terminer(q)
    else if (a.etapeFinie) {
      this.sons.jouer('etape', { hauteur: q.etape })
      if (q.genre === 'saga') this.ui.titre(q.titre, q.etapes[q.etape].texte, `Étape ${q.etape + 1}`, q.comp ? regionColor(q.comp) : OR)
      this.convoquer()
      if (q.etapes[q.etape].type === 'dilemme') this.attente = Math.max(this.attente, 1.6) // la Voix pose la question d'elle-même
    }
    this.h.partie.sauver()
    this.situer()
  }

  private terminer(q: QueteActive) {
    const d = this.d
    d.actives = d.actives.filter(a => a !== q)
    d.faites.push(q.id)
    if (d.suivie === q.id) d.suivie = (d.actives.find(a => a.agent === this.agent) ?? d.actives[0])?.id ?? null
    const epreuve = q.etapes.some(e => e.type === 'question' || (e.type === 'glisser' && e.mieux > 0)), plus = epreuve && q.bonus ? Math.round(q.xp * XP.sansFaute) : 0
    this.ui.titre('Quête accomplie', q.titre, `${q.xp + plus} points d’expérience${plus ? `, dont ${plus} pour un sans-faute` : ''}`, q.comp ? regionColor(q.comp) : OR, () => this.sons.jouer('queteFinie'))
    this.ui.parole(`La Voix ${deAgent(q.agent)}`, q.merci)
    this.gagner(q.xp + plus, '')
    if (q.unique) {
      const r = ranger(d, { sorte: q.unique.sorte, rarete: 'unique', zone: zoneConnue(q.comp), niveau: this.niveau, plus: 0, nom: q.unique.nom })
      if (r.porte) this.combat.ajuster()
      this.ui.titre('Pièce unique', nomObjet(r.objet), r.porte ? 'Portée aussitôt' : 'Elle vous attend dans le carnet, onglet Équipement', '#ffb3c7', () => this.sons.jouer('trouvaille'))
      if (r.fondu) this.h.hud.noter(`Sac plein : ${nomObjet(r.fondu)} devient de la résine`)
    } else this.trouver('quete', q.comp)
    this.convoquer()
    this.renouveler()
  }

  /** Recalcule les quêtes que la Voix peut proposer ici. */
  private renouveler() {
    const m = this.monde!
    this.offres = proposerTout({
      agent: m.agent, graphe: this.graphe, autres: this.autres, faites: new Set(this.d.faites), actives: this.d.actives,
      eveilles: this.h.prog.ensemble('eveilles', m.agent), lus: this.h.prog.ensemble('lus', m.agent), nids: this.combat.nids, herauts: this.combat.herauts.debout,
      generaux: this.d.generaux, repris: this.d.repris, niveau: this.niveau, maintenant: Date.now(),
      arrivees: this.arrivees, saga: Object.hasOwn(this.d.sagas, m.agent) ? this.d.sagas[m.agent] : undefined,
    })
    this.voix?.appeler(this.offres.length > 0 && this.d.actives.length < MAX_ACTIVES)
    this.situer()
  }

  private accepter(q: Quete) {
    const a = accepter(q)
    avancer(a, { type: 'parle' }, this.agent) // une quête qui commence par « parler à la Voix » : c'est ce que l'on fait
    this.d.actives.push(a)
    if (q.genre === 'saga') this.d.sagas = { ...this.d.sagas, [q.agent]: Date.now() }
    this.d.suivie = a.id
    this.sons.jouer('queteAcceptee')
    this.h.partie.sauver()
    this.renouveler()
  }

  /* ── la Voix ── */
  private parler() {
    const d = this.d, agent = this.agent, n = this.graphe.nodes.length, premiere = !d.rencontres.includes(agent)
    this.ui.taire()
    this.emettre({ type: 'parle' })
    const q = d.actives.find(a => a.agent === agent && interroge(a))
    if (q) { this.epreuve(q); return }
    const envers = tendance(d.penchants)
    let texte = envers && Math.random() < 0.3 ? ACCUEIL[envers] : SALUTS[Math.floor(Math.random() * SALUTS.length)]
    if (premiere) {
      d.rencontres.push(agent)
      this.h.partie.sauver()
      texte = d.rencontres.length === 1
        ? `Il est passé hier. Il avait votre visage et votre voix. Alors pardonnez-moi si je vous mets à l’épreuve. Je suis la Voix ${deAgent(agent)}, je parle pour les ${pluriel(n, 'souvenir')} qui poussent ici. Higgs les alourdit et ils tombent ; l’Oubli recouvre ceux que plus personne ne relit. Lisez, reliez, réveillez : tout ce que vous sauvez, il ne l’a plus.`
        : n < 10 ? `Un hameau, ${pluriel(n, 'souvenir')} à peine. Higgs ne s’est même pas arrêté. Je suis la Voix ${deAgent(agent)} : soufflez un peu, personne ne vous cherchera ici.`
        : `Encore ce visage… Non. Un masque. C’est donc vous, le vrai. Je suis la Voix ${deAgent(agent)}, je veille sur ${pluriel(n, 'souvenir')}. Lui n’aurait pas attendu que je parle.`
    }
    if (this.offres.length) this.sons.jouer('queteProposee')
    this.h.panneau(() => this.accueilVoix(texte))
  }
  private accueilVoix(texte: string) {
    const nom = `La Voix ${deAgent(this.agent)}`, plein = this.d.actives.length >= MAX_ACTIVES, choix: Choix[] = []
    if (plein) texte = `Vous portez déjà ${MAX_ACTIVES} quêtes. Menez-en une à son terme, ou laissez-la depuis votre carnet, et nous reparlerons.`
    else if (!this.offres.length) texte += ' Tout est calme ici pour l’instant. D’autres Voix vous attendent derrière les portails.'
    else for (const q of this.offres) choix.push(this.ui.choixDe(q, () => this.presenter(q)))
    if (this.agent === this.d.generaux.dilemme && this.d.repris.includes('tocsin')) {
      const repris = this.d.repris.includes('dilemme')
      choix.unshift({ texte: repris ? 'Défier de nouveau le Dilemme' : 'Rencontrer le Dilemme',
        sous: 'Duel facultatif', agir: () => this.duelDilemme(debutDilemme()) })
    }
    if (this.agent === this.d.generaux.tocsin && !this.d.souvenirVeilleLu) {
      choix.unshift({ texte: 'Écouter le souvenir de la veille', sous: 'Facultatif', agir: () => this.ouvrirSouvenirVeille() })
    }
    if (this.agent === this.d.generaux.savant && this.d.repris.includes('dilemme')) {
      if (this.d.repris.includes('savant')) choix.unshift({ texte: 'Relire le souvenir du Savant', agir: () => this.ouvrirSouvenirSavant() })
      else if (this.d.archiveSavantTrouvee) choix.unshift({ texte: 'Confronter le Savant avec la copie', agir: () => this.confronterSavant() })
      else choix.unshift({ texte: 'Comparer les deux versions du registre', sous: 'Le Savant Creux', agir: () => this.ouvrirArchiveSavant() })
    }
    if (this.agent === this.d.generaux.maitre && this.d.repris.includes('savant')) {
      choix.unshift({ texte: 'Observer les gestes du Maître', sous: 'Entraînement facultatif',
        agir: () => this.entrainementMaitre(debutMaitre()) })
      choix.unshift({ texte: this.d.repris.includes('maitre') ? 'Rejouer le duel du Maître' : 'Défier le Maître d’Armes',
        sous: 'Duel facultatif', agir: () => this.defierMaitre() })
    }
    if (this.agent === this.d.generaux.oeil && this.d.repris.includes('maitre')) {
      choix.unshift({ texte: 'Observer le balayage de L’Œil', sous: 'Exercice facultatif',
        agir: () => this.exerciceOeil(debutOeil()) })
      if (this.oeil) choix.unshift({ texte: 'Abandonner la traversée', agir: () => { this.fermerOeil(); this.h.fermer() } })
      else if (this.d.repris.includes('oeil')) choix.unshift({ texte: 'Relire la réponse de Higgs', agir: () => this.ouvrirSouvenirOeil() })
      else choix.unshift({ texte: 'S’approcher de L’Œil dans la Sylve', agir: () => this.commencerOeil() })
    }
    if (this.agent === this.d.generaux.boucle && this.d.repris.includes('oeil')) {
      choix.unshift({ texte: 'Écouter la bande de La Boucle', sous: 'Exercice facultatif',
        agir: () => this.exerciceBoucle(debutBoucle(), true) })
      if (this.boucle) choix.unshift({ texte: 'Quitter la pièce', agir: () => { this.fermerBoucle(); this.h.fermer() } })
      else if (this.d.repris.includes('boucle')) choix.unshift({ texte: 'Relire la dernière version', agir: () => this.ouvrirSouvenirBoucle() })
      else choix.unshift({ texte: 'Entrer dans la pièce de La Boucle', agir: () => this.commencerBoucle() })
    }
    if (this.agent === this.d.generaux.fossoyeur && this.d.repris.includes('boucle')) {
      if (this.veillee) choix.unshift({ texte: 'Quitter la veille', agir: () => { this.fermerVeillee(); this.h.fermer() } })
      else if (this.d.repris.includes('fossoyeur')) choix.unshift({ texte: 'Relire la minute enterrée', agir: () => this.ouvrirSouvenirFossoyeur() })
      else choix.unshift({ texte: 'Veiller les stèles du Fossoyeur', sous: '« Il a fait effacer cette minute. Ne creusez pas. »', agir: () => this.commencerVeillee() })
    }
    // les quêtes d'abord, le premier jour : la conversation vient après les premiers gestes
    const e = entretien(this.d.entretiens, this.d.repris)
    if (e && this.d.faites.includes('eveil:gestes')) choix.unshift(this.d.origine ? { texte: 'Parler de Higgs', sous: e.sujet, agir: () => this.converser(e) } : { texte: 'Dire qui je suis', sous: 'Votre origine change vos répliques, pas vos forces', agir: () => this.sePresenter() })
    if (!this.d.classe) choix.unshift({ texte: 'Choisir ma classe', sous: 'Un seul choix, pour toute la partie', agir: () => this.carnet('talents') })
    if (pointsLibres(this.d.attributs, this.niveau) < this.niveau - 1 || Object.keys(this.d.talents).length) choix.push({ texte: 'Redistribuer mes points et mes talents', sous: 'Gratuit', agir: () => this.redistribuer() })
    choix.push({ texte: 'Au revoir', agir: () => this.h.fermer() })
    this.ui.dialogue(nom, texte, choix, { couleur: this.h.couleur(this.agent) })
  }
  /** L'origine : trois façons de répondre à la Voix. */
  private sePresenter() {
    const nom = `La Voix ${deAgent(this.agent)}`, o = { couleur: this.h.couleur(this.agent) }
    this.ui.dialogue(nom, 'Sous le masque, je ne vois rien. Dites-moi au moins ce que vous faisiez, avant.', (Object.keys(ORIGINES) as Origine[]).map(k => ({
      texte: ORIGINES[k].dit, sous: ORIGINES[k].nom, agir: () => {
        this.d.origine = k
        this.h.partie.sauver()
        this.sons.jouer('choix')
        const e = entretien(this.d.entretiens, this.d.repris)
        this.ui.dialogue(nom, ORIGINES[k].reponse, [...(e ? [{ texte: 'Parler de Higgs', sous: e.sujet, agir: () => this.converser(e) }] : []), { texte: 'Revenir à la Voix', agir: () => this.accueilVoix('Je vous écoute.') }, { texte: 'Au revoir', agir: () => this.h.fermer() }], o)
      },
    })), o)
  }
  /** Un entretien : on peut creuser (origine, faculté), puis on prend position. Aucune réponse n'est fausse. */
  private converser(e: Entretien, texte = e.question, dits: readonly string[] = []) {
    const d = this.d, nom = `La Voix ${deAgent(this.agent)}`, o = { couleur: this.h.couleur(this.agent) }, f = e.faculte, a = totaux(d.attributs, d.classe)[f.k], F = ATTRIBUTS[f.k].nom
    const choix: Choix[] = PENCHANTS.map(p => ({ texte: e.positions[p][0], sous: { detruire: 'Détruire', enfermer: 'Enfermer', accepter: 'Accepter' }[p], agir: () => {
      d.penchants = { ...d.penchants, [p]: d.penchants[p] + 1 }
      d.entretiens = [...d.entretiens, e.id]
      this.sons.jouer('choix')
      this.gagner(XP_ENTRETIEN.fin, 'entretien')
      this.ui.dialogue(nom, e.positions[p][1], [{ texte: 'Revenir à la Voix', agir: () => this.accueilVoix('Autre chose ?') }, { texte: 'Au revoir', agir: () => this.h.fermer() }], o)
    } }))
    if (d.origine && !dits.includes('origine')) { const [dit, reponse] = e.origine[d.origine]; choix.push({ texte: dit, sous: ORIGINES[d.origine].nom, agir: () => this.converser(e, reponse, [...dits, 'origine']) }) }
    if (!dits.includes('faculte')) choix.push(a >= f.besoin
      ? { texte: f.dit, sous: `${F} ${f.besoin}`, agir: () => {
        if (!d.sondes.includes(e.id)) { d.sondes = [...d.sondes, e.id]; this.gagner(XP_ENTRETIEN.faculte, 'bien vu') }
        this.converser(e, f.reponse, [...dits, 'faculte'])
      } }
      : { texte: 'Il y aurait autre chose à dire', sous: `Demande ${f.besoin} en ${F}, vous avez ${a}`, ferme: true, agir: () => {} })
    this.ui.dialogue(nom, texte, choix, o)
  }
  private duelDilemme(etat: DuelDilemme) {
    if (!this.monde || this.agent !== this.d.generaux.dilemme || !this.d.repris.includes('tocsin')) return
    const fermer = () => this.h.fermer()
    if (etat.aplomb === 0) {
      this.ui.dialogue('Le Dilemme', 'Les deux voix se recouvrent. Mike recule. Rien n’est perdu : il peut revenir quand il veut.', [
        { texte: 'Réessayer', agir: () => this.duelDilemme(debutDilemme()) },
        { texte: 'Repartir explorer', agir: fermer },
      ])
      return
    }
    if (etat.manche === MANCHES.length) {
      if (!this.d.repris.includes('dilemme')) {
        this.d.repris.push('dilemme')
        this.gagner(xpGeneral(niveauGeneral(this.niveau)), GENERAUX.dilemme.nom)
        this.h.partie.ecrire()
        this.h.joueur.restituer(this.d.repris)
        this.emettre({ type: 'repris', general: 'dilemme' })
        this.renouveler()
        this.sons.jouer('visage')
      }
      this.ouvrirSouvenirDoute()
      return
    }
    const titre = 'Le Dilemme · ' + (etat.manche + 1) + '/' + MANCHES.length
    const signe = MANCHES[etat.manche].signe
    const debut = 'Le Dilemme emprunte la voix de Higgs : « Tout choix a déjà été fait. »'
    this.ui.dialogue(titre, (etat.retour || debut) + ' ' + signe, [
      ...RIPOSTES.map(r => ({ texte: r.label, agir: () => this.duelDilemme(riposter(etat, r.id)) })),
      { texte: 'Quitter le duel', agir: fermer },
    ], { details: 'Aplomb : ' + etat.aplomb + '/3' })
  }
  /** Lance un combat dans le monde, distinct de l’exercice de la Voix. */
  private defierMaitre() {
    const m = this.monde, j = this.h.joueur
    if (!m || this.maitre || this.boucle || this.oeil || this.veillee || this.combat.duel || m.agent !== this.d.generaux.maitre || !this.d.repris.includes('savant')) return
    const origine = j.position.clone()
    const depart = DuelMaitre.placer(m, origine, j.cap)
    if (!depart) {
      this.h.fermer()
      this.h.hud.noter('Le Maître ne combat pas sur cette pente. Dégagez-vous, puis revenez vers la Voix.')
      return
    }
    const b = new DuelMaitre(this.h.u, m, origine, depart, niveauGeneral(this.niveau))
    b.onParole = texte => this.ui.parole(CHAPITRE_MAITRE, texte)
    b.onVictoire = () => this.vaincreMaitre()
    b.onAbandon = () => {
      this.fermerDuelMaitre()
      this.h.hud.noter('Vous avez quitté le duel. Vous pouvez défier de nouveau le Maître.')
    }
    this.h.fermer()
    this.combat.calmer()
    this.combat.retour = { x: origine.x, z: origine.z, cap: j.cap }
    m.scene.add(b.groupe)
    this.maitre = this.combat.general = b
    this.combat.fixer(ID_GENERAL)
    this.sons.jouer('defi')
    this.ui.parole(CHAPITRE_MAITRE, 'Change ton rythme : je finirai par reconnaître ce que tu répètes.')
  }
  private fermerDuelMaitre(garderRetour = false) {
    const b = this.maitre
    if (!b) return
    this.maitre = null
    if (this.combat.general === b) this.combat.general = null
    this.combat.fixer(null)
    if (!garderRetour) this.combat.retour = null
    b.dispose()
    this.ui.duel(null)
    this.ui.taire()
  }
  private vaincreMaitre() {
    const d = this.d
    this.fermerDuelMaitre()
    if (d.repris.includes('maitre')) {
      this.ui.titre('Revanche remportée', CHAPITRE_MAITRE, 'Le Maître incline la tête', OR)
      return
    }
    d.repris.push('maitre')
    this.gagner(xpGeneral(niveauGeneral(this.niveau)), CHAPITRE_MAITRE)
    this.h.partie.ecrire()
    this.h.joueur.restituer(this.d.repris)
    this.emettre({ type: 'repris', general: 'maitre' })
    this.renouveler()
    this.sons.jouer('visage')
    this.h.panneau(() => this.ouvrirSouvenirMaitre())
  }
  private ouvrirSouvenirMaitre() {
    this.ui.dialogue(SOUVENIR_MAITRE.titre, SOUVENIR_MAITRE.texte + ' La main droite de Mike reprend forme.', [
      { texte: 'Relire le souvenir du Savant', agir: () => this.ouvrirSouvenirSavant() },
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private entrainementMaitre(etat: EntrainementMaitre) {
    if (!this.monde || this.agent !== this.d.generaux.maitre || !this.d.repris.includes('savant')) return
    const fermer = () => this.h.fermer()
    if (etat.touches >= 4) {
      this.ui.dialogue(CHAPITRE_MAITRE, 'Le Maître baisse son arme. « Tu savais varier, autrefois. C’est toi qui m’as appris à regarder avant le geste. » L’exercice est terminé. Si vous êtes prêt, défiez-moi.', [
        { texte: 'Défier le Maître d’Armes', agir: () => this.defierMaitre() },
        { texte: 'Recommencer l’exercice', agir: () => this.entrainementMaitre(debutMaitre()) },
        { texte: 'Repartir explorer', agir: fermer },
      ])
      return
    }
    const intro = 'La Voix vous montre un reflet du Maître. « Il laisse passer un geste inconnu. S’il vous voit le répéter, il vous prévient avant de le contrer. »'
    this.ui.dialogue(CHAPITRE_MAITRE, etat.retour || intro, [
      ...GESTES_MAITRE.map(g => ({ texte: g.titre, agir: () => this.entrainementMaitre(jouerGesteMaitre(etat, g.id)) })),
      { texte: 'Quitter l’exercice', agir: fermer },
    ], { details: 'Ouvertures exploitées : ' + etat.touches + '/4' })
  }
  private commencerBoucle() {
    const m = this.monde, d = this.d, j = this.h.joueur
    if (!m || this.boucle || this.oeil || this.veillee || this.combat.duel || this.combat.enCombat || this.lancementTocsin
      || m.agent !== d.generaux.boucle || !d.repris.includes('oeil') || d.repris.includes('boucle')) return
    const trace = placerBoucle(m, j.position, j.cap)
    if (!trace) {
      this.h.fermer()
      this.h.hud.noter('Approchez la Voix depuis un terrain plus dégagé.')
      return
    }
    const b = new RencontreBoucle(this.h.u, trace)
    this.boucle = b
    m.scene.add(b.groupe)
    this.combat.calmer()
    this.h.fermer()
    this.h.replacer(trace.entree.x, trace.entree.z, trace.cap)
    this.ui.parole(CHAPITRE_BOUCLE, 'Examinez les trois objets de la pièce, puis revenez à son seuil.')
    this.situer()
  }
  private fermerBoucle() {
    if (!this.boucle) return
    this.boucle.dispose()
    this.boucle = null
    this.ui.taire()
    this.situer()
  }
  private occasionBoucle(): Occasion | null {
    const b = this.boucle, p = this.h.joueur.position
    if (!b) return null
    const i = b.objetProche(p)
    if (i >= 0) return {
      texte: (b.passage < 0 ? 'Examiner : ' : 'Désigner : ') + OBJETS_BOUCLE[i],
      agir: () => {
        if (this.boucle !== b || b.objetProche(p) !== i) return
        if (b.passage < 0) { this.h.hud.noter(b.examiner(i)); return }
        const juste = b.designer(i)
        if (b.finie) { this.reprendreBoucle(); return }
        this.h.replacer(b.trace.entree.x, b.trace.entree.z, b.trace.cap)
        this.h.secouer(0.13)
        this.h.hud.noter(juste ? 'Passage ' + (b.passage + 1) + '/3. La pièce se recompose.'
          : 'Ce n’est pas le bon objet. Le même passage recommence.')
      },
    }
    if (!b.presEntree(p)) return null
    if (b.passage >= 0) return { texte: 'Relire la pièce originale', agir: () =>
      this.h.hud.noter('Horloge en haut, lampe allumée, bande qui pend de la bobine.') }
    if (!b.departPret) return { texte: 'Examinez les trois objets avant de commencer', agir: null }
    return { texte: 'Lancer la première répétition', agir: () => {
      if (this.boucle === b && b.commencer()) this.h.hud.noter('Passage 1/3. Désignez l’objet que Higgs a modifié.')
    } }
  }
  private reprendreBoucle() {
    const d = this.d
    if (!this.boucle?.finie || d.repris.includes('boucle')) return
    this.fermerBoucle()
    d.repris.push('boucle')
    this.gagner(xpGeneral(niveauGeneral(this.niveau)), CHAPITRE_BOUCLE)
    this.h.partie.ecrire()
    this.h.joueur.restituer(this.d.repris)
    this.emettre({ type: 'repris', general: 'boucle' })
    this.renouveler()
    this.sons.jouer('visage')
    this.h.panneau(() => this.ouvrirSouvenirBoucle())
  }
  private ouvrirSouvenirBoucle() {
    this.ui.dialogue(SOUVENIR_BOUCLE.titre, SOUVENIR_BOUCLE.texte, [
      { texte: 'Relire la réponse de Higgs', agir: () => this.ouvrirSouvenirOeil() },
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private commencerVeillee() {
    const m = this.monde, d = this.d, j = this.h.joueur
    if (!m || this.veillee || this.boucle || this.oeil || this.maitre || this.combat.duel || this.combat.enCombat || this.lancementTocsin
      || m.agent !== d.generaux.fossoyeur || !d.repris.includes('boucle') || d.repris.includes('fossoyeur')) return
    const site = placerVeille(m, j.position, j.cap)
    if (!site) {
      this.h.fermer()
      this.h.hud.noter('Le sol est trop accidenté pour les stèles. Abordez la Voix depuis un terrain plus dégagé.')
      return
    }
    this.veillee = new RencontreFossoyeur(this.h.u, m, site)
    this.stelesLues.clear()
    this.regleVeilleDite = false
    m.scene.add(this.veillee.groupe)
    this.combat.calmer()
    this.h.fermer()
    this.h.replacer(site.entree.x, site.entree.z, site.cap)
    this.ui.parole(CHAPITRE_FOSSOYEUR, 'Trois stèles, une minute perdue. Éveillez-les, et gardez-les éveillées ensemble jusqu’à l’aube.')
    this.situer()
  }
  private fermerVeillee() {
    if (!this.veillee) return
    this.veillee.dispose()
    this.veillee = null
    this.ui.taire()
    this.situer()
  }
  private occasionVeillee(): Occasion | null {
    const r = this.veillee, p = this.h.joueur.position
    if (!r) return null
    const v = r.veille, i = v.proche(p)
    if (i < 0) return null
    if (v.lecture?.i === i) return { texte: 'Lecture… restez près de la stèle', agir: null }
    return { texte: v.lues[i] === null ? 'Éveiller la stèle' : 'Relire la stèle', agir: () => { if (this.veillee === r && v.lire(p)) this.h.joueur.faire('Interact') } }
  }
  private majVeillee(dt: number) {
    const r = this.veillee, p = this.h.joueur.position
    if (!r) return
    if (r.eloigne(p)) { this.fermerVeillee(); this.h.hud.noter('Veille interrompue. La Voix vous attend.'); return }
    for (const e of r.maj(dt, p)) {
      if (e.type === 'aube') { this.reprendreFossoyeur(); return }
      if (e.type === 'enterree') {
        this.sons.jouer('glasFele', { force: 0.5 })
        this.h.hud.noter(this.regleVeilleDite ? 'Une stèle est recouverte.' : 'Il va vers ce que vous n’avez pas relu. Relire une stèle le détourne.')
        this.regleVeilleDite = true
      } else {
        this.sons.jouer(e.type === 'relue' ? 'lire' : 'reveil')
        if (!this.stelesLues.has(e.i)) { this.stelesLues.add(e.i); this.h.hud.noter(STELES_FOSSOYEUR[e.i]) }
        else if (e.type === 'eveillee' && r.veille.lues.every(l => l !== null)) this.h.hud.noter('Les trois stèles veillent. Tenez jusqu’à l’aube.')
      }
      this.situer()
    }
  }
  private reprendreFossoyeur() {
    const d = this.d
    if (!this.veillee?.veille.finie || d.repris.includes('fossoyeur')) return
    this.fermerVeillee()
    d.repris.push('fossoyeur')
    this.gagner(xpGeneral(niveauGeneral(this.niveau)), CHAPITRE_FOSSOYEUR)
    this.h.partie.ecrire()
    this.h.joueur.restituer(d.repris)
    this.emettre({ type: 'repris', general: 'fossoyeur' })
    this.renouveler()
    this.sons.jouer('visage')
    this.h.panneau(() => this.ouvrirSouvenirFossoyeur())
  }
  private ouvrirSouvenirFossoyeur() {
    this.ui.dialogue(SOUVENIR_FOSSOYEUR.titre, SOUVENIR_FOSSOYEUR.texte, [
      { texte: 'Relire la dernière version', agir: () => this.ouvrirSouvenirBoucle() },
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private commencerOeil() {
    const m = this.monde, d = this.d, j = this.h.joueur
    if (!m || this.boucle || this.oeil || this.veillee || this.combat.duel || this.lancementTocsin || m.agent !== d.generaux.oeil
      || !d.repris.includes('maitre') || d.repris.includes('oeil')) return
    const trace = placerOeil(m, j.position, j.cap)
    if (!trace) {
      this.h.fermer()
      this.h.hud.noter('Le relief ne laisse pas de passage près d’ici. Abordez la Voix depuis un terrain plus dégagé.')
      return
    }
    const o = new RencontreOeil(this.h.u, m, trace)
    o.onAbris = n => { this.situer(); this.h.hud.noter(n + '/3 abris franchis' + (n === 3 ? ' · Rejoignez la bobine.' : '')) }
    o.onAlerte = () => this.h.hud.noter('Le faisceau vous accroche. Retournez à couvert.')
    o.onReperage = (abri, fini) => {
      if (this.oeil !== o) return
      this.h.replacer(abri.x, abri.z, trace.cap)
      this.h.secouer(0.23)
      this.h.hud.noter('Repéré : retour au dernier abri.')
      fini()
    }
    o.onAbandon = () => { this.fermerOeil(); this.h.hud.noter('Traversée interrompue. La Voix vous attend.') }
    this.oeil = o
    m.scene.add(o.groupe)
    this.combat.calmer()
    this.h.fermer()
    if (trace.retrait) this.h.replacer(trace.entree.x, trace.entree.z, trace.cap)
    this.situer()
    this.ui.parole(CHAPITRE_OEIL, 'Trois abris, puis la bobine. Attendez l’ombre avant de quitter chaque pilier.')
  }
  private fermerOeil() {
    if (!this.oeil) return
    this.oeil.dispose()
    this.oeil = null
    this.ui.taire()
    this.situer()
  }
  private reprendreBobineOeil() {
    const o = this.oeil, d = this.d, p = this.h.joueur.position
    if (!o?.finAccessible || !o.aPorteeBobine(p) || o.estVu(p) || d.repris.includes('oeil')) return
    this.fermerOeil()
    d.repris.push('oeil')
    this.gagner(xpGeneral(niveauGeneral(this.niveau)), CHAPITRE_OEIL)
    this.h.partie.ecrire()
    this.h.joueur.restituer(this.d.repris)
    this.emettre({ type: 'repris', general: 'oeil' })
    this.renouveler()
    this.sons.jouer('visage')
    this.h.panneau(() => this.ouvrirSouvenirOeil())
  }
  private ouvrirSouvenirOeil() {
    this.ui.dialogue(SOUVENIR_OEIL.titre, SOUVENIR_OEIL.texte + ' L’oreille gauche de Mike se redessine derrière le masque.', [
      { texte: 'Relire le souvenir du Maître', agir: () => this.ouvrirSouvenirMaitre() },
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private exerciceBoucle(etat: ExerciceBoucle, original = false) {
    if (!this.monde || this.agent !== this.d.generaux.boucle || !this.d.repris.includes('oeil')) return
    const fermer = () => this.h.fermer()
    const lignes = lireBoucle(etat)
    const quitter = { texte: 'Repartir explorer', agir: fermer }
    if (!lignes) {
      this.ui.dialogue(CHAPITRE_BOUCLE, 'La bande s’arrête sur le « oui » de Higgs. La Voix murmure : « Vous n’avez pas oublié. Quelqu’un a réenregistré par-dessus. »', [
        { texte: 'Recommencer l’exercice', agir: () => this.exerciceBoucle(debutBoucle(), true) },
        quitter,
      ])
      return
    }
    const details = 'Passage ' + (etat.passage + 1) + '/' + TOTAL_BOUCLE
    if (original) {
      this.ui.dialogue('La bande originale', 'Retenez ce que Mike et Higgs ont réellement dit. ' + ORIGINAL_BOUCLE.join(' '), [
        { texte: 'Écouter la version de Higgs', agir: () => this.exerciceBoucle(etat) },
        quitter,
      ], { details })
      return
    }
    this.ui.dialogue(CHAPITRE_BOUCLE, (etat.retour || 'Une seule phrase a changé. Laquelle ?'), [
      ...lignes.map((texte, i) => ({ texte, agir: () => this.exerciceBoucle(identifierBoucle(etat, i)) })),
      { texte: 'Relire la bande originale', agir: () => this.exerciceBoucle(etat, true) },
      quitter,
    ], { details })
  }
  private exerciceOeil(etat: ExerciceOeil) {
    if (!this.monde || this.agent !== this.d.generaux.oeil || !this.d.repris.includes('maitre')) return
    const fermer = () => this.h.fermer()
    const vue = observatoireOeil(etat)
    if (!vue) {
      this.ui.dialogue(CHAPITRE_OEIL, 'Derrière le dernier pilier, le faisceau vous perd. La Voix murmure : « Voilà. On ne bat pas un regard. On le laisse passer. » Le vrai faisceau attend dans la Sylve.', [
        ...(!this.d.repris.includes('oeil') ? [{ texte: 'S’approcher de L’Œil dans la Sylve', agir: () => this.commencerOeil() }] : []),
        { texte: 'Recommencer l’exercice', agir: () => this.exerciceOeil(debutOeil()) },
        { texte: 'Repartir explorer', agir: fermer },
      ])
      return
    }
    const observation = vue.expose ? 'Le faisceau couvre le prochain passage.' : 'Le faisceau éclaire ailleurs. Le prochain passage est dans l’ombre.'
    const texte = (etat.retour || 'La Voix vous montre le trajet entre trois piliers. Derrière un pilier, vous restez à couvert.') + ' ' + observation
    this.ui.dialogue(CHAPITRE_OEIL, texte, [
      { texte: 'Attendre à couvert', agir: () => this.exerciceOeil(avancerOeil(etat, 'attendre')) },
      { texte: 'Traverser jusqu’au prochain pilier', agir: () => this.exerciceOeil(avancerOeil(etat, 'traverser')) },
      { texte: 'Quitter l’exercice', agir: fermer },
    ], { details: 'Piliers franchis : ' + etat.etape + '/3' })
  }
  private ouvrirArchiveSavant(vue: 'ouverture' | 'resume' | 'registre' | 'indice' = 'ouverture') {
    this.ui.dialogue(CHAPITRE_SAVANT, ARCHIVE_SAVANT[vue], [
      ...(vue === 'resume' ? [] : [{ texte: 'Lire le résumé de Higgs', agir: () => this.ouvrirArchiveSavant('resume') }]),
      ...(vue === 'registre' ? [] : [{ texte: 'Examiner le registre d’origine', agir: () => this.ouvrirArchiveSavant('registre') }]),
      ...(vue === 'registre' ? [{ texte: 'Chercher la provenance du registre', agir: () => this.ouvrirArchiveSavant('indice') }] : []),
      ...(vue === 'indice' ? [{ texte: 'Suivre la piste de la copie', agir: () => this.chercherArchiveSavant() }] : []),
      { texte: 'Repartir explorer', agir: () => this.h.fermer() },
    ])
  }
  /** La copie est associée à un souvenir du monde, sans ajouter de donnée distante. */
  private cibleArchiveSavant(): Souvenir | undefined {
    const m = this.monde
    if (!m || m.agent !== this.d.generaux.savant || !this.d.repris.includes('dilemme')
      || !this.d.archiveSavantCherchee || this.d.archiveSavantTrouvee || this.d.repris.includes('savant')) return
    return m.souvenirs.find(s => s.comp === 'savoirs') ?? m.souvenirs[0]
  }
  private chercherArchiveSavant() {
    this.d.archiveSavantCherchee = true
    this.h.partie.ecrire()
    if (!this.cibleArchiveSavant()) { this.recupererArchiveSavant(); return }
    this.situer()
    this.h.fermer()
    this.h.hud.noter('La copie du registre est signalée par un repère dans la Sylve.')
  }
  private recupererArchiveSavant() {
    this.d.archiveSavantTrouvee = true
    this.h.partie.ecrire()
    this.situer()
    this.ui.dialogue('La copie du registre', '03 h 19. Demande de restitution reçue. Le feuillet suivant manque, ici aussi. La copie a une signature indépendante ; le résumé de Higgs, aucune source.', [
      { texte: 'Rapporter la copie à la Voix', agir: () => this.h.fermer() },
    ])
  }
  private confronterSavant(retour = '') {
    if (!this.monde || this.agent !== this.d.generaux.savant || !this.d.archiveSavantTrouvee) return
    if (this.d.repris.includes('savant')) { this.ouvrirSouvenirSavant(); return }
    this.ui.dialogue(CHAPITRE_SAVANT,
      (retour ? retour + ' ' : '') + '« Le registre est incomplet », tranche le Savant. « Mon résumé, lui, donne une réponse. Qu’est-ce que votre copie prouve ? »', [
        { texte: 'Que Higgs a obéi à la demande', agir: () => this.confronterSavant('Aucune page ne confirme qu’il a obéi.') },
        { texte: 'Que Mike a demandé la main ; la suite reste inconnue', agir: () => this.vaincreSavant() },
        { texte: 'Que Mike a renoncé à la reprendre', agir: () => this.confronterSavant('C’est le résumé qui le prétend, pas le registre signé.') },
        { texte: 'Quitter la confrontation', agir: () => this.h.fermer() },
      ])
  }
  private vaincreSavant() {
    const d = this.d
    if (!d.archiveSavantTrouvee || d.repris.includes('savant')) return
    d.repris.push('savant')
    this.gagner(xpGeneral(niveauGeneral(this.niveau)), GENERAUX.savant.nom)
    this.h.partie.ecrire()
    this.h.joueur.restituer(this.d.repris)
    this.emettre({ type: 'repris', general: 'savant' })
    this.renouveler()
    this.sons.jouer('visage')
    this.ouvrirSouvenirSavant()
  }
  private ouvrirSouvenirSavant() {
    this.ui.dialogue(SOUVENIR_SAVANT.titre, SOUVENIR_SAVANT.texte, [
      { texte: 'Relire le souvenir du Dilemme', agir: () => this.ouvrirSouvenirDoute() },
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private ouvrirSouvenirDoute() {
    this.ui.dialogue(SOUVENIR_DOUTE.titre, SOUVENIR_DOUTE.texte + ' Derrière le masque, l’œil gauche de Mike se rouvre.', [
      ...(this.d.souvenirVeilleLu ? [{ texte: 'Relire le souvenir de la veille', agir: () => this.ouvrirSouvenirVeille() }] : []),
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private ouvrirSouvenirVeille() {
    this.d.souvenirVeilleLu = true
    this.h.partie.ecrire()
    this.ui.dialogue(SOUVENIR_VEILLE.titre, SOUVENIR_VEILLE.texte, [
      { texte: 'Fermer', agir: () => this.h.fermer() },
    ])
  }
  private presenter(q: Quete) {
    this.ui.dialogue(q.titre, q.recit, [
      { texte: 'Accepter la quête', agir: () => {
        this.accepter(q)
        if (q.genre === 'eveil' || !this.offres.length || this.d.actives.length >= MAX_ACTIVES) this.h.fermer()
        else this.accueilVoix('C’est entendu. Souhaitez-vous emporter autre chose ?')
      } },
      { texte: 'Revenir aux autres quêtes', agir: () => this.accueilVoix('Prenez votre temps.') },
    ], { details: this.ui.detailsDe(q), couleur: q.comp ? regionColor(q.comp) : OR })
  }

  /** Épreuve : la réponse est prise en compte à la fermeture, même par Échap. */
  private epreuve(q: QueteActive) {
    const e = q.etapes[q.etape]
    if (e.type === 'dilemme') {
      this.ouvertes.add(`${q.id}:${q.etape}`)
      this.h.panneau(() => this.ui.dialogue(`La Voix ${deAgent(q.agent)}`, e.question, e.choix.map((c, i) => ({
        texte: c.texte, sous: c.sous, agir: () => {
          if (c.penchant) this.d.penchants = { ...this.d.penchants, [c.penchant]: this.d.penchants[c.penchant] + 1 }
          this.apres.push(() => this.appliquer(q, { type: 'tranche', choix: i }))
          this.sons.jouer('choix')
          this.h.fermer()
        },
      })), { panneau: 'epreuve', couleur: q.comp ? regionColor(q.comp) : OR }))
      return
    }
    if (e.type !== 'question') return
    this.ouvertes.add(`${q.id}:${q.etape}`)
    this.h.panneau(() => this.ui.dialogue(`Épreuve de la Voix ${deAgent(q.agent)}`, e.question, e.choix.map((c, i) => ({
      texte: c, agir: () => {
        this.apres.push(() => this.appliquer(q, { type: 'reponse', choix: i }))
        this.sons.jouer(i === e.bon ? 'bonneReponse' : 'mauvaiseReponse')
        this.ui.corriger(e.bon, i, i === e.bon ? 'C’est exact. Vous êtes bien vous.' : 'Ce n’était pas cela. Mais vous avez hésité, et lui n’hésite jamais.', () => this.h.fermer())
      },
    })), { panneau: 'epreuve', couleur: q.comp ? regionColor(q.comp) : OR }))
  }

  /** Vrai pendant une conversation : la caméra cadre alors la Voix. */
  get face() { return this.h.hud.panneau === 'dialogue' ? this.voix : null }

  panneauFerme(p: Panneau) {
    const l = this.apres
    this.apres = []
    for (const f of l) f()
    // après une lecture qui mène à l'épreuve, la Voix interroge sans attendre
    if (p === 'lecture') this.attente = 0.6
  }

  /* ── gestes propres à l'aventure ── */
  /** La Voix est à portée, et mieux placée que cette plante : plus proche, ou davantage en face. */
  devance(s: Souvenir) {
    if (s === this.cibleArchiveSavant()) return false
    const v = this.voix, { position: p, cap } = this.h.joueur
    if (this.butins.proche(p) || this.presCloche(p)) return true // butin et cloche de défi passent avant tout
    if (!v || v.distance(p) >= PORTEE_VOIX) return false
    const note = (x: number, z: number) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1; return d * 1.3 - 0.6 * (dx * Math.sin(cap) + dz * Math.cos(cap)) }
    return note(v.x, v.z) < note(s.x, s.z)
  }
  /** Ce que la touche « agir » fait ici, avant la lecture ordinaire. */
  occasion(s: Souvenir | null): Occasion | null {
    const p = this.h.joueur.position
    const boucle = this.occasionBoucle()
    if (boucle) return boucle
    const veillee = this.occasionVeillee()
    if (veillee) return veillee
    if (this.oeil?.aPorteeBobine(p)) {
      if (!this.oeil.finAccessible) return { texte: 'Franchissez d’abord les trois abris', agir: null }
      if (this.oeil.estVu(p)) return { texte: 'Attendre que le faisceau tourne', agir: null }
      return { texte: 'Récupérer la bobine', agir: () => this.reprendreBobineOeil() }
    }
    const b = s ? null : this.butins.proche(p)
    if (b) return { texte: `Ramasser ${LEGENDAIRES[b.piece].nom}`, agir: () => { this.h.joueur.faire('PickUp', 1.4); this.ramasser(b) } }
    if (!s && this.presCloche(p)) return { texte: this.d.repris.includes('tocsin') ? 'Sonner la cloche (rejouer le Tocsin)' : 'Sonner la cloche pour défier le Tocsin', agir: () => { this.h.joueur.faire('Interact'); this.defierTocsin() } }
    if (!s && this.voix && this.voix.distance(p) < PORTEE_VOIX) return { texte: `Parler à la Voix ${deAgent(this.agent)}`, agir: () => this.parler() }
    if (s && s === this.cibleArchiveSavant()) return {
      texte: 'Ramasser la copie du registre', agir: () => this.h.panneau(() => this.recupererArchiveSavant()),
    }
    if (!s) return null
    if (this.voile(s)) return { texte: 'Voilé par l’Oubli : repoussez les créatures de ce nid', agir: null }
    if (!s.eveille) return null
    for (const q of this.d.actives) {
      const e = q.etapes[q.etape]
      if (e.type === 'rattacher' && e.vers === s.node.id && q.agent === this.agent && this.parId.get(e.de)?.eveille) return { texte: 'Nouer le filament à ce souvenir', agir: () => this.nouer(e.de, e.vers) }
      if (e.type === 'confier' && e.cible === s.node.id && e.agent === this.agent) return { texte: 'Confier le savoir que vous portez', agir: () => { this.h.joueur.faire('Use_Item'); this.h.joueur.trainee.eclat(new THREE.Vector3(s.x, s.y + s.haut, s.z), 50, 0.9); this.emettre({ type: 'confie', cible: e.cible }) } }
    }
    return null
  }
  /** Souvenir caché par un nid encore habité. */
  voile(s: Souvenir) { return this.combat.voile(s.node.id) }
  /** Ce que les touches font en combat : d'abord ce qui presse, puis un rappel des gestes le temps des premières rencontres. */
  conseils(): Invite[] {
    const c = this.combat, l: Invite[] = [], n = this.d.vaincues
    if (!c.enCombat) return l
    if (c.achevable) l.push({ action: 'agir', texte: 'Achever' })
    if (c.jauge.plein && !c.jauge.enEveil) l.push({ action: 'appel', texte: 'Éveil' })
    if (c.vie < c.vieMax * 0.4 && this.d.seve > 0) l.push({ action: 'glisser', texte: 'Boire la sève' })
    if (l.length) return l
    if (n <= 3) return [{ action: 'attaque', texte: 'Frapper' }, { action: 'esquive', texte: 'Esquiver' }, { action: 'pouvoir', texte: 'Pouvoir' }, { action: 'viser', texte: 'Verrouiller' }]
    if (n <= 12 || (c.duel && this.d.duels < 2)) return [{ action: 'agir', texte: 'Parer quand un éclat blanc brille' }, { action: 'esquive', texte: 'Esquiver le rouge' }]
    return l
  }
  private nouer(de: string, vers: string) {
    const a = this.parId.get(de)!, b = this.parId.get(vers)!, l = (this.d.liens[this.agent] ??= [])
    l.push([de, vers])
    this.monde!.relier(l)
    this.lacherFil()
    this.h.joueur.faire('Interact')
    for (const s of [a, b]) this.h.joueur.trainee.eclat(new THREE.Vector3(s.x, s.y + s.haut, s.z), 40, 0.8)
    this.sons.jouer('lien')
    this.gagner(XP.rattacher, 'souvenir rattaché')
    this.emettre({ type: 'rattache', de, vers })
  }

  /** Filament tiré du souvenir réveillé jusqu'à la main du joueur. */
  private tirerFil() {
    const q = this.suivie, e = q?.etapes[q.etape], de = e?.type === 'rattacher' && q!.agent === this.agent ? this.parId.get(e.de) : undefined
    if (!de?.eveille) { this.lacherFil(); return }
    if (this.fil?.de !== de) {
      this.lacherFil()
      const c = new THREE.Color(regionColor(de.comp)), a = new THREE.Vector3(de.x, de.y + de.haut, de.z)
      const r = new Rubans([{ a, b: a.clone(), c: a.clone(), ca: c, cb: new THREE.Color(this.h.u.uEclatJoueur.value), ia: -9, ib: -9, poids: 1 }], { segments: 28, largeur: 1, largeurMonde: 0.014, trait: 1.4, vitesse: 13, brume: 0.02, depthTest: true })
      r.u.uOpacite.value = 0.34
      r.u.uEcran.value.set(innerWidth, innerHeight)
      this.monde!.scene.add(r.mesh)
      this.fil = { r, de }
    }
    const p = this.h.joueur.position, g = this.fil!.r.mesh.geometry, d = Math.hypot(p.x - de.x, p.z - de.z)
    const ecrire = (n: string, x: number, y: number, z: number) => { const t = g.getAttribute(n) as THREE.InstancedBufferAttribute; t.setXYZ(0, x, y, z); t.needsUpdate = true }
    ecrire('iB', p.x, p.y + 1.15, p.z)
    ecrire('iC', (p.x + de.x) / 2, Math.max(p.y, de.y) + 2.2 + d * 0.16, (p.z + de.z) / 2)
  }
  private lacherFil() {
    if (!this.fil) return
    this.fil.r.mesh.removeFromParent()
    this.fil.r.dispose()
    this.fil = null
  }

  /* ── objectifs ── */
  /** Où aller maintenant : positions de l'étape en cours, la plus proche d'abord. */
  private situer() {
    const m = this.monde
    if (!m) return
    const q = this.suivie, p = this.h.joueur.position, l: ReperePose[] = [], t = m.terrain
    const porte = (agent: string | undefined) => { const a = m.portails.find(o => o.agent === agent); if (a) l.push({ x: a.x, y: a.y + 4.4, z: a.z }) }
    const plante = (s: Souvenir | undefined) => { if (s) l.push({ x: s.x, y: s.y + s.haut * (s.eveille ? 1 : 0.5), z: s.z }) }
    for (const r of q ? reperes(q, m.agent) : []) switch (r.type) {
      case 'voix': if (this.voix) l.push({ x: this.voix.x, y: this.voix.groupe.position.y + 2.9, z: this.voix.z }); break
      case 'souvenir': plante(this.parId.get(r.id)); break
      case 'graines': for (const s of m.souvenirs) if (!s.eveille && (!r.comp || s.comp === r.comp)) plante(s); break
      case 'zone': { const a = r.comp === 'reflexes' ? { x: 0, z: 0 } : t.secteur(r.comp).ancre; l.push({ x: a.x, y: t.hauteur(a.x, a.z) + 2, z: a.z }); break }
      case 'portail': porte(r.agent); break
      case 'nids': {
        const nids = this.combat.chercher(r.espece, r.comp)
        for (const n of nids) l.push({ x: n.x, y: t.hauteur(n.x, n.z) + 2, z: n.z })
        if (!nids.length) porte(this.autres[0]?.agent) // cerveau trop petit pour abriter un nid : la chasse se fait ailleurs
        break
      }
      case 'heraut': { const h = this.combat.herauts.ou(r.id); if (h) l.push({ x: h.x, y: t.hauteur(h.x, h.z) + h.haut + 0.6, z: h.z }); break }
      case 'arene': {
        if (this.tocsin) {
          const c = this.tocsin.clocheDefi
          l.push({ x: c.x, y: c.y + 3.1, z: c.z })
        } else {
          const d = TOCSIN.arene.rayon - 1.7, x = t.lave.x + Math.cos(t.entree) * d, z = t.lave.z + Math.sin(t.entree) * d
          l.push({ x, y: t.hauteur(x, z) + 3, z })
        }
        break
      }
    }
    // un lien à nouer se fait en deux temps : réveiller la graine, puis rejoindre l'autre souvenir
    const e = q?.etapes[q.etape]
    if (e?.type === 'rattacher' && q!.agent === m.agent) { l.length = 0; plante(this.parId.get(this.parId.get(e.de)?.eveille ? e.vers : e.de)) }
    const d = (r: ReperePose) => (r.x - p.x) ** 2 + (r.z - p.z) ** 2
    const archive = this.cibleArchiveSavant()
    const reprendreSavant = this.d.archiveSavantTrouvee && !this.d.repris.includes('savant') && m.agent === this.d.generaux.savant
    this.cibles = l.sort((a, b) => d(a) - d(b)).slice(0, 6)
    if (this.boucle) { const b = this.boucle.trace.centre; this.cibles = [{ x: b.x, y: b.y + 2.8, z: b.z }, ...this.cibles].slice(0, 6) }
    else if (this.veillee) {
      // les stèles recouvertes, sinon le centre où l'aube se lève
      const { veille: v, site: c } = this.veillee, dorment = c.steles.filter((_, i) => v.lues[i] === null).sort((a, b) => d({ ...a }) - d({ ...b }))
      this.cibles = [...(dorment.length ? dorment.map(s => ({ x: s.x, y: s.y + 2.9, z: s.z })) : [{ x: c.centre.x, y: c.centre.y + 2.6, z: c.centre.z }]), ...this.cibles].slice(0, 6)
    } else if (this.oeil) { const o = this.oeil.objectif; this.cibles = [{ x: o.x, y: o.y + 1.8, z: o.z }, ...this.cibles].slice(0, 6) }
    else if (archive) this.cibles = [{ x: archive.x, y: archive.y + archive.haut, z: archive.z }, ...this.cibles].slice(0, 6)
    else if (reprendreSavant && this.voix) this.cibles = [{ x: this.voix.x, y: this.voix.groupe.position.y + 2.9, z: this.voix.z }, ...this.cibles].slice(0, 6)
    this.reperes.poser(this.cibles)
    if (this.voix) this.voix.visee = l.some(r => r.x === this.voix!.x && r.z === this.voix!.z)
    this.h.hud.reperes = this.cibles
    this.ui.suivre(q, q ? compte(q) : null, this.d.actives.length - 1)
  }
  /** Objectif le plus proche, pour le compagnon. */
  get but() { return this.cibles[0] ?? null }

  /* ── carnet ── */
  carnet(onglet?: Onglet) {
    const d = this.d, m = this.monde!, moi = this
    const choisi = () => { this.combat.ajuster(); this.sons.jouer('choix'); this.h.partie.sauver() }
    this.h.panneau(() => this.ui.carnet({
      etat: this.etat(),
      resume: `Niveau ${this.niveau} · ${pluriel(d.faites.length, 'quête accomplie', 'quêtes accomplies')}${d.duels ? ` · ${pluriel(d.duels, 'héraut vaincu', 'hérauts vaincus')}` : ''}`,
      histoire: {
        ...filHistoire(d, m.agent),
        envers: ENVERS[tendance(d.penchants) ?? 'indecis'] + (d.origine ? ` Avant tout cela, vous étiez ${ORIGINES[d.origine].nom.toLowerCase()}.` : ''),
        souvenir: d.repris.includes('fossoyeur') ? { titre: SOUVENIR_FOSSOYEUR.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirFossoyeur()) }
          : d.repris.includes('boucle') ? { titre: SOUVENIR_BOUCLE.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirBoucle()) }
          : d.repris.includes('oeil') ? { titre: SOUVENIR_OEIL.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirOeil()) }
          : d.repris.includes('maitre') ? { titre: SOUVENIR_MAITRE.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirMaitre()) }
          : d.repris.includes('savant') ? { titre: SOUVENIR_SAVANT.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirSavant()) }
          : d.repris.includes('dilemme') ? { titre: SOUVENIR_DOUTE.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirDoute()) }
          : d.souvenirVeilleLu ? { titre: SOUVENIR_VEILLE.titre, lire: () => this.h.panneau(() => this.ouvrirSouvenirVeille()) } : null,
      },
      actives: d.actives, suivie: d.suivie, compte,
      suivre: id => { d.suivie = id; this.h.partie.sauver(); this.situer(); this.h.fermer() },
      abandonner: id => {
        const q = d.actives.find(q => q.id === id)
        if (q?.genre === 'saga') d.sagas = Object.fromEntries(Object.entries(d.sagas).filter(([a]) => a !== q.agent)) // abandonner ne coûte pas une semaine d'attente
        d.actives = d.actives.filter(q => q.id !== id)
        this.convoquer()
        if (d.suivie === id) d.suivie = d.actives[0]?.id ?? null
        this.h.partie.sauver()
        this.renouveler()
        this.carnet()
      },
      repondre: id => { const q = d.actives.find(a => a.id === id); if (q) this.epreuve(q) },
      lus: m.souvenirs.filter(s => s.lu),
      relire: s => this.h.lire(s),
      repris: d.repris,
      scenes: CATALOGUE_SCENES.filter(s => d.scenes.includes(s.id)).map(s => ({ texte: s.bouton, revoir: () => { void this.jouerScene(s.id, true) } })),
      pieces: d.pieces,
      get equipement() { return d.equipement },
      equiper: p => { d.equipement = equiper(d.equipement, p); accorder(d); this.combat.ajuster(); this.sons.jouer('objet'); this.h.partie.sauver() },
      get sac() { return d.sac },
      get tenue() { return d.tenue },
      get resine() { return d.resine },
      porterObjet: u => { porterObjet(d, u); this.combat.ajuster(); this.sons.jouer('objet'); this.h.partie.sauver() },
      recycler: l => { if (recycler(d, l)) { this.sons.jouer('objet'); this.h.partie.sauver() } },
      ameliorer: u => { if (ameliorer(d, u)) { this.combat.ajuster(); this.sons.jouer('trouvaille'); this.h.partie.sauver() } },
      get attributs() { return d.attributs },
      get talents() { return d.talents },
      get niveau() { return moi.niveau },
      get classe() { return d.classe },
      get seves() { return sevesBlanches(d) },
      prendreClasse: k => { if (prendreClasse(d, k)) { this.seves = sevesBlanches(d); choisi(); this.h.partie.ecrire(); this.sons.jouer('niveau') } },
      placer: k => { d.attributs = placer(d.attributs, k, this.niveau); choisi() },
      apprendre: (p, k) => { d.talents = apprendre(d.talents, p, k, this.niveau); choisi() },
    }, onglet))
  }
  private etat() { const n = this.h.partie.niveau; return { ...n, vie: this.combat.vie, vieMax: this.combat.vieMax, influx: this.combat.influx, influxMax: this.combat.influxMax, aChoisir: pointsLibres(this.d.attributs, n.niveau) + paliersLibres(this.d.talents, n.niveau).length + (this.d.classe ? 0 : 1) } }

  /* ── à chaque image ── */
  /** `occupe` : chargement ou transition, rien ne doit agir. */
  maj(dt: number, occupe: boolean) {
    const m = this.monde
    if (!m || this.finie) return
    const p = this.h.joueur.position, panneau = this.h.hud.panneau, cine = this.cinemas.actif
    if (cine) this.cinemas.maj(dt)
    if (this.boucle && !occupe && !panneau && this.boucle.eloigne(p)) this.fermerBoucle()
    this.combat.maj(dt, occupe || !!panneau || cine || !!this.boucle || !!this.veillee)
    if (this.tocsin) {
      if (!occupe && !panneau && !cine) this.tocsin.maj(dt * this.combat.ralenti, this.combat.proie)
      if (this.combat.general === this.tocsin) this.ui.duel(occupe || panneau || cine || this.combat.occupe ? null : this.tocsin.etatBarre())
    }
    if (this.oeil && !occupe && !panneau && !cine && !this.combat.occupe) this.oeil.maj(dt, p)
    if (this.veillee && !occupe && !panneau && !cine) this.majVeillee(dt)
    const maitre = this.maitre
    if (maitre && !occupe && !panneau && !cine && !this.combat.occupe) maitre.maj(dt * this.combat.ralenti, this.combat.proie)
    if (this.maitre) this.ui.duel(occupe || panneau || cine || this.combat.occupe ? null : this.maitre.etatBarre())
    this.sons.ambiance(this.zoneVue, cine ? 0 : this.combat.danger)
    this.ui.combat(this.combat.enCombat && !occupe)
    this.butins.maj(dt)
    this.voix?.maj(dt, p, panneau === 'dialogue' || panneau === 'epreuve' || this.ui.parle)
    this.tirerFil()
    this.horloge += dt
    if (this.horloge > 0.3) { this.horloge = 0; this.situer() }
    const c = this.cibles[0] ?? null, d = c ? Math.hypot(c.x - p.x, c.z - p.z) : 0
    this.ui.viser(panneau ? null : c, d)
    this.ui.etat(this.etat())
    // une onde au sol signale l'objectif quand il est proche
    this.ping -= dt
    if (c && d < 26 && d > 2 && this.ping <= 0 && !panneau) { this.ping = 1.7; this.h.joueur.poserPas(c.x, c.z, m.terrain.hauteur(c.x, c.z)) }
    // jamais au milieu d'un combat
    if (this.attente > 0 && !panneau && !this.combat.duel && this.combat.danger < 0.2 && (this.attente -= dt) <= 0) {
      const q = this.d.actives.find(a => interroge(a) && !this.ouvertes.has(`${a.id}:${a.etape}`))
      if (q) this.epreuve(q)
    }
  }

  dispose() {
    this.finie = true
    this.fin.abort()
    this.sortir()
    this.cinemas.dispose()
    this.h.joueur.restituer([])
    this.musique.dispose()
    this.combat.dispose()
    this.sons.dispose()
    this.reperes.dispose()
    this.butins.dispose()
    this.ui.dispose()
    this.h.partie.ecrire()
  }
}
