/* Matière fine commune au sol, aux roches et aux écorces : des replis de corail-cerveau.
   Cuite une fois à l'ouverture de la Sylve, puis lue au lieu d'être calculée à chaque pixel. */
import * as THREE from 'three'
import { Alea, lisse } from './bruit'

/** Flou gaussien séparable sur une grille carrée périodique (n = puissance de 2). */
function flouter(s: Float32Array, n: number, sigma: number): Float32Array<ArrayBuffer> {
  const r = Math.ceil(sigma * 2.6), m = n - 1
  const k = Float32Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)))
  const somme = k.reduce((a, b) => a + b, 0)
  const a = new Float32Array(n * n), b = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let v = 0
    for (let q = -r; q <= r; q++) v += s[j * n + ((i + q) & m)] * k[q + r]
    a[j * n + i] = v / somme
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let v = 0
    for (let q = -r; q <= r; q++) v += a[((j + q) & m) * n + i] * k[q + r]
    b[j * n + i] = v / somme
  }
  return b
}

/** Texture répétable : R et G = pente du relief, B = hauteur (0 au fond des fentes), A = bruit doux à 32 cellules. */
export function cuireReplis(): THREE.DataTexture {
  const alea = new Alea('replis'), P = 128, T = 256
  // un bruit blanc filtré en boucle s'organise en labyrinthe, comme les motifs de Turing
  let a = Float32Array.from({ length: P * P }, () => alea.suivant() * 2 - 1)
  for (let k = 0; k < 14; k++) {
    const f = flouter(a, P, 1.25), g = flouter(a, P, 2.5)
    for (let i = 0; i < a.length; i++) a[i] = Math.max(-1, Math.min(1, (f[i] - g[i]) * 9))
  }
  a = flouter(a, P, 0.8)
  // passage à la taille finale ; les fentes suivent la frontière du labyrinthe, les bourrelets sont ronds
  const grand = new Float32Array(T * T)
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const x = i / 2, y = j / 2, i0 = Math.floor(x), j0 = Math.floor(y), u = x - i0, v = y - j0
    const q = (di: number, dj: number) => a[((j0 + dj) & (P - 1)) * P + ((i0 + di) & (P - 1))]
    grand[j * T + i] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v
  }
  const doux = flouter(grand, T, 1.1)
  const haut = doux.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const h = flouter(doux.map(v => Math.pow(Math.abs(v) / haut, 0.8)), T, 0.7)

  // bruit doux périodique, qui remplace le bruit calculé dans les shaders
  const C = 32, cellules = Float32Array.from({ length: C * C }, () => alea.suivant())
  const d = new Uint8Array(T * T * 4)
  const octet = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const k = (j * T + i) * 4, m = T - 1
    d[k] = octet(0.5 + (h[j * T + ((i - 1) & m)] - h[j * T + ((i + 1) & m)]) * 1.1)
    d[k + 1] = octet(0.5 + (h[((j - 1) & m) * T + i] - h[((j + 1) & m) * T + i]) * 1.1)
    d[k + 2] = octet(h[j * T + i])
    const x = ((i + 0.5) * C) / T, y = ((j + 0.5) * C) / T, i0 = Math.floor(x), j0 = Math.floor(y), u = lisse(0, 1, x - i0), v = lisse(0, 1, y - j0)
    const c = (di: number, dj: number) => cellules[((j0 + dj) % C) * C + ((i0 + di) % C)]
    d[k + 3] = octet((c(0, 0) * (1 - u) + c(1, 0) * u) * (1 - v) + (c(0, 1) * (1 - u) + c(1, 1) * u) * v)
  }
  const t = new THREE.DataTexture(d, T, T, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
