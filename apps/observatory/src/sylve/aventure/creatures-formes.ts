/* Corps, matières et signaux au sol des créatures de l'Oubli. Tout est généré par code.
   Ces êtres sont de la mémoire effacée : une matière d'encre qui boit la lumière, des contours qui s'effilochent,
   un seul point de lumière par créature. Chaque espèce est un maillage instancié, animé dans le shader de sommets.
   Attributs par sommet : aLum (part lumineuse), aPiv (pivot de la pièce, ou position en travers d'un voile), aK (genre de pièce, poids le long du corps), aPh (phase).
   Attributs par instance : iA = (phase, marche, préparation, éclair de coup), iB = (dissolution, attaque, pas, altération). */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import type { Espece } from './types.ts'

type V3 = [number, number, number]
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const HAUT = V(0, 1, 0)

/** Hasard reproductible pour les formes : un même corps à chaque lancement. */
function alea(graine: number) {
  let s = graine >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }

/* ── atelier : assemble des pièces en un seul maillage ── */
interface OptPiece { lum?: number | ((p: THREE.Vector3) => number); piv?: V3; k?: number; w?: number | ((p: THREE.Vector3) => number); ph?: number }
class Atelier {
  pos: number[] = []; nor: number[] = []; lum: number[] = []; piv: number[] = []; kd: number[] = []; ph: number[] = []
  private v = new THREE.Vector3()
  ajouter(g: THREE.BufferGeometry, o: OptPiece = {}) {
    const s = g.index ? g.toNonIndexed() : g
    const p = s.getAttribute('position'), n = s.getAttribute('normal'), t = s.getAttribute('t'), l = s.getAttribute('l')
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i)
      this.pos.push(this.v.x, this.v.y, this.v.z)
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i))
      this.lum.push(typeof o.lum === 'function' ? o.lum(this.v) : o.lum ?? 0)
      const w = t ? t.getX(i) : typeof o.w === 'function' ? o.w(this.v) : o.w ?? 0
      this.piv.push(...(o.piv ?? [l ? l.getX(i) : 0, 0, 0]))
      this.kd.push(o.k ?? 0, w)
      this.ph.push(o.ph ?? 0)
    }
  }
  geometrie() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('aLum', new THREE.Float32BufferAttribute(this.lum, 1))
    g.setAttribute('aPiv', new THREE.Float32BufferAttribute(this.piv, 3))
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.kd, 2))
    g.setAttribute('aPh', new THREE.Float32BufferAttribute(this.ph, 1))
    return g
  }
}

/** Ellipsoïde bosselée ; `plat` donne des facettes (croûte, éclats), sinon une surface lisse. */
function ellipse(c: V3, r: V3, o: { det?: number; bosse?: number; plat?: boolean; graine?: number } = {}) {
  const g = new THREE.IcosahedronGeometry(1, o.det ?? 1)
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), b = o.bosse ?? 0, gr = o.graine ?? 0
  const w = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    w.fromBufferAttribute(p, i)
    const f = 1 + b * (hash3(Math.round(w.x * 6) + gr, Math.round(w.y * 6), Math.round(w.z * 6)) - 0.5) * 2
    p.setXYZ(i, w.x * f * r[0] + c[0], w.y * f * r[1] + c[1], w.z * f * r[2] + c[2])
    if (!o.plat) n.setXYZ(i, w.x / r[0], w.y / r[1], w.z / r[2])
  }
  if (o.plat) g.computeVertexNormals()
  else for (let i = 0; i < n.count; i++) { w.fromBufferAttribute(n, i).normalize(); n.setXYZ(i, w.x, w.y, w.z) }
  return g
}
/** Pointe conique de la base `a` vers `b`. */
function cone(a: V3, b: V3, r: number, cotes = 5) {
  const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length()
  const g = new THREE.ConeGeometry(r, L, cotes, 1).translate(0, L / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(HAUT, d.normalize()))
  return g.translate(a[0], a[1], a[2])
}
/** Tube effilé le long d'une suite de points ; l'attribut `t` (0 à 1) sert de poids le long du corps. */
function tube(pts: V3[], r0: number, r1: number, cotes = 5) {
  const P = pts.map(p => V(...p)), n = P.length - 1
  const pos: number[] = [], nor: number[] = [], tt: number[] = [], idx: number[] = []
  const ref = V(0.31, 0.17, 0.93).normalize(), t = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0)
  for (let i = 0; i <= n; i++) {
    t.subVectors(P[Math.min(i + 1, n)], P[Math.max(i - 1, 0)]).normalize()
    a.crossVectors(t, ref).normalize(); b.crossVectors(t, a)
    const u = i / n, r = r0 + (r1 - r0) * u
    for (let k = 0; k <= cotes; k++) {
      const w = (k / cotes) * Math.PI * 2
      d.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w))
      pos.push(P[i].x + d.x * r, P[i].y + d.y * r, P[i].z + d.z * r); nor.push(d.x, d.y, d.z); tt.push(u)
      if (i < n && k < cotes) { const q = i * (cotes + 1) + k; idx.push(q, q + 1, q + cotes + 1, q + 1, q + cotes + 2, q + cotes + 1) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('t', new THREE.Float32BufferAttribute(tt, 1))
  g.setIndex(idx)
  return g.toNonIndexed()
}
/** Ruban de largeur variable ; `cote` donne l'orientation de sa largeur. */
function ruban(pts: V3[], large: (t: number) => number, cote: V3) {
  const P = pts.map(p => V(...p)), n = P.length - 1
  const pos: number[] = [], nor: number[] = [], tt: number[] = [], ll: number[] = [], idx: number[] = []
  const t = V(0, 0, 0), s = V(0, 0, 0), nn = V(0, 0, 0)
  for (let i = 0; i <= n; i++) {
    t.subVectors(P[Math.min(i + 1, n)], P[Math.max(i - 1, 0)]).normalize()
    s.set(...cote); s.addScaledVector(t, -s.dot(t)).normalize()
    nn.crossVectors(t, s).normalize()
    const w = large(i / n) / 2
    for (const sg of [-1, 1]) { pos.push(P[i].x + s.x * w * sg, P[i].y + s.y * w * sg, P[i].z + s.z * w * sg); nor.push(nn.x, nn.y, nn.z); tt.push(i / n); ll.push(sg) }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('l', new THREE.Float32BufferAttribute(ll, 1))
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('t', new THREE.Float32BufferAttribute(tt, 1))
  g.setIndex(idx)
  return g.toNonIndexed()
}
/** Éclat de masque : tuile courbe à trois facettes, tournée vers l'extérieur de l'axe, placée en `c`. */
function eclat(c: V3, large: number, haut: number, az: number, pente: number, tour: number) {
  const g = new THREE.CylinderGeometry(large * 0.55, large * 0.5, haut, 3, 1, true, -0.55 - 0.5 * tour, 1.1 + tour).toNonIndexed()
  g.rotateY(az - Math.PI / 2).rotateX(0)
  g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(V(Math.cos(az), 0, -Math.sin(az)), pente))
  g.computeVertexNormals()
  // le cylindre a son rayon au centre : on le recule pour que `c` soit le milieu de la tuile
  return g.translate(c[0] - Math.sin(az) * large * 0.5, c[1], c[2] - Math.cos(az) * large * 0.5)
}

/* ── corps ── */
function brumelle() {
  const A = new Atelier(), a = alea(11)
  // une larme de brume d'un seul tenant, l'œil pâle à l'avant
  const profil: [number, number][] = [[0.001, 0.41], [0.07, 0.385], [0.125, 0.3], [0.175, 0.16], [0.19, 0.02], [0.165, -0.16], [0.11, -0.36], [0.05, -0.58], [0.004, -0.8]]
  const larme = new THREE.LatheGeometry(profil.map(([r, z]) => new THREE.Vector2(r, z)), 12).rotateX(Math.PI / 2).scale(1, 0.86, 1)
  larme.computeVertexNormals()
  A.ajouter(larme, { k: 0 })
  A.ajouter(ellipse([0, 0.045, 0.385], [0.05, 0.05, 0.03], { det: 1 }), { k: 0, lum: 1 })
  // quatre cornes effilées, couchées vers l'arrière
  for (const s of [-1, 1]) {
    A.ajouter(cone([0.08 * s, 0.1, 0.14], [0.2 * s, 0.4, -0.16], 0.045, 4), { k: 0 })
    A.ajouter(cone([0.13 * s, 0.05, 0.1], [0.36 * s, 0.2, -0.16], 0.032, 4), { k: 0 })
  }
  // ailes : sur chaque flanc, six plumes de brume en éventail, de la plus longue, presque droite, à la plus courte, vers l'arrière
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const an = -0.1 + i * 0.26, L = 1.02 - i * 0.09 + a() * 0.12, pts: V3[] = []
    for (let q = 0; q <= 6; q++) {
      const u = q / 6, c = an + u * u * 0.45
      pts.push([s * (0.1 + L * u * Math.cos(c)), 0.04 + 0.17 * Math.sin(u * 2.5), 0.12 - i * 0.07 - L * u * Math.sin(c)])
    }
    A.ajouter(ruban(pts, u => 0.25 * Math.pow(1 - u, 0.65) * (0.4 + 0.6 * Math.min(1, u * 5)) + 0.004, [0, 0.72, 0.7]), { k: 2, ph: a() })
  }
  // traîne : pans larges et filaments fins, tout flotte vers l'arrière
  for (let i = 0; i < 7; i++) {
    const lat = (i - 3) / 3, fin = i % 2 === 1, L = (fin ? 1.1 : 0.8) + a() * 0.3, pts: V3[] = []
    for (let q = 0; q <= 7; q++) { const u = q / 7; pts.push([lat * (0.06 + 0.26 * u), 0.02 + 0.1 * u * u * (a() - 0.4), -0.3 - L * u]) }
    A.ajouter(ruban(pts, u => (fin ? 0.045 : 0.2) * (1 - Math.pow(u, 1.4)) + 0.006, fin ? [0, 1, 0] : [1, 0.35 * lat, 0]), { k: 1, ph: a() })
  }
  return A.geometrie()
}

function mirage() {
  const A = new Atelier(), a = alea(23)
  // silhouette encapuchonnée, faite de tuiles de masque brisé qui flottent autour d'un vide
  const rangees: { y: number; r: number; n: number; haut: number; large: number }[] = [
    { y: 1.82, r: 0.17, n: 6, haut: 0.26, large: 0.2 }, { y: 1.6, r: 0.22, n: 7, haut: 0.3, large: 0.22 },
    { y: 1.38, r: 0.34, n: 7, haut: 0.34, large: 0.3 }, { y: 1.08, r: 0.31, n: 7, haut: 0.4, large: 0.28 },
    { y: 0.76, r: 0.25, n: 6, haut: 0.44, large: 0.26 }, { y: 0.44, r: 0.18, n: 5, haut: 0.46, large: 0.2 }, { y: 0.16, r: 0.12, n: 4, haut: 0.34, large: 0.16 },
  ]
  for (const R of rangees) for (let i = 0; i < R.n; i++) {
    const az = (i / R.n) * Math.PI * 2 + a() * 0.5, tr = (1.7 - R.y) * 0.13
    // le visage reste ouvert : aucune tuile devant la tête
    if (R.y > 1.5 && Math.cos(az) > 0.75 && Math.sin(az) > -0.25 && Math.abs(Math.sin(az)) < 0.65) continue
    const r = R.r * (0.85 + a() * 0.3)
    A.ajouter(eclat([Math.sin(az) * r, R.y + (a() - 0.5) * 0.1, Math.cos(az) * r - tr], R.large * (0.8 + a() * 0.4), R.haut * (0.8 + a() * 0.4), az, (a() - 0.35) * 0.5, a() * 0.5),
      { k: 1, piv: [Math.sin(az) * r, R.y, Math.cos(az) * r - tr], ph: a(), w: 1 - R.y / 1.9 })
  }
  // éclats détachés qui tournent autour d'elle
  for (let i = 0; i < 9; i++) {
    const az = a() * 6.28, r = 0.55 + a() * 0.4, y = 0.3 + a() * 1.6
    A.ajouter(eclat([Math.sin(az) * r, y, Math.cos(az) * r], 0.1 + a() * 0.08, 0.14 + a() * 0.16, az + 1.3, (a() - 0.5) * 1.2, 0.4), { k: 1, piv: [Math.sin(az) * r, y, Math.cos(az) * r], ph: a(), w: 1 })
  }
  // le point de lumière : une fente d'œil dans le visage vide
  A.ajouter(ellipse([0, 1.64, 0.13], [0.09, 0.016, 0.02], { det: 1 }), { k: 0, lum: 1 })
  // l'orbe qui se forme devant elle à l'annonce (taille pilotée par la préparation)
  A.ajouter(ellipse([0, 1.15, 0.62], [0.2, 0.2, 0.2], { det: 2 }), { k: 2, lum: 0.4, piv: [0, 1.15, 0.62] })
  return A.geometrie()
}

function ronce() {
  const A = new Atelier(), a = alea(37)
  // corps bas et allongé sur de longues pattes, museau en lame, dos hérissé d'épines
  A.ajouter(ellipse([0, 0.66, 0.05], [0.27, 0.23, 0.56], { det: 2, bosse: 0.08, plat: true, graine: 3 }), { k: 0 })
  A.ajouter(ellipse([0, 0.7, 0.45], [0.3, 0.27, 0.3], { det: 2, bosse: 0.06, plat: true, graine: 7 }), { k: 0 })
  A.ajouter(tube([[0, 0.68, 0.62], [0, 0.6, 0.85], [0, 0.46, 1.08]], 0.15, 0.1, 5), { k: 5, piv: [0, 0.68, 0.62] })
  A.ajouter(ellipse([0, 0.4, 1.22], [0.1, 0.085, 0.22], { det: 1, plat: true, graine: 5 }), { k: 5, piv: [0, 0.68, 0.62] })
  A.ajouter(ellipse([0, 0.46, 1.17], [0.03, 0.03, 0.03], { det: 1 }), { k: 5, lum: 1, piv: [0, 0.68, 0.62] })
  for (const s of [-1, 1]) A.ajouter(cone([0.07 * s, 0.52, 1.0], [0.26 * s, 0.7, 0.62], 0.03, 4), { k: 5, piv: [0, 0.68, 0.62] })
  // pattes : hanche, genou en arrière, pied loin sous le corps. 1 = avant gauche, 2 = avant droit, 3 = arrière gauche, 4 = arrière droit
  const pattes: [number, number, number][] = [[1, 1, 0.4], [2, -1, 0.4], [3, 1, -0.38], [4, -1, -0.38]]
  for (const [k, s, z] of pattes) {
    const hanche: V3 = [0.2 * s, 0.62, z], av = z > 0
    const pts: V3[] = [hanche, [0.31 * s, 0.34, z + (av ? -0.12 : 0.14)], [0.34 * s, 0.0, z + (av ? 0.08 : -0.1)]]
    A.ajouter(tube(pts, 0.065, 0.02, 5), { k, piv: hanche })
    A.ajouter(cone([0.31 * s, 0.38, z + (av ? -0.12 : 0.14)], [0.42 * s, 0.5, z + (av ? -0.3 : 0.32)], 0.025, 4), { k, piv: hanche })
  }
  // épines : de la nuque à la croupe, plus longues aux épaules, inclinées vers l'arrière
  for (let i = 0; i < 20; i++) {
    const u = i / 19, z = 0.62 - u * 1.12, y = 0.86 - 0.1 * Math.abs(u - 0.3), lat = (a() - 0.5) * 0.22
    const L = (0.2 + 0.26 * Math.sin(Math.PI * Math.min(1, u * 1.3 + 0.1))) * (0.8 + a() * 0.5)
    A.ajouter(cone([lat, y - 0.06, z], [lat * 1.5, y + L * 0.85, z - L * 0.5], 0.032 + 0.012 * (1 - u), 4), { k: 6, piv: [lat, y - 0.06, z], w: 1 })
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = 0.35 - i * 0.28, y = 0.7
    A.ajouter(cone([0.24 * s, y, z], [0.46 * s, y + 0.16, z - 0.24], 0.026, 4), { k: 6, piv: [0.24 * s, y, z], w: 1 })
  }
  // queue épineuse
  const q: V3[] = [[0, 0.7, -0.5], [0, 0.78, -0.8], [0, 0.72, -1.1], [0, 0.55, -1.35]]
  A.ajouter(tube(q, 0.08, 0.015, 5), { k: 7 })
  for (let i = 0; i < 4; i++) A.ajouter(cone([0, 0.76 - i * 0.04, -0.7 - i * 0.2], [0, 0.98 - i * 0.04, -0.85 - i * 0.2], 0.022, 4), { k: 7, w: 0.3 + i * 0.2 })
  return A.geometrie()
}

function fievre() {
  const A = new Atelier()
  // colosse voûté, taillé dans une croûte noire ; les fentes de braise viennent du shader
  A.ajouter(ellipse([0, 1.5, 0], [0.85, 0.5, 0.62], { det: 2, bosse: 0.14, plat: true, graine: 1 }), { k: 0 })
  A.ajouter(ellipse([0, 2.15, -0.05], [1.05, 0.9, 0.78], { det: 2, bosse: 0.16, plat: true, graine: 2 }), { k: 0 })
  A.ajouter(ellipse([0, 2.62, -0.22], [1.3, 0.62, 0.8], { det: 2, bosse: 0.17, plat: true, graine: 4 }), { k: 0 })
  A.ajouter(ellipse([0, 2.95, 0.5], [0.38, 0.34, 0.4], { det: 1, bosse: 0.12, plat: true, graine: 6 }), { k: 5, piv: [0, 2.7, 0.2] })
  A.ajouter(ellipse([0, 2.93, 0.9], [0.1, 0.045, 0.04], { det: 1 }), { k: 5, lum: 1, piv: [0, 2.7, 0.2] })
  for (const [k, s] of [[1, 1], [2, -1]] as const) {
    A.ajouter(ellipse([0.5 * s, 0.7, 0], [0.4, 0.72, 0.44], { det: 2, bosse: 0.14, plat: true, graine: 8 + k }), { k, piv: [0.5 * s, 1.4, 0] })
    A.ajouter(ellipse([0.54 * s, 0.14, 0.12], [0.46, 0.15, 0.6], { det: 1, bosse: 0.1, plat: true, graine: 12 + k }), { k, piv: [0.5 * s, 1.4, 0] })
  }
  // bras : épaule, coude, poing massif qui traîne presque au sol
  for (const [k, s] of [[3, 1], [4, -1]] as const) {
    const ep: V3 = [1.2 * s, 2.7, -0.05]
    A.ajouter(ellipse(ep, [0.52, 0.45, 0.5], { det: 1, bosse: 0.15, plat: true, graine: 20 + k }), { k, piv: ep })
    A.ajouter(tube([ep, [1.55 * s, 1.9, 0.25], [1.5 * s, 1.0, 0.45]], 0.38, 0.3, 6), { k, piv: ep })
    A.ajouter(ellipse([1.5 * s, 0.55, 0.55], [0.5, 0.5, 0.5], { det: 2, bosse: 0.2, plat: true, graine: 30 + k }), { k, piv: ep })
  }
  // plaques de croûte détachées sur les épaules et le dos, avec des fentes de braise entre elles
  const a = alea(53)
  for (let i = 0; i < 14; i++) {
    const az = a() * Math.PI * 2, y = 2.2 + a() * 1.0, r = 0.9 + a() * 0.3
    A.ajouter(ellipse([Math.sin(az) * r * 1.1, y, Math.cos(az) * r * 0.8 - 0.2], [0.3 + a() * 0.25, 0.14 + a() * 0.12, 0.3 + a() * 0.2], { det: 1, bosse: 0.2, plat: true, graine: 60 + i }), { k: 6 })
  }
  return A.geometrie()
}

/** Voile d'un souvenir gardé : des bandes de brume sombre qui tournent autour de la plante. Rayon 1, hauteur 1,15. */
function voile() {
  const A = new Atelier(), a = alea(71)
  for (let i = 0; i < 8; i++) {
    const h = 0.05 + (i / 7) * 1.0, a0 = a() * 6.28, arc = 1.6 + a() * 1.6, r = 0.8 + 0.3 * a(), pts: V3[] = []
    for (let s = 0; s <= 10; s++) { const u = s / 10, an = a0 + u * arc; pts.push([Math.cos(an) * r * (1 + 0.1 * Math.sin(u * 9 + i)), h + 0.1 * Math.sin(u * 6 + i * 2) + u * 0.12, Math.sin(an) * r * (1 + 0.1 * Math.sin(u * 9 + i))]) }
    A.ajouter(ruban(pts, u => 0.3 * Math.sin(Math.PI * u) + 0.02, [0, 1, 0]), { ph: a(), w: i / 7 })
  }
  return A.geometrie()
}

export const FORMES: Record<Espece, () => THREE.BufferGeometry> = { brumelle, mirage, ronce, fievre }
export const FORME_VOILE = voile

/* ── matières ── */
export const BRUIT = /* glsl */`
  float hh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hh(i), hh(i + vec3(1, 0, 0)), f.x), mix(hh(i + vec3(0, 1, 0)), hh(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hh(i + vec3(0, 0, 1)), hh(i + vec3(1, 0, 1)), f.x), mix(hh(i + vec3(0, 1, 1)), hh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`
const ROT = /* glsl */`
  // tourne le point (et sa normale) autour de l'axe X passant par le pivot
  void pivoter(inout vec3 p, inout vec3 n, vec3 piv, float a) {
    float c = cos(a), s = sin(a); vec3 r = p - piv;
    r.yz = vec2(c * r.y - s * r.z, s * r.y + c * r.z); n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z); p = piv + r;
  }`

/** Déformation des sommets, par espèce. Variables disponibles : p, n, t, ph, marche, prep, att, pas, diss, kd (genre), w (poids), aPh, aPiv. */
const DEFORMATION: Record<Espece, string> = {
  brumelle: /* glsl */`
    if (kd < 0.5) {
      // corps : respire, gonfle et tremble pendant l'annonce
      p *= 1.0 + 0.04 * sin(t * 3.0 + ph * 6.28) + 0.2 * prep;
      p += 0.012 * prep * vec3(sin(t * 61.0 + ph * 9.0), cos(t * 53.0), sin(t * 47.0));
    } else if (kd > 1.5) {
      // aile : bat en mesure, la pointe en retard sur l'épaule ; levée pendant l'annonce, repliée dans le piqué
      float bat = sin(t * 4.2 + pas * 8.0 + ph * 6.28 - w * 1.5);
      p.y += w * (bat * (0.15 + 0.10 * marche) * (1.0 - 0.8 * att) + 0.55 * prep * (1.0 - att) + 0.02 * sin(t * 9.0 + aPh * 6.28));
      p.x *= 1.0 - (0.5 * att + 0.15 * prep) * w;
      p.z -= (0.22 * marche + 0.6 * att) * w * w;
    } else {
      // traîne : ondule d'autant plus que la brumelle va vite ou s'excite. La cadence suit la distance parcourue :
      // « temps x fréquence variable » ferait sauter la phase à chaque accélération.
      float f = t * 5.0 + pas * 9.0, amp = (0.05 + 0.10 * marche + 0.12 * prep) * w;
      p.x += sin(f - w * 5.0 + aPh * 6.28) * amp * 1.6;
      p.y += sin(f * 0.83 - w * 4.0 + aPh * 3.0) * amp * 1.3 + w * w * (0.10 - 0.15 * att);
      p.x *= 1.0 + prep * 0.5 * w;
      p.z -= (marche * 0.35 + att * 0.5) * w * w;
    }
    p.z *= 1.0 + 0.35 * att; p.xy *= 1.0 - 0.2 * att;
    p.y += 0.03 * sin(t * 2.2 + ph * 6.28);`,
  mirage: /* glsl */`
    if (kd > 0.5 && kd < 1.5) {
      // tuile de masque : pivote sur elle-même, flotte, s'écarte à l'annonce, sursaute par à-coups
      vec3 q = p - aPiv; float a = sin(t * 1.1 + aPh * 6.28) * 0.45 + prep * 1.2 * (aPh - 0.5), s = sin(a), c = cos(a);
      q.xz = mat2(c, s, -s, c) * q.xz; n.xz = mat2(c, s, -s, c) * n.xz;
      p = aPiv + q;
      vec3 dir = normalize(vec3(aPiv.x, 0.15, aPiv.z) + 1e-4);
      p += dir * (prep * 0.28 * (0.4 + aPh) - att * 0.12);
      p.y += sin(t * 1.6 + aPh * 6.28) * 0.05;
      float g = step(0.985, fract(t * 0.7 + aPh * 3.7));
      p.x += g * 0.12 * sin(t * 80.0 + aPh * 20.0);
    }
    if (kd > 1.5) p = aPiv + (p - aPiv) * smoothstep(0.0, 1.0, prep) * (1.0 - att) * (1.0 + 0.08 * sin(t * 20.0));
    p.z -= marche * 0.18 * (1.0 - clamp(position.y / 1.9, 0.0, 1.0));
    p.y += 0.04 * sin(t * 1.2 + ph * 6.28);`,
  ronce: /* glsl */`
    float cyc = pas * 6.2831;
    if (kd > 0.5 && kd < 4.5) {
      float lp = (kd == 1.0 || kd == 4.0) ? 0.0 : 3.1416;
      pivoter(p, n, aPiv, sin(cyc + lp) * 0.6 * marche);
    }
    if (kd == 5.0) pivoter(p, n, aPiv, prep * 0.5 + 0.06 * sin(t * 40.0) * prep);
    if (kd == 6.0) { vec3 r = p - aPiv; p = aPiv + r * (1.0 + prep * 0.9) + vec3(0.0, 0.05 * prep, 0.0); }
    if (kd == 7.0) p.x += sin(t * 5.0 - w * 4.0) * 0.14 * w * (0.4 + marche);
    p.y -= prep * 0.16 * smoothstep(0.2, 0.8, position.y) + (1.0 - att) * 0.0;
    p.y += sin(cyc * 2.0) * 0.05 * marche;
    p.z += att * 0.12 * position.y;
    p += 0.01 * prep * vec3(sin(t * 55.0 + position.z * 9.0), 0.0, cos(t * 49.0 + position.x * 9.0));`,
  fievre: /* glsl */`
    float cyc = pas * 6.2831, bat = smoothstep(0.0, 0.22, att);
    float leve = prep * (1.0 - bat);
    if (kd == 3.0 || kd == 4.0) pivoter(p, n, aPiv, -2.75 * leve + 0.2 * bat * (1.0 - att * 0.6) + sin(cyc + (kd == 3.0 ? 0.0 : 3.14)) * 0.25 * marche * (1.0 - prep));
    if (kd == 1.0 || kd == 2.0) pivoter(p, n, aPiv, sin(cyc + (kd == 1.0 ? 0.0 : 3.14)) * 0.35 * marche);
    // le torse bascule autour du bassin : en arrière pour se charger, en avant pour écraser
    if (position.y > 1.3 && kd != 1.0 && kd != 2.0) pivoter(p, n, vec3(0.0, 1.5, 0.0), -0.22 * prep * (1.0 - bat) + 0.45 * bat * (1.0 - att));
    p.x += sin(cyc) * 0.08 * marche * smoothstep(1.0, 3.0, position.y);
    p.y += abs(sin(cyc)) * 0.05 * marche;
    p += 0.018 * prep * (1.0 - bat) * vec3(sin(t * 41.0 + position.y * 5.0), cos(t * 37.0 + position.x * 5.0), 0.0);`,
}
const ESP_NUM: Record<Espece, number> = { brumelle: 0, mirage: 1, ronce: 2, fievre: 3 }

/** `coul` : point de lumière ; `bord` : liseré de la silhouette ; `fray` : effilochage des contours ; `lis` : force du liseré ; `base` : clarté propre du corps. */
export interface Apparence { coul: THREE.Color; bord: THREE.Color; fray: number; lis: number; base: number }
export const APPARENCES: Record<Espece, Apparence> = {
  brumelle: { coul: new THREE.Color(0.36, 0.74, 1.0), bord: new THREE.Color(0.16, 0.34, 0.62), fray: 1.25, lis: 0.6, base: 0.02 },
  mirage: { coul: new THREE.Color(0.66, 0.26, 1.0), bord: new THREE.Color(0.40, 0.20, 0.82), fray: 0.22, lis: 1.0, base: 0.085 },
  ronce: { coul: new THREE.Color(0.95, 0.78, 0.16), bord: new THREE.Color(0.20, 0.44, 0.13), fray: 0.1, lis: 0.45, base: 0.022 },
  fievre: { coul: new THREE.Color(1.0, 0.32, 0.04), bord: new THREE.Color(0.56, 0.19, 0.08), fray: 0.0, lis: 0.3, base: 0.022 },
}

/** Altérations, communes à tous les ennemis : braises qui montent, givre qui prend par le haut, arcs qui courent sur la peau. */
export const GLSL_ALTERATION = /* glsl */`
  vec3 alteration(vec3 c, float el, vec3 p, vec3 n, float fr) {
    if (el < 0.5) return c;
    if (el < 1.5) { float f = vn(p * 5.0 - vec3(0.0, uTemps * 2.6, 0.0)); return c + vec3(1.25, 0.34, 0.05) * (smoothstep(0.50, 0.82, f) * 0.95 + fr * 0.35); }
    if (el < 2.5) { float g = smoothstep(0.30, 0.75, vn(p * 4.0) * 0.6 + 0.5 * n.y + 0.25); return mix(c, vec3(0.34, 0.56, 0.80) * (0.35 + 0.9 * fr) + vec3(0.5, 0.8, 1.0) * pow(vn(p * 19.0), 6.0) * 1.6, g * 0.85); }
    float a = abs(vn(p * 3.2 + floor(uTemps * 17.0) * 3.7) - 0.5);
    return c + vec3(0.75, 0.62, 1.30) * (smoothstep(0.035, 0.0, a) * 1.8 + fr * 0.25) * (0.5 + 0.5 * h21(vec2(floor(uTemps * 17.0), 3.0)));
  }`

export function matCreature(u: UniformesMonde, e: Espece) {
  const ap = APPARENCES[e]
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: { ESP: ESP_NUM[e] },
    uniforms: { ...u, uCoul: { value: ap.coul }, uBord: { value: ap.bord }, uFray: { value: ap.fray }, uLis: { value: ap.lis }, uBase: { value: ap.base } },
    vertexShader: /* glsl */`
      attribute float aLum, aPh; attribute vec3 aPiv; attribute vec2 aK; attribute vec4 iA, iB;
      uniform float uTemps;
      varying vec3 vMonde, vN, vLoc; varying float vLum, vW, vLat, vP; varying vec4 vA, vB;
      ${ROT}
      void main() {
        vec3 p = position, n = normal;
        float t = uTemps, ph = iA.x, marche = iA.y, prep = iA.z, att = iB.y, pas = iB.z, diss = iB.x, kd = aK.x, w = aK.y;
        ${DEFORMATION[e]}
        // dissolution : la matière monte en cendre
        p.y += diss * diss * (0.5 + 0.8 * w); p.xz += normalize(p.xz + 1e-4) * diss * 0.25;
        vec4 m = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vMonde = m.xyz; vN = mat3(modelMatrix) * mat3(instanceMatrix) * n; vLoc = position; vLum = aLum; vA = iA; vB = iB; vP = aPh;
        // vW : longueur le long d'un voile de brumelle, ou 1 sur l'orbe que forme un mirage
        vW = ESP == 0 ? (kd > 0.5 ? w : 0.0) : (ESP == 1 && kd > 1.5 ? 1.0 : 0.0); vLat = ESP == 0 ? aPiv.x : 0.0;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      ${GLSL_ALTERATION}
      uniform vec3 uCoul, uBord; uniform float uFray, uLis, uBase;
      varying vec3 vMonde, vN, vLoc; varying float vLum, vW, vLat, vP; varying vec4 vA, vB;
      void main() {
        float dc = distance(vMonde, cameraPosition);
        // entre la caméra et le joueur, une créature s'efface : elle ne doit jamais boucher la vue
        float dj = distance(cameraPosition, uJoueur + vec3(0.0, 1.0, 0.0));
        if (dc < mix(0.5, max(2.1, dj * 0.85), h21(floor(gl_FragCoord.xy)))) discard;
        vec3 v = (cameraPosition - vMonde) / dc, n = normalize(vN);
        if (dot(n, v) < 0.0) n = -n;
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2), diss = vB.x, prep = vA.z, att = vB.y;
        // contours effilochés : le bord de la silhouette et la pointe des voiles s'effacent par lambeaux
        float eff = vn(vLoc * 11.0 - uTemps * 0.6 + vA.x * 7.0), voile = 0.0;
        #if ESP == 0
          // un voile est fait de fibres couchées dans sa longueur : il se déchire en lanières, par la pointe et par les bords
          voile = smoothstep(0.0, 0.06, vW);
          eff = mix(eff, vn(vec3(vLat * 3.2 + vP * 31.0, vW * 3.4 - uTemps * 0.7, vA.x * 9.0)), voile * 0.8);
          float reste = eff - ((fr * (1.0 - voile) + (vW * vW * 0.72 + vLat * vLat * (0.10 + 0.34 * vW)) * voile) * uFray - 0.02);
        #else
          float reste = eff - (fr * uFray - 0.02);
        #endif
        if (reste < 0.0) discard;
        // dissolution : lambeaux qui s'envolent, bord incandescent
        float bord = 0.0;
        if (diss > 0.001) {
          float e = diss * 1.4 - vn(vLoc * 7.0 + vA.x * 13.0) * 0.95 - 0.12;
          if (e > 0.0) discard;
          bord = smoothstep(-0.14, 0.0, e);
        }
        // matière d'encre : le corps reste sombre, un liseré net détache la silhouette du décor, les lambeaux luisent au bord.
        // Un voile est une bande plate : vu de profil il serait tout entier « au bord », ses fibres remplacent donc le liseré.
        float lune = max(0.0, dot(n, uLune)), lis = smoothstep(0.22, 1.0, fr) * uLis * (1.0 - voile);
        vec3 c = vec3(0.006, 0.008, 0.015) * eclairer(n) * 0.5 + uBord * (uBase + lis * (1.0 + 0.6 * lune) + lune * lune * 0.05 + voile * 0.5 * eff * eff * (0.25 + 0.75 * vW));
        c += uCoul * smoothstep(0.10, 0.0, reste) * (0.04 + 0.26 * voile) * min(1.0, uFray);
        c += uEclatJoueur * lueurJoueur(vMonde) * (0.012 + 0.10 * lis);
        float lum = vLum * (0.85 + 0.2 * sin(uTemps * 3.0 + vA.x * 6.28) + prep * 1.2 + att * 0.6);
        #if ESP == 3
          // croûte fendue : fentes de braise qui s'ouvrent à la préparation
          float f1 = abs(vn(vLoc * 2.3 + 3.0) - 0.5), f2 = abs(vn(vLoc * 5.1 + 9.0) - 0.5);
          float fente = smoothstep(0.045, 0.0, f1) + 0.7 * smoothstep(0.03, 0.0, f2) * smoothstep(0.1, 0.4, vn(vLoc * 1.3));
          lum += fente * (0.7 + 0.35 * sin(uTemps * 1.7 + vLoc.y * 2.0 + vA.x * 6.28) + prep * 2.6 + att * 1.5);
          c += vec3(0.05, 0.012, 0.0) * smoothstep(0.1, 0.0, f1) * 0.6;
        #endif
        #if ESP == 1
          c += uBord * 0.6 * fr * fr * (0.5 + 0.5 * sin(uTemps * 2.0 + vLoc.y * 9.0));
        #endif
        #if ESP == 1
          // orbe en formation : braise violette sous une coque sombre, la même que le tir
          if (vW > 0.5) { float d = max(0.0, dot(n, v)), g = vn(vLoc * 9.0 + uTemps * 2.0); c = uCoul * (0.10 + 1.5 * d * d * d * g) + vec3(0.16, 0.04, 0.42) * fr; lum = 0.0; }
        #endif
        c += uCoul * lum + uCoul * bord * 4.0;
        c = alteration(c, vB.w, vLoc, n, fr);
        // coup reçu : éclair blanc-bleu sur toute la matière
        c = mix(c, vec3(0.75, 0.9, 1.0) * (0.22 + 0.6 * fr), vA.w * vA.w * 0.75);
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Signal au sol : ligne qui se remplit (charge, piqué, tir) ou cercle qui se remplit (écrasement). */
export function matSignal(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { ...u, uProg: { value: 0 }, uType: { value: 0 }, uVerrou: { value: 0 }, uFlash: { value: 0 }, uCoul: { value: new THREE.Color() }, uOpa: { value: 1 } },
    vertexShader: 'attribute vec2 aUv; varying vec2 vUv; varying vec3 vMonde; void main() { vUv = aUv; vMonde = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float uTemps, uProg, uType, uVerrou, uFlash, uOpa; uniform vec3 uCoul;
      varying vec2 vUv; varying vec3 vMonde;
      void main() {
        float a = 0.0;
        if (uType < 0.5) {
          // ligne : de la créature (0) au bout de sa course (1)
          float u = vUv.x * 0.5 + 0.5, w = abs(vUv.y);
          float lisere = smoothstep(0.7, 0.95, w), plein = step(u, uProg);
          float chev = smoothstep(0.45, 0.5, abs(fract(u * 7.0 - uTemps * 1.6 * (1.0 - uVerrou)) - 0.5)) * (1.0 - w);
          float e = (u - uProg) * 12.0, tete = exp(-e * e) * (1.0 - 0.6 * w);
          a = 0.012 + 0.16 * lisere + plein * (0.03 + 0.05 * chev) + tete * 0.30 + uVerrou * (0.03 + 0.34 * lisere);
          a *= smoothstep(1.02, 0.86, w) * smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.93, u);
        } else if (uType > 1.5) {
          // secteur : x = distance (0 à 1), y = angle (-1 à 1)
          float u = vUv.x, w = abs(vUv.y), bord = max(smoothstep(0.90, 0.985, w), smoothstep(0.92, 0.985, u));
          float e = (u - uProg) * 11.0, front = exp(-e * e), strie = smoothstep(0.42, 0.5, abs(fract(vUv.y * 6.0 + uTemps * 0.5 * (1.0 - uVerrou)) - 0.5));
          a = 0.02 + 0.30 * bord + step(u, uProg) * (0.05 + 0.05 * strie) + front * 0.26 + uVerrou * 0.12 * (1.0 - u) + 0.6 * (1.0 - uFlash) * step(0.001, uFlash) * (0.3 + 0.7 * u);
          a *= smoothstep(0.0, 0.10, u) * smoothstep(1.0, 0.985, u) * smoothstep(1.0, 0.97, w);
        } else {
          float r = length(vUv);
          float anneau = smoothstep(0.82, 0.94, r) * smoothstep(1.02, 0.96, r);
          float disque = step(r, uProg) * smoothstep(1.0, 0.7, r);
          float e = (r - uProg) * 10.0, o = (r - mix(0.7, 1.25, uFlash)) * 9.0, front = exp(-e * e);
          float vague = exp(-o * o) * (1.0 - uFlash) * step(0.001, uFlash);
          a = 0.012 * step(r, 1.0) + 0.34 * anneau + disque * (0.04 + 0.025 * sin(r * 24.0 - uTemps * 6.0)) + front * 0.32 * step(r, 1.0) + vague * 0.7;
          a *= step(r, 1.3);
        }
        gl_FragColor = vec4(uCoul, a * uOpa);
      }`,
  })
}

/** Orbe d'un mirage : coque sombre qui laisse filtrer un cœur violet. */
export function matOrbe(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uCoul: { value: APPARENCES.mirage.coul } },
    vertexShader: /* glsl */`
      attribute vec4 iA; uniform float uTemps; varying vec3 vMonde, vN, vLoc; varying float vP;
      void main() {
        vec3 p = position * (1.0 + 0.1 * sin(uTemps * 18.0 + iA.x * 6.28));
        vec4 m = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vMonde = m.xyz; vLoc = position; vP = iA.x; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      uniform vec3 uCoul; varying vec3 vMonde, vN, vLoc; varying float vP;
      void main() {
        vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN);
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.6), noyau = vn(vLoc * 5.0 + uTemps * 2.0 + vP * 9.0);
        if (noyau < fr * 0.55) discard;
        float d = max(0.0, dot(n, v));
        vec3 c = uCoul * (0.10 + 1.5 * d * d * d * noyau) + vec3(0.16, 0.04, 0.42) * fr;
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Halo du point de lumière de chaque créature : un carré tourné vers la caméra, additif. Couleur et intensité par instance. */
export function matHalo(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...u },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vC;
      void main() {
        vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(instanceMatrix[0].xyz);
        vec3 droite = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), haut = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vUv = position.xy * 2.0;
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        vec3 ap = c.xyz + normalize(cameraPosition - c.xyz) * s * 0.35;
        gl_Position = projectionMatrix * viewMatrix * vec4(ap + (droite * position.x + haut * position.y) * s, 1.0);
      }`,
    fragmentShader: 'varying vec2 vUv; varying vec3 vC; void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float g = exp(-r2 * 7.0) * 0.55 + exp(-r2 * 40.0) * 0.9; gl_FragColor = vec4(vC * g, 1.0); }',
  })
}

/** Éclat blanc qui annonce un coup parable : une étoile à quatre branches, toujours visible, qui s'ouvre puis s'éteint.
    iA = (avancée de 0 à 1, taille en mètres, —, —). */
export function matEclat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 iA; varying vec2 vP; varying float vT;
      void main() {
        vP = position.xy; vT = iA.x;
        vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        float a = 0.5 + iA.x * 0.9, s = iA.y * (0.55 + 0.75 * sin(min(1.0, iA.x * 1.7) * 1.5708)), co = cos(a), si = sin(a);
        c.xy += mat2(co, si, -si, co) * position.xy * s * (1.0 + 0.03 * -c.z);   // garde une taille lisible de loin
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying float vT;
      void main() {
        float r2 = dot(vP, vP), reste = 1.0 - vT;
        float branches = exp(-abs(vP.x * vP.y) * 90.0) * exp(-r2 * 2.6) * step(r2, 1.0);
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0) * (branches * 1.9 + exp(-r2 * 26.0) * 2.6) * reste * reste * smoothstep(0.0, 0.12, vT), 1.0);
      }`,
  })
}

/** Tache sombre sous une créature : disque à bord doux, posé sur la pente. */
export function matOmbre(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { ...u },
    vertexShader: 'varying vec2 vUv; varying vec4 vI; attribute vec4 iA; void main() { vUv = position.xy * 2.0; vI = iA; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position.x, 0.0, -position.y, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying vec4 vI; void main() { float r = length(vUv); if (r > 1.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.01, (1.0 - smoothstep(0.15, 1.0, r)) * 0.55 * vI.x); }',
  })
}

/** Voile d'un souvenir gardé : bandes de brume sombre qui tournent, puis se déchirent. */
export function matVoile(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...u },
    vertexShader: /* glsl */`
      attribute float aPh; attribute vec2 aK; attribute vec4 iA;
      uniform float uTemps; varying vec3 vMonde, vLoc; varying float vD, vH; varying vec3 vN;
      void main() {
        float diss = iA.y, ph = iA.x;
        vec3 p = position;
        // chaque bande tourne à sa vitesse ; à la déchirure elles s'écartent, montent et s'accélèrent
        float an = uTemps * (0.45 + aK.y * 0.5) * (1.0 + 4.0 * diss) * (mod(aPh * 7.0, 2.0) > 1.0 ? -1.0 : 1.0) + ph * 6.28, c = cos(an), s = sin(an);
        p.xz = mat2(c, s, -s, c) * p.xz;
        p.xz *= 1.0 + diss * (1.2 + aK.y);
        p.y += diss * (0.6 + aK.y * 1.2) + 0.05 * sin(uTemps * 1.3 + aPh * 6.28);
        vec4 m = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vMonde = m.xyz; vLoc = position; vD = diss; vH = position.y; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      varying vec3 vMonde, vLoc, vN; varying float vD, vH;
      void main() {
        float dc = distance(vMonde, cameraPosition);
        if (dc < 0.8 + 1.5 * h21(floor(gl_FragCoord.xy))) discard;
        float b = vn(vLoc * 6.0 + vec3(0.0, uTemps * 0.35, 0.0)) - 0.3 - vD * 0.7;
        if (b < 0.0) discard;
        vec3 n = normalize(vN), v = normalize(cameraPosition - vMonde);
        float fr = 1.0 - min(1.0, abs(dot(n, v))); fr *= fr;
        vec3 c = vec3(0.004, 0.006, 0.013) + vec3(0.08, 0.1, 0.22) * fr * (0.3 + 0.7 * max(0.0, dot(n, uLune)));
        // déchirures ourlées de violet : sans elles, le voile se perd dans la nuit
        float ourlet = smoothstep(0.075, 0.0, b);
        c += vec3(0.20, 0.11, 0.50) * ourlet * (0.55 + 0.45 * sin(uTemps * 1.7 + vH * 5.0));
        gl_FragColor = vec4(brume(c, vMonde), max(ourlet, 0.92 - 0.45 * fr) * (1.0 - vD));
      }`,
  })
}
