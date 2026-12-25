import * as THREE from 'three'
import { matObjet, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { NIVEAU_EAU } from '../terrain'
import { VEILLE, Veille, type EvenementVeille, type PointVeille } from './fossoyeur.ts'

type Point = { x: number; y: number; z: number }
export interface SiteVeille { entree: Point; centre: Point; steles: Point[]; depart: Point; cap: number }

/** Cherche un terrain sec et assez plat pour les trois stèles et les chemins entre elles. */
export function placerVeille(m: Monde, joueur: THREE.Vector3, angle: number): SiteVeille | null {
  const t = m.terrain, v = new THREE.Vector3(), R = VEILLE.rayon
  for (const retrait of [0, 4, 8, 12]) for (let k = 0; k < 16; k++) {
    const cap = angle + k * Math.PI / 8, sx = Math.sin(cap), sz = Math.cos(cap)
    const placer = (l: number, cote = 0): Point => {
      const x = joueur.x + sx * (retrait + l) + sz * cote, z = joueur.z + sz * (retrait + l) - sx * cote
      return { x, y: t.hauteur(x, z), z }
    }
    const c = R + 2, demi = R * Math.sqrt(3) / 2
    const entree = placer(0), centre = placer(c), depart = placer(c + R + 5)
    const steles = [placer(c + R), placer(c - R / 2, -demi), placer(c - R / 2, demi)]
    const sec = (p: Point) => p.y >= NIVEAU_EAU + 0.22 && Math.abs(p.y - centre.y) < 2.4
      && Math.hypot(p.x - t.lave.x, p.z - t.lave.z) >= t.rive + 2.1
      && !m.portails.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 2.6)
    const libre = (p: Point, r: number) => { m.contenir(v.set(p.x, p.y, p.z), r); return Math.hypot(v.x - p.x, v.z - p.z) < 0.2 }
    if (![entree, centre, depart, ...steles].every(sec) || !libre(entree, 0.6) || !steles.every(p => libre(p, 0.9))) continue
    const cotes = steles.flatMap((a, i) => { const b = steles[(i + 1) % 3]; return [0.25, 0.5, 0.75].map(f => { const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f; return { x, y: t.hauteur(x, z), z } }) })
    if (!cotes.every(sec)) continue
    return { entree, centre, steles, depart, cap }
  }
  return null
}

const ENDORMIE = new THREE.Color(0x1d2230), VIVE = new THREE.Color(0xaee6ff), BRAISE = new THREE.Color(0xffa14d)

/** Mise en scène de la veille : trois stèles, le Fossoyeur, sa lanterne et l'aube qui monte au centre. */
export class RencontreFossoyeur {
  readonly groupe = new THREE.Group()
  readonly veille: Veille
  private readonly pierre: THREE.ShaderMaterial
  private readonly drap: THREE.ShaderMaterial
  private readonly bois: THREE.ShaderMaterial
  private readonly fer: THREE.ShaderMaterial
  private readonly nuit = new THREE.MeshBasicMaterial({ color: 0x07080d })
  private readonly flamme = new THREE.MeshBasicMaterial({ color: 0xffb964 })
  private readonly lueur = new THREE.MeshBasicMaterial({ color: 0xffa14d, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })
  private readonly aube = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.4, depthWrite: false })
  private readonly lignes: THREE.MeshBasicMaterial[]
  private readonly corps = new THREE.Group()
  private readonly pelle = new THREE.Group()
  private readonly lanterne = new THREE.Group()
  private readonly cercle: THREE.Mesh
  private readonly disque: THREE.Mesh
  private readonly retirer: (() => void)[]
  private readonly monde: Monde
  readonly site: SiteVeille
  private cap: number
  private pas = 0

  constructor(u: UniformesMonde, monde: Monde, site: SiteVeille) {
    this.pierre = matObjet(u, 0x6f7688, { grain: 0.9 })
    this.drap = matObjet(u, 0x4a4058, { grain: 1.3 })
    this.bois = matObjet(u, 0x8a6445)
    this.fer = matObjet(u, 0x8f98a6, { reflet: 1 })
    this.monde = monde
    this.site = site
    this.cap = site.cap + Math.PI
    this.veille = new Veille(site.steles, site.depart)
    this.lignes = site.steles.map(() => new THREE.MeshBasicMaterial({ color: ENDORMIE }))
    site.steles.forEach((p, i) => {
      const g = new THREE.Group()
      g.position.set(p.x, p.y, p.z)
      g.rotation.y = Math.atan2(site.centre.x - p.x, site.centre.z - p.z)
      this.maille(new THREE.BoxGeometry(1.05, 1.5, 0.26), this.pierre, 0, 0.72, 0, g)
      this.maille(new THREE.CylinderGeometry(0.525, 0.525, 0.26, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), this.pierre, 0, 1.47, 0, g)
      this.maille(new THREE.BoxGeometry(1.4, 0.2, 0.7), this.pierre, 0, 0.08, 0, g)
      for (let l = 0; l < 4; l++) this.maille(new THREE.BoxGeometry(0.72 - (l * 37 % 3) * 0.13, 0.055, 0.03), this.lignes[i], 0, 1.42 - l * 0.23, 0.14, g)
      this.groupe.add(g)
    })
    this.retirer = site.steles.map(p => monde.obstacle(p.x, p.z, 0.6))

    // silhouette voûtée : robe, épaules, capuche vide
    const robe = [[0.62, 0], [0.5, 0.55], [0.4, 1.25], [0.46, 1.75], [0.3, 2.05], [0.05, 2.12]].map(([r, y]) => new THREE.Vector2(r, y))
    this.maille(new THREE.LatheGeometry(robe, 18), this.drap, 0, 0, 0, this.corps)
    this.maille(new THREE.SphereGeometry(0.33, 16, 12), this.drap, 0, 2.2, 0.16, this.corps).scale.set(1, 1.12, 1.05)
    this.maille(new THREE.SphereGeometry(0.24, 14, 10), this.nuit, 0, 2.17, 0.41, this.corps).scale.set(0.95, 1.12, 0.6)
    for (const c of [-1, 1]) {
      const bras = this.maille(new THREE.CylinderGeometry(0.1, 0.17, 0.95, 8), this.drap, c * 0.45, 1.42, 0.28, this.corps)
      bras.rotation.set(-0.95, 0, c * 0.18)
    }
    this.pelle.position.set(-0.5, 1.2, 0.62)
    this.maille(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 7), this.bois, 0, 0, 0, this.pelle)
    this.maille(new THREE.BoxGeometry(0.34, 0.42, 0.05), this.fer, 0, -1.08, 0, this.pelle)
    this.lanterne.position.set(0.52, 1.02, 0.66)
    this.maille(new THREE.CylinderGeometry(0.13, 0.15, 0.06, 8), this.fer, 0, -0.17, 0, this.lanterne)
    this.maille(new THREE.ConeGeometry(0.16, 0.14, 8), this.fer, 0, 0.2, 0, this.lanterne)
    this.maille(new THREE.SphereGeometry(0.11, 12, 9), this.flamme, 0, 0, 0, this.lanterne)
    this.maille(new THREE.SphereGeometry(0.3, 12, 9), this.lueur, 0, 0, 0, this.lanterne)
    this.corps.add(this.pelle, this.lanterne)
    this.corps.scale.setScalar(1.18)
    this.groupe.add(this.corps)

    this.cercle = this.maille(new THREE.TorusGeometry(1.15, 0.055, 6, 40), this.flamme, 0, 0, 0)
    this.cercle.rotation.x = Math.PI / 2
    this.disque = this.maille(new THREE.TorusGeometry(1, 0.014, 6, 64), this.aube, site.centre.x, site.centre.y + 0.25, site.centre.z)
    this.disque.rotation.x = Math.PI / 2
    this.dessiner(0)
  }

  private maille(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, g: THREE.Object3D = this.groupe) {
    const o = new THREE.Mesh(geo, mat)
    o.position.set(x, y, z); g.add(o); return o
  }
  eloigne(p: PointVeille) { return Math.hypot(p.x - this.site.centre.x, p.z - this.site.centre.z) > VEILLE.loin }

  maj(dt: number, joueur: PointVeille): EvenementVeille[] {
    // une image longue ne doit pas faire sauter un enterrement
    dt = Math.min(dt, 0.06)
    const f = this.veille.fossoyeur, x = f.x, z = f.z, l = this.veille.maj(dt, joueur)
    this.pas += Math.hypot(f.x - x, f.z - z)
    this.dessiner(dt)
    return l
  }

  private dessiner(dt: number) {
    const { veille: v, site, corps } = this, f = v.fossoyeur, i = v.cible, vise = i === null ? null : site.steles[i]
    if (vise) {
      const but = Math.atan2(vise.x - f.x, vise.z - f.z), ecart = Math.atan2(Math.sin(but - this.cap), Math.cos(but - this.cap))
      this.cap += ecart * Math.min(1, dt * 5)
    }
    const creuse = v.creuse > 0, geste = creuse ? Math.sin(v.creuse * Math.PI * 2) : 0
    corps.position.set(f.x, this.monde.terrain.hauteur(f.x, f.z) + Math.abs(Math.sin(this.pas * 1.6)) * 0.06, f.z)
    corps.rotation.set(0.1 + (creuse ? 0.14 + 0.1 * geste : 0), this.cap, Math.sin(this.pas * 1.6) * 0.035, 'YXZ')
    this.pelle.rotation.set(creuse ? -0.35 + 0.5 * geste : 0.12, 0, 0.16)
    this.lanterne.rotation.x = Math.sin(this.pas * 1.6 + 0.6) * 0.16
    // la braise au sol montre où il va ; elle se resserre pendant qu'il creuse
    this.cercle.visible = !!vise
    if (vise) {
      this.cercle.position.set(vise.x, vise.y + 0.14, vise.z)
      this.cercle.scale.setScalar(1 - 0.45 * Math.min(1, v.creuse / VEILLE.enterre))
    }
    this.lignes.forEach((m, k) => {
      const lit = v.lecture?.i === k ? 1 - v.lecture.reste / v.lecture.duree : 0
      m.color.copy(ENDORMIE).lerp(k === i ? BRAISE : VIVE, Math.max(v.eclat(k), lit * 0.8))
    })
    const part = Math.min(1, v.tenue / VEILLE.aube)
    this.disque.visible = part > 0
    this.disque.scale.setScalar(0.4 + part * (VEILLE.rayon - 2))
    this.disque.position.y = site.centre.y + 0.25 + part * 0.9
    this.aube.opacity = 0.25 + 0.5 * part
  }

  dispose() {
    this.groupe.removeFromParent()
    for (const f of this.retirer) f()
    this.groupe.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    for (const m of [this.pierre, this.drap, this.bois, this.fer, this.nuit, this.flamme, this.lueur, this.aube, ...this.lignes]) m.dispose()
  }
}
