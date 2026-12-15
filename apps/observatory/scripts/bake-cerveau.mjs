// Fabrique public/cerveau.bin : surface anatomique du cerveau (2 niveaux de détail) et
// emplacements intérieurs de chaque région. Tout est calculé, aucun modèle tiers.
//   node scripts/bake-cerveau.mjs
// Repère : x = gauche/droite, y = haut, z = avant. Longueur du cerveau ~ 1,75 unité.
import { writeFileSync, mkdirSync } from 'node:fs'

/* ── hasard reproductible & bruit de gradient 3D ── */
let graine = 20261215
const alea = () => { graine = (graine + 0x6d2b79f5) | 0; let t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const P = new Uint8Array(512); { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [p[i], p[j]] = [p[j], p[i]] } for (let i = 0; i < 512; i++) P[i] = p[i & 255] }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t
const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v) }
function bruit(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z
  const u = fade(x), v = fade(y), w = fade(z), a = X & 255, b = Y & 255, c = Z & 255
  const A = P[a] + b, AA = P[A & 255] + c, AB = P[(A + 1) & 255] + c, B = P[(a + 1) & 255] + b, BA = P[B & 255] + c, BB = P[(B + 1) & 255] + c
  const g = (i, dx, dy, dz) => grad(P[i & 255], x - dx, y - dy, z - dz)
  return mix(mix(mix(g(AA, 0, 0, 0), g(BA, 1, 0, 0), u), mix(g(AB, 0, 1, 0), g(BB, 1, 1, 0), u), v),
    mix(mix(g(AA + 1, 0, 0, 1), g(BA + 1, 1, 0, 1), u), mix(g(AB + 1, 0, 1, 1), g(BB + 1, 1, 1, 1), u), v), w)
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lisse = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h) }

/* ── volumes (champs de distance signée) ── */
function ellipsoide(x, y, z, c, r) {
  const px = x - c[0], py = y - c[1], pz = z - c[2]
  const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]), k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]))
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1
}
function capsule(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1)
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - mix(ra, rb, h)
}
// hémisphère : frontal + pariétal + occipital fondus, temporal rattaché par une jonction serrée
// (le creux entre les deux dessine la scissure de Sylvius)
function hemisphere(x, y, z) {
  const ax = Math.abs(x)
  let d = ellipsoide(ax, y, z, [0.30, 0.12, 0.34], [0.33, 0.42, 0.52])
  d = smin(d, ellipsoide(ax, y, z, [0.31, 0.20, -0.18], [0.35, 0.44, 0.52]), 0.10)
  d = smin(d, ellipsoide(ax, y, z, [0.25, 0.05, -0.56], [0.27, 0.34, 0.34]), 0.10)
  // temporal : incliné, le pôle plonge vers l'avant
  const ty = y + 0.235 + (z - 0.05) * 0.10
  d = smin(d, ellipsoide(ax, ty, z, [0.42, 0, 0.0], [0.205, 0.165, 0.45]), 0.04)
  // scissure interhémisphérique, refermée en profondeur par le corps calleux
  const fente = 0.020 + 0.018 * lisse(0.1, 0.6, y) - ax
  const calleux = Math.hypot((y - 0.10) / 0.16, (z + 0.02) / 0.42) - 1
  return Math.max(d, Math.min(fente, calleux * 0.2 + 0.02))
}
const cervelet = (x, y, z) => smin(ellipsoide(Math.abs(x), y, z, [0.22, -0.42, -0.55], [0.27, 0.19, 0.26]), ellipsoide(x, y, z, [0, -0.40, -0.55], [0.14, 0.17, 0.22]), 0.05)
const tronc = (x, y, z) => smin(capsule(x, y, z, [0, -0.16, -0.12], [0, -0.92, -0.36], 0.105, 0.062), ellipsoide(x, y, z, [0, -0.40, -0.13], [0.14, 0.14, 0.13]), 0.06)

/* ── sillons : lignes de niveau zéro d'un bruit déformé, d'où un labyrinthe de circonvolutions ── */
function sillon(x, y, z) {
  const s = x < 0 ? 7.3 : 0 // hémisphères légèrement dissemblables
  const wx = bruit(x * 2.1 + s, y * 2.1, z * 2.1) * 0.22, wy = bruit(x * 2.1 + 31, y * 2.1 + s, z * 2.1) * 0.22, wz = bruit(x * 2.1, y * 2.1 + 57, z * 2.1 + s) * 0.22
  const a = Math.abs(bruit((x + wx) * 4.1 + s, (y + wy) * 4.1, (z + wz) * 3.5))
  const b = Math.abs(bruit((x + wy) * 5.3 + 11, (y + wz) * 5.3 + s, (z + wx) * 4.5 + 5)) + 0.035
  return 1 - lisse(0.0, 0.17, Math.min(a, b)) // 1 = fond du sillon
}
const folia = (x, y, z) => { const v = y + 0.42, r = Math.hypot(v * 1.4, (z + 0.42) * 0.9); return 0.5 + 0.5 * Math.cos(Math.atan2(v * 1.5, -(z + 0.30)) * 44 + r * 8 + bruit(x * 3, y * 3, z * 3) * 1.6) }

function champ(x, y, z) {
  const h = hemisphere(x, y, z), c = cervelet(x, y, z), t = tronc(x, y, z)
  const proche = Math.min(h, c, t)
  if (proche > 0.12) return { d: proche, g: 0 }
  const sh = h < 0.1 && h > -0.16 ? sillon(x, y, z) : 0, sc = c < 0.06 && c > -0.1 ? 1 - folia(x, y, z) : 0
  const hh = h + sh * 0.058 - 0.012, cc = c + sc * 0.020, d = Math.min(hh, cc, smin(hh, t, 0.03), smin(cc, t, 0.03))
  return { d, g: d === cc ? sc : hh < t ? sh : 0 }
}
const doux = (x, y, z) => Math.min(hemisphere(x, y, z), cervelet(x, y, z), tronc(x, y, z))

/* ── régions ── */
const COULEURS = { decisions: [246, 182, 86], environnement: [82, 224, 168], savoirs: [56, 224, 208], observations: [142, 168, 255], savoir_faire: [232, 216, 107], reflexes: [251, 111, 132] }
// poids de chaque région de surface au point donné ; frontières adoucies
function poids(x, y, z) {
  const c = cervelet(x, y, z), t = tronc(x, y, z), h = hemisphere(x, y, z), k = 26
  if (c < h && c < t + 0.02) return { savoir_faire: 1 }
  if (t < h - 0.005) return { reflexes: 1 }
  const ty = y + 0.235 + (z - 0.05) * 0.10
  const s = v => 1 / (1 + Math.exp(-v * k))
  const temporal = s((0.155 - Math.abs(ty)) * 1.0) * s(Math.abs(x) - 0.20) * s(0.56 - Math.abs(z)) * s(-0.02 - y + 0.02)
  const occ = s(-0.50 - z + (y - 0.1) * 0.25), fr = s(z - 0.10 - (y - 0.2) * 0.35)
  return { savoirs: temporal, observations: (1 - temporal) * occ, decisions: (1 - temporal) * (1 - occ) * fr, environnement: (1 - temporal) * (1 - occ) * (1 - fr) }
}
const dominante = (x, y, z) => Object.entries(poids(x, y, z)).sort((a, b) => b[1] - a[1])[0][0]
// tubes profonds : hippocampe, gyrus cingulaire
const tube = (pts, r) => (x, y, z) => { let d = 9; for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, capsule(Math.abs(x), y, z, pts[i], pts[i + 1], r, r)); return d }
const hippocampe = tube([[0.30, -0.26, 0.16], [0.31, -0.20, 0.0], [0.28, -0.10, -0.16], [0.18, 0.02, -0.28]], 0.085)
const cingulaire = tube([[0.09, 0.02, 0.46], [0.09, 0.22, 0.36], [0.09, 0.34, 0.08], [0.09, 0.30, -0.22], [0.09, 0.14, -0.38]], 0.07)
const amygdale = (x, y, z) => ellipsoide(Math.abs(x), y, z, [0.27, -0.24, 0.30], [0.11, 0.10, 0.11])
const ecorce = nom => (x, y, z) => { const d = doux(x, y, z); return d < -0.045 && d > -0.20 && dominante(x, y, z) === nom && hippocampe(x, y, z) > 0 && amygdale(x, y, z) > 0 && cingulaire(x, y, z) > 0 }
const REGIONS = {
  reflexes: (x, y, z) => tronc(x, y, z) < -0.012 && y < -0.14,
  decisions: ecorce('decisions'),
  savoir_faire: (x, y, z) => cervelet(x, y, z) < -0.03,
  alertes: (x, y, z) => amygdale(x, y, z) < 0,
  environnement: ecorce('environnement'),
  savoirs: ecorce('savoirs'),
  episodes: (x, y, z) => hippocampe(x, y, z) < 0,
  observations: ecorce('observations'),
  croyances: (x, y, z) => cingulaire(x, y, z) < 0,
  archives: (x, y, z) => ellipsoide(Math.abs(x), y, z, [0.24, 0.12, 0.0], [0.13, 0.13, 0.36]) < 0,
}
const BOITE = { min: [-0.82, -1.04, -1.0], max: [0.82, 0.76, 0.98] }
const N_POINTS = 1536
function semer(dedans) {
  const cand = []
  for (let k = 0; k < 4e6 && cand.length < 14000; k++) {
    const p = BOITE.min.map((m, i) => m + alea() * (BOITE.max[i] - m)); if (dedans(...p)) cand.push(p)
  }
  // ordre « du plus loin » : les n premiers points sont toujours bien répartis, quel que soit n
  const dist = new Float32Array(cand.length).fill(9), out = []; let cur = 0
  for (let n = 0; n < N_POINTS; n++) {
    const p = cand[cur]; out.push(...p); let best = -1, bi = 0
    for (let i = 0; i < cand.length; i++) { const q = cand[i], d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < dist[i]) dist[i] = d; if (dist[i] > best) { best = dist[i]; bi = i } }
    cur = bi
  }
  return out
}

/* ── extraction de surface (surface nets) ── */
function surface(pas) {
  const n = BOITE.min.map((m, i) => Math.ceil((BOITE.max[i] - m) / pas) + 1), [nx, ny, nz] = n
  const V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = champ(BOITE.min[0] + i * pas, BOITE.min[1] + j * pas, BOITE.min[2] + k * pas).d
  const som = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = []
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0
    const v = (a, b, d) => V[id(i + a, j + b, k + d)]
    const ar = (a, b) => { const va = v(...a), vb = v(...b); if ((va < 0) !== (vb < 0)) { const t = va / (va - vb); sx += a[0] + t * (b[0] - a[0]); sy += a[1] + t * (b[1] - a[1]); sz += a[2] + t * (b[2] - a[2]); c++ } }
    for (let u = 0; u < 2; u++) for (let w = 0; w < 2; w++) { ar([0, u, w], [1, u, w]); ar([u, 0, w], [u, 1, w]); ar([u, w, 0], [u, w, 1]) }
    if (c) { som[id(i, j, k)] = pos.length / 3; pos.push(BOITE.min[0] + (i + sx / c) * pas, BOITE.min[1] + (j + sy / c) * pas, BOITE.min[2] + (k + sz / c) * pas) }
  }
  const quad = (a, b, c, d, inv) => inv ? tri.push(a, c, b, a, d, c) : tri.push(a, b, c, a, c, d)
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = V[id(i, j, k)] < 0
    if (v0 !== V[id(i + 1, j, k)] < 0) quad(som[id(i, j - 1, k - 1)], som[id(i, j, k - 1)], som[id(i, j, k)], som[id(i, j - 1, k)], !v0)
    if (v0 !== V[id(i, j + 1, k)] < 0) quad(som[id(i - 1, j, k - 1)], som[id(i - 1, j, k)], som[id(i, j, k)], som[id(i, j, k - 1)], !v0)
    if (v0 !== V[id(i, j, k + 1)] < 0) quad(som[id(i - 1, j - 1, k)], som[id(i, j - 1, k)], som[id(i, j, k)], som[id(i - 1, j, k)], !v0)
  }
  // normales par gradient, teinte par région, profondeur de sillon
  const nv = pos.length / 3, nor = new Int8Array(nv * 4), teinte = new Uint8Array(nv * 4), e = pas * 0.6
  for (let i = 0; i < nv; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
    const g = [champ(x + e, y, z).d - champ(x - e, y, z).d, champ(x, y + e, z).d - champ(x, y - e, z).d, champ(x, y, z + e).d - champ(x, y, z - e).d], l = Math.hypot(...g) || 1
    for (let a = 0; a < 3; a++) nor[i * 4 + a] = Math.round((g[a] / l) * 127)
    const w = poids(x, y, z); let s = 0; const c = [0, 0, 0]
    for (const [r, p] of Object.entries(w)) { s += p; COULEURS[r].forEach((v, a) => { c[a] += v * p }) }
    for (let a = 0; a < 3; a++) teinte[i * 4 + a] = Math.round(c[a] / s)
    teinte[i * 4 + 3] = Math.round(clamp(champ(x, y, z).g, 0, 1) * 255)
  }
  return { pos, nor, teinte, tri }
}

/* ── écriture : u32 taille JSON | JSON | blocs alignés sur 4 octets ── */
const ECHELLE = 1.1, blocs = [], meta = { echelle: ECHELLE, niveaux: [], regions: {} }; let off = 0
const bloc = t => { const b = Buffer.from(t.buffer, t.byteOffset, t.byteLength), p = (4 - (b.length % 4)) % 4, o = off; blocs.push(b, Buffer.alloc(p)); off += b.length + p; return { o, n: t.length } }
const i16 = a => Int16Array.from(a, v => Math.round(clamp(v / ECHELLE, -1, 1) * 32767))
for (const pas of [0.0195, 0.036]) {
  const s = surface(pas), nv = s.pos.length / 3
  const p4 = new Int16Array(nv * 4), q = i16(s.pos); for (let i = 0; i < nv; i++) for (let a = 0; a < 3; a++) p4[i * 4 + a] = q[i * 3 + a]
  meta.niveaux.push({ pos: bloc(p4), nor: bloc(s.nor), teinte: bloc(s.teinte), idx: bloc(nv < 65536 ? Uint16Array.from(s.tri) : Uint32Array.from(s.tri)), large: nv >= 65536 })
  console.log(`pas ${pas} : ${nv} sommets, ${s.tri.length / 3} triangles`)
}
for (const [nom, f] of Object.entries(REGIONS)) { const p = semer(f); meta.regions[nom] = bloc(i16(p)); console.log(nom, p.length / 3) }
let json = JSON.stringify(meta); json += ' '.repeat((4 - (Buffer.byteLength(json) % 4)) % 4)
const tete = Buffer.alloc(4); tete.writeUInt32LE(Buffer.byteLength(json))
mkdirSync(new URL('../public/', import.meta.url), { recursive: true })
const fin = Buffer.concat([tete, Buffer.from(json), ...blocs]); writeFileSync(new URL('../public/cerveau.bin', import.meta.url), fin)
console.log(`cerveau.bin : ${(fin.length / 1024).toFixed(0)} Ko`)
