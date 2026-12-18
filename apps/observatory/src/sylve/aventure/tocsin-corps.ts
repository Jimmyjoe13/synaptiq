/* Le corps du Tocsin : un géant d'armure sans personne dedans, refermé sur une cloche de bronze.
   Il sort de la lave à mi-corps. Ses mains flottent, reliées aux épaules par des anneaux et un câble de braise.
   Ici on ne décide rien : `tocsin.ts` fixe des poses, ce module les atteint avec le poids qu'il faut. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import { ACIER, BRAISE, BRONZE, ecrireOs, Forge, matAirain, NOIR, PORCELAINE, uniformesAirain, type UniformesAirain } from './forge.ts'

/** Zones qui réagissent chacune de leur côté aux coups. */
export const Z = { corps: 0, cloche: 1, mainG: 2, mainD: 3 } as const
const NB_JUPE = 7, NB_BRAS = 4, OS_MAIN = 11 // paume, quatre doigts et un pouce de deux phalanges
const O = { corps: 0, cloche: 1, battant: 2, coffre: 3, casque: 5, masque: 6, halo: 7, epaule: 8, jupe: 10, bras: 17, main: 25, nb: 47 }
/** Profil d'une vraie cloche, de la gueule au cerveau : c'est ainsi que les fondeurs nomment le haut. */
const PROFIL: [number, number][] = [[1.30, 0.04], [1.36, 0], [1.46, 0.02], [1.47, 0.10], [1.39, 0.24], [1.24, 0.52], [1.11, 0.95], [1.01, 1.45], [0.94, 1.95], [0.87, 2.28], [0.74, 2.50], [0.45, 2.64], [0, 2.68]]
const DEDANS: [number, number][] = [[1.30, 0.04], [1.22, 0.30], [1.06, 0.75], [0.93, 1.35], [0.84, 1.95], [0.66, 2.35], [0, 2.46]]
const HAUT_CLOCHE = 2.68
const CLOCHETTE: [number, number][] = [[0, 0.03], [0.17, 0.03], [0.20, 0], [0.18, 0.06], [0.125, 0.18], [0.105, 0.28], [0.06, 0.34], [0, 0.36]]

/** Cloche et battant seuls : la même géométrie sert à la cloche de défi, réduite. */
export function coulerCloche(f: Forge, os: number, battant: number, e = 1) {
  f.sur(os, Z.cloche).en(BRONZE).a(0, -HAUT_CLOCHE * e, 0, 0, 0, 0, e).tour(PROFIL, 40).tour(DEDANS, 32)
  for (let k = 0; k < 4; k++) f.a(0, -0.04 * e, 0, 0, (k * Math.PI) / 4, 0, e).tore(0.24, 0.055, 14, 7, 0, Math.PI) // anses de la couronne
  f.sur(battant, Z.cloche).en(ACIER).a(0, -2.5 * e, 0, 0, 0, 0, e).tour([[0, -0.12], [0.16, -0.05], [0.27, 0.08], [0.30, 0.22], [0.24, 0.38], [0.10, 0.52], [0.07, 1.2], [0.06, 2.3], [0, 2.34]], 14)
}

/** Pose d'une main : elle y va d'elle-même, plus ou moins vite. */
export class Main {
  readonly p = new THREE.Vector3()
  readonly q = new THREE.Quaternion()
  /** Où elle veut être, dans le monde. */
  readonly but = new THREE.Vector3()
  readonly tourne = new THREE.Quaternion()
  poing = 0.3 // 0 : main ouverte, 1 : poing fermé
  ecart = 0.2 // doigts écartés
  vif = 5 // réactivité
  libre = true // rendue au repos : elle suit le corps en flottant
  private k = { poing: 0.3, ecart: 0.2 }
  maj(dt: number) {
    const k = 1 - Math.exp(-this.vif * dt), d = 1 - Math.exp(-Math.max(7, this.vif * 0.6) * dt)
    this.p.lerp(this.but, k)
    this.q.slerp(this.tourne, Math.min(1, k * 1.15))
    this.k.poing += (this.poing - this.k.poing) * d
    this.k.ecart += (this.ecart - this.k.ecart) * d
  }
  get fermee() { return this.k.poing }
  get doigts() { return this.k.ecart }
  /** Saute à sa place, sans transition. */
  poser() { this.p.copy(this.but); this.q.copy(this.tourne); this.k.poing = this.poing; this.k.ecart = this.ecart }
}

interface Eclat { v: THREE.Vector3; w: THREE.Vector3; t: number; m: THREE.Matrix4 | null }
const HAUT = new THREE.Vector3(0, 1, 0)
/** Taille du géant. Toutes les mesures de ce fichier sont données avant agrandissement. */
export const TAILLE = 1.26
const PAUME = 1.18 // ses mains sont trop grandes pour lui

export class CorpsTocsin {
  readonly maille: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly etat: UniformesAirain = uniformesAirain(O.nb)
  readonly mains = [new Main(), new Main()]
  // ce que le scénario règle
  readonly pos = new THREE.Vector3() // au niveau de la lave
  cap = 0
  leve = 0 // mètres au-dessus de sa taille normale ; négatif, il s'enfonce
  penche = 0 // vers l'avant
  roule = 0 // sur le côté
  regard = { lacet: 0, tangage: 0 }
  ouvert = 0 // plastron : 0 fermé, 1 grand ouvert
  epaules = 0 // épaules relevées, avant un coup
  halo = 0.2 // vitesse de l'auréole
  braise = 0.15
  vif = 4
  // ce qui en découle
  private s = { leve: 0, penche: 0, roule: 0, lacet: 0, tangage: 0, ouvert: 0, vOuvert: 0, epaules: 0, halo: 0, braise: 0 }
  private cloche = { a: 0, v: 0 }
  private battant = { a: 0, v: 0 }
  private jupe = Array.from({ length: NB_JUPE }, () => ({ a: 0, v: 0 }))
  private avant = new THREE.Vector3()
  private allure = 0
  private t = 0
  private racine = new THREE.Object3D()
  private os: THREE.Object3D[] = []
  private eclats: (Eclat | null)[] = Array.from({ length: O.nb }, () => null)
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private c = new THREE.Vector3()
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Vector3()

  constructor(u: UniformesMonde) {
    this.articuler()
    this.maille = new THREE.Mesh(forger(), matAirain(u, this.etat))
    this.maille.frustumCulled = false
  }

  /* ── squelette ── */
  private articuler() {
    for (let i = 0; i < O.nb; i++) this.os.push(new THREE.Object3D())
    const o = this.os, sous = (p: THREE.Object3D, i: number, x: number, y: number, z: number, ry = 0) => { o[i].position.set(x, y, z); o[i].rotation.y = ry; p.add(o[i]) }
    sous(this.racine, O.corps, 0, 0, 0)
    this.racine.scale.setScalar(TAILLE)
    sous(o[O.corps], O.cloche, 0, 1.9 + HAUT_CLOCHE, 0)
    sous(o[O.cloche], O.battant, 0, -0.1, 0)
    for (const [i, s] of [[0, 1], [1, -1]]) {
      sous(o[O.corps], O.coffre + i, s * 1.80, 1.62, 0)
      sous(o[O.corps], O.epaule + i, s * 2.28, 4.60, 0)
    }
    sous(o[O.corps], O.casque, 0, 5.10, 0.16)
    o[O.casque].scale.setScalar(1.2)
    sous(o[O.casque], O.masque, 0, 0, 0)
    sous(o[O.corps], O.halo, 0, 5.75, -0.95)
    for (let k = 0; k < NB_JUPE; k++) { const a = (k - 3) * 0.54; sous(o[O.corps], O.jupe + k, Math.sin(a) * 1.38, 2.0, Math.cos(a) * 1.30, a) }
    // les mains et les anneaux des bras vivent dans le monde, pas dans le corps
    for (let i = 0; i < 2; i++) {
      const b = O.main + i * OS_MAIN, s = i ? -1 : 1
      o[b].scale.setScalar(TAILLE * PAUME)
      for (let d = 0; d < 4; d++) { sous(o[b], b + 1 + d * 2, (d - 1.5) * 0.31, 0.02, 0.50); sous(o[b + 1 + d * 2], b + 2 + d * 2, 0, 0, d === 0 || d === 3 ? 0.54 : 0.62) }
      sous(o[b], b + 9, -s * 0.56, -0.06, -0.18, -s * 0.75)
      sous(o[b + 9], b + 10, 0, 0, 0.50)
    }
  }
  /** Place d'un os dans le monde. */
  ou(i: number, out: THREE.Vector3) { return out.setFromMatrixPosition(this.os[i].matrixWorld) }
  get casque() { return this.ou(O.casque, this.e).setY(this.e.y + 0.95) }
  /** Milieu de la cloche. */
  coeur(out: THREE.Vector3) { return out.set(0, -1.75, 0).applyMatrix4(this.os[O.cloche].matrixWorld) }
  /** Gueule de la cloche : c'est de là que partent les ondes. */
  gueule(out: THREE.Vector3) { return out.set(0, -HAUT_CLOCHE, 0).applyMatrix4(this.os[O.cloche].matrixWorld) }
  /** Bout des doigts d'une main : c'est là que brille l'éclat blanc. */
  bout(i: number, out: THREE.Vector3) { return out.set(0, 0.1, 1.1).applyMatrix4(this.os[O.main + i * OS_MAIN].matrixWorld) }
  get ouverture() { return this.s.ouvert }

  /** Place de repos d'une main, dans le monde. */
  repos(i: number, out: THREE.Vector3) {
    const s = i ? -1 : 1, f = this.t * 0.9 + i * 1.7
    return this.placer(s * (3.75 + 0.12 * Math.sin(f * 0.7)), 2.55 + 0.22 * Math.sin(f) + this.s.leve * 0.6, 2.0 + 0.2 * Math.cos(f * 0.8), out)
  }
  /** Point donné dans le repère du corps (x à sa gauche, z devant lui) vers le monde. */
  placer(x: number, y: number, z: number, out: THREE.Vector3) {
    const c = Math.cos(this.cap), s = Math.sin(this.cap)
    x *= TAILLE; z *= TAILLE
    return out.set(this.pos.x + x * c + z * s, this.pos.y + y * TAILLE, this.pos.z - x * s + z * c)
  }
  /** Oriente une main : doigts vers `cap`, inclinés de `pique` (vers le bas), paume tournée de `roule`. */
  orienter(i: number, cap: number, pique = 0, roule = 0) { this.mains[i].tourne.setFromEuler(new THREE.Euler(pique, cap, roule, 'YXZ')) }
  /** La cloche prend un coup de battant. */
  balancer(f: number) { this.cloche.v += f; this.battant.v -= f * 1.6 }

  /* ── à chaque image ── */
  maj(dt: number) {
    const s = this.s, o = this.os, k = 1 - Math.exp(-this.vif * dt), e = this.etat
    this.t += dt
    s.leve += (this.leve - s.leve) * k
    s.penche += (this.penche - s.penche) * k
    s.roule += (this.roule - s.roule) * k
    s.lacet += (this.regard.lacet - s.lacet) * Math.min(1, dt * 5)
    s.tangage += (this.regard.tangage - s.tangage) * Math.min(1, dt * 5)
    s.epaules += (this.epaules - s.epaules) * Math.min(1, dt * 7)
    s.braise += (this.braise - s.braise) * Math.min(1, dt * 3)
    // le plastron claque comme une porte lourde
    s.vOuvert += ((this.ouvert - s.ouvert) * 60 - s.vOuvert * 9) * dt
    s.ouvert = Math.max(0, s.ouvert + s.vOuvert * dt)

    // corps : il respire, et penche un peu du côté où il va
    const vx = (this.pos.x - this.avant.x) / Math.max(dt, 1e-3), vz = (this.pos.z - this.avant.z) / Math.max(dt, 1e-3), c = Math.cos(this.cap), n = Math.sin(this.cap)
    this.avant.copy(this.pos)
    const av = vx * n + vz * c, cote = vx * c - vz * n, souffle = Math.sin(this.t * 1.15)
    this.allure += (Math.min(4, Math.hypot(vx, vz)) - this.allure) * Math.min(1, dt * 4)
    this.racine.position.set(this.pos.x, this.pos.y + s.leve * TAILLE + souffle * 0.09, this.pos.z)
    this.racine.rotation.set(s.penche + av * 0.03 + souffle * 0.008, this.cap, s.roule - cote * 0.03, 'YXZ')

    // cloche et battant : deux pendules, le second cogne dans le premier
    const cl = this.cloche, ba = this.battant
    cl.v += (-13 * (cl.a + (s.penche + av * 0.05) * 0.5) - 0.9 * cl.v) * dt
    const jeu = 0.05 + 0.65 * Math.min(1, s.ouvert) // plastron fermé, elle n'a pas la place de balancer
    cl.a = THREE.MathUtils.clamp(cl.a + cl.v * dt, -jeu, jeu)
    ba.v += (-17 * (ba.a + cl.a * 0.9) - 1.3 * ba.v) * dt
    ba.a += ba.v * dt
    if (Math.abs(ba.a) > 0.42) { ba.a = Math.sign(ba.a) * 0.42; ba.v *= -0.35 }
    o[O.cloche].rotation.set(cl.a, 0, 0)
    o[O.battant].rotation.set(ba.a, 0, 0)

    const ouvre = Math.min(1.12, s.ouvert), souleve = 0.25 * ouvre
    o[O.coffre].rotation.set(0, ouvre * 1.85, -souleve * 0.4)
    o[O.coffre + 1].rotation.set(0, -ouvre * 1.85, souleve * 0.4)
    o[O.casque].rotation.set(s.tangage + 0.05 * Math.sin(this.t * 0.8), s.lacet, 0.03 * Math.sin(this.t * 0.6), 'YXZ')
    s.halo += (this.halo - s.halo) * Math.min(1, dt * 2)
    o[O.halo].rotation.z += s.halo * dt
    o[O.halo].position.y = 5.75 + 0.08 * Math.sin(this.t * 0.9 + 1)
    for (const i of [0, 1]) { const g = i ? -1 : 1, h = (this.mains[i].p.y - this.pos.y) / TAILLE; o[O.epaule + i].rotation.set(0, 0, g * (0.28 * s.epaules + THREE.MathUtils.clamp((h - 2.6) * 0.07, -0.12, 0.4) + 0.02 * souffle)); o[O.epaule + i].position.y = 4.60 + 0.22 * s.epaules + 0.04 * souffle }
    // jupe : chaque plaque balance à son heure, et s'ouvre quand il bouge
    for (let i = 0; i < NB_JUPE; i++) {
      const j = this.jupe[i], a = (i - 3) * 0.54, vers = -0.27 - 0.05 * this.allure - 0.05 * Math.sin(this.t * 1.3 + i * 1.9) + 0.06 * (av * Math.cos(a) + cote * Math.sin(a)) - Math.max(0, -s.leve) * 0.22
      j.v += ((vers - j.a) * 26 - j.v * 4.5) * dt
      j.a += j.v * dt
      o[O.jupe + i].rotation.set(j.a, a, 0, 'YXZ')
    }
    this.racine.updateMatrixWorld(true)

    for (let i = 0; i < 2; i++) {
      const m = this.mains[i], b = O.main + i * OS_MAIN, g = i ? -1 : 1
      if (m.libre) { this.repos(i, m.but); this.orienter(i, this.cap - g * 0.25, 0.35 + 0.06 * Math.sin(this.t + i), g * 0.35) }
      m.maj(dt)
      o[b].position.copy(m.p)
      o[b].quaternion.copy(m.q)
      const f = m.fermee, d = m.doigts
      for (let k2 = 0; k2 < 4; k2++) {
        const vague = 0.05 * Math.sin(this.t * 1.6 + k2 * 0.7 + i * 2)
        o[b + 1 + k2 * 2].rotation.set(f * 1.45 + vague, (k2 - 1.5) * 0.16 * d * (1 - f), 0, 'YXZ')
        o[b + 2 + k2 * 2].rotation.x = 0.12 + f * 1.6 + vague
      }
      o[b + 9].rotation.set(0.15 + f * 0.75, -g * (0.75 - f * 0.45 + d * 0.2), 0, 'YXZ')
      o[b + 10].rotation.x = 0.1 + f * 0.9
      o[b].updateMatrixWorld(true)
      this.plier(i)
    }
    for (let i = 0; i < O.nb; i++) this.ecrire(i, dt)
    e.uRage.value = s.braise
    e.uOuvert.value = Math.min(1, s.ouvert)
    e.uPouls.value *= Math.exp(-2.6 * dt)
    e.uChoc.value.multiplyScalar(Math.exp(-9 * dt))
  }

  /** Les anneaux d'un bras se répartissent le long d'une courbe, de l'épaule au gantelet. */
  private plier(i: number) {
    const g = i ? -1 : 1, de = this.a.set(g * 0.35, -0.45, 0).applyMatrix4(this.os[O.epaule + i].matrixWorld), vers = this.b.set(0, 0.05, -1.35).applyMatrix4(this.os[O.main + i * OS_MAIN].matrixWorld)
    // coude : vers l'extérieur et vers le bas, d'autant plus que le bras est replié
    const d = de.distanceTo(vers) / TAILLE, mou = Math.max(0.5, 3.2 - d * 0.55), coude = this.placer(g * mou, 0, -0.35 * mou, this.c).sub(this.pos).add(this.e.addVectors(de, vers).multiplyScalar(0.5))
    coude.y -= 0.35 * mou * TAILLE
    for (let k = 0; k < NB_BRAS; k++) {
      const u = (k + 0.7) / (NB_BRAS + 0.4), v = 1 - u, o = this.os[O.bras + i * NB_BRAS + k]
      o.position.set(0, 0, 0).addScaledVector(de, v * v).addScaledVector(coude, 2 * u * v).addScaledVector(vers, u * u)
      const t = this.e.set(0, 0, 0).addScaledVector(de, -2 * v).addScaledVector(coude, 2 * (v - u)).addScaledVector(vers, 2 * u), l = t.length()
      o.quaternion.setFromUnitVectors(HAUT, t.divideScalar(Math.max(l, 1e-3)))
      o.position.y += 0.05 * Math.sin(this.t * 1.4 + k * 1.1 + i * 2)
      o.scale.set(TAILLE, TAILLE * THREE.MathUtils.clamp(l / (3.4 * TAILLE), 0.8, 1.8), TAILLE)
      o.updateMatrixWorld(true)
    }
  }

  private ecrire(i: number, dt: number) {
    const x = this.eclats[i], m = this.os[i].matrixWorld
    if (!x) { ecrireOs(this.etat.uOs.value, i, m); return }
    if (x.t > 0) { x.t -= dt; x.m = null; ecrireOs(this.etat.uOs.value, i, m); return }
    // pièce détachée : elle tombe en tournant sur elle-même
    x.m ??= m.clone()
    x.v.y -= 7.5 * dt
    this.a.setFromMatrixPosition(x.m).addScaledVector(x.v, dt)
    const l = x.w.length()
    x.m.setPosition(0, 0, 0).premultiply(this.m.makeRotationFromQuaternion(this.q.setFromAxisAngle(this.c.copy(x.w).divideScalar(Math.max(l, 1e-3)), l * dt)))
    if (this.a.y < this.pos.y - 3) x.m.makeScale(0, 0, 0), this.a.y = this.pos.y - 3.5
    x.m.setPosition(this.a)
    ecrireOs(this.etat.uOs.value, i, x.m)
  }
  /** L'armure se défait, pièce par pièce. Seules restent la cloche et son battant. */
  defaire(duree: number) {
    const alea = (a: number, b: number) => a + Math.random() * (b - a)
    for (let i = 0; i < O.nb; i++) {
      if (i === O.cloche || i === O.battant || this.eclats[i]) continue
      this.ou(i, this.a).sub(this.pos)
      const masque = i === O.masque, h = i === O.casque || masque || i === O.halo ? 0.35 : i >= O.main ? 0.75 : i >= O.bras ? 0.6 : i >= O.jupe ? 0.15 : 0.5
      this.eclats[i] = {
        v: new THREE.Vector3(this.a.x, 0, this.a.z).normalize().multiplyScalar(alea(0.8, 2.4)).setY(alea(0.6, 2.6)), w: new THREE.Vector3(alea(-1.6, 1.6), alea(-1, 1), alea(-1.6, 1.6)), t: duree * h * alea(0.7, 1.2), m: null,
      }
    }
  }
  /** Le casque rend le masque : l'éclat de porcelaine s'envole seul. */
  get entier() { return !this.eclats[O.corps] }
  recomposer() { this.eclats.fill(null) }
  /** Éclat d'un coup reçu, sur la seule partie touchée. */
  frapper(zone: number, f: number) { const c = this.etat.uChoc.value; c.setComponent(zone, Math.max(c.getComponent(zone), f)) }

  dispose() {
    this.maille.removeFromParent()
    this.maille.geometry.dispose()
    this.maille.material.dispose()
  }
}

/* ── géométrie ── */
/** Coupe du plastron, de bas en haut : évasé comme la gueule d'une cloche, rentré sous le gorgerin. */
const COUPE = (v: number) => 0.42 * Math.max(0, 1 - v * 1.5) ** 2 - 0.02 - 0.30 * Math.max(0, v - 0.72) ** 1.5 / 0.15
function forger() {
  const f = new Forge(), PI = Math.PI
  // corps : colonne, dos, joug et gorgerin
  f.sur(O.corps, Z.corps)
  for (let k = 0; k < 4; k++) f.en(ACIER).a(0, -0.9 + k * 0.72, -0.1).tour([[0.52, 0], [0.84, 0.05], [0.92, 0.20], [0.92, 0.42], [0.80, 0.58], [0.50, 0.62]], 18)
  f.en(BRAISE).a(0, -1, -0.1).tour([[0.46, 0], [0.46, 2.9]], 12)
  f.en(ACIER).a(0, 1.35, -1.62, 0, PI).plaque({ haut: 3.5, rayon: 1.9, large: v => 1.35 + 0.35 * v, arete: 0.22, bas: u => -0.5 * (1 - Math.abs(u)), galbe: v => -0.25 * v })
  f.a(-2.15, 4.86, -0.05, 0, PI / 2).bloc([[0, 0], [0.02, 0.86], [0.14, 1], [2.0, 1.12], [2.3, 1.12], [4.16, 1], [4.28, 0.86], [4.3, 0]], 0.34, 0.27, 16)
  for (const s of [1, -1]) f.en(BRONZE).a(s * 1.35 - (s < 0 ? 0.13 : 0.13), 4.86, -0.05, 0, PI / 2).bloc([[0, 0.9], [0.03, 1.14], [0.23, 1.14], [0.26, 0.9]], 0.36, 0.30, 16)
  f.en(ACIER).a(0, 4.82, 0.05).tour([[1.12, 0], [1.16, 0.05], [1.02, 0.20], [0.84, 0.42], [0.80, 0.60], [0.70, 0.60], [0.66, 0.40]], 28)
  f.en(BRONZE).a(0, 5.40, 0.05, PI / 2).tore(0.76, 0.045, 32, 7)

  coulerCloche(f, O.cloche, O.battant)

  // plastron : deux battants dont la gonde est sur le flanc
  for (const [i, s] of [[0, 1], [1, -1]]) {
    const R = 1.80, b = new THREE.Vector3(Math.sin((s * PI) / 4) * R - s * 1.80, 0, Math.cos(PI / 4) * R)
    f.sur(O.coffre + i, Z.corps).en(ACIER).a(b.x, 0, b.z, 0, (s * PI) / 4)
      .plaque({ haut: 2.95, rayon: R, large: v => R * (PI / 4) * (0.985 - 0.10 * Math.max(0, v - 0.8) * 5), galbe: v => COUPE(v), epais: 0.15, bas: u => 0.16 * (s * u + 1) - 0.1, sommet: u => 0.12 * (1 - u * s) })
    // trois côtes rivetées par-dessus
    for (let k = 0; k < 3; k++) f.a(b.x * 1.02, 0.45 + k * 0.78, b.z * 1.05, 0, (s * PI) / 4).plaque({ haut: 0.42, rayon: R, large: () => 1.08 - k * 0.07, galbe: v => COUPE((0.45 + k * 0.78 + 0.42 * v) / 2.95) + 0.06, epais: 0.07, bas: u => -0.16 * s * u, sommet: u => -0.16 * s * u })
    f.en(BRONZE).a(0, 0.1, 0).tour([[0, 0], [0.13, 0.02], [0.13, 2.7], [0, 2.72]], 10)
  }

  // casque : heaume fendu en T, couronné des anses d'une cloche
  const AN = [-PI, -2.6, -2.1, -1.6, -1.2, -0.92, -0.6, -0.3, -0.12, 0, 0.12, 0.3, 0.6, 0.92, 1.2, 1.6, 2.1, 2.6, PI], Y = [0, 0.10, 0.30, 0.50, 0.66, 0.80, 1.0, 1.15, 1.25, 1.30], R = [0.62, 0.63, 0.65, 0.65, 0.65, 0.63, 0.53, 0.37, 0.19, 0]
  const heaume = (e: number, trou: boolean) => f.nappe(AN.map(a => (a + PI) / (2 * PI)), Y.map((_, i) => i / 9), (u, v, q) => {
    const a = u * 2 * PI - PI, i = Math.round(v * 9), y = Y[i], nez = 0.10 * Math.max(0, 1 - Math.abs(a) / 0.6) * (y < 1.1 ? 1 : 0.4), r = (R[i] + nez) * e
    q.set(Math.sin(a) * r, y * e + (1 - e) * 0.5 - (y === 0 ? 0.16 * Math.max(0, 1 - Math.abs(a) / 0.5) : 0), Math.cos(a) * r)
    // distance à la fente, pour que son bord s'use et se borde de bronze
    const bandeau = Math.hypot(Math.max(0, Math.abs(a) - 0.92) * 0.65, Math.max(0, 0.50 - y, y - 0.66)), fente = Math.hypot(Math.max(0, Math.abs(a) - 0.12) * 0.65, Math.max(0, 0.10 - y, y - 0.5))
    return Math.min(bandeau, fente, y + 0.02) + 0.02
  }, { ferme: true, trou: trou ? (u, v) => { const a = Math.abs(u * 2 * PI - PI), y = THREE.MathUtils.lerp(Y[Math.floor(v * 9)], Y[Math.min(9, Math.floor(v * 9) + 1)], (v * 9) % 1); return (a < 0.92 && y > 0.50 && y < 0.66) || (a < 0.12 && y > 0.10 && y < 0.5) } : undefined })
  f.sur(O.casque, Z.corps).en(ACIER).a(0, 0, 0)
  heaume(1, true)
  f.en(NOIR)
  heaume(0.84, false)
  for (const s of [1, -1]) f.en(BRAISE).a(s * 0.25, 0.555, 0.52, 0, s * 0.45, s * 0.22).plaque({ haut: 0.065, rayon: 0.6, large: () => 0.125, epais: 0.02 })
  for (let k = 0; k < 4; k++) f.en(BRONZE).a(0, 1.18, 0, 0, (k * PI) / 4).tore(0.31, 0.065, 16, 7, 0, PI)
  f.a(0, 1.12, 0, PI / 2).tore(0.40, 0.05, 28, 7)

  // l'éclat du masque de Higgs, porté de travers sur la moitié du visage
  f.sur(O.masque, Z.corps).en(PORCELAINE).a(Math.sin(-0.46) * 0.75, 0.20, Math.cos(0.46) * 0.75, 0, -0.46, 0.04)
    .plaque({ haut: 0.86, rayon: 0.75, large: v => 0.33 * (0.82 + 0.16 * Math.sin(v * 11) + 0.10 * Math.sin(v * 23 + 1)) * (1 - 0.35 * v * v), epais: 0.04, bas: u => 0.14 * Math.abs(Math.sin(u * 4 + 0.6)), sommet: u => -0.12 * Math.abs(Math.sin(u * 3 + 1)), arete: 0.03 })

  // auréole : douze clochettes et douze rayons
  f.sur(O.halo, Z.corps).en(BRONZE).a().tore(2.10, 0.05, 72, 7).tore(1.72, 0.028, 64, 6)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * PI * 2, w = a + PI / 12
    f.en(BRONZE).a(Math.sin(a) * 2.52, Math.cos(a) * 2.52, 0, 0, 0, PI - a).tour(CLOCHETTE, 10)
    f.en(ACIER).a(Math.sin(w) * 1.66, Math.cos(w) * 1.66, 0, PI / 2, 0, -w).a(Math.sin(w) * 1.66, Math.cos(w) * 1.66, 0, -PI / 2, 0, -w).bloc([[0, 0.4], [0.2, 1], [0.95, 0.5], [1.15, 0]], 0.05, 0.02, 6, 0.8)
  }

  // épaules : des dômes à lames qui se recouvrent, comme une queue de homard
  for (const [i, s] of [[0, 1], [1, -1]]) {
    f.sur(O.epaule + i, Z.corps).en(ACIER).a(0, 0, 0, 0, 0, -s * 0.92)
    const R = 1.18, bornes = [0.26, 0.62, 0.98, 1.36]
    for (let k = 0; k < 3; k++) {
      const p0 = bornes[k] - 0.08, p1 = bornes[k + 1]
      f.nappe(Array.from({ length: 29 }, (_, n) => n / 28), [0, 0.35, 0.7, 0.9, 0.97, 1], (u, v, q) => {
        const p = p0 + (p1 - p0) * v, a = u * 2 * PI, r = R + 0.06 * k + 0.12 * v ** 1.6 - (v === 1 ? 0.07 : 0)
        q.set(Math.sin(p) * Math.cos(a) * r, Math.cos(p) * r * 0.96, Math.sin(p) * Math.sin(a) * r * 1.06)
        return (1 - v) * (p1 - p0) * R
      }, { ferme: true })
    }
    f.en(BRONZE).a(s * 0.80, 0.58, 0, 0, 0, -s * 0.92).tour([[0, 0], [0.34, 0.02], [0.36, 0.10], [0.24, 0.18], [0.16, 0.30], [0.07, 0.72], [0, 0.82]], 16)
  }

  // jupe : sept plaques dont la pointe trempe dans la lave
  for (let k = 0; k < NB_JUPE; k++) {
    const l = k === 3 ? 1.12 : 1
    f.sur(O.jupe + k, Z.corps).en(ACIER).a(0, -2.15 * l, 0).plaque({ haut: 2.2 * l, rayon: 1.6, large: v => 0.60 - 0.20 * v, arete: 0.10, epais: 0.10, bas: u => -0.42 * (1 - Math.abs(u)) })
    f.a(0, -0.75, 0.07).plaque({ haut: 0.72, rayon: 1.6, large: v => 0.46 - 0.04 * v, arete: 0.10, epais: 0.07, bas: u => -0.22 * (1 - Math.abs(u)) })
  }

  // bras : des anneaux enfilés sur un câble de braise
  for (let i = 0; i < 2; i++) for (let k = 0; k < NB_BRAS; k++) {
    const e = 0.84 + k * 0.09
    f.sur(O.bras + i * NB_BRAS + k, i ? Z.mainD : Z.mainG).en(ACIER).a(0, 0, 0, 0, 0, 0, new THREE.Vector3(e, 1, e)).tour([[0.26, -0.28], [0.36, -0.31], [0.44, -0.22], [0.47, 0], [0.43, 0.20], [0.35, 0.29], [0.26, 0.27]], 18)
    f.en(BRONZE).a(0, 0.02, 0, PI / 2).tore(0.475 * e, 0.035, 24, 6)
    f.en(BRAISE).a(0, -0.62, 0).tour([[0.10, 0], [0.13, 0.62], [0.10, 1.24]], 8)
  }

  // gantelets
  for (let i = 0; i < 2; i++) {
    const b = O.main + i * OS_MAIN, s = i ? -1 : 1, z = i ? Z.mainD : Z.mainG
    f.sur(b, z).en(ACIER).a(0, -0.03, 0).bloc([[-0.62, 0.5], [-0.55, 0.78], [-0.2, 1], [0.35, 1.06], [0.52, 0.92], [0.56, 0.5]], 0.58, 0.20, 18)
    // dos de la main, poignet évasé, quatre bosses sur les jointures
    f.a(0, 0.16, 0.52, -PI / 2).plaque({ haut: 1.05, rayon: 0.95, large: v => 0.64 - 0.14 * v, arete: 0.06, epais: 0.08, bas: u => -0.10 * (1 - Math.abs(u)) })
    f.a(0, 0, -0.50, -PI / 2).tour([[0.40, 0], [0.50, 0.02], [0.56, 0.16], [0.60, 0.40], [0.74, 0.82], [0.80, 1.02], [0.74, 1.04], [0.60, 0.80], [0.46, 0.4]], 22)
    f.en(BRONZE).a(0, 0, -1.50, 0).tore(0.80, 0.045, 32, 7)
    for (let d = 0; d < 4; d++) f.en(BRONZE).a((d - 1.5) * 0.31, 0.16, 0.50, -0.15).tour([[0, -0.04], [0.14, 0], [0.12, 0.09], [0.05, 0.16], [0, 0.20]], 10)
    for (let d = 0; d < 5; d++) {
      const pouce = d === 4, L1 = pouce ? 0.50 : d === 0 || d === 3 ? 0.54 : 0.62, L2 = L1 * 0.92, w = pouce ? 0.15 : 0.135
      f.sur(b + 1 + d * 2, z).en(ACIER).a().bloc([[-0.04, 0.4], [0, 0.82], [0.1, 1], [L1 - 0.14, 0.94], [L1 - 0.03, 0.78], [L1 + 0.02, 0.35]], w, 0.125, 12)
      f.a(0, 0.10, L1 - 0.10, -PI / 2).plaque({ haut: L1 - 0.12, rayon: 0.22, large: () => w * 0.95, epais: 0.04 })
      f.sur(b + 2 + d * 2, z).a().bloc([[-0.06, 0.4], [-0.02, 0.8], [0.08, 0.94], [L2 * 0.55, 0.82], [L2 * 0.85, 0.55], [L2, 0.12], [L2 + 0.02, 0]], w, 0.12, 12)
      f.a(0, 0.09, L2 - 0.06, -PI / 2).plaque({ haut: L2 - 0.08, rayon: 0.2, large: v => w * (0.35 + 0.6 * Math.min(1, v * 1.8)), epais: 0.04 })
    }
    void s
  }
  return f.coudre()
}
