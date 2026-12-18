/* Butin des hérauts : une pièce légendaire attend là où le duel s'est fini, sous un fût d'or que l'on voit de loin.
   Elle ne disparaît jamais : quitter le cerveau ou fermer le jeu la laisse à sa place. */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import type { ButinPose } from './partie.ts'

const PORTEE = 2.8 // distance pour ramasser, en mètres
const CHUTE = 1.3 // durée de sa descente
interface Pose { b: ButinPose; o: THREE.Group; y: number; t: number }

export class Butins {
  readonly groupe = new THREE.Group()
  private l: Pose[] = []
  private geos: THREE.BufferGeometry[]
  private mats: THREE.ShaderMaterial[]

  constructor(private u: UniformesMonde) {
    // l'éclat : un cristal serti de deux anneaux qui tournent en sens contraire
    const pos: number[] = [], nor: number[] = [], k: number[] = []
    const ajouter = (g: THREE.BufferGeometry, n: number) => {
      const s = g.index ? g.toNonIndexed() : g
      if (!n) s.computeVertexNormals() // facettes franches
      pos.push(...(s.getAttribute('position').array as Float32Array)); nor.push(...(s.getAttribute('normal').array as Float32Array))
      for (let i = 0; i < s.getAttribute('position').count; i++) k.push(n)
      g.dispose()
    }
    ajouter(new THREE.OctahedronGeometry(0.3).scale(0.66, 1.3, 0.66), 0)
    ajouter(new THREE.TorusGeometry(0.46, 0.012, 5, 48).rotateX(Math.PI / 2 + 0.42), 1)
    ajouter(new THREE.TorusGeometry(0.60, 0.009, 5, 56).rotateX(Math.PI / 2 - 0.3), 2)
    const eclat = new THREE.BufferGeometry()
    eclat.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); eclat.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); eclat.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1))
    this.geos = [eclat, new THREE.PlaneGeometry(2, 1, 1, 8).translate(0, 0.5, 0), new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2)]
    const pur = (sommets: string, pixels: string) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTemps: u.uTemps }, vertexShader: `uniform float uTemps; varying vec2 vUv; varying float vD; void main() { vUv = uv; ${sommets} }`, fragmentShader: `uniform float uTemps; varying vec2 vUv; varying float vD; void main() { ${pixels} }` })
    this.mats = [
      new THREE.ShaderMaterial({
        uniforms: { ...u },
        vertexShader: /* glsl */`
          attribute float aK; uniform float uTemps; varying vec3 vMonde, vN; varying float vK;
          void main() {
            float a = uTemps * (aK < 0.5 ? 1.2 : aK < 1.5 ? -1.6 : 1.0);
            mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
            vec3 p = position, n = normal; p.xz = r * p.xz; n.xz = r * n.xz;
            p.y += 1.2 + 0.07 * sin(uTemps * 1.7);
            vec4 m = modelMatrix * vec4(p, 1.0); vMonde = m.xyz; vN = n; vK = aK;
            gl_Position = projectionMatrix * viewMatrix * m;
          }`,
        fragmentShader: /* glsl */`
          ${GLSL_MONDE}
          varying vec3 vMonde, vN; varying float vK;
          void main() {
            vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN); float f = clamp(abs(dot(n, v)), 0.0, 1.0);
            vec3 c = vec3(1.0, 0.70, 0.24) * (vK > 0.5 ? 1.15 : 0.30 + 1.1 * pow(1.0 - f, 1.6) + 0.35 * f * f);
            c += vec3(1.0, 0.95, 0.82) * pow(max(0.0, dot(n, normalize(v + uLune))), 24.0) * 1.6;
            gl_FragColor = vec4(brume(c, vMonde), 1.0);
          }`,
      }),
      // fût de lumière : un plan qui tourne autour de la verticale, semé d'étincelles qui montent
      pur(/* glsl */`
        vec3 o = modelMatrix[3].xyz; vD = distance(cameraPosition.xz, o.xz);
        vec2 q = normalize(cameraPosition.xz - o.xz); float l = 0.42 + vD * 0.006;
        vec3 p = o + vec3(-q.y, 0.0, q.x) * position.x * l; p.y += position.y * (20.0 + vD * 0.12) - 0.3;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);`, /* glsl */`
        float x = vUv.x * 2.0 - 1.0, coeur = exp(-x * x * 30.0) * 0.9 + exp(-x * x * 5.0) * 0.28;
        vec2 g = vec2(floor(vUv.x * 9.0), floor(vUv.y * 26.0 - uTemps * 2.2)); float e = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5);
        vec2 d = vec2(fract(vUv.x * 9.0) - 0.5, (fract(vUv.y * 26.0 - uTemps * 2.2) - 0.5) * 2.2);
        float grain = step(0.86, e) * smoothstep(0.30, 0.0, length(d)) * (1.0 - abs(x));
        float a = (coeur * (0.8 + 0.2 * sin(vUv.y * 40.0 - uTemps * 4.0)) + grain * 1.4) * pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.02, vUv.y) * smoothstep(1.5, 9.0, vD) * exp(-vD * 0.003);
        gl_FragColor = vec4(vec3(1.0, 0.74, 0.30) * a * 0.9, 1.0);`),
      // au sol, des anneaux qui respirent
      pur('vD = 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, 0.06, position.z, 1.0);', /* glsl */`
        float r = length(vUv - 0.5) * 2.0, o = exp(-pow((r - 0.62) * 26.0, 2.0)) + exp(-pow((fract(r - uTemps * 0.35) - 0.5) * 7.0, 2.0)) * 0.35;
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * (o * 0.7 + exp(-r * r * 7.0) * 0.5) * smoothstep(1.0, 0.7, r), 1.0);`),
    ]
  }

  /** Pièces au sol dans ce monde. Celles qui y étaient déjà gardent leur place, une nouvelle descend du ciel. */
  poser(l: readonly ButinPose[], m: Monde, tombe = false) {
    for (const p of this.l) if (!l.includes(p.b)) p.o.removeFromParent()
    this.l = l.map(b => {
      const deja = this.l.find(p => p.b === b)
      if (deja) return deja
      const o = new THREE.Group(), p = new THREE.Vector3(b.x, 0, b.z)
      m.contenir(p, 0.8) // le monde a pu changer : jamais dans une roche
      const y = Math.max(m.terrain.hauteur(p.x, p.z), 0.1)
      o.position.set(p.x, y, p.z)
      this.geos.forEach((g, i) => { const q = new THREE.Mesh(g, this.mats[i]); q.frustumCulled = false; if (i) q.renderOrder = 7; o.add(q) })
      this.groupe.add(o)
      return { b, o, y, t: tombe ? 0 : CHUTE }
    })
  }
  /** Pièce à portée de main. */
  proche(p: THREE.Vector3) {
    for (const q of this.l) if (q.t >= CHUTE && Math.hypot(q.o.position.x - p.x, q.o.position.z - p.z) < PORTEE && Math.abs(q.y - p.y) < 3) return q.b
    return null
  }
  /** Où elles se trouvent vraiment, pour les repères. */
  get lieux() { return this.l.map(q => ({ x: q.o.position.x, y: q.y + 1.6, z: q.o.position.z })) }

  maj(dt: number) {
    for (const q of this.l) if (q.t < CHUTE) { q.t = Math.min(CHUTE, q.t + dt); const k = 1 - q.t / CHUTE; q.o.children[0].position.y = k * k * 7 }
  }
  dispose() { this.poser([], null as unknown as Monde); this.groupe.removeFromParent(); for (const j of [...this.geos, ...this.mats]) j.dispose() }
}
