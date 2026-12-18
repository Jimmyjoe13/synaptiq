/* Projectiles du joueur : traits de lumière étirés le long de leur course, ondes tranchantes, éclairs au départ et à l'impact, arcs de foudre.
   Traits et éclairs tiennent en un appel de dessin, les arcs en un second. */
import * as THREE from 'three'
import type { UniformesMonde } from '../commun'
import { VISEE } from './regles.ts'
import type { Choc, Cibles, Touche } from './types.ts'

const MAX = 18, NB_ECLAIRS = 10, NB_ARCS = 10, PAS_ARC = 9
const DUREE_ECLAIR = 0.16, DUREE_ARC = 0.22
export interface Tir {
  choc: Choc
  vitesse: number; rayon: number; portee: number
  perce: boolean // traverse ses cibles au lieu de s'arrêter à la première
  suit: number // vitesse de virage vers la cible (rad/s)
  cible: number | null
  epais: number
  vague?: boolean // onde tranchante : un croissant couché, large, qui file au ras du sol
  scinde?: boolean // se divise en deux à l'impact
  sauf?: number // ennemi à ignorer : un orbe qui se divise ne revient pas sur celui qu'il vient de toucher
}
interface Trait extends Tir { actif: boolean; p: THREE.Vector3; v: THREE.Vector3; reste: number; age: number; vus: Set<number> }

export class Projectiles {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly arcs: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  onTouche: (t: Touche[], p: THREE.Vector3, tir: Tir) => void = () => {}
  onFin: (p: THREE.Vector3) => void = () => {}
  private l: Trait[] = []
  private eclairs: { p: THREE.Vector3; taille: number; age: number }[] = []
  private foudres: { a: THREE.Vector3; b: THREE.Vector3; age: number; graine: number }[] = []
  private a = new THREE.InstancedBufferAttribute(new Float32Array((MAX + NB_ECLAIRS) * 4), 4)
  private b = new THREE.InstancedBufferAttribute(new Float32Array((MAX + NB_ECLAIRS) * 4), 4)
  private c = new THREE.InstancedBufferAttribute(new Float32Array(NB_ARCS * 4), 4)
  private d = new THREE.InstancedBufferAttribute(new Float32Array(NB_ARCS * 4), 4)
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
      // Épaisseur négative : onde tranchante, dont c'est la demi-largeur.
      vertexShader: /* glsl */`
        attribute vec4 iA, iB; varying vec2 vP; varying float vAge, vGenre;
        void main() {
          vP = position.xy; vAge = -iB.w; vGenre = iA.w < 0.0 ? 1.0 : 0.0;
          if (vGenre > 0.5) {
            vAge = 0.0;
            vec3 cote = normalize(vec3(iB.z, 0.0, -iB.x) + 1e-5);
            vec3 p = iA.xyz + cote * position.x * -iA.w + normalize(vec3(iB.x, 0.0, iB.z) + 1e-5) * position.y * -iA.w * 0.62;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
            return;
          }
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
        uniform vec3 uEclatJoueur; uniform float uTemps; varying vec2 vP; varying float vAge, vGenre;
        void main() {
          if (vGenre > 0.5) {
            // croissant : un fil vif à l'avant, une traîne qui s'efface derrière lui
            float front = 0.78 - vP.x * vP.x * 0.95, e = vP.y - front, bout = smoothstep(1.0, 0.55, abs(vP.x));
            float fil = exp(-e * e * 420.0), traine = e < 0.0 ? exp(e * 4.6) * 0.42 : 0.0;
            gl_FragColor = vec4((uEclatJoueur * (fil * 1.7 + traine) + fil * 0.8) * bout, 1.0);
            return;
          }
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
    for (let i = 0; i < MAX; i++) this.l.push({ actif: false, p: new THREE.Vector3(), v: new THREE.Vector3(), reste: 0, age: 0, vus: new Set(), choc: { degats: 0, recul: 0, etourdit: 0, rupture: 0, arme: null, element: null }, vitesse: 0, rayon: 0, portee: 0, perce: false, suit: 0, cible: null, epais: 0 })

    /* arcs de foudre : un ruban brisé entre deux points, redessiné autrement à chaque instant */
    const h = new THREE.InstancedBufferGeometry(), pos: number[] = [], ix: number[] = []
    for (let i = 0; i <= PAS_ARC; i++) { pos.push(i / PAS_ARC, -1, 0, i / PAS_ARC, 1, 0); if (i < PAS_ARC) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    h.setIndex(ix)
    for (const [n, x] of [['iA', this.c], ['iB', this.d]] as const) { x.setUsage(THREE.DynamicDrawUsage); h.setAttribute(n, x) }
    h.instanceCount = 0
    this.arcs = new THREE.Mesh(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTemps: u.uTemps },
      vertexShader: /* glsl */`
        attribute vec4 iA, iB; uniform float uTemps; varying vec2 vP; varying float vA;
        float h11(float x) { return fract(sin(x * 127.1) * 43758.5453) - 0.5; }
        void main() {
          float s = position.x, k = floor(s * ${PAS_ARC}.0 + 0.5), bruit = floor(uTemps * 26.0) + iB.w * 91.0, tenue = sin(s * 3.14159);
          vec3 d = iB.xyz - iA.xyz, axe = normalize(d + 1e-4), c1 = normalize(cross(axe, vec3(0.13, 1.0, 0.07))), c2 = cross(axe, c1);
          vec3 p = iA.xyz + d * s + (c1 * h11(k * 3.1 + bruit) + c2 * h11(k * 7.7 + bruit)) * tenue * (0.35 + 0.14 * length(d));
          p += normalize(cross(axe, cameraPosition - p) + 1e-4) * position.y * 0.16;
          vP = vec2(s, position.y); vA = iA.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying vec2 vP; varying float vA; void main() { float x = vP.y, r = max(0.0, 1.0 - vA); gl_FragColor = vec4((vec3(0.62, 0.55, 1.25) * exp(-x * x * 5.0) * 0.8 + exp(-x * x * 60.0) * 1.6) * r * r, 1.0); }',
    }))
    this.arcs.frustumCulled = false
    this.arcs.renderOrder = 8
    this.arcs.visible = false
  }

  tirer(depart: THREE.Vector3, but: THREE.Vector3, o: Tir) {
    const q = this.l.find(x => !x.actif) ?? this.l[0]
    Object.assign(q, { vague: false, scinde: false, sauf: undefined }, o, { actif: true, reste: o.portee, age: 0 })
    q.vus.clear()
    if (o.sauf !== undefined) q.vus.add(o.sauf)
    q.p.copy(depart)
    q.v.copy(but).sub(depart).setLength(o.vitesse)
  }

  /** Éclair bref : départ d'un tir, impact. */
  eclair(p: THREE.Vector3, taille: number) {
    if (this.eclairs.length >= NB_ECLAIRS) this.eclairs.shift()
    this.eclairs.push({ p: p.clone(), taille, age: 0.001 })
  }
  /** Arc de foudre entre deux points. */
  foudroyer(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    if (this.foudres.length >= NB_ARCS) this.foudres.shift()
    this.foudres.push({ a: new THREE.Vector3(ax, ay, az), b: new THREE.Vector3(bx, by, bz), age: 0, graine: Math.random() })
  }

  maj(dt: number, cibles: Cibles, sol: (x: number, z: number) => number) {
    let n = 0
    for (const q of this.l) {
      if (!q.actif) continue
      q.age += dt
      // la sève infléchit sa course vers la cible
      const c = q.suit && q.cible !== null ? cibles.suivre(q.cible) : null
      if (c) {
        const voulu = this.t.set(c.x, c.y + c.haut * VISEE.haut, c.z).sub(q.p).normalize(), v = q.v.clone().normalize(), e = v.angleTo(voulu)
        if (e > 1e-3) q.v.copy(v.lerp(voulu, Math.min(1, (q.suit * dt) / e)).setLength(q.vitesse))
      }
      // pas courts : un trait rapide ne doit pas traverser une cible entre deux images
      const d = q.vitesse * dt, pas = Math.max(1, Math.ceil(d / 0.45))
      for (let i = 0; i < pas && q.actif; i++) {
        q.p.addScaledVector(q.v, dt / pas)
        if (q.vague) q.p.y = Math.max(sol(q.p.x, q.p.z) + 0.75, q.p.y - 4 * dt / pas) // elle épouse le relief
        q.reste -= d / pas
        const t = cibles.percuter(q.p.x, q.p.y, q.p.z, q.rayon, q.choc, q.vus)
        if (t.length) { this.eclair(q.p, Math.max(0.5, q.epais * (q.vague ? 0.9 : 2.6))); this.onTouche(t, q.p, q); if (!q.perce) q.actif = false }
        else if (q.reste <= 0 || (!q.vague && q.p.y < sol(q.p.x, q.p.z) - VISEE.rase)) { q.actif = false; this.onFin(q.p) }
      }
      if (!q.actif) continue
      const v = this.t.copy(q.v).normalize()
      this.a.setXYZW(n, q.p.x, q.p.y, q.p.z, q.vague ? -q.epais * Math.min(1, 0.4 + q.age * 5) : q.epais)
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

    let k = 0
    for (const f of this.foudres) {
      f.age += dt / DUREE_ARC
      if (f.age >= 1) continue
      this.c.setXYZW(k, f.a.x, f.a.y, f.a.z, f.age)
      this.d.setXYZW(k++, f.b.x, f.b.y, f.b.z, f.graine)
    }
    if (this.foudres.length && this.foudres[0].age >= 1) this.foudres = this.foudres.filter(f => f.age < 1)
    this.arcs.visible = k > 0
    this.arcs.geometry.instanceCount = k
    if (k) this.c.needsUpdate = this.d.needsUpdate = true
  }

  vider() { for (const q of this.l) q.actif = false; this.eclairs.length = this.foudres.length = 0; this.mesh.geometry.instanceCount = 0; this.arcs.visible = false }
  dispose() { for (const m of [this.mesh, this.arcs]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose() } }
}
