/* Formes de la Sylve, toutes générées : arbres-neurones et une plante-souvenir par compartiment.
   Chaque sommet porte `aLum` : 0 = écorce, 1 = partie lumineuse. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Alea } from './bruit'

type G = THREE.BufferGeometry
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Normalise une géométrie (position, normal, aLum, non indexée) pour pouvoir les fusionner. */
function pret(g: G, lum: number | ((p: THREE.Vector3) => number)): G {
  const s = g.index ? g.toNonIndexed() : g
  const p = s.getAttribute('position')
  const l = new Float32Array(p.count)
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) l[i] = typeof lum === 'number' ? lum : lum(v.fromBufferAttribute(p, i))
  const r = new THREE.BufferGeometry()
  r.setAttribute('position', p)
  r.setAttribute('normal', s.getAttribute('normal'))
  r.setAttribute('aLum', new THREE.BufferAttribute(l, 1))
  return r
}
const fondre = (...gs: G[]) => mergeGeometries(gs, false)!

/** Tube effilé le long d'une suite de points. */
function tube(pts: THREE.Vector3[], r0: number, r1: number, cotes: number, lum: number | ((t: number) => number)): G {
  const n = pts.length - 1
  const pos: number[] = [], nor: number[] = [], l: number[] = [], idx: number[] = []
  const ref = V(0.31, 0.17, 0.93).normalize(), t = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0)
  for (let i = 0; i <= n; i++) {
    t.subVectors(pts[Math.min(i + 1, n)], pts[Math.max(i - 1, 0)]).normalize()
    a.crossVectors(t, ref).normalize()
    b.crossVectors(t, a)
    const u = i / n, r = r0 + (r1 - r0) * u
    for (let k = 0; k <= cotes; k++) {
      const w = (k / cotes) * Math.PI * 2
      d.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w))
      pos.push(pts[i].x + d.x * r, pts[i].y + d.y * r, pts[i].z + d.z * r)
      nor.push(d.x, d.y, d.z)
      l.push(typeof lum === 'number' ? lum : lum(u))
      if (i < n && k < cotes) {
        const q = i * (cotes + 1) + k
        idx.push(q, q + 1, q + cotes + 1, q + 1, q + cotes + 2, q + cotes + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aLum', new THREE.Float32BufferAttribute(l, 1))
  g.setIndex(idx)
  return g.toNonIndexed()
}
const courbe = (pts: THREE.Vector3[], n: number) => new THREE.CatmullRomCurve3(pts).getPoints(n)
const boule = (c: THREE.Vector3, r: number, lum: number, d = 1, ey = 1) => pret(new THREE.IcosahedronGeometry(r, d).scale(1, ey, 1).translate(c.x, c.y, c.z), lum)

/** Pétale bombé, pointe lumineuse, incliné de `ouvert` radians par rapport à la verticale. */
function petale(y: number, long: number, large: number, ouvert: number, azimut: number, lumBase = 0.15, pointe = true): G {
  const n = 4, pos: number[] = [], l: number[] = [], idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const w = large * (pointe ? Math.sin(Math.PI * Math.pow(u, 0.75)) * 0.92 + 0.08 * (1 - u) : Math.sin(Math.PI * (0.12 + u * 0.7)))
    const a = ouvert * (0.35 + 0.8 * u)
    const r = Math.sin(a) * long * u + 0.02, h = Math.cos(a) * long * u
    pos.push(-w, h, r, 0, h - w * 0.25, r + w * 0.12, w, h, r)
    const v = lumBase + (1 - lumBase) * Math.pow(u, 1.3)
    l.push(v, v * 0.75, v)
    if (i < n) for (const k of [0, 1]) { const q = i * 3 + k; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aLum', new THREE.Float32BufferAttribute(l, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g.rotateY(azimut).translate(0, y, 0).toNonIndexed()
}
const couronne = (n: number, f: (a: number, i: number) => G) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i))
const tige = (h: number, r = 0.035, dx = 0.08) => tube(courbe([V(0, -0.15, 0), V(dx, h * 0.5, dx * 0.4), V(0, h, 0)], 4), r * 1.6, r, 5, u => u * u * 0.35)

/** Cristal hexagonal pointu. */
function cristal(x: number, z: number, h: number, r: number, inc: number, az: number): G {
  const g = new THREE.CylinderGeometry(r * 0.82, r, h * 0.78, 6, 1, true).translate(0, h * 0.39, 0)
  const p = new THREE.ConeGeometry(r * 0.82, h * 0.22, 6, 1, true).translate(0, h * 0.89, 0)
  const place = (q: G) => q.rotateZ(inc).rotateY(az).translate(x, -0.08, z)
  const plat = (q: G) => { const s = q.toNonIndexed(); s.computeVertexNormals(); return s }
  const lum = (v: THREE.Vector3) => Math.min(1, 0.18 + Math.max(0, v.y / h) * 0.9)
  return fondre(pret(plat(place(g)), lum), pret(plat(place(p)), lum))
}

/** Plantes-souvenirs : hauteur ~1,2 à 1,7 unité à l'échelle 1. */
export const PLANTES: Record<string, () => G> = {
  // bourgeon en spirale : le réflexe prêt à partir
  reflexes: () => fondre(tige(0.75, 0.05),
    ...couronne(7, (a, i) => petale(0.62 + i * 0.05, 0.62, 0.17, 0.42 + i * 0.03, a * 2.4)), boule(V(0, 1.0, 0), 0.13, 1)),
  // bouquet de cristaux d'ambre : la décision qui a pris forme
  decisions: () => fondre(cristal(0, 0, 1.45, 0.19, 0, 0), cristal(0.22, 0.05, 0.85, 0.13, -0.35, 0.3), cristal(-0.2, 0.1, 0.95, 0.14, 0.3, 0.7), cristal(0.02, -0.22, 0.65, 0.11, 0.35, 1.9)),
  // engrenage végétal
  savoir_faire: () => fondre(tige(1.0, 0.04), pret(new THREE.TorusGeometry(0.34, 0.055, 5, 20).rotateX(1.15).translate(0, 1.12, 0), 0.75),
    ...couronne(8, a => pret(new THREE.BoxGeometry(0.11, 0.07, 0.15).translate(0, 0, 0.44).rotateY(a).rotateX(1.15 - Math.PI / 2).translate(0, 1.12, 0), 0.95)), boule(V(0, 1.12, 0), 0.12, 1)),
  // lys de feu
  alertes: () => fondre(tige(0.62, 0.045), ...couronne(5, a => petale(0.58, 0.85, 0.16, 0.55, a, 0.05)), ...couronne(3, a => petale(0.6, 0.62, 0.1, 0.22, a + 0.5, 0.8))),
  // champignon-balise
  environnement: () => fondre(tige(0.8, 0.07, 0.05), pret(new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.72, 1).translate(0, 0.78, 0), p => 0.25 + 0.7 * Math.max(0, (p.y - 0.8) * 2.4)),
    pret(new THREE.ConeGeometry(0.4, 0.14, 12, 1, true).rotateX(Math.PI).translate(0, 0.73, 0), 0.9), boule(V(0.34, 0.28, 0.1), 0.1, 0.8)),
  // lotus ouvert : le savoir déployé
  savoirs: () => fondre(tige(0.72, 0.04), ...couronne(8, a => petale(0.7, 0.62, 0.17, 1.15, a, 0.12)), ...couronne(6, a => petale(0.74, 0.48, 0.13, 0.6, a + 0.3, 0.35)), boule(V(0, 0.92, 0), 0.13, 1)),
  // lanterne : l'épisode vécu, posé le long de la rivière
  episodes: () => fondre(tube(courbe([V(0, -0.15, 0), V(-0.1, 0.8, 0), V(0.05, 1.42, 0), V(0.34, 1.45, 0), V(0.4, 1.28, 0)], 8), 0.05, 0.025, 5, 0.05),
    boule(V(0.4, 1.02, 0), 0.2, 1, 1, 1.25), pret(new THREE.ConeGeometry(0.2, 0.12, 8, 1, true).translate(0.4, 1.29, 0), 0.1), pret(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8).translate(0.4, 0.77, 0), 0.1)),
  // fleur-œil
  observations: () => fondre(tige(1.05, 0.04), pret(new THREE.SphereGeometry(0.3, 14, 10).scale(1, 1, 0.55).rotateX(-0.5).translate(0, 1.22, 0), 0.3),
    pret(new THREE.TorusGeometry(0.17, 0.035, 5, 18).translate(0, 0, 0.14).rotateX(-0.5).translate(0, 1.22, 0), 1), pret(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0, 0.12).rotateX(-0.5).translate(0, 1.22, 0), 1),
    ...couronne(9, a => petale(0, 0.26, 0.05, 0.05, 0, 0.2).translate(0, 0.28, 0).rotateZ(a).rotateX(-0.5).translate(0, 1.22, -0.02))),
  // prisme flottant
  croyances: () => fondre(pret(new THREE.OctahedronGeometry(0.28).scale(1, 1.6, 1).translate(0, 1.1, 0), 0.9), pret(new THREE.TorusGeometry(0.42, 0.02, 4, 28).rotateX(1.3).translate(0, 1.1, 0), 1), pret(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 6).translate(0, 0.02, 0), 0)),
  // stèle érodée
  archives: () => fondre(pret(new THREE.BoxGeometry(0.46, 1.0, 0.15, 1, 3, 1).rotateZ(0.06).translate(0, 0.42, 0), 0.02), pret(new THREE.BoxGeometry(0.26, 0.04, 0.17).rotateZ(0.06).translate(0, 0.68, 0), 0.85), pret(new THREE.BoxGeometry(0.2, 0.04, 0.17).rotateZ(0.06).translate(-0.02, 0.54, 0), 0.7), pret(new THREE.BoxGeometry(0.28, 0.04, 0.17).rotateZ(0.06).translate(0.01, 0.4, 0), 0.5)),
}

/** Cosse fermée d'un souvenir isolé, qui attend d'être réveillé. */
export const graine = () => fondre(
  ...couronne(5, a => petale(0.02, 0.66, 0.2, 0.2, a, 0.02)), boule(V(0, 0.32, 0), 0.17, 1),
  ...couronne(3, a => tube(courbe([V(0, 0.05, 0), V(Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3), V(Math.cos(a) * 0.55, -0.08, Math.sin(a) * 0.55)], 3), 0.04, 0.015, 4, 0.02)))

/** Arbre-neurone : tronc-axone, corps cellulaire, dendrites en arches terminées de boutons lumineux. */
export function arbre(cle: string, haut: number, branches: number): G {
  const a = new Alea(cle), parts: G[] = []
  const cime = V(a.entre(-0.8, 0.8), haut, a.entre(-0.8, 0.8))
  parts.push(tube(courbe([V(0, -0.6, 0), V(a.entre(-0.4, 0.4), haut * 0.33, a.entre(-0.4, 0.4)), V(a.entre(-0.7, 0.7), haut * 0.68, a.entre(-0.7, 0.7)), cime], 8), 0.46, 0.2, 7, u => 0.04 + 0.1 * u))
  // racines
  for (let i = 0; i < 5; i++) {
    const w = (i / 5) * Math.PI * 2 + a.suivant()
    parts.push(tube(courbe([V(0, 0.8, 0), V(Math.cos(w) * 0.62, 0.3, Math.sin(w) * 0.62), V(Math.cos(w + 0.12) * 1.35, 0.04, Math.sin(w + 0.12) * 1.35), V(Math.cos(w + 0.3) * 2.3, -0.22, Math.sin(w + 0.3) * 2.3)], 5), 0.27, 0.04, 6, 0.02))
  }
  parts.push(boule(cime, 0.62, 0.5, 1, 1.15))
  for (let i = 0; i < branches; i++) {
    const w = (i / branches) * Math.PI * 2 + a.entre(-0.25, 0.25), l = a.entre(2.4, 4.2), m = a.entre(0.6, 2.2)
    const dir = V(Math.cos(w), 0, Math.sin(w))
    const b1 = cime.clone().addScaledVector(dir, l * 0.5).add(V(0, m, 0)), b2 = cime.clone().addScaledVector(dir, l).add(V(0, m * a.entre(0.1, 0.9), 0))
    parts.push(tube(courbe([cime, b1, b2], 5), 0.17, 0.06, 5, u => 0.1 + 0.35 * u))
    for (let k = 0; k < 2; k++) {
      const w2 = w + (k ? 0.65 : -0.65) + a.entre(-0.2, 0.2), l2 = a.entre(0.9, 1.9)
      const bout = b2.clone().add(V(Math.cos(w2) * l2, a.entre(-1.5, 0.7), Math.sin(w2) * l2))
      parts.push(tube([b2, b2.clone().lerp(bout, 0.5).add(V(0, 0.3, 0)), bout], 0.06, 0.02, 3, u => 0.4 + 0.5 * u), boule(bout, a.entre(0.11, 0.2), 1, 0))
    }
  }
  return fondre(...parts)
}

/** Roche striée, décor de fond. */
export function roche(cle: string): G {
  const a = new Alea(cle), g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position')
  const v = new THREE.Vector3(), m = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = v.toArray().map(x => x.toFixed(2)).join()
    if (!m.has(k)) m.set(k, a.entre(0.68, 1.18))
    v.multiplyScalar(m.get(k)!)
    p.setXYZ(i, v.x, v.y * 0.72, v.z)
  }
  g.computeVertexNormals()
  return pret(g, 0)
}

/** Colonne brisée des Archives. */
export const colonne = () => fondre(pret(new THREE.CylinderGeometry(0.5, 0.56, 4.2, 9).translate(0, 1.9, 0), 0), pret(new THREE.CylinderGeometry(0.72, 0.76, 0.35, 9).translate(0, 0.1, 0), 0), pret(new THREE.TorusGeometry(0.54, 0.04, 4, 18).rotateX(Math.PI / 2).translate(0, 3.1, 0), 0.5))
/** Monolithe des Décisions. */
export const monolithe = () => fondre(cristal(0, 0, 7, 0.75, 0.04, 0), cristal(0.9, 0.3, 3.2, 0.45, -0.22, 0.5))
/** Arche du sanctuaire des Croyances. */
export const arche = () => fondre(tube(courbe([V(-2, -0.6, 0), V(-2.1, 3, 0), V(0, 5.6, 0), V(2.1, 3, 0), V(2, -0.6, 0)], 14), 0.34, 0.34, 6, 0.03), tube(courbe([V(-1.66, -0.4, 0), V(-1.74, 3, 0), V(0, 5.15, 0), V(1.74, 3, 0), V(1.66, -0.4, 0)], 14), 0.05, 0.05, 4, 0.9))
/** Anneau de portail, dressé face à z. */
export const portail = () => fondre(pret(new THREE.TorusGeometry(1.86, 0.11, 7, 40).translate(0, 2.0, 0), 0.1), pret(new THREE.TorusGeometry(1.7, 0.03, 5, 40).translate(0, 2.0, 0), 1),
  ...couronne(6, a => cristal(0, 0, 0.7, 0.13, 0, 0).translate(0, 2.05, 0).rotateZ(a).translate(0, 2.0, 0)))
