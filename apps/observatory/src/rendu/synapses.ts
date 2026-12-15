/* Rubans courbes instanciés : synapses de la constellation et filaments de la Sylve.
   Chaque instance est une courbe de Bézier A → B passant près de C, parcourue d'influx. */
import * as THREE from 'three'

export interface Arc {
  a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3
  ca: THREE.Color; cb: THREE.Color
  ia: number; ib: number
  poids: number
}

const VERT = /* glsl */`
  attribute vec2 aRuban;                       // x : avancée 0..1, y : côté -1..1
  attribute vec3 iA, iB, iC, iCoulA, iCoulB;
  attribute vec4 iInfo;                        // indices des extrémités, poids, phase
  attribute float iVisible;
  uniform vec2 uEcran; uniform float uLargeur, uSel, uLargeurMonde;
  varying vec3 vCoul; varying float vT, vCote, vPhase, vLong, vActif, vPoids;
  varying float vLoin;
  vec3 courbe(float t) { float u = 1.0 - t; return u*u*iA + 2.0*u*t*iC + t*t*iB; }
  void main() {
    float t = aRuban.x;
    vec4 mv = modelViewMatrix * vec4(courbe(t), 1.0);
    vec4 p = projectionMatrix * mv;
    vec4 q = projectionMatrix * modelViewMatrix * vec4(courbe(t + 0.02), 1.0);
    vec2 dir = (q.xy / max(q.w, 1e-4) - p.xy / max(p.w, 1e-4)) * uEcran;
    dir = length(dir) > 1e-5 ? normalize(dir) : vec2(1.0, 0.0);
    vActif = step(0.0, uSel) * max(step(abs(iInfo.x - uSel), 0.5), step(abs(iInfo.y - uSel), 0.5));
    // largeur en pixels, qui grossit doucement quand on s'approche
    float l = (uLargeur + uLargeurMonde * uEcran.y / max(p.w, 0.5)) * (1.0 + vActif * 1.4) * (0.7 + 0.5 * iInfo.z);
    p.xy += vec2(-dir.y, dir.x) * aRuban.y * l / uEcran * p.w;
    if (iVisible < 0.5) p = vec4(2.0, 2.0, 2.0, 1.0);
    vCoul = mix(iCoulA, iCoulB, smoothstep(0.1, 0.9, t));
    vT = t; vCote = aRuban.y; vPhase = iInfo.w; vPoids = iInfo.z;
    vLong = distance(iA, iC) + distance(iC, iB);
    vLoin = -mv.z;
    gl_Position = p;
  }`

const FRAG = /* glsl */`
  uniform float uActif, uTemps, uOpacite, uFlux, uClair, uVitesse, uTrait, uBrume;
  varying vec3 vCoul; varying float vT, vCote, vPhase, vLong, vActif, vPoids; varying float vLoin;
  void main() {
    float bord = 1.0 - smoothstep(0.0, 1.0, abs(vCote));
    float bouts = smoothstep(0.0, 0.08, vT) * smoothstep(1.0, 0.92, vT);
    // un influx voyage à vitesse constante, puis la synapse se repose avant le suivant
    float cycle = vLong + uTrait * 14.0;
    float x = vT * vLong - mod(uTemps * uVitesse + vPhase * cycle * 7.0, cycle);
    float r = x / uTrait; // pas de pow() : sa base serait négative derrière la tête
    float tete = exp(-r * r * (x > 0.0 ? 9.0 : 1.0)) * min(uFlux, 1.6);
    float a = uOpacite * (0.35 + 0.45 * vPoids) * (1.0 + vActif * uActif);
    vec3 c = vCoul * a + (vCoul * 1.1 + 0.45) * tete * (0.55 + vActif) * min(1.0, uOpacite * 5.0 * (1.0 + vActif * uActif * 0.3));
    float f = bord * bouts * exp(-vLoin * uBrume);
    float alpha = clamp(a * 1.6 + tete * 0.7, 0.0, 1.0);
    gl_FragColor = uClair > 0.5 ? vec4(vCoul * 0.45 * alpha * f, alpha * f) : vec4(c * f, 0.0);
    gl_FragColor = clamp(gl_FragColor, 0.0, 40.0); // un seul NaN suffirait à noircir l'écran via le bloom
  }`

export class Rubans {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly u: Record<string, THREE.IUniform>
  private visible: THREE.InstancedBufferAttribute
  private arcs: { ia: number; ib: number }[]

  constructor(arcs: Arc[], o: { segments?: number; largeur?: number; largeurMonde?: number; trait?: number; vitesse?: number; brume?: number; depthTest?: boolean } = {}) {
    const seg = o.segments ?? 14, n = arcs.length
    const g = new THREE.InstancedBufferGeometry()
    const ruban = new Float32Array((seg + 1) * 4), idx: number[] = []
    for (let i = 0; i <= seg; i++) {
      ruban.set([i / seg, -1, i / seg, 1], i * 4)
      if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
    }
    // `position` n'est pas lu par le shader mais three l'exige pour compter les sommets
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((seg + 1) * 6), 3))
    g.setAttribute('aRuban', new THREE.BufferAttribute(ruban, 2))
    g.setIndex(idx)
    const v3 = (f: (a: Arc) => number[], t = 3) => {
      const d = new Float32Array(n * t)
      arcs.forEach((a, i) => d.set(f(a), i * t))
      return new THREE.InstancedBufferAttribute(d, t)
    }
    g.setAttribute('iA', v3(a => a.a.toArray()))
    g.setAttribute('iB', v3(a => a.b.toArray()))
    g.setAttribute('iC', v3(a => a.c.toArray()))
    g.setAttribute('iCoulA', v3(a => a.ca.toArray()))
    g.setAttribute('iCoulB', v3(a => a.cb.toArray()))
    g.setAttribute('iInfo', v3(a => [a.ia, a.ib, a.poids, Math.random()], 4))
    this.visible = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)
    g.setAttribute('iVisible', this.visible)
    g.instanceCount = n
    this.arcs = arcs.map(a => ({ ia: a.ia, ib: a.ib }))
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: o.depthTest ?? false, side: THREE.DoubleSide,
      // prémultiplié : alpha 0 = lumière ajoutée, alpha 1 = matière
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uEcran: { value: new THREE.Vector2(innerWidth, innerHeight) }, uLargeur: { value: o.largeur ?? 1.1 }, uLargeurMonde: { value: o.largeurMonde ?? 0 },
        uTemps: { value: 0 }, uOpacite: { value: 0.2 }, uFlux: { value: 1 }, uVitesse: { value: o.vitesse ?? 0.35 }, uTrait: { value: o.trait ?? 0.05 },
        uSel: { value: -1 }, uActif: { value: 3 }, uClair: { value: 0 }, uBrume: { value: o.brume ?? 0 },
      },
    })
    this.u = mat.uniforms
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.frustumCulled = false
  }

  /** Masque les rubans dont une extrémité est filtrée. */
  filtrer(visible: ArrayLike<number>) {
    this.arcs.forEach((a, i) => this.visible.setX(i, visible[a.ia] && visible[a.ib] ? 1 : 0))
    this.visible.needsUpdate = true
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
