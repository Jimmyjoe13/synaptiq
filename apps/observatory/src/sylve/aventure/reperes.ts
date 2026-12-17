/* Repères d'objectif dans le monde : colonne de lumière dorée et losange, visibles de loin, discrets de près. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import type { ReperePose } from '../hud'

const MAX = 8

export class Reperes {
  readonly groupe = new THREE.Group()
  private places = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private geos: THREE.InstancedBufferGeometry[] = []
  private mats: THREE.ShaderMaterial[] = []

  constructor(u: UniformesMonde) {
    this.places.setUsage(THREE.DynamicDrawUsage)
    const piece = (base: THREE.BufferGeometry, sommets: string, pixels: string) => {
      const g = new THREE.InstancedBufferGeometry()
      g.setIndex(base.getIndex())
      for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, base.getAttribute(n))
      g.setAttribute('iP', this.places)
      g.instanceCount = 0
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTemps: u.uTemps },
        vertexShader: `attribute vec4 iP; uniform float uTemps; varying vec2 vUv; varying float vF, vD; varying vec3 vN, vV; void main() { vUv = uv; vF = iP.w; float d = distance(cameraPosition.xz, iP.xz); vD = d; ${sommets} vV = cameraPosition - p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `uniform float uTemps; varying vec2 vUv; varying float vF, vD; varying vec3 vN, vV; void main() { ${pixels} }`,
      })
      const mesh = new THREE.Mesh(g, m)
      mesh.frustumCulled = false
      mesh.renderOrder = 7
      this.geos.push(g)
      this.mats.push(m)
      this.groupe.add(mesh)
    }
    // colonne : un plan qui tourne autour de la verticale, plus large au loin pour rester visible
    piece(new THREE.PlaneGeometry(2, 1, 1, 6).translate(0, 0.5, 0), /* glsl */`
      vec2 v = normalize(cameraPosition.xz - iP.xz); float l = 0.20 + d * 0.0055;
      vec3 p = iP.xyz + vec3(-v.y, 0.0, v.x) * position.x * l; p.y += position.y * (16.0 + d * 0.14) - 0.4; vN = vec3(0.0);`, /* glsl */`
      float x = vUv.x * 2.0 - 1.0, coeur = exp(-x * x * 26.0) + exp(-x * x * 5.0) * 0.30;
      float monte = 0.75 + 0.25 * sin(vUv.y * 34.0 - uTemps * 3.0);
      float a = coeur * monte * pow(max(0.0, 1.0 - vUv.y), 1.7) * smoothstep(0.0, 0.03, vUv.y) * smoothstep(5.0, 20.0, vD) * exp(-vD * 0.0035);
      gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * a * vF * 0.62, 1.0);`)
    // losange qui flotte au-dessus de la cible
    piece(new THREE.OctahedronGeometry(0.17).scale(0.72, 1.25, 0.72), /* glsl */`
      float a = uTemps * 1.5, k = max(1.0, d * 0.035); mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
      vec3 q = position; q.xz = r * q.xz; vN = normal; vN.xz = r * vN.xz;
      vec3 p = iP.xyz + q * k; p.y += 0.55 + 0.3 * k + sin(uTemps * 2.0) * 0.06;`, /* glsl */`
      float f = abs(dot(normalize(vN), normalize(vV)));
      gl_FragColor = vec4(vec3(1.0, 0.76, 0.34) * (0.35 + 0.9 * f) * vF * smoothstep(0.6, 2.2, vD), 1.0);`)
  }

  /** Objectifs triés du plus proche au plus lointain : le premier brille, les autres restent en retrait. */
  poser(l: readonly ReperePose[]) {
    const n = Math.min(MAX, l.length)
    for (let i = 0; i < n; i++) this.places.setXYZW(i, l[i].x, l[i].y, l[i].z, i ? 0.34 : 1)
    this.places.needsUpdate = true
    for (const g of this.geos) g.instanceCount = n
  }

  dispose() { this.groupe.removeFromParent(); for (const j of [...this.geos, ...this.mats]) j.dispose() }
}
