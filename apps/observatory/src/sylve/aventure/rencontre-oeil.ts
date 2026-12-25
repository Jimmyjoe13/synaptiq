import * as THREE from 'three'
import { matObjet, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { NIVEAU_EAU } from '../terrain'
import { dansRegardOeil, type PointOeil, type RegardOeil } from './oeil.ts'

const R_PILIER = 0.85
const PORTEE = 22
const ANGLE = Math.PI / 7
const VIDE = 0.7
type Position = { x: number; y: number; z: number }
export interface TraceOeil { entree: Position; oeil: Position; bobine: Position; piliers: Position[]; abris: Position[]; cap: number; retrait: number }

function masquer(de: PointOeil, vers: PointOeil, pilier: PointOeil) {
  const x = vers.x - de.x, z = vers.z - de.z, d = x * x + z * z
  if (d === 0) return false
  const p = ((pilier.x - de.x) * x + (pilier.z - de.z) * z) / d
  return p > 0 && p < 1 && Math.hypot(de.x + p * x - pilier.x, de.z + p * z - pilier.z) <= R_PILIER
}

/** Choisit une suite de vrais points au sec, sans traverser la lave ni un portail. */
export function placerOeil(m: Monde, joueur: THREE.Vector3, angle: number): TraceOeil | null {
  const t = m.terrain
  const v = new THREE.Vector3()
  for (const retrait of [0, 3.5, 6.5]) for (const taille of [1, 0.84, 0.7]) for (let k = 0; k < 16; k++) {
    const cap = angle + k * Math.PI / 8, sx = Math.sin(cap), sz = Math.cos(cap)
    const placer = (l: number, cote = 0): Position => {
      const x = joueur.x + sx * (retrait + l * taille) + sz * cote, z = joueur.z + sz * (retrait + l * taille) - sx * cote
      return { x, y: t.hauteur(x, z), z }
    }
    const libre = (p: Position, rayon: number) => {
      if (p.y < NIVEAU_EAU + 0.22 || Math.hypot(p.x - t.lave.x, p.z - t.lave.z) < t.rive + 2.4
        || m.portails.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 2.4)) return false
      m.contenir(v.set(p.x, p.y, p.z), rayon)
      return Math.hypot(v.x - p.x, v.z - p.z) < 0.25
    }
    const entree = placer(0), oeil = placer(19.2), bobine = placer(16.6, 0.5)
    const piliers = [placer(4.5, -1.6), placer(8.7, 1.75), placer(12.6, -1.6)]
    const abris = piliers.map(p => {
      const dx = p.x - oeil.x, dz = p.z - oeil.z, d = Math.hypot(dx, dz)
      const x = p.x + 1.65 * dx / d, z = p.z + 1.65 * dz / d
      return { x, y: t.hauteur(x, z), z }
    })
    if (![entree, oeil, bobine, ...abris].every(p => libre(p, 0.45)) || !piliers.every(p => libre(p, R_PILIER))) continue
    const parcours = [entree, ...abris, bobine]
    if (parcours.some((p, i) => i > 0 && Math.abs(p.y - parcours[i - 1].y) > 2.25)) continue
    if (parcours.some((p, i) => i > 0 && [0.25, 0.5, 0.75].some(f => {
      const a = parcours[i - 1], x = a.x + f * (p.x - a.x), z = a.z + f * (p.z - a.z)
      return t.hauteur(x, z) < NIVEAU_EAU || Math.hypot(x - t.lave.x, z - t.lave.z) < t.rive + 1.6
    }))) continue
    return { entree, oeil, bobine, piliers, abris, cap, retrait }
  }
  return null
}

export class RencontreOeil {
  readonly groupe = new THREE.Group()
  private readonly corps = new THREE.Group()
  private readonly faisceau = new THREE.BufferGeometry()
  private readonly positions = new Float32Array(40 * 9)
  private readonly matSol = new THREE.MeshBasicMaterial({ color: 0xfcb85b, transparent: true, opacity: 0.23, depthWrite: false, side: THREE.DoubleSide })
  private readonly pierre: THREE.ShaderMaterial
  private readonly pupille = new THREE.MeshBasicMaterial({ color: 0x0b0910 })
  private readonly ambre = new THREE.MeshBasicMaterial({ color: 0xffc96e })
  private readonly progres = new THREE.MeshBasicMaterial({ color: 0x81d8bb })
  private readonly bornes: THREE.Mesh[]
  private readonly retirer: (() => void)[]
  etape = 0
  private temps = 0.7
  private exposition = 0
  private repit = 1.5
  private suspendue = false
  private fermee = false
  onAbris: (n: number) => void = () => {}
  onAlerte: () => void = () => {}
  onReperage: (p: Position, fini: () => void) => void = (_, fini) => fini()
  onAbandon: () => void = () => {}

  constructor(u: UniformesMonde, private monde: Monde, readonly trace: TraceOeil) {
    this.pierre = matObjet(u, 0x4d4763, { grain: 0.7 })
    const maille = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent = this.groupe) => {
      const o = new THREE.Mesh(geo, mat)
      o.position.set(x, y, z); parent.add(o); return o
    }
    for (const p of trace.piliers) {
      maille(new THREE.CylinderGeometry(0.73, R_PILIER, 3.45, 7), this.pierre, p.x, p.y + 1.72, p.z)
      maille(new THREE.TorusGeometry(0.72, 0.05, 6, 18), this.ambre, p.x, p.y + 2.6, p.z).rotation.x = Math.PI / 2
    }
    this.retirer = trace.piliers.map(p => monde.obstacle(p.x, p.z, R_PILIER))
    this.bornes = trace.abris.map(p => {
      const o = maille(new THREE.TorusGeometry(0.56, 0.07, 6, 24), this.ambre, p.x, p.y + 0.09, p.z)
      o.rotation.x = Math.PI / 2
      return o
    })
    const b = trace.bobine
    maille(new THREE.TorusGeometry(0.32, 0.07, 8, 24), this.progres, b.x, b.y + 0.86, b.z)
    maille(new THREE.CylinderGeometry(0.29, 0.44, 0.75, 6), this.pierre, b.x, b.y + 0.37, b.z)
    const o = trace.oeil
    this.corps.position.set(o.x, o.y + 2.3, o.z)
    this.groupe.add(this.corps)
    maille(new THREE.IcosahedronGeometry(1.05, 2), this.pierre, 0, 0, 0, this.corps).scale.set(1, 0.77, 0.72)
    maille(new THREE.SphereGeometry(0.45, 18, 12), this.ambre, 0, 0, 0.65, this.corps).scale.set(1, 0.9, 0.38)
    maille(new THREE.SphereGeometry(0.22, 14, 10), this.pupille, 0, 0, 0.81, this.corps).scale.set(0.42, 1.28, 0.26)
    this.faisceau.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    const sol = new THREE.Mesh(this.faisceau, this.matSol)
    sol.frustumCulled = false
    this.groupe.add(sol)
    this.dessiner(this.regard())
  }

  private regard(): RegardOeil {
    const { x, z } = this.trace.oeil
    return { x, z, cap: this.trace.cap + Math.PI + Math.sin(this.temps * 1.25) * 1.55, portee: PORTEE, demiAngle: ANGLE }
  }
  private dessiner(r: RegardOeil) {
    let n = 0
    const mettre = (x: number, z: number) => {
      this.positions[n++] = x
      this.positions[n++] = Math.max(NIVEAU_EAU, this.monde.terrain.hauteur(x, z)) + 0.13
      this.positions[n++] = z
    }
    // Trois bandes épousent le relief au lieu de dessiner un seul triangle flottant.
    for (let i = 0; i < 8; i++) {
      const a = r.cap - ANGLE + 2 * ANGLE * i / 8, b = a + 2 * ANGLE / 8
      const point = (angle: number, d: number) => mettre(r.x + Math.sin(angle) * d, r.z + Math.cos(angle) * d)
      mettre(r.x, r.z); point(a, 7); point(b, 7)
      point(a, 7); point(a, 15); point(b, 15)
      point(a, 7); point(b, 15); point(b, 7)
      point(a, 15); point(a, r.portee); point(b, r.portee)
      point(a, 15); point(b, r.portee); point(b, 15)
    }
    this.faisceau.getAttribute('position').needsUpdate = true
    this.corps.rotation.y = r.cap
    this.matSol.opacity = this.exposition > 0 ? 0.32 : 0.19
  }
  private couvert(r: RegardOeil, cible: Position) {
    return this.trace.piliers.some(p => cible.y <= p.y + 1.9 && masquer(r, cible, p))
  }
  estVu(p: Position) { const r = this.regard(); return dansRegardOeil(r, p, this.couvert(r, p)) }
  get objectif() { return this.trace.abris[this.etape] ?? this.trace.bobine }
  get finAccessible() { return this.etape === this.trace.abris.length && !this.suspendue }
  aPorteeBobine(p: Position) {
    const b = this.trace.bobine
    return Math.hypot(p.x - b.x, p.z - b.z) < 1.65 && Math.abs(p.y - b.y) < 1.2
  }
  maj(dt: number, p: Position) {
    if (this.fermee || this.suspendue) return
    if (Math.hypot(p.x - this.trace.entree.x, p.z - this.trace.entree.z) > 38) { this.onAbandon(); return }
    this.temps += Math.min(dt, 0.06)
    const vu = this.estVu(p)
    this.dessiner(this.regard())
    this.repit = Math.max(0, this.repit - dt)
    if (vu) {
      if (this.repit > 0) return
      if (this.exposition === 0) this.onAlerte()
      this.exposition += Math.min(dt, 0.06)
      if (this.exposition >= VIDE) {
        this.exposition = 0
        this.suspendue = true
        this.repit = 1.25
        this.onReperage(this.trace.abris[this.etape - 1] ?? this.trace.entree, () => { this.suspendue = false })
      }
      return
    }
    this.exposition = 0
    const abri = this.trace.abris[this.etape]
    if (abri && Math.hypot(p.x - abri.x, p.z - abri.z) < 1.23 && Math.abs(p.y - abri.y) < 1.2) {
      this.bornes[this.etape].material = this.progres
      this.etape++
      this.onAbris(this.etape)
    }
  }
  dispose() {
    this.fermee = true
    this.groupe.removeFromParent()
    for (const f of this.retirer) f()
    this.groupe.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    this.matSol.dispose(); this.pierre.dispose(); this.pupille.dispose(); this.ambre.dispose(); this.progres.dispose()
  }
}
