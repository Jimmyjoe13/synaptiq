/* Lumière, brume et vent partagés par toutes les matières de la Sylve.
   Les uniformes sont des références communes : une seule mise à jour par image suffit. */
import * as THREE from 'three'
import { cuireReplis } from './matieres'

export const NB_PAS = 8
/** Direction de la lune : basse, pour des ombres longues et des contre-jours. */
export const LUNE = new THREE.Vector3(-0.5, 0.37, -0.78).normalize()

export interface UniformesMonde extends Record<string, THREE.IUniform> {
  uTemps: THREE.IUniform<number>
  uJoueur: THREE.IUniform<THREE.Vector3>
  uEclatJoueur: THREE.IUniform<THREE.Color>
  uBrumeCoul: THREE.IUniform<THREE.Color>
  uBrumeDens: THREE.IUniform<number>
  uLune: THREE.IUniform<THREE.Vector3>
  uPas: THREE.IUniform<THREE.Vector4[]>
  uAppoint: THREE.IUniform<number> // éclairage de face du personnage, dans l'atelier
  uReplis: THREE.IUniform<THREE.DataTexture> // relief fin et bruit, voir matieres.ts
  uCiel: THREE.IUniform<THREE.CubeTexture | null> // ciel cuit, reflété par l'eau
  uHauteur: THREE.IUniform<number> // hauteur réelle de l'image, pour les points mesurés en pixels
  uBraise: THREE.IUniform<THREE.Vector4> // lac de lave d'une arène : x, z, altitude, rayon (0 = aucun)
}

export const creerUniformes = (): UniformesMonde => ({
  uTemps: { value: 0 },
  uJoueur: { value: new THREE.Vector3() },
  uEclatJoueur: { value: new THREE.Color(0.5, 0.8, 1) },
  uBrumeCoul: { value: new THREE.Color(0.012, 0.030, 0.056) },
  uBrumeDens: { value: 0.0095 },
  uLune: { value: LUNE.clone() },
  uAppoint: { value: 0 },
  uReplis: { value: cuireReplis() },
  uCiel: { value: null },
  uHauteur: { value: 800 },
  uBraise: { value: new THREE.Vector4() },
  // derniers pas : x, z, altitude, instant
  uPas: { value: Array.from({ length: NB_PAS }, () => new THREE.Vector4(0, 0, 0, -99)) },
})

export const GLSL_MONDE = /* glsl */`
  uniform float uTemps, uBrumeDens, uAppoint;
  uniform vec3 uJoueur, uEclatJoueur, uBrumeCoul, uLune;
  uniform vec4 uPas[${NB_PAS}], uBraise;
  uniform sampler2D uReplis;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float bruitSol(vec2 p) { return texture2D(uReplis, p / 32.0).a; }
  vec3 axes(vec3 n) { vec3 w = n * n; w *= w; return w / (w.x + w.y + w.z); }
  // replis lus selon les trois axes : rien ne s'étire, même sur une paroi. La pente s'ajoute à la normale.
  vec4 repli(vec3 p, vec3 w, float force, inout vec3 pente) {
    vec4 a = texture2D(uReplis, p.xz), b = texture2D(uReplis, p.xy + 0.37), c = texture2D(uReplis, p.zy + 0.71);
    pente += 2.0 * force * (vec3(a.x - 0.5, 0.0, a.y - 0.5) * w.y + vec3(b.xy - 0.5, 0.0) * w.z + vec3(0.0, c.y - 0.5, c.x - 0.5) * w.x);
    return a * w.y + b * w.z + c * w.x;
  }
  // clair de lune froid + rebond du sol
  vec3 eclairer(vec3 n) {
    return vec3(0.66, 0.84, 1.15) * 2.7 * max(0.0, dot(n, uLune)) + mix(vec3(0.08, 0.11, 0.20), vec3(0.24, 0.36, 0.58), n.y * 0.5 + 0.5);
  }
  vec3 appoint(vec3 n, vec3 v) { return vec3(1.0, 0.94, 0.86) * 1.3 * uAppoint * pow(max(0.0, dot(n, normalize(v + vec3(0.0, 0.5, 0.0)))), 1.3); }
  float lueurJoueur(vec3 m) { float d = distance(m, uJoueur + vec3(0.0, 1.0, 0.0)); return 1.0 / (1.0 + d * d * 0.16) * smoothstep(13.0, 3.0, d); }
  // chaque pas laisse un anneau de lumière qui s'élargit
  float pasLumineux(vec3 m) {
    float s = 0.0;
    for (int i = 0; i < ${NB_PAS}; i++) {
      float age = uTemps - uPas[i].w;
      if (age > 2.2) continue;
      float d = distance(m, vec3(uPas[i].x, uPas[i].z, uPas[i].y)), r = age * 1.15, e = (d - r) * 5.5;
      s += (exp(-e * e) * 0.55 + exp(-d * d * 7.0) * 0.8) * pow(1.0 - age / 2.2, 2.0);
    }
    return s;
  }
  // lumière d'un lac de lave : elle vient du point du lac le plus proche, par en dessous, et faiblit vite
  vec3 lueurBraise(vec3 m, vec3 n) {
    if (uBraise.w <= 0.0) return vec3(0.0);
    vec2 e = m.xz - uBraise.xy; float l = length(e);
    vec3 q = vec3(uBraise.x, uBraise.z - 0.6, uBraise.y); q.xz += e * min(1.0, uBraise.w * 0.8 / max(l, 1e-3));
    vec3 s = q - m; float d = length(s);
    return vec3(1.25, 0.30, 0.055) * (0.30 + 0.70 * max(0.0, dot(n, s / max(d, 1e-3)))) / (1.0 + d * d * 0.045);
  }
  // brume plus dense dans les vallées, jamais totale : on devine toujours le relief
  vec3 brume(vec3 c, vec3 m) {
    float d = distance(m, cameraPosition), bas = exp(-max(m.y - 3.0, 0.0) * 0.07);
    float f = 1.0 - exp(-pow(d * uBrumeDens, 1.45) * (0.55 + 0.75 * bas));
    vec3 v = (m - cameraPosition) / max(d, 1e-3);
    vec3 b = uBrumeCoul * (0.75 + 0.5 * smoothstep(-0.25, 0.35, v.y)) + vec3(0.10, 0.15, 0.22) * pow(max(0.0, dot(v, uLune)), 7.0);
    c = mix(c, b, clamp(f, 0.0, 0.985));
    // l'air rougeoie au-dessus de la lave d'une arène
    if (uBraise.w > 0.0) c += vec3(0.034, 0.0075, 0.0012) * exp(-max(0.0, distance(m.xz, uBraise.xy) - uBraise.w) * 0.10 - max(0.0, m.y - uBraise.z) * 0.14) * (1.0 - exp(-d * 0.06));
    return clamp(c, 0.0, 40.0);
  }`

/** Sol vu par les plantes : sert à coucher racines et socles sur la pente. */
export interface Sol { carte: THREE.DataTexture; etendue: number }

/** Matière végétale instanciée : teinte par instance, parties lumineuses, balancement au vent.
    `grain` = échelle des replis (étirés à la verticale pour une écorce), absent = matière lisse. */
export function matVie(u: UniformesMonde, sol: Sol, o: { portee?: number; vent?: number; grain?: [number, number]; pose?: boolean } = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: { ...(o.grain ? { GRAIN: '' } : {}), ...(o.pose === false ? {} : { POSE: '' }) },
    uniforms: { ...u, uPortee: { value: o.portee ?? 160 }, uVent: { value: o.vent ?? 1 }, uGrain: { value: new THREE.Vector2(...(o.grain ?? [1, 1])) }, uCarte: { value: sol.carte }, uEtendue: { value: sol.etendue } },
    vertexShader: /* glsl */`
      attribute float aLum;
      attribute vec4 iEtat;   // éclat, phase, sommeil (1 = éteint), récent
      uniform float uTemps, uPortee, uVent, uEtendue; uniform vec3 uJoueur; uniform sampler2D uCarte;
      varying vec3 vMonde, vN, vTeinte; varying float vLum; varying vec4 vEtat;
      void main() {
        vec4 m = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 pied = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float haut = max(0.0, m.y - pied.y);
        #ifdef POSE
          // racines et socles suivent la pente au lieu de flotter
          m.y += (texture2D(uCarte, (m.xz + uEtendue) / (2.0 * uEtendue)).r - pied.y) * smoothstep(1.5, 0.15, haut);
        #endif
        // vent : plus c'est haut, plus ça bouge
        float s = sin(uTemps * 1.1 + pied.x * 0.35 + pied.z * 0.27 + iEtat.y * 6.28) + 0.5 * sin(uTemps * 2.3 + pied.z * 0.6 + position.y);
        m.xz += vec2(0.8, 0.6) * s * 0.018 * uVent * haut * (0.4 + 0.6 * min(1.0, haut * 0.3));
        // les plantes s'écartent au passage
        vec2 e = m.xz - uJoueur.xz; float de = length(e);
        m.xz += e / max(de, 0.05) * 0.35 * uVent * smoothstep(1.5, 0.3, de) * min(1.0, haut);
        // apparition en poussant, au lieu d'un saut brutal en limite de portée
        float pousse = smoothstep(uPortee, uPortee * 0.86, distance(pied, cameraPosition));
        m.xyz = mix(pied, m.xyz, pousse);
        vMonde = m.xyz; vLum = aLum; vEtat = iEtat;
        vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        #ifdef USE_INSTANCING_COLOR
          vTeinte = instanceColor;
        #else
          vTeinte = vec3(0.5);
        #endif
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      uniform vec2 uGrain;
      varying vec3 vMonde, vN, vTeinte; varying float vLum; varying vec4 vEtat;
      void main() {
        // ce qui passe juste devant la caméra se dissout en trame
        if (distance(vMonde, cameraPosition) < 0.6 + 2.2 * h21(floor(gl_FragCoord.xy))) discard;
        vec3 v = normalize(cameraPosition - vMonde), n = vN / max(length(vN), 1e-4);
        if (dot(n, v) < 0.0) n = -n;
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5);
        float eveil = 1.0 - vEtat.z, pouls = 0.85 + 0.15 * sin(uTemps * 1.4 + vEtat.y * 6.28 + vMonde.y * 0.5);
        pouls += vEtat.w * (0.5 + 0.5 * sin(uTemps * 3.2 + vEtat.y * 6.28)) * 0.9;
        vec3 ecorce = mix(vec3(0.016, 0.024, 0.044), vTeinte * 0.10, 0.42);
        float seve = 0.0;
        #ifdef GRAIN
          // écorce ou pierre en relief ; la sève lumineuse monte par bouffées au fond des fentes
          vec3 pente = vec3(0.0);
          float creux = repli(vMonde * uGrain.xyx + vEtat.y * 7.0, axes(n), 0.85, pente).b;
          n = normalize(n + pente * (1.0 - vLum));
          ecorce *= 0.22 + 1.25 * creux;
          seve = exp(-pow(abs(fract(vMonde.y * 0.055 - uTemps * 0.10 + vEtat.y) - 0.5) * 7.0, 2.0)) * smoothstep(0.45, 0.12, creux);
        #endif
        vec3 c = ecorce * eclairer(n) * (1.0 - 0.35 * vEtat.z) + vTeinte * fr * (0.07 + 0.12 * eveil) + vTeinte * seve * (0.25 + eveil * 0.35);
        float lum = clamp(vLum, 0.0, 1.0);
        c = mix(c, vTeinte * (0.42 + 0.62 * max(0.0, dot(n, v))) * vEtat.x * pouls + 0.015, lum * (0.06 + 0.94 * eveil));
        c += (vTeinte * 0.5 + 0.2) * uEclatJoueur * lueurJoueur(vMonde) * 0.22;
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Objet posé dans le monde (non instancié) : éclairé par la lune et pris dans la brume comme le reste.
    La Sylve n'a aucune lampe three.js : un MeshStandardMaterial y serait noir. */
export function matObjet(u: UniformesMonde, teinte: THREE.ColorRepresentation, o: { reflet?: number; grain?: number; lueur?: THREE.ColorRepresentation } = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, defines: o.grain ? { GRAIN: '' } : {},
    uniforms: { ...u, uTeinte: { value: new THREE.Color(teinte) }, uReflet: { value: o.reflet ?? 0 }, uGrain: { value: o.grain ?? 1 }, uLueur: { value: new THREE.Color(o.lueur ?? 0) } },
    vertexShader: 'varying vec3 vMonde, vN; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * m; }',
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      uniform vec3 uTeinte, uLueur; uniform float uReflet, uGrain; varying vec3 vMonde, vN;
      void main() {
        vec3 v = normalize(cameraPosition - vMonde), n = vN / max(length(vN), 1e-4), t = uTeinte;
        if (dot(n, v) < 0.0) n = -n;
        #ifdef GRAIN
          vec3 pente = vec3(0.0);
          t *= 0.45 + 0.9 * repli(vMonde * uGrain, axes(n), 0.6, pente).b;
          n = normalize(n + pente);
        #endif
        float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), h = max(0.0, dot(n, normalize(v + uLune)));
        vec3 c = t * eclairer(n) + vec3(0.62, 0.78, 1.0) * (fr * (0.05 + 0.2 * uReflet) + pow(h, 40.0) * uReflet);
        c += (t + 0.03) * (uEclatJoueur * lueurJoueur(vMonde) * 0.7 + lueurBraise(vMonde, n)) + uLueur;
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}

/** Semis : éléments instanciés dont seuls les visibles et proches sont envoyés au GPU. */
export class Semis {
  readonly mesh: THREE.InstancedMesh
  private etat: THREE.InstancedBufferAttribute
  private sphere = new THREE.Sphere()

  constructor(
    geo: THREE.BufferGeometry, mat: THREE.Material,
    readonly items: { m: THREE.Matrix4; x: number; y: number; z: number; r: number; c: THREE.Color; e: THREE.Vector4 }[],
    private portee: number, max = items.length,
  ) {
    const g = geo.clone()
    const n = Math.max(1, Math.min(max, items.length))
    this.etat = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    this.etat.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('iEtat', this.etat)
    this.mesh = new THREE.InstancedMesh(g, mat, n)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, new THREE.Color())
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
  }

  maj(cam: THREE.Vector3, champ: THREE.Frustum) {
    let k = 0
    const p2 = this.portee * this.portee
    for (const i of this.items) {
      const dx = i.x - cam.x, dz = i.z - cam.z
      if (dx * dx + dz * dz > p2) continue
      this.sphere.center.set(i.x, i.y + i.r * 0.5, i.z)
      this.sphere.radius = i.r
      if (!champ.intersectsSphere(this.sphere)) continue
      if (k >= this.etat.count) break
      this.mesh.setMatrixAt(k, i.m)
      this.mesh.setColorAt(k, i.c)
      this.etat.setXYZW(k, i.e.x, i.e.y, i.e.z, i.e.w)
      k++
    }
    this.mesh.count = k
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!, this.etat]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, k * a.itemSize)
      a.needsUpdate = true
    }
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose() }
}
