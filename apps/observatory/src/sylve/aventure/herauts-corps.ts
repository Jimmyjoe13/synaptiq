/* L'allure des hérauts de Higgs : laque noire, cape en lambeaux, masque de porcelaine lisse. Aucun modèle de plus :
   ce sont les corps du joueur, plus grands, sous d'autres matières. Chacun se reconnaît de loin à ce qu'il porte sur la tête. */
import * as THREE from 'three'
import { GLSL_MONDE, NB_PAS, type UniformesMonde } from '../commun'
import { Explorateur } from '../explorateur'
import type { Tenue } from './armes'
import { BRUIT, GLSL_ALTERATION } from './creatures-formes.ts'
import { HERAUTS } from './regles.ts'
import type { Heraut } from './types.ts'

export interface AllureHeraut { silhouette: string; arme: Tenue; etoffe: THREE.Color; eclat: THREE.Color; signal: THREE.Color; type: number }
export const ALLURES: Record<Heraut, AllureHeraut> = {
  bretteur: { silhouette: 'rodeur', arme: 'lame', etoffe: new THREE.Color(0.30, 0.02, 0.045), eclat: new THREE.Color(1.0, 0.13, 0.16), signal: new THREE.Color(1, 0.2, 0.24), type: 1 },
  bourreau: { silhouette: 'gardien', arme: 'hache', etoffe: new THREE.Color(0.10, 0.055, 0.03), eclat: new THREE.Color(1.0, 0.36, 0.06), signal: new THREE.Color(1, 0.28, 0.1), type: 2 },
  chantre: { silhouette: 'mage', arme: 'baton', etoffe: new THREE.Color(0.10, 0.03, 0.22), eclat: new THREE.Color(0.66, 0.30, 1.0), signal: new THREE.Color(1, 0.22, 0.46), type: 3 },
}

/** Ce que le combat fait varier sur un héraut. */
export interface UniformesHeraut {
  uDiss: { value: number } // 0 entier, 1 défait
  uRage: { value: number } // seconde moitié du duel
  uImpact: { value: number } // coup reçu
  uEl: { value: number } // altération en cours
  uFele: { value: number } // fêlures du masque
  uChant: { value: number } // le Chantre ouvre la bouche
  uAura: { value: number } // se prépare à frapper
}
export const uniformesHeraut = (): UniformesHeraut => ({ uDiss: { value: 0 }, uRage: { value: 0 }, uImpact: { value: 0 }, uEl: { value: 0 }, uFele: { value: 0 }, uChant: { value: 0 }, uAura: { value: 0 } })
const GLSL_HERAUT = 'uniform float uDiss, uRage, uImpact, uEl, uFele, uChant, uAura;'
/** Le corps se défait en cendres : bord incandescent, puis plus rien. `p` en mètres. */
const DISSOUDRE = /* glsl */`
  float cendre = vn(vMonde * 5.5) * 0.7 + vn(vMonde * 15.0) * 0.3, limite = uDiss * 1.15 - 0.06;
  if (uDiss > 0.0 && cendre < limite) discard;
  float ourlet = uDiss > 0.0 ? smoothstep(0.10, 0.0, cendre - limite) : 0.0;`

/** Corps : laque noire et acier, parcourus d'une lueur quand il s'emporte. */
function matCorps(u: UniformesMonde, h: UniformesHeraut) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...u, ...h, map: { value: null }, uEtoffe: { value: new THREE.Color() }, uEclat: { value: new THREE.Color() } },
    vertexShader: /* glsl */`
      #include <skinning_pars_vertex>
      varying vec3 vMonde, vN; varying vec2 vUv;
      void main() {
        vec3 objectNormal = normal, transformed = position;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        vec4 m = modelMatrix * vec4(transformed, 1.0);
        vMonde = m.xyz; vN = mat3(modelMatrix) * objectNormal; vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      ${GLSL_ALTERATION}
      ${GLSL_HERAUT}
      uniform sampler2D map; uniform vec3 uEtoffe, uEclat;
      varying vec3 vMonde, vN; varying vec2 vUv;
      void main() {
        ${DISSOUDRE}
        vec3 t = texture2D(map, vUv).rgb, v = normalize(cameraPosition - vMonde), n = normalize(vN);
        if (dot(n, v) < 0.0) n = -n;
        float l = dot(t, vec3(0.3, 0.59, 0.11)), s = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)), metal = smoothstep(0.20, 0.04, s);
        // étoffe presque noire, acier sombre : seuls les reflets dessinent l'armure
        vec3 c = mix(uEtoffe * (0.05 + 0.75 * l * l), vec3(0.055, 0.06, 0.075) * (0.25 + 1.5 * l), metal);
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), h = max(0.0, dot(n, normalize(v + uLune)));
        c *= eclairer(n) * 0.62;
        c += vec3(0.62, 0.78, 1.0) * (pow(h, 60.0) * 0.9 + pow(h, 12.0) * 0.10) * (0.25 + metal) + vec3(0.30, 0.42, 0.62) * fr * 0.34;
        // lueur d'attaque et de rage : elle monte le long du corps
        float veine = smoothstep(0.60, 0.80, vn(vMonde * vec3(6.0, 3.2, 6.0) - vec3(0.0, uTemps * (0.8 + uRage), 0.0)));
        c += uEclat * (fr * (0.16 + 0.5 * uAura + 0.35 * uRage) + veine * (0.75 * uRage + 0.55 * uAura));
        c = alteration(c, uEl, vMonde, n, fr);
        c += uEclat * ourlet * 2.6 + vec3(1.0, 0.95, 0.9) * uImpact * (0.22 + 0.5 * fr);
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Masque et parures : porcelaine (aMat 0), métal noir (1), lueur (2). Les traits sont peints dans le repère du visage. */
function matVisage(u: UniformesMonde, h: UniformesHeraut, type: number) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, defines: { TYPE: type },
    uniforms: { ...u, ...h, uEclat: { value: new THREE.Color() } },
    vertexShader: 'attribute float aMat; varying float vMat; varying vec3 vMonde, vN, vL; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vL = position; vMat = aMat; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * m; }',
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${BRUIT}
      ${GLSL_ALTERATION}
      ${GLSL_HERAUT}
      uniform vec3 uEclat; varying float vMat; varying vec3 vMonde, vN, vL;
      float fente(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
      void main() {
        ${DISSOUDRE}
        vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), h = max(0.0, dot(n, normalize(v + uLune)));
        vec3 c;
        if (vMat > 1.5) c = uEclat * (1.25 + 0.6 * uAura + 0.5 * uRage) + 0.08;
        else if (vMat > 0.5) c = vec3(0.045, 0.048, 0.060) * eclairer(n) * 0.6 + vec3(0.62, 0.78, 1.0) * (pow(h, 50.0) * 0.9 + fr * 0.22) + uEclat * fr * (0.12 + 0.5 * uAura);
        else {
          // porcelaine : blanche, douce, presque éclairée de l'intérieur
          vec2 p = vec2(abs(vL.x), vL.y - 0.44); vec2 q = vec2(vL.x, p.y);
          vec3 os = vec3(0.80, 0.82, 0.86) * (eclairer(n) * 0.34 + 0.10) + vec3(0.8, 0.9, 1.0) * (pow(h, 70.0) * 1.2 + fr * 0.16);
          float noir = 0.0, lueur = 0.0;
          #if TYPE == 1
            // le Bretteur : une moitié laquée, deux entailles obliques
            noir = smoothstep(-0.006, 0.006, q.x + 0.22 * q.y - 0.02);
            float y1 = fente(p, vec2(0.09, 0.005), vec2(0.27, 0.065), 0.013);
            lueur = smoothstep(0.012, -0.004, y1);
            os = mix(os, vec3(0.02, 0.02, 0.026) * eclairer(n) + vec3(0.62, 0.78, 1.0) * pow(h, 60.0) * 0.8, noir);
            os += uEclat * smoothstep(0.012, 0.0, abs(q.x + 0.22 * q.y - 0.02)) * 0.7;
          #elif TYPE == 2
            // le Bourreau : deux trous ronds d'où coule une larme noire, aucune bouche
            float o = length(p - vec2(0.17, 0.03)) - 0.062, l = fente(p, vec2(0.17, 0.0), vec2(0.15, -0.40), 0.016 + 0.012 * vn(vec3(p * 14.0, 2.0)));
            noir = max(smoothstep(0.010, -0.004, o), smoothstep(0.010, -0.004, l) * smoothstep(-0.42, -0.30, p.y));
            lueur = smoothstep(0.030, 0.0, length(p - vec2(0.17, 0.03)) - 0.006);
            os = mix(os, vec3(0.006), noir);
          #else
            // le Chantre : paupières closes, bouche grande ouverte sur une lumière
            float pl = abs(length(p - vec2(0.18, 0.10)) - 0.085) - 0.008; pl = p.y > 0.085 ? 1.0 : pl;
            vec2 b = (q - vec2(0.0, -0.27)) / vec2(0.075 + 0.02 * uChant, 0.085 + 0.065 * uChant);
            float bo = length(b) - 1.0;
            noir = max(smoothstep(0.010, 0.0, pl), smoothstep(0.08, -0.05, bo));
            lueur = smoothstep(-0.05, -0.85, bo) * (0.25 + 0.95 * uChant);
            os = mix(os, vec3(0.006), noir);
          #endif
          // fêlures : elles s'ouvrent à mesure que le duel avance
          float f = abs(vn(vL * 5.0 + 3.1) - 0.5) + 0.35 * abs(vn(vL * 12.0) - 0.5), trait = smoothstep(0.055 * uFele, 0.0, f - 0.012 * uFele) * step(0.01, uFele);
          os = mix(os, uEclat * 1.1, trait * (1.0 - noir * 0.6));
          c = os + uEclat * lueur * (1.7 + 1.2 * uAura + 0.8 * uRage) + lueur * 0.35;
        }
        c = alteration(c, uEl, vMonde, n, fr);
        c += uEclat * ourlet * 2.6 + vec3(1.0) * uImpact * 0.3;
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Masque et parure de tête, dans le repère de l'os « head » (le visage regarde vers +z, les yeux à 0,44). */
function formerVisage(h: Heraut): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], mat: number[] = []
  const ajouter = (g: THREE.BufferGeometry, m: number, lisse = false) => {
    const s = g.index ? g.toNonIndexed() : g
    if (!lisse) s.computeVertexNormals()
    pos.push(...(s.getAttribute('position').array as Float32Array)); nor.push(...(s.getAttribute('normal').array as Float32Array))
    for (let i = 0; i < s.getAttribute('position').count; i++) mat.push(m)
    g.dispose()
  }
  const Y = 0.44
  // coque : un ovale étiré, front haut, menton fin, à peine un nez
  const z = (x: number, y: number) => Math.sqrt(Math.max(0.02, 0.385 - x * x * 1.02 - y * y * 0.60)) + 0.05 * Math.exp(-((x / 0.05) ** 2)) * THREE.MathUtils.smoothstep(0.12 - y, 0, 0.22) * THREE.MathUtils.smoothstep(y + 0.22, 0, 0.06) + 0.03 * Math.exp(-(((y - 0.16) / 0.09) ** 2))
  const large = { bretteur: 0.40, bourreau: 0.46, chantre: 0.40 }[h], haut = { bretteur: 0.46, bourreau: 0.42, chantre: 0.50 }[h], bas = { bretteur: 0.62, bourreau: 0.52, chantre: 0.60 }[h]
  const N = 56, M = 12, v: number[] = [], ix: number[] = []
  for (let m = 0; m <= M; m++) for (let n = 0; n <= N; n++) {
    const a = (n / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = m / M, x = large * c * (1 - 0.42 * Math.max(0, -s) ** 1.4) * q, y = (s > 0 ? haut : bas) * s * q
    v.push(x, Y + y, z(x, y) - 0.03 * q ** 8)
    if (m < M && n < N) { const k = m * (N + 1) + n; ix.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2) }
  }
  const coque = new THREE.BufferGeometry()
  coque.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  coque.setIndex(ix)
  coque.computeVertexNormals()
  ajouter(coque, 0, true)
  const tube = (p: number[][], r: number, m: number, n = 16) => ajouter(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(q[0], q[1], q[2]))), n, r, 6), m, true)
  if (h === 'bretteur') {
    // cimier : sept lames fines qui filent vers l'arrière
    for (let i = 0; i < 7; i++) {
      const t = i / 6, l = 0.95 - 0.42 * t
      ajouter(new THREE.ConeGeometry(0.055, l, 4).scale(0.45, 1, 1).translate(0, l / 2, 0).rotateX(-0.55 - t * 1.15).translate(0, Y + 0.42 - t * 0.14, 0.12 - t * 0.42), i % 3 === 1 ? 2 : 1)
    }
    for (const s of [1, -1]) tube([[s * 0.40, Y + 0.12, 0.30], [s * 0.60, Y + 0.34, 0.0], [s * 0.56, Y + 0.74, -0.42]], 0.028, 1)
  } else if (h === 'bourreau') {
    // deux cornes basses et une cagoule de fer
    for (const s of [1, -1]) {
      tube([[s * 0.40, Y + 0.16, 0.16], [s * 0.86, Y + 0.18, 0.12], [s * 1.04, Y + 0.56, 0.16], [s * 0.90, Y + 0.98, 0.24]], 0.085, 1, 20)
      ajouter(new THREE.ConeGeometry(0.085, 0.26, 7).rotateZ(s * 0.42).translate(s * 0.86, Y + 1.07, 0.25), 2)
    }
    ajouter(new THREE.SphereGeometry(0.62, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.98, 1.08, 0.98).translate(0, Y + 0.02, -0.10), 1, true)
    ajouter(new THREE.TorusGeometry(0.47, 0.035, 6, 40).scale(1, 1.06, 1).translate(0, Y - 0.04, 0.34), 1, true)
  } else {
    // auréole de clochettes, portée derrière la tête
    ajouter(new THREE.TorusGeometry(0.80, 0.022, 6, 64).translate(0, Y + 0.12, -0.34), 1, true)
    ajouter(new THREE.TorusGeometry(0.72, 0.010, 5, 64).translate(0, Y + 0.12, -0.34), 2, true)
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + Math.PI / 2, x = Math.cos(a) * 0.80, y = Y + 0.12 + Math.sin(a) * 0.80
      ajouter(new THREE.ConeGeometry(0.055, 0.10, 8, 1, true).translate(x, y - 0.07, -0.34), i % 2 ? 1 : 2)
    }
    for (let i = -2; i <= 2; i++) { const a = i * 0.26, l = 0.5 - 0.08 * Math.abs(i); ajouter(new THREE.ConeGeometry(0.035, l, 4).translate(0, 0.46 + l / 2, 0).rotateZ(-a).translate(0, Y + 0.02, -0.02), 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 1))
  return g
}

/** Crée le corps d'un héraut. Il a ses propres traces de pas et sa propre couleur : sinon il repeindrait celles du joueur. */
export function creerCorps(u: UniformesMonde, h: Heraut) {
  const a = ALLURES[h], etat = uniformesHeraut()
  const seul = { ...u, uEclatJoueur: { value: new THREE.Color() }, uPas: { value: Array.from({ length: NB_PAS }, () => new THREE.Vector4(0, 0, 0, -99)) } } as UniformesMonde
  const corps = new Explorateur(seul, { echelle: HERAUTS[h].taille, corps: matCorps(u, etat), masque: matVisage(u, etat, a.type), visage: formerVisage(h), cacher: h === 'bourreau' ? /Helmet/ : undefined }) // le Bourreau porte déjà sa cagoule
  corps.repos = h === 'chantre' ? 'Idle' : h === 'bourreau' ? '2H_Melee_Idle' : 'Idle'
  const habiller = async () => { await Promise.all([corps.habiller({ taille: 'moyenne', carrure: 'normale', motif: 'uni', gants: 'accord', bottes: 'accord', teinteCape: 'accord', silhouette: a.silhouette, etoffe: '', eclat: '', masque: h, cape: 'unie', trainee: 'aucune', compagnon: '' }, { etoffe: a.etoffe, eclat: a.eclat }), corps.armer(true)]) }
  return { corps, etat, habiller }
}

/* ── étendard : un poste de héraut se voit de loin, même quand son maître est absent ── */
export function formerEtendard() {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], k: number[] = []
  const ajouter = (g: THREE.BufferGeometry, m: number) => {
    const s = g.index ? g.toNonIndexed() : g
    pos.push(...(s.getAttribute('position').array as Float32Array)); nor.push(...(s.getAttribute('normal').array as Float32Array)); uv.push(...(s.getAttribute('uv').array as Float32Array))
    for (let i = 0; i < s.getAttribute('position').count; i++) k.push(m)
    g.dispose()
  }
  ajouter(new THREE.CylinderGeometry(0.055, 0.09, 7.4, 7).translate(0, 3.5, 0), 0)
  ajouter(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6).rotateZ(Math.PI / 2).translate(0, 6.6, 0), 0)
  ajouter(new THREE.ConeGeometry(0.14, 0.7, 5).translate(0, 7.5, 0), 0)
  for (const s of [1, -1]) ajouter(new THREE.SphereGeometry(0.08, 7, 5).translate(s * 0.98, 6.6, 0), 0)
  ajouter(new THREE.PlaneGeometry(1.5, 4.1, 10, 22).translate(0, 4.5, 0.1), 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1))
  return g
}
export function matEtendard(u: UniformesMonde, h: Heraut) {
  const a = ALLURES[h]
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...u, uEtoffe: { value: a.etoffe }, uEclat: { value: a.eclat }, uVif: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aK; uniform float uTemps; varying vec3 vMonde, vN; varying vec2 vUv; varying float vK;
      void main() {
        vec3 p = position; float b = aK * (1.0 - uv.y);
        // l'étoffe pend de la traverse et ondule davantage vers le bas
        // le vent la pousse vers l'avant : le mât ne coupe jamais l'emblème
        p.z += b * (0.44 + 0.34 * sin(uTemps * 1.7 - b * 3.4 + position.x * 0.8) + 0.10 * sin(uTemps * 3.9 + position.x * 3.0 - b * 6.0));
        p.x += b * 0.16 * sin(uTemps * 1.1 + b * 2.0);
        vec4 m = modelMatrix * vec4(p, 1.0); vMonde = m.xyz; vUv = uv; vK = aK;
        vN = mat3(modelMatrix) * normalize(normal + aK * vec3(0.0, 0.0, 0.0) + aK * b * vec3(0.5 * cos(uTemps * 3.9 + position.x * 3.0 - b * 6.0), 0.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      uniform vec3 uEtoffe, uEclat; uniform float uVif; varying vec3 vMonde, vN; varying vec2 vUv; varying float vK;
      void main() {
        vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
        vec3 c = vec3(0.05, 0.053, 0.065) * eclairer(n) * 0.7 + vec3(0.4, 0.55, 0.8) * fr * 0.3;
        if (vK > 0.5) {
          float lam = 0.16 * abs(fract(vUv.x * 4.0) - 0.5) * 2.0 + 0.16 * bruitSol(vUv * vec2(40.0, 10.0));
          if (vUv.y < lam) discard;
          // emblème : un visage sans traits, fendu en deux
          vec2 p = (vUv - vec2(0.5, 0.66)) * vec2(1.5, 4.1); p.x /= 1.0 - 0.45 * max(0.0, -p.y / 0.62);
          float d = length(p / vec2(0.40, p.y > 0.0 ? 0.46 : 0.62)) - 1.0, masque = smoothstep(0.02, -0.03, d), oeil = smoothstep(0.02, 0.0, abs(p.y - 0.06 - 0.25 * (abs(p.x) - 0.17)) - 0.016) * step(0.07, abs(p.x)) * step(abs(p.x), 0.27), fente = smoothstep(0.018, 0.0, abs(p.x + 0.22 * p.y));
          float bord = smoothstep(0.46, 0.485, abs(vUv.x - 0.5));
          // trame serrée, effacée de loin, et larges taches d'usure
          float trame = (0.5 + 0.5 * sin(vUv.x * 520.0) * sin(vUv.y * 1420.0)) * smoothstep(16.0, 4.0, distance(cameraPosition, vMonde)), usure = bruitSol(vUv * vec2(5.0, 13.0));
          c = uEtoffe * (0.55 + 0.55 * usure + 0.30 * trame) * (eclairer(n) * 0.5 + 0.10) + uEclat * (bord * 0.5 + fr * 0.10) * uVif;
          c = mix(c, vec3(0.62, 0.65, 0.72) * (eclairer(n) * 0.35 + 0.14), masque * (1.0 - oeil) * (1.0 - fente));
          c += uEclat * masque * (oeil * 1.6 + fente * 0.5) * uVif;
        }
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}
