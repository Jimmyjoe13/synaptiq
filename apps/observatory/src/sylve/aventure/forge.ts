/* Atelier de métal : plaques, cloches, anneaux et phalanges cousus dans un seul maillage, chaque sommet lié à un os rigide.
   Une armure de géant entière se dessine ainsi en un seul appel. Sert au Tocsin et à la cloche de défi. */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import { BRUIT, GLSL_ALTERATION } from './creatures-formes.ts'

/** Matières, lues par le shader. NOIR sert à boucher le fond d'un casque. */
export const ACIER = 0, BRONZE = 1, PORCELAINE = 2, BRAISE = 3, NOIR = 4

/** Écrit le point (u, v) de la surface et rend sa distance au bord, en mètres : c'est là que le métal s'use. */
type Point = (u: number, v: number, q: THREE.Vector3) => number
const pas = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n)
/** Colonnes serrées près des bords : le biseau d'une plaque n'a besoin que de quelques sommets. */
const SERRE = [0, 0.03, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 0.97, 1]

export interface OptionsPlaque {
  haut: number
  large(v: number): number // demi-largeur, de bas (0) en haut (1)
  rayon: number // courbure : l'axe passe à `rayon` mètres derrière la plaque
  galbe?(v: number): number // avancée
  arete?: number // ligne saillante au milieu
  epais?: number
  bas?(u: number): number // découpe du bord inférieur, u de -1 à 1
  sommet?(u: number): number
}

export class Forge {
  private p: number[] = []
  private n: number[] = []
  private d: number[] = []
  private uv: number[] = []
  private o: number[] = []
  private ix: number[] = []
  private os = 0
  private zone = 0
  private matiere = ACIER
  private graine = 0
  private hauteur: number | null = null // coordonnée v écrite telle quelle (hauteur sur une cloche)
  private place = new THREE.Matrix4()

  /** Os et zone d'impact des prochaines pièces. */
  sur(os: number, zone: number) { this.os = os; this.zone = zone; return this }
  en(matiere: number) { this.matiere = matiere; return this }
  /** Place de la prochaine pièce dans le repère de son os : position, angles (ordre ZYX) et échelle. */
  a(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, e: number | THREE.Vector3 = 1) {
    this.place.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')), typeof e === 'number' ? new THREE.Vector3(e, e, e) : e)
    return this
  }

  /** Surface paramétrée. `ferme` : la première et la dernière colonne se rejoignent. `trou` : carreaux laissés vides. */
  nappe(us: readonly number[], vs: readonly number[], f: Point, o: { ferme?: boolean; trou?(u: number, v: number): boolean } = {}) {
    const b = this.p.length / 3, L = us.length, q = new THREE.Vector3(), g = (++this.graine * 0.618034) % 1, P: number[] = []
    for (const v of vs) for (const u of us) {
      this.hauteur = null
      const de = f(u, v, q)
      q.applyMatrix4(this.place)
      P.push(q.x, q.y, q.z)
      this.d.push(de, this.matiere, this.zone, g)
      this.uv.push(u, this.hauteur ?? v)
      this.o.push(this.os)
    }
    const N = new Float32Array(P.length), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3()
    const triangle = (i: number, j: number, k: number) => {
      A.fromArray(P, i * 3); B.fromArray(P, j * 3).sub(A); C.fromArray(P, k * 3).sub(A)
      B.cross(C)
      for (const s of [i, j, k]) { N[s * 3] += B.x; N[s * 3 + 1] += B.y; N[s * 3 + 2] += B.z }
      this.ix.push(b + i, b + j, b + k)
    }
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < L - 1; i++) {
      if (o.trou?.((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue
      const s = j * L + i
      triangle(s, s + 1, s + L)
      triangle(s + 1, s + L + 1, s + L)
    }
    // la couture d'une forme fermée ne doit pas se voir
    if (o.ferme) for (let j = 0; j < vs.length; j++) for (let c = 0; c < 3; c++) { const i = (j * L) * 3 + c, k = (j * L + L - 1) * 3 + c; N[i] = N[k] = N[i] + N[k] }
    for (let i = 0; i < N.length; i += 3) { A.fromArray(N, i); if (A.lengthSq() < 1e-12) A.set(0, 1, 0); A.normalize().toArray(N, i) }
    this.p.push(...P)
    this.n.push(...N)
    return this
  }

  /** Plaque d'armure bombée, aux bords biseautés. Elle monte selon Y et regarde vers +Z. */
  plaque(o: OptionsPlaque) {
    const e = o.epais ?? 0.12
    return this.nappe(SERRE, SERRE, (u, v, q) => {
      const U = u * 2 - 1, L = Math.max(0.01, o.large(v)), a = (U * L) / o.rayon
      const de = Math.min((1 - Math.abs(U)) * L, v * o.haut, (1 - v) * o.haut), bis = 1 - Math.min(1, de / (e * 1.1))
      const r = o.rayon + (o.galbe?.(v) ?? 0) + (o.arete ?? 0) * (1 - Math.abs(U)) - e * bis * bis
      q.set(Math.sin(a) * r, v * o.haut + (o.bas?.(U) ?? 0) * (1 - v) + (o.sommet?.(U) ?? 0) * v, Math.cos(a) * r - o.rayon)
      return de
    })
  }
  /** Solide de révolution autour de Y. Profil : [rayon, hauteur], de bas en haut. */
  tour(profil: readonly (readonly [number, number])[], n = 24) {
    const m = profil.length - 1, y0 = profil[0][1], h = Math.max(1e-3, Math.max(...profil.map(p => p[1])) - y0)
    return this.nappe(pas(n), pas(m), (u, v, q) => {
      const [r, y] = profil[Math.round(v * m)], a = u * Math.PI * 2
      q.set(Math.sin(a) * r, y, Math.cos(a) * r)
      this.hauteur = (y - y0) / h
      return Math.abs(y - y0)
    }, { ferme: true })
  }
  /** Tore, ou arc de tore, dans le plan XY. */
  tore(R: number, r: number, n = 48, m = 8, de = 0, a = Math.PI * 2) {
    return this.nappe(pas(n), pas(m), (u, v, q) => {
      const t = de + (a - de) * u, w = v * Math.PI * 2, d = R + Math.cos(w) * r
      q.set(Math.cos(t) * d, Math.sin(t) * d, Math.sin(w) * r)
      return 1
    }, { ferme: a - de > 6.28 })
  }
  /** Bloc aux angles doux, de section carrée arrondie, étiré selon Z. Profil : [z, échelle]. */
  bloc(profil: readonly (readonly [number, number])[], large: number, haut: number, n = 16, carre = 0.5) {
    const m = profil.length - 1, z0 = profil[0][0], z1 = profil[m][0], doux = (x: number) => Math.sign(x) * Math.abs(x) ** carre
    return this.nappe(pas(n), pas(m), (u, v, q) => {
      const [z, e] = profil[Math.round(v * m)], a = u * Math.PI * 2
      q.set(doux(Math.cos(a)) * large * e, doux(Math.sin(a)) * haut * e, z)
      return Math.min(z - z0, z1 - z)
    }, { ferme: true })
  }

  coudre() {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n)
    g.setAttribute('position', f(this.p, 3))
    g.setAttribute('normal', f(this.n, 3))
    g.setAttribute('aD', f(this.d, 4))
    g.setAttribute('uv', f(this.uv, 2))
    g.setAttribute('aOs', f(this.o, 1))
    g.setIndex(this.ix)
    return g
  }
}

/** Ce qui fait vivre le métal. */
export interface UniformesAirain extends Record<string, THREE.IUniform> {
  uOs: THREE.IUniform<Float32Array> // trois lignes de matrice par os
  uChoc: THREE.IUniform<THREE.Vector4> // éclat d'un coup reçu : corps, cloche, main gauche, main droite
  uEl: THREE.IUniform<number> // altération en cours, voir NUM_ELEMENT
  uRage: THREE.IUniform<number> // braise dans les fentes de l'acier
  uPouls: THREE.IUniform<number> // la cloche vient de sonner
  uOuvert: THREE.IUniform<number> // la cloche est à nu
  uFele: THREE.IUniform<number> // fêlure du bronze
  uPaix: THREE.IUniform<number> // la braise devient or
  uYeux: THREE.IUniform<number>
}
export const uniformesAirain = (os: number): UniformesAirain => ({
  uOs: { value: new Float32Array(os * 12) }, uChoc: { value: new THREE.Vector4() }, uEl: { value: 0 }, uRage: { value: 0 }, uPouls: { value: 0 },
  uOuvert: { value: 0 }, uFele: { value: 0 }, uPaix: { value: 0 }, uYeux: { value: 1 },
})
/** Recopie la matrice d'un os dans l'uniforme. */
export function ecrireOs(t: Float32Array, i: number, m: THREE.Matrix4) {
  const e = m.elements, k = i * 12
  t[k] = e[0]; t[k + 1] = e[4]; t[k + 2] = e[8]; t[k + 3] = e[12]
  t[k + 4] = e[1]; t[k + 5] = e[5]; t[k + 6] = e[9]; t[k + 7] = e[13]
  t[k + 8] = e[2]; t[k + 9] = e[6]; t[k + 10] = e[10]; t[k + 11] = e[14]
}

/** Acier sombre aux bords usés, bronze gravé, porcelaine et braise, avec le ciel et la lave pour reflets. */
export function matAirain(u: UniformesMonde, a: UniformesAirain) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: { NB: a.uOs.value.length / 4 },
    uniforms: { ...u, ...a },
    vertexShader: /* glsl */`
      attribute vec4 aD; attribute float aOs;
      uniform vec4 uOs[NB];
      varying vec3 vMonde, vL, vNl; varying vec2 vUv; varying vec4 vD; flat varying mat3 vR;
      void main() {
        int i = int(aOs + 0.5) * 3;
        vec4 a = uOs[i], b = uOs[i + 1], c = uOs[i + 2], p = vec4(position, 1.0);
        vMonde = vec3(dot(a, p), dot(b, p), dot(c, p));
        vR = mat3(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z);
        vL = position; vNl = normal; vUv = uv; vD = aD;
        gl_Position = projectionMatrix * viewMatrix * vec4(vMonde, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      ${GLSL_ALTERATION}
      uniform samplerCube uCiel; uniform vec4 uChoc; uniform float uEl, uRage, uPouls, uOuvert, uFele, uPaix, uYeux;
      varying vec3 vMonde, vL, vNl; varying vec2 vUv; varying vec4 vD; flat varying mat3 vR;
      // signes frappés dans le bronze : une écriture que personne ne lit plus
      float glyphe(vec2 p) {
        if (p.y < 0.0 || p.y > 1.0) return 0.0;
        float i = floor(p.x), x = fract(p.x), h = h21(vec2(i, 3.7)), k = h21(vec2(i, 9.1)), g = 0.0;
        if (h < 0.10 || x < 0.10 || x > 0.90) return 0.0;
        g = max(g, step(0.22, k) * smoothstep(0.11, 0.05, abs(x - 0.28)));
        g = max(g, step(0.40, h) * smoothstep(0.11, 0.05, abs(x - 0.72)) * step(0.3 * k, p.y));
        g = max(g, smoothstep(0.13, 0.06, abs(p.y - 0.15 - 0.7 * fract(h * 7.0))) * step(0.2, x) * step(x, 0.8));
        g = max(g, step(0.55, k) * smoothstep(0.13, 0.06, abs(p.y - 0.15 - 0.7 * fract(k * 13.0))) * step(0.2, x) * step(x, 0.8));
        return g * smoothstep(0.0, 0.08, p.y) * smoothstep(1.0, 0.92, p.y);
      }
      void main() {
        // ce qui passe juste devant la caméra se dissout en trame
        if (distance(vMonde, cameraPosition) < 0.9 + 2.6 * h21(floor(gl_FragCoord.xy))) discard;
        float de = vD.x, mat = vD.y, zone = vD.z, g = vD.w;
        vec3 nl = normalize(vNl), v = normalize(cameraPosition - vMonde), pente = vec3(0.0);
        vec3 w = axes(nl);
        vec4 r = repli(vL * 0.62 + g * 9.0, w, mat > 1.5 && mat < 2.5 ? 0.02 : mat > 0.5 ? 0.07 : 0.10, pente), R = repli(vL * 0.19 + g * 5.0, w, mat < 0.5 ? 0.09 : 0.03, pente);
        vec3 n = normalize(vR * normalize(nl + pente)); if (dot(n, v) < 0.0) n = -n;
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0), h = max(0.0, dot(n, normalize(v + uLune)));
        vec3 re = reflect(-v, n), ciel = textureCube(uCiel, re).rgb, lum = eclairer(n), feu = lueurBraise(vMonde, n);
        vec3 sourd = feu * (0.10 + 0.55 * pow(max(0.0, -re.y), 2.0)); // reflet de la lave
        vec3 braise = mix(vec3(1.25, 0.25, 0.035), vec3(1.05, 0.80, 0.42), uPaix);
        vec3 c;
        if (mat < 0.5) {
          // acier presque noir : filet de bronze, bords polis par les chocs, braise au fond des fentes
          float usure = smoothstep(0.085, 0.0, de + (r.b - 0.5) * 0.10), filet = smoothstep(0.020, 0.008, abs(de - 0.18) - 0.018);
          vec3 a = mix(vec3(0.016, 0.018, 0.025), vec3(0.11, 0.12, 0.14), usure) * (0.45 + 0.8 * r.b), s = mix(vec3(0.55, 0.68, 0.92), vec3(0.80, 0.46, 0.19), filet);
          a = mix(a, vec3(0.16, 0.080, 0.026) * (0.4 + r.b), filet);
          c = a * (lum * 0.85 + feu * 2.0) + s * ((ciel * (0.10 + 0.90 * fr) + sourd * 0.8) * (0.45 + 0.7 * r.b) * (1.0 + 1.2 * usure) + (pow(h, 60.0) * 0.9 + pow(h, 10.0) * 0.06) * (0.35 + usure));
          float fente = smoothstep(0.30, 0.06, R.b), veine = smoothstep(0.42, 0.75, vn(vMonde * 0.9 - vec3(0.0, uTemps * 0.5, 0.0)));
          c *= 1.0 - 0.55 * fente;
          c += braise * fente * (0.03 + (0.35 + 0.65 * veine) * (1.10 * uRage + 0.8 * uPouls));
        } else if (mat < 1.5) {
          // bronze : vert-de-gris dans les creux, cercles et inscription gravés à hauteur fixe
          float vert = smoothstep(0.62, 0.25, r.b) * smoothstep(0.25, 0.7, vn(vL * 2.3 + g * 5.0) + 0.15), y = vUv.y, haut = zone > 0.5 && zone < 1.5 ? 1.0 : 0.0;
          float grave = 0.0, mots = 0.0;
          if (haut > 0.5) {
            for (int i = 0; i < 3; i++) { float f = i == 0 ? 0.17 : i == 1 ? 0.56 : 0.80; grave = max(grave, smoothstep(0.006, 0.002, abs(abs(y - f) - 0.012) - 0.002)); }
            mots = glyphe(vec2(vUv.x * 40.0, (y - 0.625) / 0.10)) + 0.8 * glyphe(vec2(vUv.x * 62.0 + 20.0, (y - 0.235) / 0.06));
            grave = max(grave, mots);
          }
          vec3 a = mix(vec3(0.30, 0.155, 0.050), vec3(0.055, 0.17, 0.14), vert * 0.75) * (0.30 + 1.0 * r.b) * (1.0 - 0.75 * grave), s = mix(vec3(1.0, 0.66, 0.32), vec3(0.35, 0.65, 0.55), vert * 0.6);
          c = a * (lum * 0.85 + feu * 2.0) + s * ((ciel * (0.22 + 0.78 * fr) + sourd * 1.3) * (0.45 + 0.8 * r.b) + pow(h, 34.0) * 0.8 + pow(h, 6.0) * 0.06) * (1.0 - 0.7 * grave);
          c += braise * mots * (0.10 + 1.6 * uPouls + 0.45 * uRage + 0.9 * uPaix) + braise * haut * (0.05 * uOuvert * (0.6 + 0.4 * sin(uTemps * 5.0)) + 0.16 * uPouls);
          // fêlure : elle part de la gueule et monte
          if (haut > 0.5 && uFele > 0.01) {
            float x = (vUv.x - 0.04) * 8.0 + (vn(vec3(y * 9.0, 1.0, 4.0)) - 0.5) * 1.1 + (vn(vec3(y * 31.0, 7.0, 2.0)) - 0.5) * 0.35, l = smoothstep(0.75 * uFele, 0.0, y);
            c = mix(c, braise * (2.0 + 1.2 * uPouls), smoothstep(0.085 * l + 0.004, 0.0, abs(x)) * step(0.001, l));
            c += braise * exp(-abs(x) * 7.0) * l * 0.35;
          }
        } else if (mat < 2.5) {
          // porcelaine : un éclat du masque de Higgs, blanc, avec un seul œil
          vec2 p = vec2((atan(vL.x, vL.z) + 0.42) * 0.75, vL.y - 0.60);
          float oeil = max(length(p * vec2(1.0, 1.0) + vec2(0.0, 0.075)) - 0.135, length(p - vec2(0.0, 0.075)) - 0.135), trou = smoothstep(0.012, -0.004, oeil);
          c = vec3(0.80, 0.82, 0.86) * (lum * 0.34 + 0.10 + feu * 0.7) + vec3(0.8, 0.9, 1.0) * (pow(h, 70.0) * 1.2 + fr * 0.2) + ciel * 0.12;
          float f = abs(vn(vL * 5.0 + 3.1) - 0.5) + 0.35 * abs(vn(vL * 13.0) - 0.5);
          c *= 1.0 - 0.8 * smoothstep(0.030, 0.0, f);
          c = mix(c, vec3(0.004) + braise * smoothstep(0.0, -0.07, oeil) * 2.2 * uYeux, trou);
          c *= 0.55 + 0.45 * smoothstep(0.0, 0.05, de);
        } else if (mat < 3.5) c = braise * (0.55 + 0.35 * r.b + 1.1 * uRage + 1.3 * uPouls) * uYeux * (0.85 + 0.15 * sin(uTemps * 3.0 + g * 40.0)) + 0.05 * uYeux;
        else c = vec3(0.0015, 0.001, 0.001);
        // le métal rougit là où il trempe dans la lave
        if (uBraise.w > 0.0 && mat < 1.5) {
          float t = exp(-max(0.0, vMonde.y - uBraise.z + (r.b - 0.5) * 0.35) * 2.3) * smoothstep(uBraise.w + 1.5, uBraise.w - 0.5, distance(vMonde.xz, uBraise.xy));
          c += vec3(1.25, 0.22, 0.03) * t * (0.7 + 0.8 * r.b) + vec3(0.9, 0.55, 0.2) * t * t * t * 0.6;
        }
        if (mat < 3.5) c = alteration(c, uEl, vMonde, n, fr);
        float choc = zone < 0.5 ? uChoc.x : zone < 1.5 ? uChoc.y : zone < 2.5 ? uChoc.z : uChoc.w;
        c += vec3(1.0, 0.90, 0.80) * choc * (0.14 + 0.45 * fr + 0.15 * r.b);
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}
