/* Hasard reproductible et bruit 2D : un même cerveau donne toujours le même monde. */

export const melange = (a: number, b: number, t: number) => a + (b - a) * t
export const borner = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const lisse = (a: number, b: number, v: number) => {
  const t = borner((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export class Alea {
  private s: number
  constructor(texte: string) {
    let h = 2166136261
    for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619)
    this.s = h >>> 0
  }
  /** Nombre dans [0, 1[. */
  suivant() {
    this.s = (this.s + 0x6d2b79f5) | 0
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  entre(a: number, b: number) { return a + (b - a) * this.suivant() }
  entier(n: number) { return Math.floor(this.suivant() * n) }
}

const GX = new Float32Array(256)
const GZ = new Float32Array(256)
const PERM = new Uint8Array(512)
{
  const a = new Alea('cortex')
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = a.entier(i + 1)
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]
  for (let i = 0; i < 256; i++) {
    const t = (i / 256) * Math.PI * 2
    GX[i] = Math.cos(t)
    GZ[i] = Math.sin(t)
  }
}

/** Bruit de gradient 2D, environ dans [-0.7, 0.7]. */
export function bruit2(x: number, z: number): number {
  const X = Math.floor(x), Z = Math.floor(z)
  const u = x - X, v = z - Z
  const a = X & 255, b = Z & 255
  const g = (i: number, j: number, dx: number, dz: number) => {
    const k = PERM[PERM[(a + i) & 255] + ((b + j) & 255)]
    return GX[k] * dx + GZ[k] * dz
  }
  const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10)
  return melange(melange(g(0, 0, u, v), g(1, 0, u - 1, v), s), melange(g(0, 1, u, v - 1), g(1, 1, u - 1, v - 1), s), t)
}

export function fbm2(x: number, z: number, octaves: number): number {
  let s = 0, a = 1, n = 0
  for (let i = 0; i < octaves; i++) {
    s += bruit2(x, z) * a
    n += a
    a *= 0.5
    x = x * 2.03 + 17.1
    z = z * 2.03 + 9.7
  }
  return (s / n) * 1.6
}
