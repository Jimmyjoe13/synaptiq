/* Relief de la Sylve : le sol est un cortex, collines en circonvolutions et vallées en sillons.
   Chaque compartiment occupe un secteur dont la surface suit son nombre de souvenirs. */
import * as THREE from 'three'
import { regionColor } from '../api'
import { GLSL_MONDE, LUNE, type UniformesMonde } from './commun'
import { Alea, bruit2, fbm2, lisse, melange } from './bruit'

export const CENTRE = 'reflexes' // tronc cérébral : le moyeu du monde
/** Biomes en couronne, dans le sens horaire à partir du nord. */
export const COURONNE = ['decisions', 'alertes', 'savoirs', 'episodes', 'savoir_faire', 'observations', 'archives', 'environnement', 'croyances']
export const BIOMES = [CENTRE, ...COURONNE]
export const NIVEAU_EAU = 0.5

/** Altitude de base et hauteur des crêtes, par biome. */
const RELIEF: Record<string, [number, number]> = {
  reflexes: [5, 2], decisions: [11, 6], alertes: [5, 5], savoirs: [5, 9], episodes: [2.6, 4.5], savoir_faire: [6, 8],
  observations: [4, 4.5], archives: [3.6, 2], environnement: [1.4, 4.5], croyances: [7, 6],
}

/** Arène d'un général : un lac de lave, une terrasse où l'on se bat, un rebord ouvert vers le centre du monde. Distances en mètres. */
export interface Arene { lac: number; rayon: number; bord: number; pente: number; sol: number }

export interface Secteur { comp: string; debut: number; fin: number; milieu: number; ancre: THREE.Vector3 }

/** Écart angulaire signé ramené dans [-π, π]. */
const ecartAngle = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

export class Terrain {
  readonly rayon: number
  readonly rayonCentre: number
  readonly limite: number // au-delà, la paroi du crâne
  readonly echelle: number
  readonly secteurs: Secteur[] = []
  readonly groupe = new THREE.Group()
  readonly carte: THREE.DataTexture // R hauteur, G sillon signé, B densité d'herbe, A lune (0 = à l'ombre)
  readonly teintes: THREE.DataTexture // couleur du biome
  readonly lueurs: THREE.DataTexture // lumière répandue au sol par les plantes
  readonly etendue: number
  readonly lave: { x: number; z: number; y: number; r: number }
  /** Direction de l'entrée de l'arène, vue du centre de la lave. */
  readonly entree: number = 0
  /** Pouls de l'arène : les cercles gravés s'allument à chaque coup de cloche. */
  readonly pouls = { value: 0 }
  private uRive = { value: 0 } // avancée de la lave sur la terrasse
  private braise: THREE.Vector4 // lumière du lac, voir commun.ts
  private magma!: THREE.Mesh
  private pas: number
  private n: number
  private h: Float32Array
  private graine: number
  private poids = new Float32Array(BIOMES.length)
  private jetables: { dispose(): void }[] = []

  constructor(comptes: Record<string, number>, total: number, alea: Alea, u: UniformesMonde, readonly arene: Arene | null = null) {
    this.rayon = total < 20 ? 64 : total < 100 ? 84 : total < 600 ? 118 : total < 1500 ? 152 : 188
    if (arene) this.rayon = Math.max(118, this.rayon) // un petit monde grandit pour loger son général
    this.echelle = THREE.MathUtils.clamp(this.rayon / 188, 0.5, 1)
    const part = (c: string) => (comptes[c] ?? 0) / Math.max(1, total)
    this.rayonCentre = this.rayon * THREE.MathUtils.clamp(Math.sqrt(part(CENTRE)), 0.27, 0.4)
    this.limite = this.rayon * 0.93
    this.graine = alea.entier(9000)

    // ouverture de chaque secteur : proportionnelle aux souvenirs, avec un minimum pour exister
    const parts = COURONNE.map(c => Math.max(0.055, Math.pow(part(c), 0.75)))
    const somme = parts.reduce((a, b) => a + b, 0)
    let a = -Math.PI / 2 - (parts[0] / somme) * Math.PI
    COURONNE.forEach((comp, i) => {
      const large = (parts[i] / somme) * Math.PI * 2
      const milieu = a + large / 2
      const r = melange(this.rayonCentre, this.limite, 0.52)
      this.secteurs.push({ comp, debut: a, fin: a + large, milieu, ancre: new THREE.Vector3(Math.cos(milieu) * r, 0, Math.sin(milieu) * r) })
      a += large
    })
    const al = this.secteur('alertes').ancre
    this.lave = { x: al.x, z: al.z, y: 2.3, r: arene?.lac ?? 11 * this.echelle }
    this.entree = Math.atan2(-al.z, -al.x)
    this.braise = u.uBraise.value.set(al.x, al.z, this.lave.y, arene?.lac ?? 0)

    // grille de hauteurs : la même sert au maillage et aux collisions
    this.etendue = this.rayon * 1.12
    this.pas = 1.5
    this.n = Math.ceil((this.etendue * 2) / this.pas) + 1
    this.h = new Float32Array(this.n * this.n)
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.h[j * this.n + i] = this.brut(i * this.pas - this.etendue, j * this.pas - this.etendue)
    for (const s of this.secteurs) s.ancre.y = this.hauteur(s.ancre.x, s.ancre.z)

    const T = 640
    const d = new Uint16Array(T * T * 4)
    const t = new Uint8Array(T * T * 4)
    const couleurs = BIOMES.map(b => new THREE.Color(regionColor(b)))
    const demi = THREE.DataUtils.toHalfFloat
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const x = ((i + 0.5) / T) * 2 * this.etendue - this.etendue
      const z = ((j + 0.5) / T) * 2 * this.etendue - this.etendue
      const k = (j * T + i) * 4
      const h = this.hauteur(x, z)
      const w = this.peser(x, z)
      const dLave = Math.hypot(x - this.lave.x, z - this.lave.z)
      const herbe = lisse(NIVEAU_EAU, NIVEAU_EAU + 0.7, h) * (1 - 0.85 * w[BIOMES.indexOf('archives')]) * (1 - 0.7 * w[BIOMES.indexOf('alertes')]) * (arene ? lisse(arene.bord - 3, arene.bord + 4, dLave) : lisse(this.lave.r + 1, this.lave.r + 9, dLave))
      d[k] = demi(h); d[k + 1] = demi(this.sillonSigne(x, z)); d[k + 2] = demi(herbe); d[k + 3] = demi(1)
      let r = 0, v = 0, b = 0
      w.forEach((p, q) => { r += couleurs[q].r * p; v += couleurs[q].g * p; b += couleurs[q].b * p })
      t[k] = r * 255; t[k + 1] = v * 255; t[k + 2] = b * 255; t[k + 3] = 255
    }
    const tex = (donnees: Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, type: THREE.TextureDataType) => {
      const x = new THREE.DataTexture(donnees, T, T, THREE.RGBAFormat, type)
      x.minFilter = x.magFilter = THREE.LinearFilter
      x.needsUpdate = true
      this.jetables.push(x)
      return x
    }
    this.carte = tex(d, THREE.HalfFloatType)
    this.teintes = tex(t, THREE.UnsignedByteType)
    this.lueurs = tex(new Uint8Array(T * T * 4), THREE.UnsignedByteType)

    this.construire(u)
  }

  secteur(comp: string) { return this.secteurs.find(s => s.comp === comp)! }

  /** Rayon sans végétation ni créature autour de la lave. */
  get vide() { return this.arene?.bord ?? this.lave.r }
  /** Distance du centre de la lave à sa rive : elle avance quand le niveau monte. */
  get rive() { return this.lave.r + this.uRive.value }
  /** Change le niveau de la lave (arène seulement). */
  monterLave(y: number) {
    const a = this.arene
    if (!a) return
    this.lave.y = this.magma.position.y = y
    this.uRive.value = Math.max(0, (y - a.sol) / a.pente)
    this.braise.set(this.lave.x, this.lave.z, y, this.rive)
  }
  /** Altitude de la terrasse à `d` mètres du centre de la lave, lave comprise. */
  solArene(d: number) { const a = this.arene!; return Math.max(this.lave.y, a.sol + a.pente * (d - a.lac)) }

  /** Distance au sillon le plus proche, sans unité : 0 au fond, ~0.5 sur la crête. */
  private sillon(x: number, z: number) { return Math.abs(this.sillonSigne(x, z)) }
  private sillonSigne(x: number, z: number) {
    const g = this.graine
    const wx = bruit2(x * 0.019 + g, z * 0.019) * 15
    const wz = bruit2(x * 0.019, z * 0.019 + g + 40) * 15
    return bruit2((x + wx) / 25 + g, (z + wz) / 25)
  }

  /** Poids de chaque biome au point donné (somme = 1), frontières ondulantes. */
  private peser(x: number, z: number) {
    const w = this.poids.fill(0)
    const r = Math.hypot(x, z)
    const centre = 1 - lisse(this.rayonCentre - 5, this.rayonCentre + 5, r + bruit2(x * 0.05 + 7, z * 0.05) * 7)
    w[0] = centre
    if (centre >= 1) return w
    const th = Math.atan2(z, x) + (bruit2(x * 0.03, z * 0.03 + 90) * 11) / Math.max(r, 12)
    let somme = 0
    this.secteurs.forEach((s, i) => {
      // distance en mètres au bord du secteur, positive à l'intérieur
      const dedans = ((s.fin - s.debut) / 2 - Math.abs(ecartAngle(th, s.milieu))) * r
      const p = lisse(-6, 6, dedans)
      w[i + 1] = p
      somme += p
    })
    for (let i = 1; i < w.length; i++) w[i] = (w[i] / Math.max(somme, 1e-4)) * (1 - centre)
    return w
  }

  biome(x: number, z: number): string {
    const w = this.peser(x, z)
    let m = 0
    for (let i = 1; i < w.length; i++) if (w[i] > w[m]) m = i
    return BIOMES[m]
  }

  /** Écart latéral (m) à la rivière des Épisodes, à distance r du centre. */
  lateralRiviere(x: number, z: number) {
    const r = Math.hypot(x, z)
    return ecartAngle(Math.atan2(z, x), this.secteur('episodes').milieu) * r - 8 * Math.sin(r * 0.07) * this.echelle
  }

  private brut(x: number, z: number): number {
    const r = Math.hypot(x, z)
    const w = this.peser(x, z)
    const p = (c: string) => w[BIOMES.indexOf(c)]
    let base = 0
    let amp = 0
    w.forEach((v, i) => { base += v * RELIEF[BIOMES[i]][0]; amp += v * RELIEF[BIOMES[i]][1] })
    const crete = lisse(0.015, 0.34, this.sillon(x, z))
    const ample = 5.5 * (1 - 0.6 * (p('episodes') + p('environnement') + p('archives') + p(CENTRE)))
    let h = base + fbm2(x * 0.014 + this.graine, z * 0.014, 4) * ample + crete * amp

    // gradins : fins pour le Savoir-faire (lamelles du cervelet), massifs pour les Décisions
    const gradins = (v: number, m: number) => (Math.floor(v / m) + lisse(0.5, 0.95, v / m - Math.floor(v / m))) * m
    h = melange(h, gradins(h, 1.5), p('savoir_faire') * 0.9)
    h = melange(h, gradins(h, 3.6), p('decisions') * 0.8)

    // rivière des Épisodes
    if (r > this.rayonCentre * 0.8) {
      const lit = lisse(3.2, 11, Math.abs(this.lateralRiviere(x, z)))
      h = melange(h, melange(-1.1, h, lit), lisse(this.rayonCentre * 0.8, this.rayonCentre + 8, r) * lisse(0.3, 0.8, p('episodes')))
    }
    // caldeira des Alertes
    const k = this.echelle
    const dl = Math.hypot(x - this.lave.x, z - this.lave.z)
    const A = this.arene
    if (A && dl < A.bord) {
      // arène : fond du lac, terrasse, puis rebord déchiqueté qui s'ouvre dans l'axe de l'entrée
      const ecart = Math.abs(ecartAngle(Math.atan2(z - this.lave.z, x - this.lave.x), this.entree)), col = lisse(0.4, 0.15, ecart)
      const crete = melange(1.5 + 1.2 * fbm2(x * 0.11 + this.graine, z * 0.11, 3), 0.3, col) * Math.exp(-(((dl - A.rayon - 4) / 2.6) ** 2))
      const terrasse = melange(0.9, A.sol + A.pente * (dl - A.lac), lisse(A.lac - 2.4, A.lac, dl)) + crete
      h = melange(terrasse, h, lisse(A.rayon + 3, A.bord, dl))
    } else if (!A) {
      h += 9 * k * Math.exp(-(((dl - 18 * k) / (6 * k)) ** 2))
      h = melange(1.2, h, lisse(8 * k, 16 * k, dl))
    }
    // promontoire des Croyances
    const c = this.secteur('croyances').ancre
    h = melange(12, h, lisse(8 * k, 24 * k, Math.hypot(x - c.x, z - c.z)))
    // clairière centrale
    h = melange(5, h, lisse(this.rayonCentre * 0.55, this.rayonCentre * 0.95, r))
    // paroi du crâne
    return h + 24 * lisse(this.rayon * 0.9, this.rayon * 1.1, r)
  }

  /** Altitude du sol, interpolée exactement comme le maillage affiché. */
  hauteur(x: number, z: number): number {
    const m = this.n - 1.001
    const fx = Math.min(m, Math.max(0, (x + this.etendue) / this.pas))
    const fz = Math.min(m, Math.max(0, (z + this.etendue) / this.pas))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.n + i
    const a = this.h[k], b = this.h[k + 1], c = this.h[k + this.n], d = this.h[k + this.n + 1]
    // deux triangles par maille, diagonale b-c
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
  }

  normale(x: number, z: number, out: THREE.Vector3) {
    const e = 1.2
    return out.set(this.hauteur(x - e, z) - this.hauteur(x + e, z), 2 * e, this.hauteur(x, z - e) - this.hauteur(x, z + e)).normalize()
  }

  /** Raideur du sol : 0 à plat, 1 à 45°. */
  raideur(x: number, z: number) {
    const e = 1.4
    return Math.hypot(this.hauteur(x + e, z) - this.hauteur(x - e, z), this.hauteur(x, z + e) - this.hauteur(x, z - e)) / (2 * e)
  }

  /** Cuit les ombres portées par la lune : relief d'abord, puis arbres et rochers. */
  ombrer(objets: { x: number; z: number; h: number; r: number; f: number }[]) {
    const T = this.carte.image.width, d = this.carte.image.data as unknown as Uint16Array, M = T >> 1
    const lum = new Float32Array(M * M).fill(1), pas = (2 * this.etendue) / M
    const hz = Math.hypot(LUNE.x, LUNE.z), dx = LUNE.x / hz, dz = LUNE.z / hz, pente = LUNE.y / hz
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = (i + 0.5) * pas - this.etendue, z = (j + 0.5) * pas - this.etendue, h = this.hauteur(x, z) + 0.3
      let o = 0
      // le pas s'allonge avec la distance : net au pied, flou au loin
      for (let q = 1.5, n = 0; n < 12 && q < 60; n++, q *= 1.36) o = Math.max(o, (this.hauteur(x + dx * q, z + dz * q) - h - pente * q) / (0.5 + q * 0.07))
      lum[j * M + i] = 1 - 0.82 * Math.min(1, Math.max(0, o))
    }
    for (const b of objets) {
      // tache douce au pied, houppier projeté à l'opposé de la lune
      for (const [cx, cz, r, f] of [[b.x, b.z, b.r * 0.35 + 0.6, 0.55], [b.x - (dx * b.h) / pente, b.z - (dz * b.h) / pente, b.r, b.f]]) {
        const i0 = Math.floor((cx - r + this.etendue) / pas), i1 = Math.ceil((cx + r + this.etendue) / pas), j0 = Math.floor((cz - r + this.etendue) / pas), j1 = Math.ceil((cz + r + this.etendue) / pas)
        for (let j = Math.max(0, j0); j <= Math.min(M - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(M - 1, i1); i++) {
          const e = Math.hypot((i + 0.5) * pas - this.etendue - cx, (j + 0.5) * pas - this.etendue - cz) / r
          if (e < 1) lum[j * M + i] *= 1 - f * (1 - e * e)
        }
      }
    }
    // deux passes de flou : la grille de calcul ne doit pas se voir
    for (let passe = 0; passe < 2; passe++) for (const [di, dj] of [[1, 0], [0, M]]) {
      const src = lum.slice()
      for (let k = di + dj; k < M * M - di - dj; k++) lum[k] = src[k] * 0.5 + (src[k - di - dj] + src[k + di + dj]) * 0.25
    }
    const L = (i: number, j: number) => lum[Math.min(M - 1, Math.max(0, j)) * M + Math.min(M - 1, Math.max(0, i))]
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const fx = i / 2 - 0.25, fz = j / 2 - 0.25, a = Math.floor(fx), b = Math.floor(fz), p = fx - a, q = fz - b
      d[(j * T + i) * 4 + 3] = THREE.DataUtils.toHalfFloat(melange(melange(L(a, b), L(a + 1, b), p), melange(L(a, b + 1), L(a + 1, b + 1), p), q))
    }
    this.carte.needsUpdate = true
  }

  /** Répand au sol la lumière d'une plante. */
  eclairerSol(x: number, z: number, r: number, c: THREE.Color, f: number) {
    const T = this.lueurs.image.width, d = this.lueurs.image.data as unknown as Uint8Array, pas = (2 * this.etendue) / T
    const ci = (x + this.etendue) / pas, cj = (z + this.etendue) / pas, R = r / pas
    for (let j = Math.max(0, Math.floor(cj - R)); j <= Math.min(T - 1, Math.ceil(cj + R)); j++) for (let i = Math.max(0, Math.floor(ci - R)); i <= Math.min(T - 1, Math.ceil(ci + R)); i++) {
      const e = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) / R
      if (e >= 1) continue
      const k = (j * T + i) * 4, v = f * (1 - e) * (1 - e) * 255
      d[k] = Math.min(255, d[k] + c.r * v)
      d[k + 1] = Math.min(255, d[k + 1] + c.g * v)
      d[k + 2] = Math.min(255, d[k + 2] + c.b * v)
    }
    this.lueurs.needsUpdate = true
  }

  private construire(u: UniformesMonde) {
    const ar = this.arene
    const mat = new THREE.ShaderMaterial({
      defines: ar ? { ARENE: '' } : {},
      uniforms: {
        ...u, uCarte: { value: this.carte }, uTeintes: { value: this.teintes }, uLueurs: { value: this.lueurs }, uEtendue: { value: this.etendue },
        ...(ar ? { uArene: { value: new THREE.Vector4(this.lave.x, this.lave.z, ar.lac, ar.rayon) }, uGlas: this.pouls, uRive: this.uRive } : {}),
      },
      vertexShader: /* glsl */`
        varying vec3 vMonde, vN;
        void main() { vMonde = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform sampler2D uCarte, uTeintes, uLueurs; uniform float uEtendue;
        #ifdef ARENE
          uniform vec4 uArene; uniform float uGlas, uRive;
        #endif
        varying vec3 vMonde, vN;
        void main() {
          vec2 uv = (vMonde.xz + uEtendue) / (2.0 * uEtendue);
          float m1 = 1.0 / (2.0 * uEtendue);
          vec4 k = texture2D(uCarte, uv);
          vec3 teinte = texture2D(uTeintes, uv).rgb, n = normalize(vN), w = axes(n), pente = vec3(0.0);
          float terre = bruitSol(vMonde.xz * 0.16 + 4.0);
          // deux tailles de replis : des bourrelets de 70 cm, puis un grain de 15 cm
          vec4 gros = repli(vMonde * 0.047, w, 0.24 + 0.30 * terre, pente), fin = repli(vMonde * 0.21 + 0.3, w, 0.36, pente);
          float g2 = fin.b, grain = gros.b * 0.5 + fin.b * 0.5;
          n = normalize(n + pente);
          float creux = smoothstep(0.0, 0.24, abs(k.g));                  // ombre au fond des sillons
          vec3 sol = mix(vec3(0.010, 0.017, 0.034), teinte * 0.060, 0.30 + 0.45 * terre) * (0.42 + 1.0 * grain * grain);
          // l'ombre coupe la lune, pas la clarté du ciel
          vec3 lumiere = mix(mix(vec3(0.08, 0.11, 0.20), vec3(0.24, 0.36, 0.58), n.y * 0.5 + 0.5), eclairer(n), k.a);
          vec2 dj = vMonde.xz - uJoueur.xz; float hj = uJoueur.y - vMonde.y;
          lumiere *= 1.0 - 0.72 * smoothstep(0.62 + hj * 0.1, 0.12, length(dj)) * smoothstep(5.0, 0.0, hj) * step(-0.6, hj);
          vec3 c = sol * lumiere * (0.45 + 0.55 * creux);
          // surface humide : un reflet de lune accroche les bourrelets
          vec3 vue = normalize(cameraPosition - vMonde);
          c += vec3(0.60, 0.78, 1.0) * pow(max(0.0, dot(n, normalize(uLune + vue))), 30.0) * 0.055 * k.a * grain;
          // plaques de mousse luminescente
          float mousse = smoothstep(0.62, 0.84, bruitSol(vMonde.xz * 0.36 + 9.0) * 0.78 + grain * 0.22) * max(0.0, n.y);
          c += teinte * mousse * smoothstep(0.25, 0.75, g2) * 0.085 * (0.8 + 0.2 * sin(uTemps * 0.7 + vMonde.x * 0.2));
          // axones : une veine fine court au fond de chaque sillon, parcourue d'influx
          vec2 gr = vec2(texture2D(uCarte, uv + vec2(m1, 0.0)).g, texture2D(uCarte, uv + vec2(0.0, m1)).g) - k.g;
          float dv = abs(k.g) / max(length(gr), 0.006) + (0.6 - g2) * 0.02;
          float veine = exp(-dv * dv * 60.0), coeur = exp(-dv * dv * 700.0), aura = exp(-dv * 1.1);
          float onde = fract((vMonde.x * 0.6 + vMonde.z) * 0.026 - uTemps * 0.10);
          float influx = exp(-pow(abs(onde - 0.5) * 9.0, 2.0));
          float sec = smoothstep(${NIVEAU_EAU.toFixed(1)}, ${(NIVEAU_EAU + 0.5).toFixed(1)}, vMonde.y);
          c += (teinte * (veine * (0.16 + 1.3 * influx) + aura * (0.018 + 0.16 * influx)) + (teinte + 0.25) * coeur * (0.30 + 1.5 * influx)) * sec;
          // lumière des plantes et des pas
          c += texture2D(uLueurs, uv).rgb * (0.22 + 0.5 * grain) * max(0.2, n.y) * 0.45;
          #ifdef ARENE
            // dalle de basalte : braise au fond des fissures près de la lave, cercles gravés comme sur une cloche
            vec2 da = vMonde.xz - uArene.xy; float ra = length(da), dalle = smoothstep(uArene.w + 4.0, uArene.w + 0.4, ra);
            if (dalle > 0.001) {
              float bordLave = exp(-max(0.0, ra - uArene.z - uRive) * 0.24), an = atan(da.y, da.x);
              vec4 r1 = texture2D(uReplis, vMonde.xz * 0.036 + 0.2), r2 = texture2D(uReplis, vMonde.zx * 0.13);
              float fissure = smoothstep(0.26, 0.03, r1.b), fine = smoothstep(0.30, 0.05, r2.b);
              vec3 nb = normalize(vec3((r1.x - 0.5) * 0.9 + (r2.x - 0.5) * 0.6, 1.0, (r1.y - 0.5) * 0.9 + (r2.y - 0.5) * 0.6));
              vec3 b = vec3(0.019, 0.021, 0.027) * (0.35 + 0.8 * r1.b + 0.5 * r2.b) * (mix(vec3(0.16, 0.22, 0.36), eclairer(nb), k.a));
              b += vec3(0.60, 0.78, 1.0) * pow(max(0.0, dot(nb, normalize(uLune + vue))), 42.0) * 0.10 * k.a;
              // gravure : trois doubles cercles, et des crans entre les deux derniers
              float q = (ra - uArene.z) / (uArene.w - uArene.z), g = 0.0;
              g = max(g, smoothstep(0.10, 0.05, abs(abs(ra - uArene.z - 5.2) - 0.22)));
              g = max(g, smoothstep(0.10, 0.05, abs(abs(ra - uArene.w + 4.4) - 0.22)));
              g = max(g, smoothstep(0.12, 0.05, abs(ra - uArene.w + 0.8)));
              float cran = abs(fract(an * 7.6394) - 0.5) * ra * 0.8225, entre = step(uArene.w - 4.0, ra) * step(ra, uArene.w - 1.1);   // 48 crans
              g = max(g, smoothstep(0.09, 0.04, cran) * entre * step(0.42, fract(an * 1.9099 + 0.13)));
              g *= 0.35 + 0.65 * r2.b;
              b *= 1.0 - 0.7 * max(g, fissure);
              vec3 braise = vec3(1.20, 0.24, 0.035);
              b += braise * fissure * (0.035 + 1.5 * bordLave * (0.75 + 0.25 * sin(uTemps * 1.3 + ra))) + braise * fine * bordLave * 0.35 * terre;
              b += braise * g * (0.07 + 0.10 * bordLave + 1.1 * uGlas) + braise * bordLave * bordLave * 0.05 + braise * uGlas * 0.012;
              c = mix(c, b, dalle);
            }
          #endif
          // autour du joueur, la lumière court au fond des fentes du cortex
          float fente = smoothstep(0.36, 0.08, fin.b) + 0.5 * smoothstep(0.32, 0.06, gros.b), pres = lueurJoueur(vMonde);
          c += teinte * pasLumineux(vMonde) * (0.45 + 0.6 * fente);
          c += (teinte * 0.85 + uEclatJoueur * 0.15) * fente * pres * pres * 0.42;
          c += (teinte * 0.5 + uEclatJoueur * 0.5) * pres * max(0.0, n.y) * (0.4 + 0.6 * grain) * 0.085;
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    this.jetables.push(mat)

    // maillage découpé en dalles pour que la caméra n'en dessine qu'une partie
    const D = 32
    const nor = new THREE.Vector3()
    for (let J = 0; J < this.n - 1; J += D) for (let I = 0; I < this.n - 1; I += D) {
      const ni = Math.min(D, this.n - 1 - I), nj = Math.min(D, this.n - 1 - J)
      const cx = (I + ni / 2) * this.pas - this.etendue, cz = (J + nj / 2) * this.pas - this.etendue
      // une dalle n'est sautée que si son coin le plus proche est hors du monde, sinon l'horizon se troue
      if (Math.hypot(Math.max(0, Math.abs(cx) - (ni / 2) * this.pas), Math.max(0, Math.abs(cz) - (nj / 2) * this.pas)) > this.etendue) continue
      const pos = new Float32Array((ni + 1) * (nj + 1) * 3), no = new Float32Array(pos.length), idx: number[] = []
      for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
        const k = (j * (ni + 1) + i) * 3, x = (I + i) * this.pas - this.etendue, z = (J + j) * this.pas - this.etendue
        pos[k] = x; pos[k + 1] = this.h[(J + j) * this.n + I + i]; pos[k + 2] = z
        this.normale(x, z, nor).toArray(no, k)
        if (i < ni && j < nj) {
          const a = j * (ni + 1) + i, c = a + ni + 1
          idx.push(a, c, a + 1, a + 1, c, c + 1)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(no, 3))
      g.setIndex(idx)
      g.computeBoundingSphere()
      this.jetables.push(g)
      const m = new THREE.Mesh(g, mat)
      m.matrixAutoUpdate = false
      this.groupe.add(m)
    }
    this.magma = this.nappe(u, this.lave.r * 1.6, this.lave.y, this.lave.x, this.lave.z, true)
    this.groupe.add(this.nappe(u, this.rayon * 1.05, NIVEAU_EAU, 0, 0, false), this.magma)
  }

  /** Lave d'une arène, en cercles : chaque sommet connaît l'altitude de la pierre sous lui. */
  private pellicule(ar: Arene, x: number, z: number) {
    const A = 96, rs = [0, ar.lac * 0.6, ar.lac - 2.4, ar.lac - 1.6, ar.lac - 0.8], p: number[] = [], s: number[] = [], ix: number[] = []
    for (let r = ar.lac; r < ar.rayon - 4; r += 0.75) rs.push(r)
    rs.forEach((r, j) => {
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2, px = Math.cos(a) * r, pz = Math.sin(a) * r
        p.push(px, 0, pz)
        s.push(this.hauteur(x + px, z + pz))
        if (j && i < A) { const q = j * (A + 1) + i, o = q - A - 1; ix.push(o, o + 1, q, o + 1, q + 1, q) }
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('aSol', new THREE.Float32BufferAttribute(s, 1))
    g.setIndex(ix)
    return g
  }

  /** Eau mémorielle (Épisodes, Environnement) ou magma (Alertes). */
  private nappe(u: UniformesMonde, r: number, y: number, x: number, z: number, magma: boolean) {
    const ar = magma ? this.arene : null, g = ar ? this.pellicule(ar, x, z) : new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2)
    const mat = new THREE.ShaderMaterial({
      transparent: !magma,
      defines: ar ? { ARENE: '' } : {},
      uniforms: { ...u, uTeintes: { value: this.teintes }, uCarte: { value: this.carte }, uEtendue: { value: this.etendue }, uLac: { value: ar?.lac ?? 0 }, uRive: this.uRive, uGlas: this.pouls },
      vertexShader: /* glsl */`
        varying vec3 vMonde;
        #ifdef ARENE
          attribute float aSol; varying float vProf;
        #endif
        void main() {
          vec4 m = modelMatrix * vec4(position, 1.0);
          #ifdef ARENE
            vProf = m.y - aSol; m.y = max(m.y, aSol + 0.07); // près de la rive, elle lèche la pierre
          #endif
          vMonde = m.xyz; gl_Position = projectionMatrix * viewMatrix * m;
        }`,
      fragmentShader: magma ? /* glsl */`
        ${GLSL_MONDE}
        varying vec3 vMonde;
        #ifdef ARENE
          uniform float uLac, uRive, uGlas;
        #endif
        void main() {
          #ifdef ARENE
            // la rive ondule et respire ; au-delà, la pierre
            float bord = uLac + uRive + (bruitSol(vMonde.xz * 1.1) - 0.5) * 1.1 + (bruitSol(vMonde.zx * 4.0 + uTemps * 0.12) - 0.5) * 0.30 + 0.10 * sin(uTemps * 0.9 + vMonde.x * 0.6) - distance(vMonde.xz, uBraise.xy);
            if (bord < 0.0) discard;
          #endif
          // croûte sombre qui dérive, fissures incandescentes entre les plaques
          vec2 d = vec2(bruitSol(vMonde.xz * 0.25 + uTemps * 0.05), bruitSol(vMonde.xz * 0.25 - uTemps * 0.04 + 9.0)) - 0.5;
          float r = texture2D(uReplis, vMonde.xz * 0.021 + d * 0.030 + uTemps * vec2(0.0020, 0.0012)).b;
          float s = texture2D(uReplis, vMonde.zx * 0.074 + d * 0.050 - uTemps * 0.0026).b;
          float chaud = bruitSol(vMonde.xz * 0.13 + uTemps * 0.07);
          float f = smoothstep(0.50 + 0.30 * chaud, 0.06, r) * (0.55 + 0.75 * chaud) + smoothstep(0.42, 0.05, s) * 0.45 * chaud;
          vec3 c = vec3(0.050, 0.011, 0.008) * (0.35 + s) + vec3(1.15, 0.20, 0.025) * f + vec3(0.90, 0.62, 0.20) * f * f * f * 0.55;
          #ifdef ARENE
            c += vec3(1.30, 0.34, 0.05) * (exp(-bord * 5.0) * 1.1 + exp(-bord * 1.1) * 0.16) + vec3(0.9, 0.2, 0.03) * uGlas * (0.25 + f) * 0.5;
          #endif
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }` : /* glsl */`
        ${GLSL_MONDE}
        uniform sampler2D uTeintes, uCarte; uniform samplerCube uCiel; uniform float uEtendue;
        varying vec3 vMonde;
        void main() {
          vec2 uv = (vMonde.xz + uEtendue) / (2.0 * uEtendue);
          float fond = texture2D(uCarte, uv).r, prof = vMonde.y - fond;
          if (prof < -0.4) discard;
          vec3 teinte = texture2D(uTeintes, uv).rgb;
          // deux trains de rides qui se croisent
          vec4 r1 = texture2D(uReplis, vMonde.xz * 0.036 + uTemps * vec2(0.007, 0.004)), r2 = texture2D(uReplis, vMonde.zx * 0.063 - uTemps * vec2(0.009, 0.004));
          float loin = distance(cameraPosition, vMonde);
          vec2 ride = (r1.xy - 0.5) * 0.30 + (r2.yx - 0.5) * 0.24;
          vec3 n = normalize(vec3(ride.x, 1.0, ride.y)), v = (cameraPosition - vMonde) / loin, r = reflect(-v, n);
          r.y = abs(r.y) + 0.02;
          float fr = 0.07 + 0.93 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.2);
          vec3 fondEau = teinte * 0.030 + vec3(0.002, 0.008, 0.018);
          vec3 c = mix(fondEau, textureCube(uCiel, r).rgb * 1.15 + teinte * 0.015, fr);     // la voûte et ses aurores
          c += vec3(0.85, 0.93, 1.0) * pow(max(0.0, dot(normalize(r), uLune)), 340.0) * 0.9; // sillage de la lune
          // plancton : il s'allume entre les rides, surtout au passage du joueur
          float maille = smoothstep(0.34, 0.06, r1.b) * 0.55 + smoothstep(0.34, 0.06, r2.b) * 0.45, banc = smoothstep(0.45, 0.85, bruitSol(vMonde.xz * 0.11 + uTemps * 0.03));
          c += teinte * maille * (0.05 + 0.30 * banc + 1.1 * lueurJoueur(vMonde)) * exp(-loin * 0.02);
          float rive = 1.0 - smoothstep(0.0, 0.34, prof + (r1.b - 0.6) * 0.22);
          c += teinte * rive * (0.16 + 0.34 * r2.b);
          c += teinte * pasLumineux(vec3(vMonde.x, uJoueur.y, vMonde.z)) * 0.6;
          gl_FragColor = vec4(brume(c, vMonde), mix(0.45, 0.94, smoothstep(0.0, 1.1, prof)) + 0.06 * fr);
        }`,
    })
    const m = new THREE.Mesh(g, mat)
    m.position.set(x, y, z)
    this.jetables.push(g, mat)
    return m
  }

  dispose() { for (const j of this.jetables) j.dispose() }
}
