/* Projectiles du joueur : traits de lumière étirés le long de leur course, éclairs au départ et à l'impact, le tout dessiné en un seul appel. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import type { Creatures } from './creatures'
import { VISEE } from './regles.ts'
import type { Touche } from './types.ts'

const MAX = 12, NB_ECLAIRS = 8
const DUREE_ECLAIR = 0.16
export interface Tir {
  vitesse: number; rayon: number; portee: number
  degats: number; recul: number; etourdit: number
  perce: boolean // traverse ses cibles au lieu de s'arrêter à la première
  suit: number // vitesse de virage vers la cible (rad/s)
  cible: number | null
  epais: number
}
interface Trait extends Tir { actif: boolean; p: THREE.Vector3; v: THREE.Vector3; reste: number; age: number; vus: Set<number> }

export class Projectiles {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  onTouche: (t: Touche[], p: THREE.Vector3) => void = () => {}
  onFin: (p: THREE.Vector3) => void = () => {}
  private l: Trait[] = []
  private eclairs: { p: THREE.Vector3; taille: number; age: number }[] = []
  private a = new THREE.InstancedBufferAttribute(new Float32Array((MAX + NB_ECLAIRS) * 4), 4)
  private b = new THREE.InstancedBufferAttribute(new Float32Array((MAX + NB_ECLAIRS) * 4), 4)
  private t = new THREE.Vector3()

  constructor(u: UniformesMonde) {
    const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(2, 2)
    g.setIndex(base.getIndex())
    g.setAttribute('position', base.getAttribute('position'))
    for (const [n, x] of [['iA', this.a], ['iB', this.b]] as const) { x.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, x) }
    g.instanceCount = 0
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uEclatJoueur: u.uEclatJoueur, uTemps: u.uTemps },
      // iA : tête du trait et épaisseur ; iB : direction et longueur de la traînée. Longueur négative : éclair rond, dont c'est l'âge.
      vertexShader: /* glsl */`
        attribute vec4 iA, iB; varying vec2 vP; varying float vAge;
        void main() {
          vP = position.xy; vAge = -iB.w;
          if (iB.w < 0.0) {
            vec4 c = viewMatrix * vec4(iA.xyz, 1.0);
            c.xy += position.xy * iA.w * (0.6 + 1.1 * vAge); c.z += 0.25;
            gl_Position = projectionMatrix * c;
            return;
          }
          vec3 cote = cross(iB.xyz, cameraPosition - iA.xyz); cote = normalize(cote + vec3(0.0, 1e-4, 0.0));
          vec3 p = iA.xyz + iB.xyz * (position.y > 0.0 ? iA.w : -iB.w) + cote * position.x * iA.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uEclatJoueur; uniform float uTemps; varying vec2 vP; varying float vAge;
        void main() {
          if (vAge > 0.0) {
            // éclair : un cœur vif, quatre branches, qui s'éteint en s'ouvrant
            float r2 = dot(vP, vP), reste = max(0.0, 1.0 - vAge), br = exp(-abs(vP.x * vP.y) * 60.0) * exp(-r2 * 3.5);
            gl_FragColor = vec4((uEclatJoueur + 0.12) * (exp(-r2 * 9.0) * 1.5 + br * 0.7) * reste * reste * step(r2, 1.0), 1.0);
            return;
          }
          float lg = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0), x = vP.x / (0.25 + 0.75 * lg);   // la traînée s'effile vers l'arrière
          float coeur = exp(-x * x * 14.0), halo = exp(-x * x * 3.0) * 0.35;
          float e = (lg - 0.86) * 9.0, tete = exp(-e * e), queue = pow(lg, 2.4) * smoothstep(1.0, 0.88, lg);
          gl_FragColor = vec4(uEclatJoueur * (coeur + halo) * (queue * 0.9 + tete * 1.6) + coeur * tete * 0.9, 1.0);
        }`,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
    for (let i = 0; i < MAX; i++) this.l.push({ actif: false, p: new THREE.Vector3(), v: new THREE.Vector3(), reste: 0, age: 0, vus: new Set(), vitesse: 0, rayon: 0, portee: 0, degats: 0, recul: 0, etourdit: 0, perce: false, suit: 0, cible: null, epais: 0 })
  }

  tirer(depart: THREE.Vector3, but: THREE.Vector3, o: Tir) {
    const q = this.l.find(x => !x.actif) ?? this.l[0]
    Object.assign(q, o, { actif: true, reste: o.portee, age: 0 })
    q.vus.clear()
    q.p.copy(depart)
    q.v.copy(but).sub(depart).setLength(o.vitesse)
  }

  /** Éclair bref : départ d'un tir, impact. */
  eclair(p: THREE.Vector3, taille: number) {
    if (this.eclairs.length >= NB_ECLAIRS) this.eclairs.shift()
    this.eclairs.push({ p: p.clone(), taille, age: 0.001 })
  }

  maj(dt: number, creatures: Creatures, sol: (x: number, z: number) => number) {
    let n = 0
    for (const q of this.l) {
      if (!q.actif) continue
      q.age += dt
      // la sève infléchit sa course vers la cible
      const c = q.suit && q.cible !== null ? creatures.suivre(q.cible) : null
      if (c) {
        const voulu = this.t.set(c.x, c.y + c.haut * VISEE.haut, c.z).sub(q.p).normalize(), v = q.v.clone().normalize(), e = v.angleTo(voulu)
        if (e > 1e-3) q.v.copy(v.lerp(voulu, Math.min(1, (q.suit * dt) / e)).setLength(q.vitesse))
      }
      // pas courts : un trait rapide ne doit pas traverser une cible entre deux images
      const d = q.vitesse * dt, pas = Math.max(1, Math.ceil(d / 0.45))
      for (let i = 0; i < pas && q.actif; i++) {
        q.p.addScaledVector(q.v, dt / pas)
        q.reste -= d / pas
        const t = creatures.percuter(q.p.x, q.p.y, q.p.z, q.rayon, q.degats, q.recul, q.etourdit, q.vus)
        if (t.length) { this.eclair(q.p, q.epais * 2.6); this.onTouche(t, q.p); if (!q.perce) q.actif = false }
        else if (q.reste <= 0 || q.p.y < sol(q.p.x, q.p.z) - VISEE.rase) { q.actif = false; this.onFin(q.p) }
      }
      if (!q.actif) continue
      const v = this.t.copy(q.v).normalize()
      this.a.setXYZW(n, q.p.x, q.p.y, q.p.z, q.epais)
      this.b.setXYZW(n++, v.x, v.y, v.z, Math.min(q.vitesse * 0.085, q.age * q.vitesse))
    }
    for (const e of this.eclairs) {
      e.age += dt / DUREE_ECLAIR
      if (e.age >= 1) continue
      this.a.setXYZW(n, e.p.x, e.p.y, e.p.z, e.taille)
      this.b.setXYZW(n++, 0, 1, 0, -e.age)
    }
    if (this.eclairs.length && this.eclairs[0].age >= 1) this.eclairs = this.eclairs.filter(e => e.age < 1)
    this.mesh.geometry.instanceCount = n
    if (n) this.a.needsUpdate = this.b.needsUpdate = true
  }

  vider() { for (const q of this.l) q.actif = false; this.eclairs.length = 0; this.mesh.geometry.instanceCount = 0 }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
