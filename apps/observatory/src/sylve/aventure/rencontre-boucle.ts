import * as THREE from 'three'
import { matObjet, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { NIVEAU_EAU } from '../terrain'

export const OBJETS_BOUCLE = ['Horloge', 'Lampe', 'Bobine'] as const
const CHANGEMENTS = [1, 0, 2] as const
type Point = { x: number; y: number; z: number }
export interface SalleBoucle { entree: Point; centre: Point; objets: Point[]; piliers: Point[]; cap: number }

export function placerBoucle(m: Monde, joueur: THREE.Vector3, angle: number): SalleBoucle | null {
  const t = m.terrain, v = new THREE.Vector3()
  for (const retrait of [0, 3, 6, 9]) for (let k = 0; k < 16; k++) {
    const cap = angle + k * Math.PI / 8, sx = Math.sin(cap), sz = Math.cos(cap)
    const placer = (l: number, cote = 0): Point => {
      const x = joueur.x + sx * (retrait + l) + sz * cote, z = joueur.z + sz * (retrait + l) - sx * cote
      return { x, y: t.hauteur(x, z), z }
    }
    const entree = placer(0), centre = placer(3.2)
    const objets = [placer(3.2, -2.35), placer(5.5), placer(3.2, 2.35)]
    const piliers = [placer(0, -3.4), placer(0, 3.4), placer(6.6, -3.4), placer(6.6, 3.4)]
    const points = [entree, centre, ...objets, ...piliers, placer(5, -1.2), placer(5, 1.2), placer(1.7, -1.2), placer(1.7, 1.2)]
    if (points.some(p => {
      if (p.y < NIVEAU_EAU + 0.22 || Math.abs(p.y - centre.y) > 1.45
        || Math.hypot(p.x - t.lave.x, p.z - t.lave.z) < t.rive + 2.1
        || m.portails.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 2.3)) return true
      m.contenir(v.set(p.x, p.y, p.z), 0.62)
      return Math.hypot(v.x - p.x, v.z - p.z) > 0.2
    })) continue
    return { entree, centre, objets, piliers, cap }
  }
  return null
}

export class RencontreBoucle {
  readonly groupe = new THREE.Group()
  private readonly vus = new Set<number>()
  private readonly formes: THREE.Group[] = []
  private readonly mat: THREE.ShaderMaterial
  private readonly ivoire = new THREE.MeshBasicMaterial({ color: 0xffe6ad })
  private readonly teinte = new THREE.MeshBasicMaterial({ color: 0x9be2e2 })
  private readonly bande = new THREE.MeshBasicMaterial({ color: 0x71443a })
  private tour = -1
  constructor(u: UniformesMonde, readonly trace: SalleBoucle) {
    this.mat = matObjet(u, 0x4b4260, { grain: 0.9 })
    for (const p of trace.piliers) {
      this.maille(new THREE.CylinderGeometry(0.13, 0.24, 2.7, 6), this.mat, p.x, p.y + 1.35, p.z)
      this.maille(new THREE.OctahedronGeometry(0.21), this.teinte, p.x, p.y + 2.72, p.z)
    }
    // Trois côtés dessinent la même salle ouverte à chaque passage.
    for (const [a, b] of [[0, 2], [2, 3], [3, 1]]) {
      const p = trace.piliers[a], q = trace.piliers[b]
      for (let i = 1; i < 10; i++) {
        const f = i / 10
        this.maille(new THREE.BoxGeometry(0.38, 0.09, 0.38), this.teinte,
          p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f + 0.76, p.z + (q.z - p.z) * f)
      }
    }
    trace.objets.forEach((p) => {
      this.maille(new THREE.CylinderGeometry(0.45, 0.57, 0.8, 8), this.mat, p.x, p.y + 0.4, p.z)
      const g = new THREE.Group()
      g.position.set(p.x, p.y + 1.38, p.z)
      g.rotation.y = trace.cap + Math.PI
      this.groupe.add(g); this.formes.push(g)
    })
    this.dessiner()
  }
  get passage() { return this.tour }
  get finie() { return this.tour === CHANGEMENTS.length }
  get departPret() { return this.vus.size === OBJETS_BOUCLE.length }
  private maille(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, g = this.groupe) {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o
  }
  private dessiner() {
    this.formes.forEach((g, i) => {
      for (const o of [...g.children]) { (o as THREE.Mesh).geometry.dispose(); o.removeFromParent() }
      const change = CHANGEMENTS[this.tour] === i
      if (i === 0) {
        this.maille(new THREE.CylinderGeometry(0.48, 0.48, 0.1, 28), this.ivoire, 0, 0, 0, g).rotation.x = Math.PI / 2
        this.maille(new THREE.BoxGeometry(0.055, 0.37, 0.06), this.mat, 0, change ? -0.15 : 0.15, 0.07, g)
        this.maille(new THREE.BoxGeometry(0.22, 0.055, 0.06), this.mat, 0.1, 0, 0.07, g)
      } else if (i === 1) {
        this.maille(new THREE.CylinderGeometry(0.09, 0.15, 0.6, 8), this.mat, 0, -0.19, 0, g)
        this.maille(new THREE.CylinderGeometry(0.2, 0.37, 0.42, 8), change ? this.mat : this.ivoire, 0, 0.2, 0, g)
      } else {
        this.maille(new THREE.CylinderGeometry(0.39, 0.39, 0.19, 16), this.ivoire, 0, 0, 0, g).rotation.x = Math.PI / 2
        this.maille(new THREE.TorusGeometry(0.24, 0.08, 8, 22), change ? this.mat : this.bande, 0, 0, 0.11, g)
        if (!change) this.maille(new THREE.BoxGeometry(0.055, 0.48, 0.045), this.bande, 0.29, -0.36, 0.08, g)
      }
    })
  }
  objetProche(p: Point) { return this.trace.objets.findIndex(o => Math.hypot(p.x - o.x, p.z - o.z) < 1.65) }
  presEntree(p: Point) { return Math.hypot(p.x - this.trace.entree.x, p.z - this.trace.entree.z) < 1.5 }
  eloigne(p: Point) { return Math.hypot(p.x - this.trace.centre.x, p.z - this.trace.centre.z) > 13 }
  examiner(i: number) {
    if (this.tour !== -1 || !OBJETS_BOUCLE[i]) return ''
    this.vus.add(i)
    return ['L’horloge pointe en haut.', 'La lampe est allumée.', 'Une longueur de bande pend de la bobine.'][i]
  }
  commencer() {
    if (this.tour !== -1 || !this.departPret) return false
    this.tour = 0; this.dessiner(); return true
  }
  designer(i: number) {
    if (this.tour < 0 || this.finie || !OBJETS_BOUCLE[i]) return false
    if (CHANGEMENTS[this.tour] !== i) return false
    this.tour++; this.dessiner(); return true
  }
  dispose() {
    this.groupe.removeFromParent()
    this.groupe.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    for (const mat of [this.mat, this.ivoire, this.teinte, this.bande]) mat.dispose()
  }
}
