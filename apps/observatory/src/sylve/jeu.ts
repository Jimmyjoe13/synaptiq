/* Boucle de la Sylve : déplacement, caméra, interactions, portails et rendu. */
import * as THREE from 'three'
import { api, regionColor, type BrainGraph } from '../api'
import { Chaine } from '../rendu/chaine'
import { cuireCiel, semerEtoiles } from '../rendu/ciel'
import { Qualite } from '../rendu/qualite'
import { borner, lisse } from './bruit'
import type { Aventure } from './aventure/aventure'
import { ecranTitre, reglagesPause, type GestesAccueil } from './aventure/accueil'
import { porteA } from './aventure/objets.ts'
import { Partie } from './aventure/partie.ts'
import type { Mode } from './aventure/types.ts'
import { Commandes } from './commandes'
import { creerUniformes } from './commun'
import { Compagnon } from './compagnon'
import { choisir, Explorateur, type Allure } from './explorateur'
import { Hud, type Invite, type Panneau } from './hud'
import { Monde, type Portail, type Souvenir, type Voisin } from './monde'
import { CATALOGUE, Progression } from './progression'
import { vetir } from './tenue.ts'
import { NIVEAU_EAU } from './terrain'

export interface OptionsSylve {
  agent: string
  souvenir?: string | null
  mode?: Mode | null // absent : l'écran d'entrée demande
  cerveaux: { agent: string; total: number; zones: Record<string, number> }[] // zones : souvenirs par compartiment
  couleur(agent: string): string
  charger(agent: string): Promise<BrainGraph>
  quitter(agent: string, souvenir?: string): void
}

const MARCHE = 4.1
const COURSE = 8.6
const PLANE = 11.5
const GLISSE = 27
const PESANTEUR = 23
const ELAN = 9.6

/** Ciel de la Sylve : lune, aurores et voûte du crâne parcourue de veines. */
const CIEL = /* glsl */`
  vec3 lune = normalize(vec3(-0.5, 0.37, -0.78));
  float h = clamp(d.y, -1.0, 1.0), m = max(0.0, dot(d, lune));
  c = mix(vec3(0.012, 0.030, 0.056), vec3(0.002, 0.005, 0.016), smoothstep(-0.02, 0.5, h));
  float n = fbm(d * 2.4 + 3.0 * vec3(fbm(d * 2.0), fbm(d * 2.0 + 9.0), 0.0));
  c += vec3(0.012, 0.018, 0.050) * smoothstep(0.4, 0.8, n) * smoothstep(0.0, 0.4, h);
  // aurores : rideaux étirés à la verticale
  float a = atan(d.z, d.x), r = fbm(vec3(cos(a) * 3.0, sin(a) * 3.0, h * 0.7)), f = fbm(vec3(cos(a) * 16.0, sin(a) * 16.0, h * 1.2));
  float rideau = smoothstep(0.46, 0.66, r) * smoothstep(0.08, 0.26, h) * smoothstep(0.85, 0.30, h) * (0.35 + f);
  c += mix(vec3(0.01, 0.16, 0.12), vec3(0.10, 0.04, 0.20), smoothstep(0.2, 0.6, h)) * rideau * 0.62;
  // suture de la voûte crânienne
  float v = abs(fbm(d * 3.1 + 20.0) - 0.5), w = abs(fbm(d * 7.0 + 40.0) - 0.5);
  c += vec3(0.05, 0.16, 0.22) * (smoothstep(0.016, 0.0, v) * 0.35 + smoothstep(0.010, 0.0, w) * 0.10) * smoothstep(0.15, 0.6, h);
  // lune et son halo
  float disque = smoothstep(0.99905, 0.99925, m);
  float mers = smoothstep(0.40, 0.62, fbm(d * 21.0 + 3.0));
  c = mix(c, vec3(1.25, 1.42, 1.70) * (0.42 + 0.50 * mers + 0.18 * fbm(d * 90.0)), disque);
  c += vec3(0.20, 0.28, 0.42) * pow(m, 90.0) * 0.55 + vec3(0.05, 0.08, 0.14) * pow(m, 7.0);`

interface Place { x: number; z: number; cap: number }
interface Glissade { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; long: number; t: number; de: Souvenir; vers: Souvenir }

export class Jeu {
  private renderer: THREE.WebGLRenderer
  private chaine: Chaine
  private camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.15, 900)
  private qualite: Qualite
  private px = 1
  private u = creerUniformes()
  private ciel: THREE.CubeTexture
  private etoiles = semerEtoiles(1800, 620, 0)
  private cmd: Commandes
  private hud: Hud
  private prog = new Progression()
  private partie = new Partie({ getItem: c => localStorage.getItem(c), setItem: (c, v) => localStorage.setItem(c, v) })
  private mode: Mode | null = null
  private aventure: Aventure | null = null // n'existe qu'en mode Aventure
  private graphe: BrainGraph | null = null
  private joueur = new Explorateur(this.u)
  private compagnon = new Compagnon(this.u)
  private monde: Monde | null = null
  private v = new THREE.Vector3()
  private auSol = true
  private depuisSol = 0
  private plane = false
  private saut = false
  private glissade: Glissade | null = null
  private lacet = 0
  private tangage = 0.22
  private dist = 5.2
  private distVoulue = 5.2
  private recul = 5.2 // distance réelle, après évitement du relief
  private leve = 0
  private regard = new THREE.Vector3()
  private sansRegard = 9
  private secousse = 0
  private epaule = 0 // décalage de la caméra quand une arme à distance est en main
  private refuge: Place = { x: 0, z: 0, cap: 0 } // dernier portail approché : on y revient après une défaite
  private proche: Souvenir | null = null
  private cibleLien = -1
  private reveil = 0
  private pousses: { s: Souvenir; t: number }[] = []
  private visee: Souvenir | null = null
  private zone = ''
  private zoneVue = ''
  private stableZone = 0
  private sortie = 0 // délai avant de pouvoir reprendre un portail
  private occupe = true // chargement ou transition en cours
  private dernier = 0
  private tour = 0
  private fini = false
  private densite: number
  private anneaux = new AbortController()
  private tmp = new THREE.Vector3()
  private calme = matchMedia('(prefers-reduced-motion: reduce)') // pas de secousse de caméra

  constructor(private canvas: HTMLCanvasElement, conteneur: HTMLElement, private o: OptionsSylve) {
    const tactile = matchMedia('(pointer: coarse)').matches
    this.densite = tactile ? 0.35 : 1
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.25
    this.chaine = new Chaine(this.renderer, tactile ? 0 : 2)
    this.qualite = new Qualite(r => {
      this.px = r
      this.renderer.setPixelRatio(r)
      this.chaine.taille()
      this.etoiles.material.uniforms.uPx.value = Math.max(1, r)
      this.monde?.majEcran(innerWidth, innerHeight, r)
    }, Math.min(devicePixelRatio, tactile ? 1 : 1.25))
    this.ciel = this.u.uCiel.value = cuireCiel(this.renderer, CIEL, 1024)

    this.cmd = new Commandes(canvas)
    this.hud = new Hud(this.prog, {
      reprendre: () => this.fermerPanneau(),
      quitter: s => this.quitter(s),
      ouvrirCarte: () => this.basculer('carte'),
      ouvrirAtelier: () => this.basculer('atelier'),
      ouvrirPause: () => this.basculer('pause'),
      voyager: c => void this.voyagerVers(c),
      glisser: (s, i) => { this.fermerPanneau(); this.glisser(s, i) },
      apparence: a => { this.habiller(a).then(() => this.aventure?.combat.rhabiller()).catch(() => this.hud.noter('Personnage indisponible : choisissez-le de nouveau pour réessayer')) },
      reglages: r => this.qualite.setMode(r.qualite),
      bouton: (a, e) => (e ? this.cmd.appuyer(a) : this.cmd.relacher(a)),
    })
    conteneur.append(this.hud.racine)
    this.cmd.brancherManche(this.hud.manche)
    this.cmd.onSource = s => this.hud.setSource(s)
    this.hud.setSource(tactile ? 'tactile' : 'clavier')
    if (tactile) this.cmd.source = 'tactile'
    // une capture qui arrive sous un panneau (reprise tardive) est rendue aussitôt, et reprise à la fermeture
    this.cmd.onVerrou = actif => {
      if (actif && this.hud.panneau) { this.cmd.liberer(); return }
      // Échap rend d'abord la souris au navigateur : on en profite pour ouvrir la pause (sauf pendant une cinématique)
      if (!actif && !this.hud.panneau && !this.occupe && !this.aventure?.cinema && !this.fini) this.basculer('pause')
    }
    addEventListener('resize', () => this.redimensionner(), { signal: this.anneaux.signal })
    this.cmd.onNaviguer = s => this.hud.naviguer(s)
    this.cmd.onValider = () => (document.activeElement as HTMLElement | null)?.click()
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.prog.ecrire(); this.partie.ecrire() } }, { signal: this.anneaux.signal })
    if (this.prog.d.reglages.qualite !== 'auto') this.qualite.setMode(this.prog.d.reglages.qualite)
  }

  private async habiller(a = this.prog.d.apparence) {
    this.compagnon.habiller(a.compagnon, new THREE.Color(CATALOGUE.eclat.choix.find(c => c.id === a.eclat)?.couleur))
    const d = this.partie.d, visible = this.mode === 'aventure' && this.prog.d.montrer
    const porte = visible ? Object.fromEntries((['masque', 'cape', 'gants', 'bottes'] as const).flatMap(s => { const o = porteA(d.sac, d.tenue, s); return o ? [[s, o]] : [] })) : null
    await this.joueur.habiller(a, undefined, vetir(choisir(a), porte, regionColor))
  }

  async demarrer() {
    this.hud.voile(`Entrée dans ${this.o.agent}`)
    this.redimensionner()
    await this.habiller()
    // un mode demandé par l'adresse mais impossible à charger ramène à l'écran d'entrée
    if (this.o.mode) await this.installer(this.o.mode).catch(e => { this.mode = null; this.hud.noter(`L’aventure n’a pas pu commencer : ${(e as Error).message}`) })
    await this.entrer(this.o.agent, { souvenir: this.o.souvenir })
    if (this.mode) this.accueillir()
    else this.presenter()
  }

  /* ── balade ou aventure ── */
  /** Écran d'entrée, posé sur le monde déjà chargé. */
  private presenter() {
    this.cmd.bloque = this.cmd.menus = true
    this.cmd.vider()
    ecranTitre(this.hud, this.partie, this.monde!.agent, this.monde!.souvenirs.length, this.gestesAccueil)
  }
  private gestesAccueil: GestesAccueil = {
    choisir: m => void this.changerMode(m),
    quitter: () => this.quitter(),
    sons: () => this.aventure?.regler(),
    importee: () => void this.changerMode('aventure', true),
  }
  /** Prépare le mode : le code de l'aventure n'est chargé que si l'on y joue. */
  private async installer(m: Mode) {
    this.aventure?.dispose()
    this.aventure = null
    if (m === 'aventure') {
      const { Aventure } = await import('./aventure/aventure')
      if (this.fini) return
      const jeu = this
      const a = new Aventure({
        u: this.u, camera: this.camera, hud: this.hud, cmd: this.cmd, prog: this.prog, partie: this.partie, joueur: this.joueur, compagnon: this.compagnon, cerveaux: this.o.cerveaux,
        couleur: a => this.o.couleur(a), charger: a => this.o.charger(a), panneau: f => this.montrer(f), fermer: () => this.fermerPanneau(), lire: s => this.lire(s, false),
        get lacet() { return jeu.lacet },
        get tangage() { return jeu.tangage },
        habiller: () => { this.habiller().catch(() => {}) }, // une silhouette absente est déjà signalée par l'atelier
        glisse: () => !!this.glissade,
        auSol: () => this.auSol,
        secouer: f => { this.secousse = Math.max(this.secousse, f) },
        pousser: (x, z, y) => { this.v.x += x; this.v.z += z; if (y) { this.v.y = Math.max(this.v.y, y); this.auSol = this.saut = false } },
        reapparaitre: (f, ou) => this.reapparaitre(f, ou),
        replacer: (x, z, cap) => this.poser(x, z, cap),
      })
      try { await a.charger() } catch (e) { a.dispose(); throw e }
      if (this.fini) { a.dispose(); return }
      this.aventure = a
    }
    this.mode = this.partie.d.mode = m
    this.partie.sauver()
    this.habiller().catch(() => {}) // l'équipement ne se montre qu'en Aventure
    this.cmd.aventure = this.cmd.menus = m === 'aventure'
    this.hud.extraPause = reglagesPause(this.partie, this.prog, m, this.gestesAccueil)
  }
  private async changerMode(m: Mode, recharger = false) {
    if (this.occupe) return
    const premiere = !this.mode
    this.occupe = true
    this.hud.voile(m === 'aventure' ? 'L’Oubli gagne la Sylve' : 'Retour au calme')
    this.fermerPanneau()
    await new Promise(r => setTimeout(r, 380))
    if (this.fini) return
    try {
      await this.installer(m)
      const { x, z } = this.joueur.position
      if (recharger) { await this.habiller(); await this.entrer(this.monde!.agent, {}) }
      else if (this.aventure?.arene(this.monde!.agent)) await this.entrer(this.monde!.agent, { place: { x, z, cap: this.joueur.cap } }) // un général vit ici : son arène fait partie du relief
      else if (this.aventure) await this.aventure.entrer(this.monde!, this.graphe!)
      else if (!premiere) await this.entrer(this.monde!.agent, { place: { x, z, cap: this.joueur.cap } }) // monde refait : la Voix n'y laisse aucune trace
      await this.renderer.compileAsync(this.monde!.scene, this.camera)
    } catch (e) {
      // code ou modèles introuvables (nouvelle version en ligne, coupure) : la balade reste possible
      await this.installer('balade')
      this.hud.noter(`L’aventure n’a pas pu commencer : ${(e as Error).message}`)
    }
    if (this.fini) return
    this.adresse()
    this.occupe = false
    this.dernier = performance.now()
    this.hud.voile(null)
    if (premiere) this.accueillir()
  }
  private accueillir() {
    if (this.aventure) { this.aventure.accueillir(); return }
    if (this.prog.d.guideVu) return
    this.prog.d.guideVu = true
    this.prog.sauver()
    this.ouvrir('pause', true)
  }

  /* ── mondes ── */
  private async entrer(agent: string, arrivee: { souvenir?: string | null; depuis?: string; place?: Place }) {
    this.occupe = true
    this.renderer.setAnimationLoop(null)
    const graphe = await this.o.charger(agent)
    if (this.fini) return
    // laisse le voile s'afficher avant le calcul du monde
    await new Promise(r => setTimeout(r, 60))
    this.aventure?.sortir()
    this.monde?.scene.remove(...this.joueur.objets, this.compagnon.groupe, this.etoiles)
    this.monde?.dispose()
    const voisins: Voisin[] = this.o.cerveaux.filter(c => c.agent !== agent).map(c => ({ ...c, couleur: this.o.couleur(c.agent) }))
    const m = new Monde(agent, graphe, voisins, this.u, this.prog.ensemble('eveilles', agent), this.prog.ensemble('lus', agent), this.densite, this.aventure?.arene(agent))
    this.monde = m
    this.graphe = graphe
    this.o.agent = agent
    m.scene.background = this.ciel
    m.scene.add(...this.joueur.objets, this.compagnon.groupe, this.etoiles)
    m.majEcran(innerWidth, innerHeight, this.px)
    this.pousses = []
    this.proche = this.visee = null
    this.zone = this.zoneVue = ''
    this.hud.entrer(m)
    this.prog.d.dernier = agent
    this.prog.sauver()
    this.adresse()

    // point d'arrivée : un souvenir demandé, le portail d'où l'on vient, ou l'orée de la clairière
    const s = arrivee.souvenir ? m.souvenirs.find(q => q.node.id === arrivee.souvenir) : null
    const p = arrivee.depuis ? m.portails.find(q => q.agent === arrivee.depuis) : null
    if (s) this.poser(s.x + 1.6, s.z + 1.6, Math.atan2(-1, -1))
    else if (p) this.poser(...this.devant(p))
    else if (arrivee.place) this.poser(arrivee.place.x, arrivee.place.z, arrivee.place.cap)
    else this.poserAuCentre()
    const q = p ? this.devant(p) : ([m.depart.x, m.depart.z, m.depart.cap] as const)
    this.refuge = { x: q[0], z: q[1], cap: q[2] }
    await this.aventure?.entrer(m, graphe)

    await this.renderer.compileAsync(m.scene, this.camera)
    if (this.fini) return
    this.dernier = performance.now()
    this.sortie = 1.2
    this.occupe = false
    this.renderer.setAnimationLoop(this.image)
    // quelques images sous le voile pour que tout soit prêt à l'ouverture
    setTimeout(() => this.hud.voile(null), 350)
  }

  private poser(x: number, z: number, cap: number) {
    const m = this.monde!
    const p = this.tmp.set(x, 0, z)
    m.contenir(p, 0.4)
    p.y = Math.max(m.terrain.hauteur(p.x, p.z), NIVEAU_EAU - 0.5)
    this.v.set(0, 0, 0)
    this.glissade = null
    this.plane = false
    this.auSol = true
    this.joueur.teleporter(p, cap)
    this.compagnon.placer(p)
    this.lacet = cap
    this.tangage = 0.2
    this.regard.copy(p).y += 1.6
    this.u.uJoueur.value.copy(p)
  }

  /** Sept mètres devant un portail, dos à lui : x, z et cap. */
  private devant(p: Portail) { return [p.x + Math.sin(p.angle) * 7, p.z + Math.cos(p.angle) * 7, p.angle] as const }

  /** Arrivée au pied du grand tronc, face à la lune. */
  private poserAuCentre() {
    const d = this.monde!.depart
    this.poser(d.x, d.z, d.cap)
    this.tangage = 0.06
  }

  private async franchir(p: Portail) {
    this.occupe = true
    this.cmd.vider()
    this.aventure?.son('portail')
    this.hud.voile(`Passage vers ${p.agent}`)
    await new Promise(r => setTimeout(r, 420))
    const origine = this.monde!.agent
    try {
      await this.entrer(p.agent, { depuis: origine })
      this.debloquer()
    } catch (e) {
      // le monde actuel est intact : on ressort du portail
      this.hud.noter(`Passage impossible : ${(e as Error).message}`)
      this.poser(...this.devant(p))
      this.dernier = performance.now()
      this.sortie = 2
      this.occupe = false
      this.renderer.setAnimationLoop(this.image)
      this.hud.voile(null)
    }
  }

  /** Défaite : le corps tombe, un voile passe, et l'on se relève près du dernier portail, ou là où le combat le demande. */
  private async reapparaitre(puis: () => void, ou: Place | null = null) {
    const a = this.aventure, attendre = (ms: number) => new Promise(r => setTimeout(r, ms))
    this.cmd.bloque = true
    this.cmd.vider()
    await attendre(1500)
    if (this.fini || this.aventure !== a) return
    this.fermerPanneau()
    this.occupe = true
    this.hud.voile('L’Oubli vous a fait perdre le fil')
    await attendre(650)
    if (this.fini || this.aventure !== a) return
    const l = ou ?? this.refuge
    this.poser(l.x, l.z, l.cap)
    puis()
    await attendre(250)
    if (this.fini) return
    this.sortie = 1.2
    this.cmd.bloque = this.occupe = false
    this.hud.voile(null)
  }

  private async voyagerVers(comp: string) {
    const m = this.monde!
    this.fermerPanneau()
    this.occupe = true
    this.hud.voile('Voyage')
    await new Promise(r => setTimeout(r, 380))
    if (this.fini) return
    if (comp === 'reflexes') this.poserAuCentre()
    else {
      const a = m.terrain.secteur(comp).ancre, r = Math.hypot(a.x, a.z), recul = comp === 'alertes' ? m.terrain.vide + 7 : 7
      this.poser(a.x * (1 - recul / r), a.z * (1 - recul / r), Math.atan2(a.x, a.z))
    }
    this.occupe = false
    this.hud.voile(null)
  }

  private adresse() { history.replaceState(null, '', `#sylve=${encodeURIComponent(this.monde!.agent)}${this.mode ? `&mode=${this.mode}` : ''}`) }

  /* ── panneaux ── */
  /** Ouvre un panneau : le jeu se fige et la souris est rendue. */
  private montrer(ouvrir: () => void) {
    this.cmd.bloque = true
    this.cmd.vider()
    this.aventure?.son('ouvrir')
    ouvrir()
    this.cmd.liberer()
  }
  private ouvrir(p: 'carte' | 'atelier' | 'pause', premiere = false) {
    this.cmd.bloque = true
    this.cmd.vider()
    this.aventure?.son('ouvrir')
    if (p === 'carte') this.hud.carte(this.joueur.position, this.joueur.cap)
    else if (p === 'atelier') { this.hud.atelier(); this.joueur.faire('Cheer') } else this.hud.pause(premiere)
    this.cmd.liberer()
  }
  private basculer(p: 'carte' | 'atelier' | 'pause') {
    if (this.occupe || this.hud.panneau === 'titre') return
    const etait = this.hud.panneau
    if (etait) this.fermerPanneau()
    if (etait !== p) this.ouvrir(p)
  }
  private fermerPanneau() {
    const p: Panneau = this.hud.panneau
    if (!p) return
    this.hud.fermer()
    this.cmd.bloque = false
    this.cmd.vider()
    this.cmd.reprendreSouris()
    this.aventure?.son('fermer')
    this.aventure?.panneauFerme(p)
  }
  private quitter(souvenir?: string) {
    if (this.fini) return
    const agent = this.monde?.agent ?? this.o.agent
    this.prog.ecrire()
    this.partie.ecrire()
    this.o.quitter(agent, souvenir)
  }

  private debloquer(avant?: ReturnType<Progression['totaux']>) {
    if (avant) for (const n of this.prog.nouveautes(avant)) this.hud.noter(`Débloqué dans l’atelier : ${n}`)
    this.hud.compter()
  }

  /* ── interactions ── */
  private lire(s: Souvenir, surPlace = true) {
    const avant = this.prog.totaux()
    s.lu = true
    const nouveau = this.prog.ajouter('lus', this.monde!.agent, s.node.id)
    if (nouveau) this.debloquer(avant)
    if (surPlace) {
      this.joueur.cap = Math.atan2(s.x - this.joueur.position.x, s.z - this.joueur.position.z)
      this.joueur.faire('Interact')
    }
    this.montrer(() => this.hud.lire(s, api.memory(s.node.id)))
    if (surPlace) this.aventure?.lu(s, nouveau) // relire depuis le carnet ne fait pas avancer une quête
  }

  private reveiller(s: Souvenir) {
    const avant = this.prog.totaux()
    s.eveille = true
    this.reveil = 0
    this.prog.ajouter('eveilles', this.monde!.agent, s.node.id)
    this.pousses.push({ s, t: 0 })
    if (this.visee === s) this.visee = null
    this.joueur.faire('Cheer', 1.2)
    this.joueur.trainee.eclat(this.tmp.set(s.x, s.y + 0.3, s.z), 60, 0.9)
    // une onde de lumière part de la plante
    for (let i = 0; i < 3; i++) setTimeout(() => this.joueur.poserPas(s.x, s.z, s.y), i * 160)
    this.debloquer(avant)
    this.aventure?.eveille(s)
  }

  private glisser(s: Souvenir, vers: number) {
    const m = this.monde!, cible = m.souvenirs[vers], { a, b, c } = m.arc(s, cible)
    a.copy(this.joueur.position).y += 0.2
    b.y = cible.y + cible.haut + 0.4
    this.glissade = { a, b, c, long: a.distanceTo(c) + c.distanceTo(b), t: 0, de: s, vers: cible }
    this.auSol = this.plane = false
    this.aventure?.son('glisse')
    this.prog.d.glisses++
    this.prog.sauver()
    this.joueur.trainee.eclat(this.joueur.position, 24)
  }

  /** Filament le mieux aligné avec le regard. */
  private lienVise(s: Souvenir) {
    const fx = Math.sin(this.lacet), fz = Math.cos(this.lacet), m = this.monde!
    let meilleur = -1, score = -9
    for (const l of s.liens) {
      const v = m.souvenirs[l.vers], dx = v.x - s.x, dz = v.z - s.z, d = Math.hypot(dx, dz)
      if (d < 4) continue
      const n = (dx * fx + dz * fz) / d + l.poids * 0.15
      if (n > score) { score = n; meilleur = l.vers }
    }
    return meilleur
  }

  private interagir(dt: number) {
    const m = this.monde!, p = this.joueur.position, invites: Invite[] = []
    const vole = !!this.glissade || (!this.auSol && this.depuisSol > 0.25)
    let s = vole ? null : m.proche(p.x, p.z, 3)
    if (s && this.aventure?.devance(s)) s = null // la Voix est mieux placée : c'est à elle que l'on s'adresse
    if (s !== this.proche) { this.proche = s; this.reveil = 0; m.surligner(s ? s.i : -1) }
    this.cibleLien = -1
    // panneau ouvert : rien n'agit derrière (le panneau de lecture se ferme par E ou X, géré dans image)
    if (this.hud.panneau || this.aventure?.combat.occupe) { this.reveil = 0; this.hud.bulle(null); this.hud.inviter([]); return }
    // en combat, « agir » pare et « glisser » soigne : plus rien ne se lit ni ne se réveille
    if (this.aventure?.combat.enCombat) { this.reveil = 0; this.hud.bulle(null); this.hud.inviter(this.aventure.conseils()); return }
    const perso = vole ? null : this.aventure?.occasion(s)
    if (perso) {
      invites.push({ action: perso.agir && 'agir', texte: perso.texte })
      if (perso.agir && this.cmd.vient('agir')) { perso.agir(); return }
    } else if (this.glissade) invites.push({ action: 'saut', texte: 'Lâcher le filament' })
    else if (s) {
      if (!s.eveille) {
        invites.push({ action: 'agir', texte: 'Maintenir pour réveiller', jauge: this.reveil })
        if (this.cmd.tient('agir')) {
          if (!this.reveil) this.joueur.faire('Spellcast_Raise')
          this.reveil += dt / 1.1
          if (Math.random() < dt * 30) this.joueur.trainee.eclat(this.tmp.set(s.x, s.y + 0.2, s.z), 1, 0.5)
          if (this.reveil >= 1) this.reveiller(s)
        } else this.reveil = Math.max(0, this.reveil - dt * 2)
      } else {
        invites.push({ action: 'agir', texte: 'Lire' })
        if (this.cmd.vient('agir')) { this.lire(s); return }
        this.cibleLien = this.lienVise(s)
        if (this.cibleLien >= 0) {
          const v = m.souvenirs[this.cibleLien], t = v.node.x || 'un souvenir lié'
          invites.push({ action: 'glisser', texte: `Glisser vers « ${t.length > 46 ? `${t.slice(0, 45).trimEnd()}…` : t} »` })
          if (this.cmd.vient('glisser')) this.glisser(s, this.cibleLien)
        }
      }
    }
    const but = this.aventure?.but
    if (but && this.cmd.vient('appel')) {
      this.compagnon.montrer(new THREE.Vector3(but.x, but.y, but.z), this.u.uTemps.value)
      this.hud.noter(`Objectif à ${Math.round(Math.hypot(but.x - p.x, but.z - p.z))} m`)
    } else if (this.cmd.vient('appel')) {
      const g = m.grainePlusProche(p.x, p.z)
      this.visee = g
      if (g) { this.compagnon.montrer(new THREE.Vector3(g.x, g.y, g.z), this.u.uTemps.value); this.hud.noter(`Graine à ${Math.round(Math.hypot(g.x - p.x, g.z - p.z))} m`) } else this.hud.noter('Toutes les graines de ce cerveau sont réveillées')
    }
    if (this.aventure && !invites.length) invites.push(...this.aventure.conseils())
    this.hud.inviter(invites)
    // l'aperçu suit la plante à l'écran, sauf si l'Oubli la voile
    if (s && !this.hud.panneau && !this.aventure?.voile(s)) {
      const q = this.tmp.set(s.x, s.y + s.haut + 0.75, s.z).project(this.camera)
      // sur un téléphone debout, les gestes de combat et les invites montent plus haut
      const bas = this.aventure && this.cmd.source === 'tactile' && innerWidth <= 760 ? 470 : 160
      if (q.z < 1) this.hud.bulle(s, borner((q.x * 0.5 + 0.5) * innerWidth, 170, innerWidth - 170), borner((0.5 - q.y * 0.5) * innerHeight, 150, innerHeight - bas))
      else this.hud.bulle(null)
    } else this.hud.bulle(null)
  }

  /* ── déplacement ── */
  private bouger(dt: number): Allure {
    const m = this.monde!, t = m.terrain, p = this.joueur.position, c = this.cmd
    const tourner = (voulu: number, vit: number) => {
      const e = Math.atan2(Math.sin(voulu - this.joueur.cap), Math.cos(voulu - this.joueur.cap))
      this.joueur.cap += e * (1 - Math.exp(-vit * dt))
    }

    if (this.glissade) {
      const g = this.glissade, u0 = g.t
      g.t = Math.min(1, g.t + ((GLISSE * lisse(-0.08, 0.16, g.t)) * dt) / g.long)
      const u = g.t, w = 1 - u
      const x = w * w * g.a.x + 2 * w * u * g.c.x + u * u * g.b.x, y = w * w * g.a.y + 2 * w * u * g.c.y + u * u * g.b.y, z = w * w * g.a.z + 2 * w * u * g.c.z + u * u * g.b.z
      this.v.set(x - p.x, y - p.y, z - p.z).divideScalar(Math.max(dt, 1e-3))
      if (this.v.length() > GLISSE * 1.6) this.v.setLength(GLISSE * 1.6)
      p.set(x, Math.max(y, t.hauteur(x, z) + 0.1), z)
      tourner(Math.atan2(this.v.x, this.v.z), 9)
      const lache = c.vient('saut') && u > 0.05
      if (u >= 1 || lache || u === u0) {
        this.glissade = null
        this.depuisSol = 0.3
        // à l'arrivée on se pose près de la plante ; si on lâche, l'élan est conservé
        if (lache) { this.v.multiplyScalar(0.5); this.v.y = Math.max(this.v.y, 3); this.saut = false } else this.v.multiplyScalar(0.12).y = 1.5
        if (u >= 1) this.aventure?.glisse(g.de, g.vers)
      }
      return 'glisse'
    }

    // direction voulue, relative à la caméra
    const fx = Math.sin(this.lacet), fz = Math.cos(this.lacet)
    const dx = fx * c.y - fz * c.x, dz = fz * c.y + fx * c.x, force = Math.min(1, Math.hypot(dx, dz))
    const e = this.aventure?.combat.mouvement(dx, dz) // un coup freine, une esquive emporte
    const sol = t.hauteur(p.x, p.z), dansEau = this.auSol && sol < NIVEAU_EAU - 0.12
    let max = (this.plane ? PLANE : c.course ? COURSE : MARCHE) * (e?.frein ?? 1)
    if (dansEau) max *= 0.62
    // monter freine, descendre porte
    if (this.auSol && force > 0.1) {
      const pente = (t.hauteur(p.x + (dx / force) * 0.8, p.z + (dz / force) * 0.8) - sol) / 0.8
      max *= pente > 0 ? 1 / (1 + pente * 0.45) : Math.min(1.2, 1 - pente * 0.15)
    }
    const acc = this.auSol ? (force > 0.1 ? 11 : 13) : this.plane ? 1.7 : 3.2
    const k = 1 - Math.exp(-acc * dt)
    if (e?.impose) { this.v.x = e.impose.x; this.v.z = e.impose.z }
    else if (this.auSol || force > 0.05 || this.plane) {
      // en plané, on continue tout droit quand rien n'est demandé
      const vx = this.plane && force < 0.05 ? Math.sin(this.joueur.cap) * PLANE * 0.75 : dx * max
      const vz = this.plane && force < 0.05 ? Math.cos(this.joueur.cap) * PLANE * 0.75 : dz * max
      this.v.x += (vx - this.v.x) * k
      this.v.z += (vz - this.v.z) * k
    }
    const vh = Math.hypot(this.v.x, this.v.z)
    if (e && e.cap !== null) tourner(e.cap, 22)
    else if (vh > 0.3 && (force > 0.05 || this.plane)) tourner(Math.atan2(this.v.x, this.v.z), this.plane ? 3.5 : 13)

    // saut, avec une petite tolérance après avoir quitté un rebord
    this.depuisSol = this.auSol ? 0 : this.depuisSol + dt
    if (c.vient('saut') && this.depuisSol < 0.13 && !this.saut) {
      this.v.y = ELAN
      this.auSol = false
      this.saut = true
      this.aventure?.son('saut')
      this.joueur.trainee.eclat(p, 10, 0.4)
    }
    this.plane = !this.auSol && c.tient('saut') && this.v.y < 1.2 && this.depuisSol > 0.18 && !e?.chute
    this.v.y -= PESANTEUR * dt * (this.v.y > 0 && !c.tient('saut') && this.saut ? 1.7 : 1) // saut court si on relâche
    if (this.plane) this.v.y = Math.max(this.v.y, -2.3)
    if (e?.chute) this.v.y = -e.chute // l'Onde : on retombe droit
    // colonne d'air chaud au-dessus de la caldeira, sauf quand un général s'y bat
    const dl = Math.hypot(p.x - t.lave.x, p.z - t.lave.z), enclos = this.aventure?.enclos ?? 0
    if (dl < t.lave.r * 1.5 && this.plane && p.y < 42 && !enclos) this.v.y += (9 - this.v.y) * Math.min(1, dt * 2.4)
    else if (this.plane && p.y < sol + 1.2 && vh > 6) this.v.y = Math.max(this.v.y, -1.2) // effet de sol
    this.v.y = Math.max(this.v.y, -38)

    const avantY = p.y
    p.addScaledVector(this.v, dt)
    m.contenir(p, 0.36)
    if (enclos) { const d = Math.hypot(p.x - t.lave.x, p.z - t.lave.z); if (d > enclos) { p.x = t.lave.x + ((p.x - t.lave.x) * enclos) / d; p.z = t.lave.z + ((p.z - t.lave.z) * enclos) / d } } // le cercle de flammes ne s'ouvre pas
    let h = Math.max(t.hauteur(p.x, p.z), NIVEAU_EAU - 0.55)
    if (dl < t.rive && p.y < t.lave.y + 0.15) {
      // le magma renvoie en l'air ; face à un général, vers la rive (et le combat y ajoute une brûlure)
      this.v.y = enclos ? 11 : 16
      if (enclos) { const f = 9 / Math.max(dl, 0.5); this.v.x = (p.x - t.lave.x) * f; this.v.z = (p.z - t.lave.z) * f }
      p.y = t.lave.y + 0.2
      this.auSol = false
      this.saut = false
      this.depuisSol = 0.2
      this.secousse = 0.5
      this.joueur.trainee.eclat(p, 40, 0.8)
      h = -99
    }
    // colle au relief en descente, sinon atterrit
    const colle = this.auSol && this.v.y <= 0 && p.y - h < 0.55 + vh * dt * 1.4
    if (p.y <= h || colle) {
      const chute = -this.v.y
      if (!this.auSol) {
        if (chute > 9) {
          this.secousse = Math.min(0.6, chute * 0.02)
          if (vh < 2) this.joueur.faire('Jump_Land', 1.5)
        }
        this.joueur.poserPas(p.x, p.z, h)
        if (chute > 4) this.aventure?.son('atterrir')
        if (chute > 6) this.joueur.trainee.eclat(p, 12, 0.5)
      }
      // montée adoucie sur les gradins
      p.y = colle || h - avantY < 0.02 ? h : Math.min(h, avantY + Math.max(0.02, 12 * dt))
      if (h - p.y > 0.9) p.y = h - 0.9
      this.v.y = 0
      this.auSol = true
      this.saut = false
      this.plane = false
    } else this.auSol = false

    if (this.plane) return 'plane'
    if (!this.auSol && this.depuisSol > 0.1) return 'saut'
    return vh > 5.2 ? 'course' : vh > 0.45 ? 'marche' : 'repos'
  }

  /* ── caméra ── */
  private cadrer(dt: number, allure: Allure) {
    const c = this.cmd, r = this.prog.d.reglages, p = this.joueur.position, t = this.monde!.terrain
    if (c.regardX || c.regardY) this.sansRegard = 0
    else this.sansRegard += dt
    this.lacet -= c.regardX * r.sensibilite
    this.tangage = borner(this.tangage + c.regardY * r.sensibilite * (r.inverserY ? -1 : 1), -0.55, 1.25)
    this.distVoulue = borner(this.distVoulue + c.zoom * 0.6, 2.6, 11)
    const vh = Math.hypot(this.v.x, this.v.z)
    const atelier = this.hud.panneau === 'atelier', titre = this.hud.panneau === 'titre'
    const face = this.aventure?.face ?? null, combat = this.aventure?.combat, cible = combat?.cible ?? null
    const serre = combat?.serre ?? 0 // coup de grâce : la caméra se resserre et passe de côté
    this.u.uAppoint.value += ((atelier ? 1 : 0) - this.u.uAppoint.value) * Math.min(1, dt * 5)
    const versCap = (cap: number, vit: number) => { this.lacet += Math.atan2(Math.sin(cap - this.lacet), Math.cos(cap - this.lacet)) * (1 - Math.exp(-vit * dt)) }
    if (atelier) {
      // l'atelier montre le personnage de face, en tournant doucement
      versCap(this.joueur.cap + Math.PI + Math.sin(this.u.uTemps.value * 0.35) * 0.7, 3)
      this.tangage += (0.08 - this.tangage) * Math.min(1, dt * 3)
    } else if (titre) {
      // écran d'entrée : le personnage face à son monde, la caméra respire
      versCap(this.joueur.cap + Math.sin(this.u.uTemps.value * 0.13) * 0.2, 2)
      this.tangage += (0.03 - this.tangage) * Math.min(1, dt * 2)
    } else if (face) {
      // conversation : par-dessus l'épaule, vers le visage de la Voix
      versCap(Math.atan2(face.x - p.x, face.z - p.z) + 0.5, 3.4)
      this.tangage += (0.06 - this.tangage) * Math.min(1, dt * 3)
    } else if (cible) {
      // cible verrouillée : elle reste en face, la caméra prend un peu de hauteur quand elle est proche
      const loin = Math.hypot(cible.x - p.x, cible.z - p.z)
      versCap(Math.atan2(cible.x - p.x, cible.z - p.z) + 0.6 * serre, 7)
      this.tangage += ((0.16 + 0.2 * lisse(9, 2, loin)) * (1 - 0.6 * serre) - this.tangage) * Math.min(1, dt * 4)
    } else if (this.sansRegard > 1.3 && vh > 1.5) {
      // sans souris, la caméra revient se placer dans le dos
      const e = Math.cos(this.joueur.cap - this.lacet)
      if (e > -0.5) versCap(this.joueur.cap, this.glissade ? 2.2 : 0.9)
      if (allure === 'plane') this.tangage += (0.34 - this.tangage) * dt * 0.8
    }
    const voulue = atelier ? 3.9 : titre ? 6.2 : face ? 3.7 : (this.distVoulue + (allure === 'plane' || allure === 'glisse' ? 2 : 0) + vh * 0.06 + (combat?.champ ?? 0)) * (1 - 0.42 * serre)
    this.dist += (voulue - this.dist) * (1 - Math.exp(-(serre ? 9 : 4) * dt))

    // le point visé suit sans à-coups, plus souplement en hauteur
    const kh = 1 - Math.exp(-(this.glissade ? 14 : 18) * dt), kv = 1 - Math.exp(-(this.auSol ? 8 : 13) * dt)
    this.regard.x += (p.x - this.regard.x) * kh
    this.regard.z += (p.z - this.regard.z) * kh
    this.regard.y += (p.y + (atelier ? 1.15 : 1.75) - this.regard.y) * kv
    const ct = Math.cos(this.tangage), dx = -Math.sin(this.lacet) * ct, dy = Math.sin(this.tangage), dz = -Math.cos(this.lacet) * ct
    // garde le personnage en vue par-dessus le relief : la caméra s'élève, et se rapproche si cela ne suffit pas
    const depasse = (q: number) => t.hauteur(this.regard.x + dx * q, this.regard.z + dz * q) + 0.35 - this.regard.y - dy * q
    const hanches = atelier ? 0.5 : 1.1 // la ligne de vue part des hanches : en pente, on voit plus que la tête
    let libre = this.dist, monteRelief = 0
    for (let i = 1; i <= 12; i++) if (depasse((this.dist * i) / 12) / (i / 12) > 3.4) { libre = Math.max(Math.min(3, this.dist), (this.dist * (i - 1)) / 12); break }
    for (let i = 1; i <= 8; i++) monteRelief = Math.max(monteRelief, Math.min(7, (depasse((libre * i) / 8) + hanches * (1 - i / 8)) / (i / 8)))
    this.recul += (libre - this.recul) * (1 - Math.exp(-(libre < this.recul ? 14 : 3) * dt))
    const d = this.recul
    const cam = this.camera
    cam.position.set(this.regard.x + dx * d, this.regard.y + dy * d, this.regard.z + dz * d)
    // le sol pousse la caméra vers le haut, en douceur
    const plancher = Math.max(t.hauteur(cam.position.x, cam.position.z) + 0.8, NIVEAU_EAU + 0.35)
    this.leve += (Math.max((monteRelief * d) / libre, plancher - cam.position.y) - this.leve) * (1 - Math.exp(-9 * dt))
    cam.position.y = Math.max(cam.position.y + this.leve, plancher - 0.3)
    this.secousse = Math.max(0, this.secousse - dt * 1.4)
    if (this.secousse && !this.calme.matches) cam.position.y += Math.sin(this.u.uTemps.value * 55) * this.secousse * 0.12
    cam.lookAt(this.regard)
    // le décalage laisse la place au panneau ouvert
    const large = innerWidth > 760, cote = atelier || this.hud.panneau === 'lecture'
    this.epaule += ((this.aventure?.combat.epaule && !this.hud.panneau ? 1 : 0) - this.epaule) * (1 - Math.exp(-6 * dt))
    const decale = large && cote ? innerWidth * 0.14 : large && titre ? innerWidth * -0.17 : this.epaule > 0.01 ? innerWidth * 0.085 * this.epaule : 0
    const monte = !large && cote ? innerHeight * 0.27 : face ? innerHeight * 0.15 : 0
    if (decale || monte) cam.setViewOffset(innerWidth, innerHeight, decale, monte, innerWidth, innerHeight)
    else if (cam.view?.enabled) cam.clearViewOffset()
    const champ = (innerWidth < innerHeight ? 72 : 58) + (allure === 'plane' || allure === 'glisse' ? 9 : lisse(5, 9, vh) * 5) - 9 * serre
    if (Math.abs(cam.fov - champ) > 0.05) { cam.fov += (champ - cam.fov) * (1 - Math.exp(-(serre ? 9 : 3) * dt)); cam.updateProjectionMatrix() }
    cam.updateMatrixWorld()
  }

  /* ── zones et portails ── */
  private situer(dt: number) {
    if (this.hud.panneau) return
    const m = this.monde!, p = this.joueur.position, b = m.terrain.biome(p.x, p.z)
    if (b !== this.zone) { this.zone = b; this.stableZone = 0 } else this.stableZone += dt
    if (this.stableZone > 0.35 && b !== this.zoneVue) {
      this.zoneVue = b
      this.hud.zone(b)
      const avant = this.prog.totaux(), nouvelle = this.prog.ajouter('zones', m.agent, b)
      if (nouvelle) {
        const n = m.souvenirs.filter(s => s.comp === b).length, montre = () => this.zoneVue === b && this.hud.annoncer(b, n)
        if (this.aventure) this.aventure.annoncer(montre)
        else montre()
        this.debloquer(avant)
      }
      this.aventure?.zone(b, nouvelle)
    }
    this.sortie = Math.max(0, this.sortie - dt)
    if (this.sortie) return
    for (const q of m.portails) {
      const dx = p.x - q.x, dz = p.z - q.z
      if (this.aventure && dx * dx + dz * dz < 150) { const [x, z, cap] = this.devant(q); this.refuge = { x, z, cap } }
      if (Math.abs(dx * Math.sin(q.angle) + dz * Math.cos(q.angle)) < 0.55 && Math.abs(dx * Math.cos(q.angle) - dz * Math.sin(q.angle)) < 1.5 && p.y - q.y < 3.4) { void this.franchir(q); return }
    }
  }

  private image = (maintenant: number) => {
    if (this.qualite.tropTot(maintenant)) return
    const brut = (maintenant - this.dernier) / 1000
    this.dernier = maintenant
    const dt = borner(brut, 0.001, 0.05) * (this.aventure?.combat.rythme(brut) ?? 1), m = this.monde!, u = this.u
    this.qualite.mesurer(maintenant)
    u.uTemps.value += dt
    this.cmd.lire(dt)

    const cine = !!this.aventure?.cinema, bloque = this.occupe || cine
    if (cine && (this.cmd.vient('retour') || this.cmd.vient('saut'))) this.aventure!.passerCinema()
    if (!bloque) {
      if (this.cmd.vient('retour')) { if (this.hud.panneau === 'titre') { this.quitter(); return } if (this.hud.panneau) this.fermerPanneau(); else this.basculer('pause') }
      if (this.cmd.vient('carnet') && this.aventure) { if (this.hud.panneau === 'carnet') this.fermerPanneau(); else if (!this.hud.panneau) this.aventure.carnet() }
      if (this.cmd.vient('carte')) this.basculer('carte')
      if (this.cmd.vient('atelier')) this.basculer('atelier')
      if (this.hud.panneau === 'lecture' && this.cmd.vient('agir')) this.fermerPanneau()
    }
    const allure = bloque ? 'repos' : this.bouger(dt)
    u.uJoueur.value.copy(this.joueur.position)
    this.joueur.maj(dt, allure, this.v, this.auSol, (x, z) => m.terrain.hauteur(x, z))
    if (!this.aventure?.cadrerCinema(this.camera)) this.cadrer(dt, allure)
    this.compagnon.maj(dt, u.uTemps.value, this.joueur.position, this.joueur.cap, (x, z) => m.terrain.hauteur(x, z))
    if (!bloque) { this.interagir(dt); this.situer(dt) }
    this.aventure?.maj(dt, this.occupe)
    this.pousses = this.pousses.filter(q => { q.t = Math.min(1, q.t + dt / 1.6); m.pousser(q.s, q.t); return q.t < 1 })
    this.etoiles.position.copy(this.camera.position)
    this.etoiles.material.uniforms.uTemps.value += dt
    m.maj(dt, this.camera)
    if (this.tour++ % 3 === 0) this.hud.majMini(this.joueur.position, this.joueur.cap, this.lacet, this.visee)
    this.cmd.finImage()
    if (!this.fini) this.chaine.rendre(m.scene, this.camera)
  }

  private redimensionner() {
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.chaine.taille()
    this.monde?.majEcran(innerWidth, innerHeight, this.px)
  }

  /** Pour les essais automatisés : état lisible et placement direct. */
  get essai() {
    return {
      etat: () => ({ agent: this.monde?.agent, p: this.joueur.position.toArray().map(v => +v.toFixed(2)), v: this.v.toArray().map(v => +v.toFixed(2)), auSol: this.auSol, plane: this.plane, glisse: !!this.glissade, zone: this.zoneVue, panneau: this.hud.panneau, occupe: this.occupe, proche: this.proche?.node.id ?? null, appels: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }),
      poser: (x: number, z: number, cap: number) => this.poser(x, z, cap),
      regarder: (lacet: number, tangage: number, dist: number) => { this.lacet = lacet; this.tangage = tangage; this.distVoulue = this.dist = dist; this.sansRegard = -99 },
      vue: () => ({ lacet: this.lacet, tangage: this.tangage, dist: this.distVoulue }),
      glisse: () => this.glissade?.vers,
      monde: () => this.monde!,
      aventure: () => this.aventure,
      partie: () => this.partie,
      rendu: () => ({ renderer: this.renderer, camera: this.camera, THREE }),
    }
  }

  dispose() {
    this.fini = true
    this.renderer.setAnimationLoop(null)
    this.aventure?.dispose()
    this.anneaux.abort()
    this.cmd.dispose()
    this.hud.dispose()
    this.monde?.dispose()
    this.joueur.dispose()
    this.compagnon.dispose()
    this.etoiles.geometry.dispose()
    this.etoiles.material.dispose()
    this.ciel.dispose()
    this.u.uReplis.value.dispose()
    this.chaine.dispose()
    this.renderer.dispose()
    this.canvas.remove()
  }
}
