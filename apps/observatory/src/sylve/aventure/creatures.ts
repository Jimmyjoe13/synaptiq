/* Les créatures de l'Oubli : comportement, combat et rendu.
   Les chiffres (vie, dégâts, vitesses, portées, annonces) viennent de regles.ts ; les corps et les matières de creatures-formes.ts.
   Principe de lisibilité : chaque attaque s'annonce par un signal au sol qui se remplit, puis vise un point verrouillé
   un peu avant la fin de l'annonce : le joueur voit d'où vient le coup et peut l'éviter en changeant de place à ce moment-là.
   Une seule règle à retenir : ce qui arrive en ligne se pare (un éclat blanc donne l'instant), ce qui tombe en cercle s'esquive. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import { NIVEAU_EAU } from '../terrain'
import { APPARENCES, FORMES, FORME_VOILE, matCreature, matEclat, matHalo, matOmbre, matOrbe, matSignal, matVoile } from './creatures-formes.ts'
import { alterer, consumer, guerir, indemne } from './alterations.ts'
import { CORIACES, ESPECES, FAIBLESSE, GIVRE, PARADE, RUPTURE, degatsCreature, vieCreature, VISEE, type RegleEspece } from './regles.ts'
import type { Groupe } from './foule.ts'
import type { Choc, Coup, CoupRecu, Element, Espece, Nid, Proie, Reaction, Touche, Visee } from './types.ts'

const PORTEE_SIM = 60 // au-delà, une créature n'existe plus
const MAX_ACTIFS = 24
const RETOUR_NID = 34 // le joueur plus loin que ça du nid : la créature rentre
const RENAISSANCE = 360 // secondes avant qu'un nid vidé se repeuple
const PREVIENT = 0.3 // l'éclat blanc d'un coup parable précède le contact de ce temps
const DUREE_ECLAT = 0.24
const RENVOI = 3 // un orbe renvoyé frappe bien plus fort que le mirage
const ESPECES_LISTE: Espece[] = ['brumelle', 'mirage', 'ronce', 'fievre']
/** Altération, telle que la lisent les matières. */
export const NUM_ELEMENT: Record<Element, number> = { brulure: 1, givre: 2, foudre: 3 }
const toucheVide = (): Touche => ({ id: 0, espece: 'brumelle', x: 0, y: 0, z: 0, degats: 0, mort: false, fort: false, faible: false, fusion: null })
export const viseeVide = (): Visee => ({ id: 0, espece: 'brumelle', x: 0, y: 0, z: 0, haut: 0, rayon: 0, vie: 0, vieMax: 0, rupture: -1, achevable: false, element: null, faible: null })

// états
const REPOS = 0, CHASSE = 1, ANNONCE = 2, ATTAQUE = 3, PAUSE = 4, ETOURDI = 5, RETOUR = 6, MORT = 7, ABSENT = 8, TELEPORTE = 9

/** Particularités de chaque espèce : forme du corps, durée du coup, résistance aux chocs. */
interface Cfg {
  haut: number // hauteur du corps
  vol: number // altitude de vol au-dessus du sol
  attaque: number // durée de l'attaque après l'annonce
  impact: number // instant du coup dans l'attaque
  vitAtt: number // vitesse pendant l'attaque (ligne)
  verrou: number // fraction de l'annonce après laquelle la direction est figée
  recul: number // multiplicateur de recul
  choc: number // multiplicateur d'étourdissement
  rot: number // vitesse de rotation (rad/s)
  reac: number // réactivité de la vitesse (1/s)
  oeil: [number, number, number]
  halo: number
  largeur: number // largeur du signal en ligne
  taille: number // échelle du modèle
}
const CFG: Record<Espece, Cfg> = {
  brumelle: { haut: 0.85, vol: 1.15, attaque: 0.55, impact: 0, vitAtt: 15, verrou: 0.68, recul: 1.4, choc: 1, rot: 9, reac: 5, oeil: [0, 0.045, 0.385], halo: 0.6, largeur: 1.3, taille: 1.75 },
  mirage: { haut: 2.0, vol: 0.3, attaque: 0.38, impact: 0.08, vitAtt: 0, verrou: 0.7, recul: 1, choc: 1, rot: 4, reac: 3, oeil: [0, 1.64, 0.14], halo: 0.6, largeur: 1.2, taille: 1.12 },
  ronce: { haut: 0.95, vol: 0, attaque: 0.72, impact: 0, vitAtt: 14, verrou: 0.7, recul: 0.7, choc: 0.7, rot: 7, reac: 6, oeil: [0, 0.46, 1.17], halo: 0.45, largeur: 1.8, taille: 1.15 },
  fievre: { haut: 3.4, vol: 0, attaque: 0.6, impact: 0.12, vitAtt: 0, verrou: 0, recul: 0.2, choc: 0.35, rot: 1.8, reac: 3, oeil: [0, 2.93, 0.9], halo: 0.85, largeur: 0, taille: 1 },
}
// une seule famille de teintes pour tous les signaux : « rouge au sol » s'apprend une fois pour toutes
const SIGNAL_COUL: Record<Espece, THREE.Color> = { brumelle: new THREE.Color(1, 0.24, 0.3), mirage: new THREE.Color(1, 0.2, 0.52), ronce: new THREE.Color(1, 0.36, 0.16), fievre: new THREE.Color(1, 0.26, 0.08) }

class Bete {
  id = 0
  esp: Espece = 'brumelle'
  reg: RegleEspece = ESPECES.brumelle
  nid!: NidEtat
  x = 0; hy = 0; z = 0; air = 0 // hy = sol lissé sous la créature, air = altitude de vol au-dessus
  vx = 0; vz = 0; kx = 0; kz = 0; cap = 0; pitch = 0
  etat = ABSENT; t = 0
  vie = 1; vieMax = 1
  actif = false; marque = 0; d2 = 0
  phase = 0; pas = 0; marche = 0; prep = 0; att = 0; eclair = 0; diss = 0
  etourdi = 0; cool = 0; tp = 0; ignore = 0; delai = 0
  eclat = 0; luit = false // éclat blanc : temps restant, et déjà donné pour cette attaque
  rupture = 0; repit = 0; genou = 0 // jauge des espèces coriaces, répit avant qu'elle baisse, temps restant à genoux
  acheve = false // le coup de grâce a déjà été donné pour cette chute
  alt = indemne()
  eveille = false
  orbite = 0; sens = 1; erre = 0; ex = 0; ez = 0
  dx = 0; dz = 1; cx = 0; cz = 0; lon = 0; verrou = false; coup = false
  signal: Signal | null = null
  nx = 0; ny = 1; nz = 0
  taille = 1
  ax = 0; ay = 0; az = 0 // position de l'œil dans le monde, pour le halo
}
interface Voile { x: number; y: number; z: number; haut: number; diss: number }
interface NidEtat { nid: Nid; bs: Bete[]; vide: boolean; delai: number; rappel: boolean; voile: Voile | null }
class Orbe { actif = false; x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; t = 0; ph = 0; renvoye = false; de = -1; eclat = 0; luit = false }
interface Signal { mesh: THREE.Mesh; pos: THREE.BufferAttribute; mat: THREE.ShaderMaterial; ligne: boolean; bete: Bete | null; opa: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const lisse01 = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t) }
const NB_LIGNES = 4, NB_CERCLES = 3, NB_ORBES = 8, NB_VOILES = 64, NB_ECLATS = 8
const LIGNE_NX = 18, CERCLE_N = 12

export class Creatures implements Groupe {
  readonly depuis = 0
  readonly actif = true
  readonly groupe = new THREE.Group()
  onMort: (c: { espece: Espece; nid: Nid; x: number; y: number; z: number }) => void = () => {}
  onNid: (n: Nid) => void = () => {}
  onAnnonce: (e: Espece, x: number, y: number, z: number) => void = () => {}
  /** Un coup parable arrive : l'éclat blanc vient de s'allumer. */
  onEclat: (x: number, z: number) => void = () => {}
  /** Un orbe renvoyé par une parade a touché. */
  onRenvoi: (t: Touche[]) => void = () => {}
  /** Une brûlure ronge une créature. */
  onBrulure: (t: Touche) => void = () => {}
  /** Une créature coriace tombe à genoux. */
  onRupture: (x: number, y: number, z: number) => void = () => {}
  /** Un nid vidé qui se repeuple : le souvenir gardé est de nouveau voilé. */
  onRenaissance: (n: Nid) => void = () => {}

  private nids: NidEtat[] = []
  private betes: Bete[] = []
  private actives: Bete[] = []
  private nActives = 0
  niveau = 1
  tenir = false // un duel est en cours : les créatures restent au nid
  private temps = 0
  private image = 0
  private nAtt = 0
  private _danger = 0
  private rCentre = 16
  private lave: { x: number; z: number; r: number } | null = null
  private hauteDe: ((id: string) => { x: number; y: number; z: number; haut: number } | null) | undefined

  private corps: Record<Espece, { mesh: THREE.InstancedMesh; iA: THREE.InstancedBufferAttribute; iB: THREE.InstancedBufferAttribute }>
  private ombres: THREE.InstancedMesh
  private ombreA: THREE.InstancedBufferAttribute
  private halos: THREE.InstancedMesh
  private orbes: THREE.InstancedMesh
  private orbeA: THREE.InstancedBufferAttribute
  private etoiles: THREE.InstancedMesh
  private etoileA: THREE.InstancedBufferAttribute
  private voiles: THREE.InstancedMesh
  private voileA: THREE.InstancedBufferAttribute
  private signaux: Signal[] = []
  private orbs: Orbe[] = Array.from({ length: NB_ORBES }, () => new Orbe())
  private jetables: { dispose(): void }[] = []

  private tmp = new THREE.Vector3()
  private col = new THREE.Color()
  private mat4 = new THREE.Matrix4()
  private touchesF: Touche[] = Array.from({ length: MAX_ACTIFS + 2 }, toucheVide)
  private touchesP: Touche[] = Array.from({ length: MAX_ACTIFS + 2 }, toucheVide)
  private toucheB = toucheVide()
  private recu: CoupRecu = { degats: 0, x: 0, z: 0, de: 'brumelle', parable: true } // réutilisé
  private sortieF: Touche[] = []
  private sortieP: Touche[] = []
  private vis1 = viseeVide()
  private vis2 = viseeVide()

  constructor(private u: UniformesMonde, private sol: (x: number, z: number) => number, private contenir: (p: THREE.Vector3, r: number) => void) {
    for (let i = 0; i < MAX_ACTIFS; i++) this.actives.push(null as unknown as Bete)
    const instance = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, ...noms: string[]) => {
      const m = new THREE.InstancedMesh(geo, mat, n)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      m.count = 0
      const at = noms.map(nom => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
        a.setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(nom, a)
        return a
      })
      this.jetables.push(geo, mat)
      this.groupe.add(m)
      return { m, at }
    }
    this.corps = {} as typeof this.corps
    for (const e of ESPECES_LISTE) {
      const { m, at } = instance(FORMES[e](), matCreature(u, e), MAX_ACTIFS, 'iA', 'iB')
      this.corps[e] = { mesh: m, iA: at[0], iB: at[1] }
    }
    const o = instance(new THREE.PlaneGeometry(1, 1), matOmbre(u), MAX_ACTIFS, 'iA')
    this.ombres = o.m; this.ombreA = o.at[0]
    this.ombres.renderOrder = -1
    this.halos = instance(new THREE.PlaneGeometry(1, 1), matHalo(u), MAX_ACTIFS + NB_ORBES).m
    this.halos.setColorAt(0, this.col.set(0))
    this.halos.instanceColor!.setUsage(THREE.DynamicDrawUsage)
    const ob = instance(new THREE.IcosahedronGeometry(0.34, 2), matOrbe(u), NB_ORBES, 'iA')
    this.orbes = ob.m; this.orbeA = ob.at[0]
    const et = instance(new THREE.PlaneGeometry(2, 2), matEclat(), NB_ECLATS, 'iA')
    this.etoiles = et.m; this.etoileA = et.at[0]
    this.etoiles.renderOrder = 9
    const vo = instance(FORME_VOILE(), matVoile(u), NB_VOILES, 'iA')
    this.voiles = vo.m; this.voileA = vo.at[0]
    // signaux au sol : lignes et cercles, dont les sommets épousent le relief
    for (let i = 0; i < NB_LIGNES + NB_CERCLES; i++) this.signaux.push(this.creerSignal(i < NB_LIGNES))
  }

  /** Zones où les créatures n'entrent jamais : la clairière centrale et le cratère de lave. À appeler après la construction du monde. */
  limites(rayonCentre: number, lave: { x: number; z: number; r: number } | null) { this.rCentre = rayonCentre; this.lave = lave }

  private creerSignal(ligne: boolean): Signal {
    const nx = ligne ? LIGNE_NX : CERCLE_N, nz = ligne ? 2 : CERCLE_N, uv: number[] = [], idx: number[] = []
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      uv.push(ligne ? -1 + (2 * i) / nx : -1.3 + (2.6 * i) / nx, ligne ? -1 + (2 * j) / nz : -1.3 + (2.6 * j) / nz)
      if (i < nx && j < nz) { const q = j * (nx + 1) + i; idx.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1) }
    }
    const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(uv.length * 1.5), 3)
    pos.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', pos)
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    const mat = matSignal(this.u)
    mat.uniforms.uType.value = ligne ? 0 : 1
    const mesh = new THREE.Mesh(g, mat)
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2
    this.groupe.add(mesh)
    this.jetables.push(g, mat)
    return { mesh, pos, mat, ligne, bete: null, opa: 0 }
  }

  /* ── peuplement ── */
  peupler(nids: Nid[], niveau: number, hauteurDe?: (id: string) => { x: number; y: number; z: number; haut: number } | null) {
    this.niveau = niveau
    this.hauteDe = hauteurDe
    this.nids = []; this.betes = []; this.nActives = 0
    for (const s of this.signaux) { s.bete = null; s.opa = 0; s.mesh.visible = false }
    for (const o of this.orbs) o.actif = false
    for (const n of nids) {
      const ns: NidEtat = { nid: n, bs: [], vide: false, delai: 0, rappel: false, voile: null }
      const info = n.garde && hauteurDe ? hauteurDe(n.garde) : null
      if (info) ns.voile = { x: info.x, y: info.y, z: info.z, haut: info.haut, diss: 0 }
      for (let i = 0; i < n.nombre; i++) {
        const b = new Bete()
        b.id = this.betes.length; b.esp = n.espece; b.reg = ESPECES[n.espece]; b.nid = ns
        b.phase = Math.random(); b.orbite = Math.random() * 6.28; b.sens = Math.random() < 0.5 ? -1 : 1
        b.taille = CFG[n.espece].taille * (n.espece === 'fievre' ? 1 : 0.92 + Math.random() * 0.16)
        this.reinitialiser(b, i, false)
        ns.bs.push(b); this.betes.push(b)
      }
      this.nids.push(ns)
    }
  }

  /** Remet la créature à son nid, en pleine forme. `apparition` : elle se matérialise au lieu de surgir. */
  private reinitialiser(b: Bete, rang: number, apparition: boolean) {
    const n = b.nid.nid, a = (rang / Math.max(1, n.nombre)) * 6.28 + b.phase, rr = n.nombre > 1 ? 1.8 + (rang % 2) * 1.2 : 0
    let x = n.x + Math.sin(a) * rr, z = n.z + Math.cos(a) * rr
    if (!this.libre(x, z)) { x = n.x; z = n.z }
    b.x = x; b.z = z; b.hy = this.sol(x, z); b.air = CFG[b.esp].vol; b.vx = b.vz = b.kx = b.kz = 0
    b.cap = Math.random() * 6.28; b.pitch = 0
    b.vieMax = vieCreature(b.esp, this.niveau); b.vie = b.vieMax
    b.etat = REPOS; b.t = 0; b.eveille = false; b.etourdi = 0; b.cool = 0.5; b.tp = 0; b.ignore = 0; b.delai = 0
    b.marche = 0; b.prep = 0; b.att = 0; b.eclair = 0; b.diss = apparition ? 1 : 0; b.erre = 0; b.ex = x; b.ez = z
    b.eclat = 0; b.luit = false; b.rupture = 0; b.repit = 0; b.genou = 0; b.acheve = false
    guerir(b.alt)
    b.nx = 0; b.ny = 1; b.nz = 0
    this.lacher(b)
  }

  /* ── terrain ── */
  private libre(x: number, z: number) {
    if (this.sol(x, z) < NIVEAU_EAU - 0.25) return false
    if (x * x + z * z < this.rCentre * this.rCentre) return false
    const l = this.lave
    if (l) { const dx = x - l.x, dz = z - l.z, m = l.r + 2.5; if (dx * dx + dz * dz < m * m) return false }
    return true
  }

  /** Déplace en glissant le long de l'eau, de la lave et de la clairière, puis hors des obstacles. */
  private deplacer(b: Bete, dx: number, dz: number) {
    const nx = b.x + dx, nz = b.z + dz
    if (this.libre(nx, nz)) { b.x = nx; b.z = nz }
    else if (this.libre(nx, b.z)) b.x = nx
    else if (this.libre(b.x, nz)) b.z = nz
    else { b.vx *= 0.3; b.vz *= 0.3; b.kx = b.kz = 0 }
    const t = this.tmp.set(b.x, 0, b.z)
    this.contenir(t, b.reg.rayon * b.taille)
    b.x = t.x; b.z = t.z
  }

  /** Vitesse vers une cible, tête qui suit la vitesse : une créature ne tourne jamais sur place. */
  private aller(b: Bete, tx: number, tz: number, vit: number, dt: number) {
    const c = CFG[b.esp], dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz) + 1e-6, k = Math.min(1, d / 1.6)
    const f = 1 - Math.exp(-c.reac * dt)
    b.vx += (dx / d * vit * k - b.vx) * f
    b.vz += (dz / d * vit * k - b.vz) * f
    const sp = Math.hypot(b.vx, b.vz)
    if (sp > 0.5) b.cap += wrap(Math.atan2(b.vx, b.vz) - b.cap) * Math.min(1, c.rot * dt)
  }
  private tourner(b: Bete, vers: number, dt: number) { b.cap += wrap(vers - b.cap) * Math.min(1, CFG[b.esp].rot * dt) }

  /** Avance selon vitesse et recul, puis recale hauteur, pente et animation de marche. */
  private integrer(b: Bete, dt: number, vitRef: number) {
    this.deplacer(b, (b.vx + b.kx) * dt, (b.vz + b.kz) * dt)
    const f = Math.exp(-6 * dt)
    b.kx *= f; b.kz *= f
    const sp = Math.hypot(b.vx, b.vz)
    b.marche += (Math.min(1.4, sp / vitRef) - b.marche) * Math.min(1, dt * 8)
    b.pas += sp * dt * (b.esp === 'fievre' ? 0.16 : 0.27)
    // hauteur et pente lissées : rien ne tremble, rien ne traverse le sol
    const g = this.sol(b.x, b.z)
    b.hy += (g - b.hy) * Math.min(1, dt * 16)
    if (b.hy < g) b.hy = g
    const gx = (this.sol(b.x + 0.7, b.z) - g) / 0.7, gz = (this.sol(b.x, b.z + 0.7) - g) / 0.7
    const l = 1 / Math.hypot(gx, 1, gz), k = Math.min(1, dt * 6), amp = b.esp === 'fievre' ? 0.6 : 1
    b.nx += (-gx * l * amp - b.nx) * k; b.ny += (l - b.ny) * k; b.nz += (-gz * l * amp - b.nz) * k
  }

  /* ── cerveau des créatures ── */
  private eveiller(ns: NidEtat) {
    let i = 0
    for (const b of ns.bs) {
      if (b.etat !== REPOS || b.vie <= 0) continue
      b.eveille = true; b.etat = CHASSE; b.t = 0; b.delai = i++ * 0.14 + Math.random() * 0.25
    }
  }

  private debutAnnonce(b: Bete, p: Proie) {
    const c = CFG[b.esp]
    b.etat = ANNONCE; b.t = 0; b.verrou = false; b.coup = false; b.luit = false; b.vx *= 0.3; b.vz *= 0.3
    this.nAtt++
    const ligne = b.esp !== 'fievre', s = this.prendreSignal(ligne)
    b.signal = s
    if (s) {
      s.bete = b; s.opa = 1; s.mesh.visible = true
      s.mat.uniforms.uCoul.value = SIGNAL_COUL[b.esp]
      s.mat.uniforms.uProg.value = 0; s.mat.uniforms.uVerrou.value = 0; s.mat.uniforms.uFlash.value = 0; s.mat.uniforms.uOpa.value = 1
    }
    this.viserLigne(b, p)
    if (!ligne && s) this.poserCercle(s, b.x, b.z, b.reg.portee)
    this.onAnnonce(b.esp, b.x, b.hy + b.air + c.haut * 0.5, b.z)
  }

  /** Oriente la ligne de l'attaque vers le joueur et dessine le signal. */
  private viserLigne(b: Bete, p: Proie) {
    if (b.esp === 'fievre') return
    const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) + 1e-6
    b.dx = dx / d; b.dz = dz / d
    b.lon = b.esp === 'ronce' ? Math.min(d + 3.5, b.reg.portee + 4) : b.esp === 'mirage' ? Math.min(d + 4, 19) : Math.min(d + 3.5, 13)
    b.cx = p.x; b.cz = p.z
    if (b.signal) this.poserLigne(b.signal, b.x + b.dx * 0.4, b.z + b.dz * 0.4, b.dx, b.dz, b.lon, CFG[b.esp].largeur)
  }

  private lacher(b: Bete) { if (b.signal) { b.signal.bete = null; b.signal = null } }

  private debutAttaque(b: Bete, p: Proie) {
    b.etat = ATTAQUE; b.t = 0; b.coup = false
    if (b.signal) b.signal.mat.uniforms.uProg.value = 1
    if (b.esp === 'mirage') {
      // l'orbe part vers le point verrouillé, à hauteur de poitrine
      const o = this.orbs.find(q => !q.actif)
      if (o) {
        const ox = b.x + b.dx * 0.6, oy = b.hy + b.air + 1.15, oz = b.z + b.dz * 0.6
        const tx = b.cx, ty = p.y + 1.0, tz = b.cz, d = Math.hypot(tx - ox, ty - oy, tz - oz) + 1e-6, v = 7.5
        o.actif = true; o.t = 0; o.ph = Math.random(); o.x = ox; o.y = oy; o.z = oz; o.renvoye = false; o.de = b.id; o.eclat = 0; o.luit = false
        o.vx = (tx - ox) / d * v; o.vy = (ty - oy) / d * v; o.vz = (tz - oz) / d * v
      }
    }
    if (b.esp === 'brumelle') b.verrou = true
  }

  private finAttaque(b: Bete) {
    b.etat = PAUSE; b.t = 0
    b.cool = 0.4 + Math.random() * 0.7
    this.lacher(b)
  }

  private penser(b: Bete, dt: number, p: Proie) {
    const r = b.reg, c = CFG[b.esp]
    // un ennemi givré vit au ralenti ; une brûlure le ronge pendant qu'il se bat
    if (b.alt.el && b.etat !== MORT) {
      const feu = consumer(b.alt, dt)
      if (feu && this.ronger(b, feu)) return
      if (b.alt.el === 'givre') dt *= GIVRE
    }
    b.t += dt
    b.eclair = Math.max(0, b.eclair - dt * 4)
    b.cool -= dt; b.tp -= dt; b.ignore -= dt; b.delai -= dt; b.eclat = Math.max(0, b.eclat - dt)
    // la jauge d'une créature coriace retombe si on la laisse souffler
    if (b.rupture > 0 && !b.genou && (b.repit -= dt) < 0) b.rupture = Math.max(0, b.rupture - RUPTURE.baisse * dt)
    if (b.diss > 0 && b.etat !== MORT && b.etat !== TELEPORTE) b.diss = Math.max(0, b.diss - dt * 0.8)
    const dx = p.x - b.x, dz = p.z - b.z, D = Math.hypot(dx, dz), ns = b.nid, n = ns.nid
    const dNid = Math.hypot(p.x - n.x, p.z - n.z)
    // la préparation et le coup s'estompent hors de leur phase
    if (b.etat !== ANNONCE && b.etat !== ATTAQUE) { b.prep = Math.max(0, b.prep - dt * 2); b.att = Math.max(0, b.att - dt * 3) }

    switch (b.etat) {
      case REPOS: {
        // flâne autour du nid, très lentement
        b.erre -= dt
        if (b.erre <= 0) { const a = Math.random() * 6.28, d = Math.random() * 3.2; b.ex = n.x + Math.sin(a) * d; b.ez = n.z + Math.cos(a) * d; b.erre = 3 + Math.random() * 4 }
        this.aller(b, b.ex, b.ez, r.vitesse * 0.16, dt)
        this.integrer(b, dt, r.vitesse)
        this.altitude(b, c.vol * 0.85 + 0.12 * Math.sin(this.temps * 1.1 + b.phase * 6.28), dt)
        if (!this.tenir && b.ignore <= 0 && D < r.vue && Math.abs(p.y - b.hy) < 8) this.eveiller(ns)
        break
      }
      case CHASSE: {
        if (dNid > RETOUR_NID || b.ignore > 0) { b.etat = RETOUR; b.t = 0; break }
        if (b.delai > 0) { this.tourner(b, Math.atan2(dx, dz), dt); this.aller(b, b.x, b.z, 0, dt); this.integrer(b, dt, r.vitesse); this.altitude(b, c.vol, dt); break }
        this.chasser(b, p, dt, D)
        break
      }
      case ANNONCE: {
        const du = r.annonce, u = Math.min(1, b.t / du)
        b.prep = lisse01(u)
        const s = b.signal
        if (!b.verrou) {
          // jusqu'au verrouillage, la créature suit le joueur des yeux et la ligne le suit aussi
          this.tourner(b, Math.atan2(dx, dz), dt)
          if (u >= c.verrou) {
            b.verrou = true
            if (s) s.mat.uniforms.uVerrou.value = 1
          } else this.viserLigne(b, p)
        }
        if (b.esp === 'fievre') b.verrou = true
        if (s) s.mat.uniforms.uProg.value = u
        // la créature retient son souffle : elle se recule un peu, en gardant le sol et la pente
        if (b.esp === 'brumelle') { b.vx = -b.dx * 0.9; b.vz = -b.dz * 0.9; this.altitude(b, c.vol + 0.35, dt) } else { b.vx *= Math.exp(-8 * dt); b.vz *= Math.exp(-8 * dt); this.altitude(b, c.vol, dt) }
        if (b.esp === 'mirage') this.tourner(b, Math.atan2(b.dx, b.dz), dt)
        else if (b.esp !== 'fievre' && b.verrou) b.cap += wrap(Math.atan2(b.dx, b.dz) - b.cap) * Math.min(1, 14 * dt)
        this.integrer(b, dt, r.vitesse)
        if (b.t >= du) this.debutAttaque(b, p)
        break
      }
      case ATTAQUE: {
        b.att = Math.min(1, b.t / c.attaque)
        this.attaquer(b, p, dt)
        break
      }
      case PAUSE: {
        // reprend son souffle : la brumelle s'éloigne en montant, les autres ralentissent
        if (b.esp === 'brumelle') { this.aller(b, b.x - b.dx * 3, b.z - b.dz * 3, r.vitesse * 0.5, dt); this.altitude(b, c.vol + 0.5, dt) } else { this.aller(b, b.x, b.z, 0, dt); this.altitude(b, c.vol, dt) }
        this.integrer(b, dt, r.vitesse)
        if (b.t >= r.repos) { b.etat = CHASSE; b.t = 0 }
        break
      }
      case ETOURDI: {
        b.vx *= Math.exp(-5 * dt); b.vz *= Math.exp(-5 * dt)
        this.integrer(b, dt, r.vitesse)
        // à genoux : le corps s'affaisse, bras au sol, jusqu'à ce qu'elle se relève
        if (b.genou) { b.att = Math.min(0.3, b.att + dt * 5); b.prep = 0 }
        this.altitude(b, b.genou && b.t < b.etourdi - 0.4 ? -0.55 : c.vol, dt, 7)
        if (b.t >= b.etourdi) { b.etat = CHASSE; b.t = 0; b.cool = b.genou ? 0.9 : 0.3; if (b.genou) { b.genou = b.rupture = 0; b.acheve = false } }
        break
      }
      case RETOUR: {
        this.aller(b, n.x, n.z, r.vitesse * 1.3, dt)
        this.integrer(b, dt, r.vitesse)
        this.altitude(b, c.vol, dt)
        b.vie = Math.min(b.vieMax, b.vie + b.vieMax * 0.25 * dt)
        if (Math.hypot(b.x - n.x, b.z - n.z) < 2.5 || b.t > 14) { b.vie = b.vieMax; b.etat = REPOS; b.t = 0; b.eveille = false; b.erre = 0 }
        break
      }
      case TELEPORTE: this.teleporter(b, p, dt); break
      case MORT: {
        b.diss = Math.min(1, b.t / 0.9)
        b.vx *= Math.exp(-4 * dt); b.vz *= Math.exp(-4 * dt)
        this.integrer(b, dt, r.vitesse)
        if (b.esp === 'brumelle') b.air = Math.max(0.2, b.air - dt * 0.8)
        if (b.t >= 0.9) { b.etat = ABSENT; b.actif = false }
        break
      }
    }
    if (b.etat !== MORT && b.etat !== ABSENT) this.ecarterDuJoueur(b, p)
  }

  /** Altitude de vol : suit une valeur cible en douceur. */
  private altitude(b: Bete, cible: number, dt: number, vif = 3) { b.air += (cible - b.air) * Math.min(1, dt * vif) }

  /** La créature ne marche pas dans le joueur (sauf en pleine charge). */
  private ecarterDuJoueur(b: Bete, p: Proie) {
    if (b.etat === ATTAQUE && b.esp !== 'mirage' && b.esp !== 'fievre') return
    if (b.air > 1.7 && b.esp !== 'mirage') return
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), m = b.reg.rayon * b.taille + 0.5
    if (d < m && d > 1e-4) { b.x = p.x + dx / d * m; b.z = p.z + dz / d * m }
  }

  private chasser(b: Bete, p: Proie, dt: number, D: number) {
    const r = b.reg, c = CFG[b.esp], peutAttaquer = b.cool <= 0 && this.nAtt < 2 && !p.intouchable
    switch (b.esp) {
      case 'brumelle': {
        // essaim : chaque brumelle tourne autour du joueur à son rayon, puis plonge
        const an = b.orbite + this.temps * 0.9 * b.sens, R = 3.4 + (b.id % 3) * 0.8
        this.aller(b, p.x + Math.sin(an) * R, p.z + Math.cos(an) * R, r.vitesse * (D > 8 ? 1.6 : 1.1), dt)
        this.integrer(b, dt, r.vitesse)
        this.altitude(b, c.vol + 0.4 * Math.sin(this.temps * 1.7 + b.phase * 6.28), dt)
        if (peutAttaquer && D < 7.5 && D > 1.5) this.debutAnnonce(b, p)
        break
      }
      case 'mirage': {
        // garde ses distances ; si on s'approche trop, se volatilise ailleurs
        const dx = p.x - b.x, dz = p.z - b.z
        let tx = b.x, tz = b.z
        if (D < 8.5) { tx = b.x - dx / (D + 1e-6) * 6; tz = b.z - dz / (D + 1e-6) * 6 } else if (D > 13) { tx = p.x; tz = p.z } else { tx = b.x - dz / (D + 1e-6) * b.sens * 4; tz = b.z + dx / (D + 1e-6) * b.sens * 4 }
        this.aller(b, tx, tz, r.vitesse, dt)
        this.tourner(b, Math.atan2(dx, dz), dt)
        this.integrer(b, dt, r.vitesse)
        this.altitude(b, c.vol + 0.15 * Math.sin(this.temps * 1.3 + b.phase * 6.28), dt)
        if (D < 5.5 && b.tp <= 0) { b.etat = TELEPORTE; b.t = 0; break }
        if (peutAttaquer && D > 4.5 && D <= r.portee) this.debutAnnonce(b, p)
        break
      }
      case 'ronce': {
        // tourne autour du joueur au galop, puis charge en ligne droite
        const an = b.orbite + this.temps * 0.55 * b.sens, R = 5.2 + (b.id % 2) * 1.1
        this.aller(b, p.x + Math.sin(an) * R, p.z + Math.cos(an) * R, r.vitesse * (D > 12 ? 1.15 : 1), dt)
        this.integrer(b, dt, r.vitesse)
        if (peutAttaquer && D <= r.portee && D >= 2.2) this.debutAnnonce(b, p)
        break
      }
      case 'fievre': {
        if (D > 3.4) this.aller(b, p.x, p.z, r.vitesse, dt)
        else { this.aller(b, b.x, b.z, 0, dt); this.tourner(b, Math.atan2(p.x - b.x, p.z - b.z), dt) }
        this.integrer(b, dt, r.vitesse)
        if (peutAttaquer && D <= r.portee) this.debutAnnonce(b, p)
        break
      }
    }
  }

  /** Porte le coup d'une créature. Elle ne frappe qu'une fois par attaque, sauf si le joueur était hors d'atteinte. */
  private porter(b: Bete, p: Proie, parable: boolean) {
    const q = this.recu
    q.degats = degatsCreature(b.esp, this.niveau); q.x = b.x; q.z = b.z; q.de = b.esp; q.parable = parable
    const r = p.recevoir(q)
    if (r !== 'rien') b.coup = true
    if (r === 'pare') this.contrer(b, p)
  }
  /** Coup paré au bon moment : la créature est rejetée, sonnée, et sa jauge prend un grand coup. */
  private contrer(b: Bete, p: Proie) {
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) + 1e-6, v = PARADE.recul * CFG[b.esp].recul * 2.2
    b.kx = dx / d * v; b.kz = dz / d * v
    b.vx = b.vz = 0
    this.sonner(b, PARADE.etourdit)
    this.user(b, PARADE.rupture)
  }
  private sonner(b: Bete, duree: number) {
    if (b.etat === ANNONCE || b.etat === ATTAQUE) { this.lacher(b); b.cool = 0.5 }
    b.etat = ETOURDI; b.t = 0; b.etourdi = duree
  }
  /** Remplit la jauge de rupture d'une espèce coriace. Pleine, la créature tombe à genoux. */
  private user(b: Bete, n: number) {
    const k = CORIACES[b.esp]
    if (!k || b.genou || b.vie <= 0) return
    b.rupture += n; b.repit = RUPTURE.repit
    if (b.rupture < k.jauge) return
    b.genou = k.duree
    this.sonner(b, k.duree)
    this.onRupture(b.x, b.hy + CFG[b.esp].haut * 0.6, b.z)
  }
  /** Allume l'éclat blanc quand le contact approche : c'est l'instant de parer. */
  private prevenir(b: Bete, dans: number) {
    if (b.luit || dans > PREVIENT) return
    b.luit = true; b.eclat = DUREE_ECLAT
    this.onEclat(b.x, b.z)
  }

  private attaquer(b: Bete, p: Proie, dt: number) {
    const r = b.reg, c = CFG[b.esp]
    switch (b.esp) {
      case 'brumelle': {
        // pique en ligne droite sur le point verrouillé, à hauteur de poitrine
        b.vx = b.dx * c.vitAtt; b.vz = b.dz * c.vitAtt
        this.deplacer(b, b.vx * dt, b.vz * dt)
        this.integrer(b, 0.0001, r.vitesse)
        b.marche = 1.4
        this.altitude(b, Math.min(3, Math.max(0.5, p.y + 1.0 - b.hy)), dt, 9)
        const ddx = b.x - p.x, ddy = b.hy + b.air + 0.1 - (p.y + 1.0), ddz = b.z - p.z, d2 = ddx * ddx + ddy * ddy + ddz * ddz
        if (!b.coup) { this.prevenir(b, (Math.sqrt(d2) - 1) / c.vitAtt); if (d2 < 1) this.porter(b, p, true) }
        if (b.etat !== ATTAQUE) break // parée en plein vol
        if (b.t >= c.attaque) this.finAttaque(b)
        break
      }
      case 'ronce': {
        b.vx = b.dx * c.vitAtt; b.vz = b.dz * c.vitAtt
        this.deplacer(b, b.vx * dt, b.vz * dt)
        this.integrer(b, 0.0001, r.vitesse)
        b.marche = 1.4
        const ddx = b.x - p.x, ddz = b.z - p.z, m = r.rayon + 0.55
        if (!b.coup) { this.prevenir(b, (Math.hypot(ddx, ddz) - m) / c.vitAtt); if (ddx * ddx + ddz * ddz < m * m && Math.abs(p.y - b.hy) < 1.6) this.porter(b, p, true) }
        if (b.etat !== ATTAQUE) break
        if (b.t >= c.attaque) this.finAttaque(b)
        break
      }
      case 'mirage': {
        b.vx *= Math.exp(-8 * dt); b.vz *= Math.exp(-8 * dt)
        this.integrer(b, dt, r.vitesse)
        this.altitude(b, c.vol, dt)
        if (b.t >= c.attaque) this.finAttaque(b)
        break
      }
      case 'fievre': {
        b.vx = b.vz = 0
        this.integrer(b, dt, r.vitesse)
        // l'écrasement tombe à l'instant précis où les poings touchent le sol : cercle plein, bras abaissés
        if (!b.coup && b.t >= c.impact) {
          b.coup = true
          const s = b.signal
          if (s) s.mat.uniforms.uFlash.value = 0.001
          const ddx = p.x - b.x, ddz = p.z - b.z, m = r.portee + 0.25
          if (ddx * ddx + ddz * ddz < m * m && p.y - b.hy < 1.2) this.porter(b, p, false) // un cercle ne se pare pas : il s'esquive
        }
        const s = b.signal
        if (s && b.coup) s.mat.uniforms.uFlash.value = Math.min(1, (b.t - c.impact) / 0.4)
        if (b.t >= c.attaque) this.finAttaque(b)
        break
      }
    }
  }

  private teleporter(b: Bete, p: Proie, dt: number) {
    // disparaît, change de place hors de portée de main, réapparaît
    const avant = b.t < 0.3
    b.diss = avant ? Math.min(1, b.t / 0.3) : Math.max(0, 1 - (b.t - 0.3) / 0.35)
    this.integrer(b, dt, b.reg.vitesse)
    if (avant && b.t + dt >= 0.3) {
      const n = b.nid.nid
      for (let essai = 0; essai < 10; essai++) {
        const a = Math.random() * 6.28, d = 9 + Math.random() * 4, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d
        if (Math.hypot(x - n.x, z - n.z) > 26 || !this.libre(x, z)) continue
        b.x = x; b.z = z; b.hy = this.sol(x, z); break
      }
      b.vx = b.vz = 0
    }
    if (b.t >= 0.65) { b.etat = CHASSE; b.t = 0; b.diss = 0; b.tp = 3; b.cool = Math.max(b.cool, 0.6) }
  }

  private mourir(b: Bete) {
    b.etat = MORT; b.t = 0; b.etourdi = 0
    this.lacher(b)
    const c = CFG[b.esp]
    this.onMort({ espece: b.esp, nid: b.nid.nid, x: b.x, y: b.hy + b.air + c.haut * 0.5, z: b.z })
    const ns = b.nid
    if (!ns.vide && ns.bs.every(q => q.vie <= 0)) { ns.vide = true; ns.delai = 0; this.onNid(ns.nid) }
  }

  /* ── coups reçus ── */
  private vulnerable(b: Bete) { return b.actif && b.vie > 0 && b.etat !== MORT && b.etat !== ABSENT && b.diss < 0.5 }

  private toucher(b: Bete, q: Choc, ox: number, oz: number, cible: Touche) {
    const c = CFG[b.esp], fort = b.genou > 0, faible = !!q.arme && q.arme === b.reg.faible
    const degats = Math.round(q.degats * (fort ? CORIACES[b.esp]!.fort : 1) * (faible ? FAIBLESSE.degats : 1))
    b.vie -= degats
    b.eclair = 1
    const dx = b.x - ox, dz = b.z - oz, d = Math.hypot(dx, dz) + 1e-6, v = q.recul * c.recul * 6
    b.kx += dx / d * v; b.kz += dz / d * v
    cible.fusion = q.element ? alterer(b.alt, q.element, degats) : null
    cible.id = b.id; cible.espece = b.esp; cible.x = b.x; cible.y = b.hy + b.air + c.haut * 0.5; cible.z = b.z; cible.degats = degats; cible.mort = b.vie <= 0; cible.fort = fort; cible.faible = faible
    if (b.vie <= 0) { this.mourir(b); return }
    // un coup réveille tout le nid
    if (!b.eveille || b.etat === REPOS) this.eveiller(b.nid)
    // le coup de grâce ne se donne qu'une fois : la créature se relève juste après
    if (q.grace && fort) { b.acheve = true; b.etourdi = Math.min(b.etourdi, b.t + 0.7) }
    this.user(b, q.rupture * (faible ? FAIBLESSE.rupture : 1))
    const et = q.etourdit * c.choc
    // un coup qui étourdit interrompt aussi une attaque en préparation
    if (et > 0.05 && !b.genou && b.etat !== RETOUR && b.etat !== TELEPORTE) this.sonner(b, et)
  }

  /** Dégâts d'une brûlure : ils ne réveillent rien et ne repoussent pas. Vrai si la créature en meurt. */
  private ronger(b: Bete, degats: number) {
    const t = this.toucheB, mort = (b.vie -= degats) <= 0
    t.id = b.id; t.espece = b.esp; t.x = b.x; t.y = b.hy + b.air + CFG[b.esp].haut * 0.5; t.z = b.z; t.degats = degats; t.mort = mort
    if (mort) this.mourir(b)
    this.onBrulure(t)
    return mort
  }

  frapper(c: Coup): Touche[] {
    const out = this.sortieF; out.length = 0
    for (let i = 0; i < this.nActives; i++) {
      const b = this.actives[i]
      if (!this.vulnerable(b)) continue
      const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz), rr = b.reg.rayon * b.taille, cf = CFG[b.esp]
      if (d > c.portee + rr) continue
      const cy = b.hy + b.air + cf.haut * 0.5
      if (Math.abs(cy - (c.y + 1.0)) > cf.haut * 0.5 + 1.3) continue
      if (c.demiAngle < Math.PI - 0.01 && Math.abs(wrap(Math.atan2(dx, dz) - c.cap)) > c.demiAngle + Math.atan2(rr, Math.max(d, 0.01))) continue
      this.toucher(b, c, c.x, c.z, this.touchesF[out.length])
      out.push(this.touchesF[out.length])
    }
    // les orbes des mirages se brisent d'un coup
    for (const o of this.orbs) {
      if (!o.actif || o.renvoye) continue
      const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz)
      if (d > c.portee + 0.45 || Math.abs(o.y - (c.y + 1.0)) > 1.6) continue
      if (c.demiAngle < Math.PI - 0.01 && Math.abs(wrap(Math.atan2(dx, dz) - c.cap)) > c.demiAngle + Math.atan2(0.45, Math.max(d, 0.01))) continue
      o.actif = false
    }
    return out
  }

  percuter(x: number, y: number, z: number, rayon: number, c: Choc, dejaVus?: Set<number>): Touche[] {
    const out = this.sortieP; out.length = 0
    for (let i = 0; i < this.nActives; i++) {
      const b = this.actives[i]
      if (!this.vulnerable(b) || dejaVus?.has(b.id)) continue
      const cf = CFG[b.esp], bas = b.hy + b.air, rr = b.reg.rayon * b.taille + rayon
      const dy = Math.max(0, bas - y, y - (bas + cf.haut))
      if (Math.hypot(b.x - x, b.z - z, dy) > rr) continue
      dejaVus?.add(b.id)
      this.toucher(b, c, x, z, this.touchesP[out.length])
      out.push(this.touchesP[out.length])
    }
    for (const o of this.orbs) if (o.actif && !o.renvoye && Math.hypot(o.x - x, o.y - y, o.z - z) < 0.45 + rayon) o.actif = false
    return out
  }

  private visee(b: Bete, v: Visee): Visee {
    v.id = b.id; v.espece = b.esp; v.x = b.x; v.y = b.hy + b.air; v.z = b.z; v.haut = CFG[b.esp].haut; v.rayon = b.reg.rayon * b.taille; v.vie = Math.max(0, b.vie); v.vieMax = b.vieMax
    v.achevable = b.genou > 0 && !b.acheve; v.element = b.alt.el; v.faible = b.reg.faible
    const k = CORIACES[b.esp]
    v.rupture = !k ? -1 : b.genou ? Math.max(0, 1 - b.t / b.genou) : b.rupture / k.jauge // à genoux, la jauge se vide : c'est le temps qui reste
    return v
  }
  /** Meilleure cible dans un cône : la plus proche de l'axe, à distance égale la plus près. Avec `oeil` (hauteur du regard),
      ce que le relief cache ne compte pas. L'objet renvoyé est réutilisé. */
  viser(x: number, z: number, cap: number, portee: number, demiAngle: number, oeil: number | null = null): Visee | null {
    let meilleur: Bete | null = null, note = 1e9
    for (let i = 0; i < this.nActives; i++) {
      const b = this.actives[i]
      if (!this.vulnerable(b)) continue
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz)
      if (d > portee) continue
      const ec = Math.abs(wrap(Math.atan2(dx, dz) - cap))
      if (ec > demiAngle) continue
      const s = ec * 12 + d * 0.5
      if (s < note && (oeil === null || this.enVue(x, oeil, z, b))) { note = s; meilleur = b }
    }
    return meilleur ? this.visee(meilleur, this.vis1) : null
  }
  /** Aucun relief entre l'œil et le corps de la créature ? Même ligne et même tolérance que les tirs. */
  private enVue(x: number, y: number, z: number, b: Bete) {
    const hy = b.hy + b.air + CFG[b.esp].haut * VISEE.haut, n = Math.min(20, Math.ceil(Math.hypot(b.x - x, b.z - z) / 1.4))
    for (let i = 1; i < n; i++) { const u = i / n; if (this.sol(x + (b.x - x) * u, z + (b.z - z) * u) > y + (hy - y) * u + VISEE.rase) return false }
    return true
  }
  /** Cible verrouillée ; null si elle est morte ou trop loin pour exister. L'objet renvoyé est réutilisé. */
  suivre(id: number): Visee | null {
    const b = this.betes[id]
    return b && this.vulnerable(b) ? this.visee(b, this.vis2) : null
  }

  achever(x: number, z: number, portee: number): Visee | null {
    for (let i = 0; i < this.nActives; i++) { const b = this.actives[i]; if (b.genou > 0 && !b.acheve && this.vulnerable(b) && Math.hypot(b.x - x, b.z - z) < portee + b.reg.rayon * b.taille) return this.visee(b, this.vis1) }
    return null
  }
  autour(x: number, z: number, portee: number): Visee[] {
    const l: Visee[] = []
    for (let i = 0; i < this.nActives; i++) { const b = this.actives[i]; if (this.vulnerable(b) && Math.hypot(b.x - x, b.z - z) < portee) l.push(this.visee(b, viseeVide())) }
    return l
  }

  get danger() { return this._danger }
  /** Nids que le joueur n'a pas encore vidés. */
  habites(): Nid[] { return this.nids.filter(n => !n.vide).map(n => n.nid) }
  /** Fait renaître les nids vidés qui conviennent, sous les yeux du joueur s'il le faut : une quête ne doit pas attendre six minutes. */
  rappeler(convient: (n: Nid) => boolean) { for (const n of this.nids) if (n.vide && convient(n.nid)) n.rappel = true }

  /** Le joueur est tombé : tout le monde rentre au nid et récupère sa vie. */
  calmer() {
    for (const b of this.betes) {
      if (b.vie <= 0 || b.etat === MORT || b.etat === ABSENT) continue
      this.lacher(b)
      b.ignore = 8; b.eveille = false; b.cool = 1
      if (b.actif) { b.etat = RETOUR; b.t = 0; b.etourdi = 0 } else this.reinitialiser(b, 0, false)
    }
    for (const o of this.orbs) o.actif = false
  }

  /* ── signaux au sol ── */
  private prendreSignal(ligne: boolean) { return this.signaux.find(s => s.ligne === ligne && !s.bete && s.opa <= 0) ?? null }

  private poserLigne(s: Signal, ox: number, oz: number, dx: number, dz: number, lon: number, larg: number) {
    const a = s.pos.array as Float32Array
    let k = 0
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= LIGNE_NX; i++) {
      const u = (i / LIGNE_NX) * lon, v = (j - 1) * larg * 0.5
      const x = ox + dx * u - dz * v, z = oz + dz * u + dx * v
      a[k++] = x; a[k++] = this.sol(x, z) + 0.14; a[k++] = z
    }
    s.pos.needsUpdate = true
  }
  private poserCercle(s: Signal, ox: number, oz: number, r: number) {
    const a = s.pos.array as Float32Array
    let k = 0
    for (let j = 0; j <= CERCLE_N; j++) for (let i = 0; i <= CERCLE_N; i++) {
      const x = ox + (-1.3 + (2.6 * i) / CERCLE_N) * r, z = oz + (-1.3 + (2.6 * j) / CERCLE_N) * r
      a[k++] = x; a[k++] = this.sol(x, z) + 0.14; a[k++] = z
    }
    s.pos.needsUpdate = true
  }

  /* ── boucle ── */
  maj(dt: number, proie: Proie, cam: THREE.PerspectiveCamera) {
    dt = Math.min(dt, 0.05)
    this.temps += dt
    this.image++
    // seules les créatures proches existent : les 24 plus proches à moins de 60 m
    let n = 0
    const lim = PORTEE_SIM * PORTEE_SIM
    this.nAtt = 0
    for (const b of this.betes) {
      if (b.etat === ABSENT) continue
      const dx = b.x - proie.x, dz = b.z - proie.z
      b.d2 = dx * dx + dz * dz
      if (b.d2 > lim) continue
      if (n < MAX_ACTIFS) this.actives[n++] = b
      else {
        let pire = 0
        for (let i = 1; i < n; i++) if (this.actives[i].d2 > this.actives[pire].d2) pire = i
        if (b.d2 < this.actives[pire].d2) this.actives[pire] = b
      }
    }
    this.nActives = n
    for (let i = 0; i < n; i++) { this.actives[i].marque = this.image; if (!this.actives[i].actif) this.actives[i].actif = true }
    for (const b of this.betes) {
      if (!b.actif || b.marque === this.image) continue
      // sorti de la zone simulée : retourne dormir au nid, en pleine forme
      b.actif = false
      if (b.etat === MORT) { b.etat = ABSENT; continue }
      if (b.etat !== ABSENT) this.reinitialiser(b, b.id - b.nid.bs[0].id, false)
    }
    for (let i = 0; i < n; i++) { const b = this.actives[i]; if (b.etat === ANNONCE || b.etat === ATTAQUE) this.nAtt++ }
    for (let i = 0; i < n; i++) this.penser(this.actives[i], dt, proie)
    this.separer(n)
    this.orbesMaj(dt, proie)
    this.nidsMaj(dt, cam)
    this.signauxMaj(dt)
    this.dangerMaj(dt, n)
    this.ecrire(n)
  }

  /** Les créatures ne se superposent pas. */
  private separer(n: number) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = this.actives[i], b = this.actives[j]
      if (a.etat === ATTAQUE || b.etat === ATTAQUE || a.etat === MORT || b.etat === MORT) continue
      if (Math.abs(a.air - b.air) > 1.2) continue
      const dx = b.x - a.x, dz = b.z - a.z, m = (a.reg.rayon * a.taille + b.reg.rayon * b.taille) * (a.esp === 'brumelle' ? 1.5 : 1)
      if (dx * dx + dz * dz >= m * m) continue
      const d = Math.hypot(dx, dz)
      const px = d > 1e-4 ? dx / d : 1, pz = d > 1e-4 ? dz / d : 0, e = (m - d) * 0.5
      const lourdA = a.esp === 'fievre' ? 0.1 : 1, lourdB = b.esp === 'fievre' ? 0.1 : 1, s = lourdA + lourdB
      a.x -= px * e * 2 * lourdA / s; a.z -= pz * e * 2 * lourdA / s
      b.x += px * e * 2 * lourdB / s; b.z += pz * e * 2 * lourdB / s
    }
  }

  private orbesMaj(dt: number, p: Proie) {
    for (const o of this.orbs) {
      if (!o.actif) continue
      o.t += dt
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt
      if (o.t > 3.5 || o.y < this.sol(o.x, o.z) + 0.15 || Math.hypot(o.x - p.x, o.z - p.z) > 40) { o.actif = false; continue }
      o.eclat = Math.max(0, o.eclat - dt)
      if (o.renvoye) {
        // renvoyé par une parade : il cherche le mirage qui l'a lancé, et frappe tout ce qu'il croise
        const b = this.betes[o.de], v = 17
        if (b && this.vulnerable(b)) {
          const bx = b.x - o.x, by = b.hy + b.air + CFG[b.esp].haut * 0.6 - o.y, bz = b.z - o.z, bd = Math.hypot(bx, by, bz) + 1e-6, k = Math.min(1, 9 * dt)
          o.vx += (bx / bd * v - o.vx) * k; o.vy += (by / bd * v - o.vy) * k; o.vz += (bz / bd * v - o.vz) * k
        }
        const t = this.percuter(o.x, o.y, o.z, 0.5, { degats: degatsCreature('mirage', this.niveau) * RENVOI, recul: 3, etourdit: 1.4, rupture: PARADE.rupture, arme: null, element: null })
        if (t.length) { o.actif = false; this.onRenvoi(t) }
        continue
      }
      const dx = o.x - p.x, dy = o.y - (p.y + 1.0), dz = o.z - p.z, d2 = dx * dx + dy * dy + dz * dz
      // l'éclat ne prévient que d'un orbe qui vient vers le joueur
      if (!o.luit && dx * o.vx + dz * o.vz < 0 && (Math.sqrt(d2) - 0.9) / 7.5 < PREVIENT) { o.luit = true; o.eclat = DUREE_ECLAT; this.onEclat(o.x, o.z) }
      if (d2 < 0.8) {
        const q = this.recu
        q.degats = degatsCreature('mirage', this.niveau); q.x = o.x - o.vx * 0.2; q.z = o.z - o.vz * 0.2; q.de = 'mirage'; q.parable = true
        const r: Reaction = p.recevoir(q)
        if (r === 'pare') { o.renvoye = true; o.t = 0; o.vx *= -2.2; o.vy *= -2.2; o.vz *= -2.2 } else if (r !== 'rien' && r !== 'esquive') o.actif = false
      }
    }
  }

  /** Renaissance des nids vidés et voiles des souvenirs gardés. */
  private nidsMaj(dt: number, cam: THREE.PerspectiveCamera) {
    for (const ns of this.nids) {
      const v = ns.voile
      if (v) v.diss = ns.vide ? Math.min(1, v.diss + dt * 1.1) : Math.max(0, v.diss - dt * 1.5)
      if (!ns.vide) continue
      ns.delai += dt
      // hors de vue : loin de la caméra, ou derrière elle
      if (ns.delai < RENAISSANCE && !ns.rappel) continue
      const dx = ns.nid.x - cam.position.x, dz = ns.nid.z - cam.position.z, d = Math.hypot(dx, dz), e = cam.matrixWorld.elements
      const derriere = d > 32 && dx * e[8] + dz * e[10] > d * 0.25 // sans cela, un petit cerveau ne se repeuplerait jamais
      if (d < PORTEE_SIM + 6 && !derriere && !(ns.rappel && d > 22)) continue
      ns.vide = ns.rappel = false; ns.delai = 0
      ns.bs.forEach((b, i) => { b.actif = false; this.reinitialiser(b, i, true) })
      this.onRenaissance(ns.nid)
    }
  }

  private signauxMaj(dt: number) {
    for (const s of this.signaux) {
      if (!s.mesh.visible) continue
      if (!s.bete) { s.opa -= dt * 4; if (s.opa <= 0) { s.opa = 0; s.mesh.visible = false; continue } }
      else if (s.bete.etat !== ANNONCE && s.bete.etat !== ATTAQUE) { s.bete = null }
      s.mat.uniforms.uOpa.value = Math.min(1, s.opa)
    }
  }

  private dangerMaj(dt: number, n: number) {
    let chasse = 0
    for (let i = 0; i < n; i++) {
      const b = this.actives[i]
      if (b.d2 < 900 && (b.etat === CHASSE || b.etat === ANNONCE || b.etat === ATTAQUE || b.etat === PAUSE || b.etat === ETOURDI) && b.delai <= 0) chasse += b.esp === 'fievre' ? 1.6 : b.esp === 'brumelle' ? 0.4 : 0.8
    }
    const cible = Math.min(1, chasse * 0.4)
    this._danger += (cible - this._danger) * Math.min(1, dt * (cible > this._danger ? 2.5 : 0.6))
  }

  /* ── rendu : une matrice et deux vecteurs par créature visible ── */
  private ecrire(n: number) {
    for (const e of ESPECES_LISTE) this.corps[e].mesh.count = 0
    let k = 0, nh = 0
    const ombM = this.ombres.instanceMatrix.array as Float32Array, ombA = this.ombreA.array as Float32Array
    const halM = this.halos.instanceMatrix.array as Float32Array, halC = this.halos.instanceColor!.array as Float32Array
    for (let i = 0; i < n; i++) {
      const b = this.actives[i]
      if (b.etat === ABSENT) continue
      const c = CFG[b.esp], s = b.taille, cp = this.corps[b.esp], j = cp.mesh.count++
      // axes : le haut suit la pente, l'avant suit le cap (et le piqué de la brumelle)
      let ux = b.nx, uy = b.ny, uz = b.nz
      if (b.esp === 'brumelle' || b.esp === 'mirage') { ux = 0; uy = 1; uz = 0 }
      const sp = Math.hypot(b.vx, b.vz)
      b.pitch += ((b.etat === ATTAQUE ? 0.22 : -0.06 * Math.min(1, sp / 3)) - b.pitch) * 0.15
      let fx = Math.sin(b.cap), fy = 0, fz = Math.cos(b.cap)
      if (b.esp === 'brumelle') { const cp2 = Math.cos(b.pitch); fx *= cp2; fz *= cp2; fy = -Math.sin(b.pitch) }
      const fu = fx * ux + fy * uy + fz * uz
      fx -= ux * fu; fy -= uy * fu; fz -= uz * fu
      const fl = 1 / Math.hypot(fx, fy, fz); fx *= fl; fy *= fl; fz *= fl
      let rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx
      const rl = 1 / Math.hypot(rx, ry, rz); rx *= rl; ry *= rl; rz *= rl
      const vy = b.hy + b.air, o = j * 16, m = this.corps[b.esp].mesh.instanceMatrix.array as Float32Array
      m[o] = rx * s; m[o + 1] = ry * s; m[o + 2] = rz * s; m[o + 3] = 0
      m[o + 4] = ux * s; m[o + 5] = uy * s; m[o + 6] = uz * s; m[o + 7] = 0
      m[o + 8] = fx * s; m[o + 9] = fy * s; m[o + 10] = fz * s; m[o + 11] = 0
      m[o + 12] = b.x; m[o + 13] = vy; m[o + 14] = b.z; m[o + 15] = 1
      const a = cp.iA.array as Float32Array, bb = cp.iB.array as Float32Array
      a[j * 4] = b.phase; a[j * 4 + 1] = b.marche; a[j * 4 + 2] = b.prep; a[j * 4 + 3] = b.eclair
      bb[j * 4] = b.diss; bb[j * 4 + 1] = b.att; bb[j * 4 + 2] = b.pas; bb[j * 4 + 3] = b.alt.el ? NUM_ELEMENT[b.alt.el] : 0
      // tache sombre au sol, posée sur la pente
      const q = k++, z = q * 16, sz = b.reg.rayon * 2.6 * s * (1 + b.air * 0.25), vis = (1 - b.diss) / (1 + b.air * 0.7)
      const ny = b.ny, nx = b.nx, nz = b.nz
      let tx = ny, ty = -nx, tz = 0
      const tl = 1 / Math.hypot(tx, ty, tz); tx *= tl; ty *= tl
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx
      ombM[z] = tx * sz; ombM[z + 1] = ty * sz; ombM[z + 2] = tz * sz; ombM[z + 3] = 0
      ombM[z + 4] = nx * sz; ombM[z + 5] = ny * sz; ombM[z + 6] = nz * sz; ombM[z + 7] = 0
      ombM[z + 8] = bx * sz; ombM[z + 9] = by * sz; ombM[z + 10] = bz * sz; ombM[z + 11] = 0
      ombM[z + 12] = b.x + nx * 0.05; ombM[z + 13] = b.hy + ny * 0.05; ombM[z + 14] = b.z + nz * 0.05; ombM[z + 15] = 1
      ombA[q * 4] = vis
      // halo du point de lumière, à l'œil de la créature
      let hy = c.oeil[1], hz = c.oeil[2]
      if (b.esp === 'ronce' || b.esp === 'fievre') {
        // la tête plonge ou bascule dans le shader : mêmes pivots et mêmes angles ici, sinon le halo se décroche de l'œil
        const ron = b.esp === 'ronce', q1 = Math.min(1, b.att / 0.22), bat = q1 * q1 * (3 - 2 * q1)
        const an = ron ? b.prep * 0.5 : -0.22 * b.prep * (1 - bat) + 0.45 * bat * (1 - b.att), py = ron ? 0.68 : 1.5, pz = ron ? 0.62 : 0
        const cs = Math.cos(an), sn = Math.sin(an), dy = hy - py, dz = hz - pz
        hy = py + cs * dy - sn * dz - (ron ? b.prep * 0.06 : 0); hz = pz + sn * dy + cs * dz + (ron ? b.att * 0.055 : 0)
      }
      const ox = c.oeil[0] * s, oy = hy * s, oz = hz * s
      const ex = b.x + rx * ox + ux * oy + fx * oz, ey = vy + ry * ox + uy * oy + fy * oz, ez = b.z + rz * ox + uz * oy + fz * oz
      b.ax = ex; b.ay = ey; b.az = ez
      const inten = (0.28 + 0.4 * b.prep + 0.25 * b.att + 0.4 * b.eclair) * (1 - b.diss) * (0.9 + 0.1 * Math.sin(this.temps * 3 + b.phase * 6.28))
      const sh = c.halo * (0.8 + 0.6 * b.prep) * (1 + b.eclair * 0.4)
      this.poserHalo(halM, halC, nh++, ex, ey, ez, sh, APPARENCES[b.esp].coul, inten)
    }
    this.ombres.count = k
    // orbes
    let no = 0
    const orbM = this.orbes.instanceMatrix.array as Float32Array, orbA = this.orbeA.array as Float32Array
    for (const o of this.orbs) {
      if (!o.actif) continue
      const z = no * 16
      orbM.fill(0, z, z + 16); orbM[z] = orbM[z + 5] = orbM[z + 10] = 1; orbM[z + 15] = 1; orbM[z + 12] = o.x; orbM[z + 13] = o.y; orbM[z + 14] = o.z
      orbA[no * 4] = o.ph
      this.poserHalo(halM, halC, nh++, o.x, o.y, o.z, 1.3, APPARENCES.mirage.coul, 0.5)
      no++
    }
    this.orbes.count = no
    this.halos.count = nh
    // éclats blancs : sur l'œil de la créature qui frappe, ou sur l'orbe qui arrive
    let ne = 0
    const etM = this.etoiles.instanceMatrix.array as Float32Array, etA = this.etoileA.array as Float32Array
    const luire = (x: number, y: number, z: number, reste: number, taille: number) => {
      if (ne >= NB_ECLATS) return
      const z0 = ne * 16
      etM.fill(0, z0, z0 + 16); etM[z0] = etM[z0 + 5] = etM[z0 + 10] = etM[z0 + 15] = 1; etM[z0 + 12] = x; etM[z0 + 13] = y; etM[z0 + 14] = z
      etA[ne * 4] = 1 - reste / DUREE_ECLAT; etA[ne * 4 + 1] = taille
      ne++
    }
    for (let i = 0; i < n; i++) { const b = this.actives[i]; if (b.eclat > 0) luire(b.ax, b.ay, b.az, b.eclat, b.esp === 'ronce' ? 1.5 : 1.1) }
    for (const o of this.orbs) if (o.actif && o.eclat > 0) luire(o.x, o.y, o.z, o.eclat, 1.2)
    this.etoiles.count = ne
    if (ne) this.etoiles.instanceMatrix.needsUpdate = this.etoileA.needsUpdate = true
    for (const e of ESPECES_LISTE) { const cp = this.corps[e]; cp.mesh.instanceMatrix.needsUpdate = true; cp.iA.needsUpdate = true; cp.iB.needsUpdate = true }
    this.ombres.instanceMatrix.needsUpdate = true; this.ombreA.needsUpdate = true
    this.halos.instanceMatrix.needsUpdate = true; this.halos.instanceColor!.needsUpdate = true
    this.orbes.instanceMatrix.needsUpdate = true; this.orbeA.needsUpdate = true
    // voiles des souvenirs gardés
    let nv = 0
    const voM = this.voiles.instanceMatrix.array as Float32Array, voA = this.voileA.array as Float32Array
    for (const ns of this.nids) {
      const v = ns.voile
      if (!v || v.diss >= 1 || nv >= NB_VOILES) continue
      const z = nv * 16, sr = 0.9, sh = v.haut + 0.5
      voM.fill(0, z, z + 16); voM[z] = sr; voM[z + 5] = sh / 1.15; voM[z + 10] = sr; voM[z + 15] = 1; voM[z + 12] = v.x; voM[z + 13] = v.y - 0.05; voM[z + 14] = v.z
      voA[nv * 4] = (ns.nid.x * 0.13 + ns.nid.z * 0.07) % 1; voA[nv * 4 + 1] = v.diss
      nv++
    }
    this.voiles.count = nv
    this.voiles.instanceMatrix.needsUpdate = true; this.voileA.needsUpdate = true
  }

  private poserHalo(m: Float32Array, c: Float32Array, i: number, x: number, y: number, z: number, s: number, col: THREE.Color, inten: number) {
    const o = i * 16
    m.fill(0, o, o + 16); m[o] = m[o + 5] = m[o + 10] = s; m[o + 15] = 1; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z
    c[i * 3] = col.r * inten; c[i * 3 + 1] = col.g * inten; c[i * 3 + 2] = col.b * inten
  }

  dispose() {
    for (const j of this.jetables) j.dispose()
    for (const m of [...ESPECES_LISTE.map(e => this.corps[e].mesh), this.ombres, this.halos, this.orbes, this.etoiles, this.voiles]) m.dispose()
    this.groupe.clear()
  }
}
