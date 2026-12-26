/* Ce qui menace le joueur sans être un corps : signaux au sol, anneaux de choc, orbes, éclats blancs et braises.
   Partagé par les hérauts et les généraux. Le danger se lit toujours de la même façon : ce qui arrive en ligne se pare
   (un éclat blanc donne l'instant), ce qui rougeoie au sol s'esquive, ce qui court en anneau se saute. */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import { matEclat, matHalo, matOmbre, matSignal } from './creatures-formes.ts'
import type { Son } from './sons'
import type { Adversaire, CoupRecu, Proie, Reaction } from './types.ts'

/** L'éclat blanc d'un coup parable précède le contact de ce temps. Même valeur que chez les créatures : le réflexe s'apprend une fois. */
export const PREVIENT = 0.3
const DUREE_ECLAT = 0.24
const NB_SIGNAUX = 12, NB_ANNEAUX = 7, NB_ORBES = 30, NB_ECLATS = 6, NB_BRAISES = 1200, NB_OMBRES = 6
const NU = 26, NV = 10 // maille d'un signal : le long de l'angle (ou de la ligne), et du centre vers le bord
const SEG = 84 // côtés d'un anneau
export const ROUGE = new THREE.Color(1, 0.2, 0.14)
export const BLANC = new THREE.Color(0.62, 0.74, 1)

export type Sol = (x: number, z: number) => number
export interface OptionsSignal {
  forme: 'cercle' | 'arc' | 'ligne'
  x: number; z: number
  cap?: number // orientation d'un arc ou d'une ligne
  portee: number // rayon, ou longueur
  dedans?: number // arc : rayon où il commence
  demi?: number // arc : demi-ouverture
  largeur?: number // ligne
  duree: number
  verrou?: number // temps avant la fin où il ne bouge plus
  coul?: THREE.Color
}
/** Un signal au sol : il se remplit, se fige, flambe quand le coup tombe, puis s'efface. */
export class Signal {
  actif = false
  t = 0
  o!: OptionsSignal
  private fin = 0 // avancée du flash ou de l'effacement
  private etat: 'emplit' | 'flambe' | 'efface' = 'emplit'
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private pos: THREE.BufferAttribute
  private uv: THREE.BufferAttribute
  private sol: () => Sol
  constructor(u: UniformesMonde, sol: () => Sol) {
    this.sol = sol
    const n = (NU + 1) * (NV + 1), ix: number[] = []
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const q = j * (NU + 1) + i; ix.push(q, q + 1, q + NU + 1, q + 1, q + NU + 2, q + NU + 1) }
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    g.setAttribute('aUv', this.uv)
    g.setIndex(ix)
    this.mesh = new THREE.Mesh(g, matSignal(u))
    this.mesh.frustumCulled = this.mesh.visible = false
    this.mesh.renderOrder = 2
  }
  get fige() { return this.t >= this.o.duree - (this.o.verrou ?? 0) }
  lancer(o: OptionsSignal) {
    this.o = { ...o }
    this.actif = true
    this.t = this.fin = 0
    this.etat = 'emplit'
    const u = this.mesh.material.uniforms
    u.uType.value = o.forme === 'ligne' ? 0 : o.forme === 'cercle' ? 1 : 2
    u.uCoul.value.copy(o.coul ?? ROUGE)
    u.uFlash.value = u.uProg.value = u.uVerrou.value = 0
    let k = 0
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const a = i / NU, b = j / NV
      if (o.forme === 'ligne') this.uv.setXY(k++, a * 2 - 1, b * 2 - 1)
      else if (o.forme === 'arc') this.uv.setXY(k++, b, a * 2 - 1)
      else this.uv.setXY(k++, Math.cos(a * Math.PI * 2) * b * 1.3, Math.sin(a * Math.PI * 2) * b * 1.3)
    }
    this.uv.needsUpdate = true
    this.dessiner()
    this.mesh.visible = true
  }
  /** Déplace le signal tant qu'il n'est pas figé. */
  placer(x: number, z: number, cap = this.o.cap) { if (this.fige || !this.actif) return; this.o.x = x; this.o.z = z; this.o.cap = cap; this.dessiner() }
  private dessiner() {
    const { x, z, portee, forme } = this.o, cap = this.o.cap ?? 0, sol = this.sol(), sx = Math.sin(cap), cz = Math.cos(cap), a = this.pos.array as Float32Array
    let k = 0
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const s = i / NU, b = j / NV
      let px: number, pz: number
      if (forme === 'ligne') { const l = s * portee, w = (b - 0.5) * (this.o.largeur ?? 1.4); px = x + sx * l + cz * w; pz = z + cz * l - sx * w }
      else {
        const an = forme === 'arc' ? cap + (s * 2 - 1) * (this.o.demi ?? 1) : s * Math.PI * 2, d0 = this.o.dedans ?? 0, r = forme === 'arc' ? d0 + (portee - d0) * b : b * 1.3 * portee
        px = x + (forme === 'arc' ? Math.sin(an) : Math.cos(an)) * r; pz = z + (forme === 'arc' ? Math.cos(an) : Math.sin(an)) * r
      }
      a[k++] = px; a[k++] = sol(px, pz) + 0.14; a[k++] = pz
    }
    this.pos.needsUpdate = true
  }
  /** Le coup est annulé : le signal s'efface sans flamber. */
  lever() { if (this.actif && this.etat === 'emplit') { this.etat = 'efface'; this.fin = 0 } }
  maj(dt: number) {
    if (!this.actif) return
    const u = this.mesh.material.uniforms
    this.t += dt
    if (this.etat === 'emplit') {
      u.uProg.value = Math.min(1, this.t / this.o.duree)
      u.uVerrou.value = this.fige ? 1 : 0
      u.uOpa.value = Math.min(1, this.t * 8)
      if (this.t >= this.o.duree) { this.etat = 'flambe'; this.fin = 0 }
      return
    }
    this.fin += dt * (this.etat === 'flambe' ? 3.6 : 6)
    if (this.etat === 'flambe') { u.uFlash.value = Math.min(1, 0.001 + this.fin); u.uOpa.value = Math.max(0, 1 - this.fin * 0.7) } else u.uOpa.value = Math.max(0, 1 - this.fin)
    if (this.fin >= 1) this.vider()
  }
  vider() { this.actif = this.mesh.visible = false }
}

export interface OptionsAnneau {
  x: number; z: number
  de: Adversaire
  degats: number
  vitesse: number
  depuis?: number // rayon de départ
  portee: number // rayon où il s'éteint
  marche?: number // hauteur à franchir
  coul?: THREE.Color
  trou?: { cap: number; demi: number } // passage laissé libre
}
interface Anneau extends OptionsAnneau { actif: boolean; r: number; passe: boolean; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; y: THREE.BufferAttribute }

export interface OptionsOrbe {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  de: Adversaire
  degats: number
  rayon?: number
  vie?: number
  suit?: number // vitesse de virage vers le joueur (rad/s)
  coul: THREE.Color
  /** Où le renvoyer : l'ennemi qui l'a lancé. */
  emetteur(): { x: number; y: number; z: number } | null
}
interface Orbe extends OptionsOrbe { actif: boolean; t: number; renvoye: boolean; eclat: number; luit: boolean; traine: number }

export interface OptionsBraises { vitesse?: number; monte?: number; coul?: THREE.Color; duree?: number; taille?: number; pesanteur?: number; etendue?: number }

export class Menaces {
  readonly groupe = new THREE.Group()
  onSon: (s: Son, x: number, z: number, force?: number, hauteur?: number) => void = () => {}
  /** Un orbe renvoyé par une parade vole vers son lanceur. Vrai s'il a touché. */
  onRenvoi: (x: number, y: number, z: number, degats: number) => boolean = () => false
  sol: Sol = () => 0
  private signaux: Signal[]
  private anneaux: Anneau[] = []
  private orbes: Orbe[] = []
  private meshOrbes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private coulOrbes: THREE.InstancedBufferAttribute
  private halos: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private etoiles: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private etoileA: THREE.InstancedBufferAttribute
  private eclats: { p: () => THREE.Vector3; t: number; taille: number }[] = []
  private ombres: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private ombreA: THREE.InstancedBufferAttribute
  private nbOmbres = 0
  private braises: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private iB = 0
  private temps = { value: 0 }
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private v = new THREE.Vector3()
  private e = new THREE.Vector3()
  private col = new THREE.Color()
  private recu: CoupRecu = { degats: 0, x: 0, z: 0, de: 'brumelle', parable: false }

  constructor(u: UniformesMonde) {
    this.signaux = Array.from({ length: NB_SIGNAUX }, () => new Signal(u, () => this.sol))
    this.groupe.add(...this.signaux.map(s => s.mesh))
    for (let i = 0; i < NB_ANNEAUX; i++) this.anneaux.push(this.creerAnneau(u))
    const instance = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, n: number) => {
      const x = new THREE.InstancedMesh(g, m, n)
      x.frustumCulled = false
      x.count = 0
      x.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.groupe.add(x)
      return x
    }
    const attribut = (x: THREE.InstancedMesh, nom: string, n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; x.geometry.setAttribute(nom, a); return a }
    this.meshOrbes = instance(new THREE.IcosahedronGeometry(1, 2), matNote(u), NB_ORBES)
    this.coulOrbes = attribut(this.meshOrbes, 'iC', NB_ORBES)
    this.halos = instance(new THREE.PlaneGeometry(1, 1), matHalo(u), NB_ORBES)
    this.halos.setColorAt(0, this.col.set(0))
    this.halos.instanceColor!.setUsage(THREE.DynamicDrawUsage)
    this.halos.renderOrder = 6
    this.etoiles = instance(new THREE.PlaneGeometry(2, 2), matEclat(), NB_ECLATS)
    this.etoileA = attribut(this.etoiles, 'iA', NB_ECLATS)
    this.etoiles.renderOrder = 9
    this.ombres = instance(new THREE.PlaneGeometry(1, 1), matOmbre(u), NB_OMBRES)
    this.ombreA = attribut(this.ombres, 'iA', NB_OMBRES)
    this.ombres.renderOrder = -1
    // braises : lancées une fois, leur course est calculée par la carte graphique
    const g = new THREE.BufferGeometry(), d = (n: number, r = 0) => new THREE.BufferAttribute(new Float32Array(NB_BRAISES * n).fill(r), n).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', d(3)); g.setAttribute('aV', d(4)); g.setAttribute('aT', d(3, -99)); g.setAttribute('aC', d(3))
    this.braises = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.temps, uHauteur: u.uHauteur },
      vertexShader: /* glsl */`
        attribute vec4 aV; attribute vec3 aT, aC; uniform float uT, uHauteur; varying vec3 vC;
        void main() {
          float age = uT - aT.x, k = age / max(aT.y, 0.01);
          if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec3(0.0); return; }
          // l'air freine les braises, et elles dansent en retombant
          float l = (1.0 - exp(-2.2 * age)) / 2.2;
          vec3 p = position + aV.xyz * l + vec3(sin(age * 5.0 + aT.x * 40.0), 0.0, cos(age * 4.3 + aT.x * 31.0)) * 0.10 * k;
          p.y -= 0.5 * aV.w * age * age;
          vec4 m = viewMatrix * vec4(p, 1.0);
          vC = aC * (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.05, k + 0.02);
          gl_Position = projectionMatrix * m;
          gl_PointSize = clamp(aT.z * uHauteur / max(0.3, -m.z), 1.0, 60.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (pow(max(0.0, 1.0 - d), 2.0) + 1.6 * exp(-d * d * 14.0)), 1.0); }',
    }))
    this.braises.frustumCulled = false
    this.braises.renderOrder = 7
    this.groupe.add(this.braises)
  }

  /* ── signaux, éclats, braises ── */
  signaler(o: OptionsSignal) { const s = this.signaux.find(x => !x.actif) ?? this.signaux[0]; s.lancer(o); return s }
  /** Éclat blanc d'un coup parable, accroché à un point mobile. */
  luire(p: () => THREE.Vector3, taille = 1) {
    if (this.eclats.length >= NB_ECLATS) this.eclats.shift()
    this.eclats.push({ p, t: 0, taille })
    const q = p()
    this.onSon('eclat', q.x, q.z)
  }
  jaillir(x: number, y: number, z: number, n: number, o: OptionsBraises = {}) {
    const g = this.braises.geometry, p = g.getAttribute('position'), v = g.getAttribute('aV'), t = g.getAttribute('aT'), c = g.getAttribute('aC'), vit = o.vitesse ?? 5, e = o.etendue ?? 0.2, coul = o.coul ?? ROUGE
    for (let i = 0; i < n; i++) {
      const k = (this.iB = (this.iB + 1) % NB_BRAISES), a = Math.random() * 6.283, w = Math.random() * 2 - 1, r = Math.sqrt(1 - w * w), s = vit * (0.3 + 0.7 * Math.random()), f = 0.7 + Math.random() * 0.6
      p.setXYZ(k, x + (Math.random() - 0.5) * 2 * e, y + (Math.random() - 0.5) * e, z + (Math.random() - 0.5) * 2 * e)
      v.setXYZW(k, Math.cos(a) * r * s, Math.abs(w) * s * 0.7 + (o.monte ?? 2), Math.sin(a) * r * s, o.pesanteur ?? 6)
      t.setXYZ(k, this.temps.value - Math.random() * 0.03, (o.duree ?? 0.9) * (0.5 + Math.random() * 0.7), (o.taille ?? 0.1) * (0.5 + Math.random()))
      c.setXYZ(k, coul.r * f, coul.g * f, coul.b * f)
    }
    p.needsUpdate = v.needsUpdate = t.needsUpdate = c.needsUpdate = true
  }
  /** Tache sombre sous un corps ; à redemander à chaque image. */
  ombrer(x: number, z: number, taille: number, force = 1) {
    if (this.nbOmbres >= NB_OMBRES) return
    const k = this.nbOmbres++, s = this.sol, e = 0.6, n = this.v.set(s(x - e, z) - s(x + e, z), 2 * e, s(x, z - e) - s(x, z + e)).normalize()
    this.q.setFromUnitVectors(AVANT, n)
    this.ombres.setMatrixAt(k, this.m.compose(this.e.set(x, s(x, z) + 0.06, z), this.q, TAILLE.setScalar(taille)))
    this.ombreA.setXYZW(k, force, 0, 0, 0)
  }

  /* ── anneaux de choc ── */
  private creerAnneau(u: UniformesMonde): Anneau {
    const g = new THREE.BufferGeometry(), d: number[] = [], ix: number[] = []
    for (let k = 0; k < 3; k++) for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2
      d.push(Math.cos(a), Math.sin(a), k)
      if (k < 2 && i < SEG) { const q = k * (SEG + 1) + i; ix.push(q, q + 1, q + SEG + 1, q + 1, q + SEG + 2, q + SEG + 1) }
    }
    const y = new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 1).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', new THREE.Float32BufferAttribute(d, 3))
    g.setAttribute('aY', y)
    g.setIndex(ix)
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { ...u, uC: { value: new THREE.Vector4() }, uCoul: { value: new THREE.Color() }, uOpa: { value: 1 }, uTrou: { value: new THREE.Vector2(0, 0) } },
      vertexShader: /* glsl */`
        attribute float aY; uniform vec4 uC; varying vec2 vP; varying vec3 vMonde;
        void main() {
          float k = position.z, r = max(0.0, uC.z + (k < 0.5 ? 0.30 : k < 1.5 ? 0.0 : -2.4));
          vMonde = vec3(uC.x + position.x * r, aY + (k > 0.5 && k < 1.5 ? uC.w : 0.10), uC.y + position.y * r);
          vP = vec2(k, atan(position.x, position.y));
          gl_Position = projectionMatrix * viewMatrix * vec4(vMonde, 1.0);
        }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uCoul; uniform float uOpa; uniform vec2 uTrou; varying vec2 vP; varying vec3 vMonde;
        void main() {
          float k = vP.x, b = bruitSol(vMonde.xz * 2.6 + vec2(0.0, vMonde.y * 4.0) - uTemps * vec2(0.4, 1.3));
          // mur vif au pied, crête nette ; derrière lui, une traîne qui s'éteint
          float mur = (1.0 - k) * (1.0 - k) * 1.1 + smoothstep(0.72, 1.0, k) * (0.45 + 0.9 * b), traine = pow(clamp(2.0 - k, 0.0, 1.0), 2.6) * (0.35 + 0.55 * b);
          float a = k < 1.0 ? mur : traine;
          if (uTrou.y > 0.0) { float e = abs(atan(sin(vP.y - uTrou.x), cos(vP.y - uTrou.x))); a *= smoothstep(uTrou.y - 0.04, uTrou.y + 0.03, e); }
          gl_FragColor = vec4((uCoul * a * 1.5 + a * a * 0.22) * uOpa, 1.0);
        }`,
    }))
    mesh.frustumCulled = mesh.visible = false
    mesh.renderOrder = 5
    this.groupe.add(mesh)
    return { actif: false, r: 0, passe: false, mesh, y, x: 0, z: 0, de: 'brumelle', degats: 0, vitesse: 0, portee: 0 }
  }
  onduler(o: OptionsAnneau) {
    const a = this.anneaux.find(x => !x.actif) ?? this.anneaux[0]
    Object.assign(a, { trou: undefined, marche: undefined, coul: undefined, depuis: 0 }, o, { actif: true, r: o.depuis ?? 0.6, passe: false })
    a.mesh.visible = true
    const u = a.mesh.material.uniforms
    u.uCoul.value.copy(o.coul ?? ROUGE)
    u.uTrou.value.set(o.trou?.cap ?? 0, o.trou?.demi ?? 0)
  }
  private anneauxMaj(dt: number, p: Proie) {
    for (const a of this.anneaux) {
      if (!a.actif) continue
      const avant = a.r
      a.r += a.vitesse * dt
      if (a.r >= a.portee) { a.actif = a.mesh.visible = false; continue }
      const haut = (a.marche ?? 0.72) * 0.86
      // un anneau touche quand sa crête traverse le joueur, si ses pieds sont sous la marche
      const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz)
      if (!a.passe && d >= avant - 0.35 && d <= a.r + 0.35) {
        const t = a.trou, libre = t && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - t.cap), Math.cos(Math.atan2(dx, dz) - t.cap))) < t.demi
        if (libre) a.passe = true
        else if (p.y - this.sol(p.x, p.z) < (a.marche ?? 0.72)) { a.passe = true; this.frapper(p, { degats: a.degats, x: a.x, z: a.z, de: a.de, parable: false }) } else if (a.r > d + 0.3) a.passe = true
      }
      const y = a.y.array as Float32Array
      for (let i = 0; i <= SEG; i++) {
        const an = (i / SEG) * Math.PI * 2, h = this.sol(a.x + Math.cos(an) * a.r, a.z + Math.sin(an) * a.r), r2 = Math.max(0, a.r - 2.4)
        y[i] = y[SEG + 1 + i] = h
        y[(SEG + 1) * 2 + i] = this.sol(a.x + Math.cos(an) * r2, a.z + Math.sin(an) * r2)
      }
      a.y.needsUpdate = true
      const u = a.mesh.material.uniforms
      u.uC.value.set(a.x, a.z, a.r, haut)
      u.uOpa.value = Math.min(1, (a.r - (a.depuis ?? 0)) * 0.8) * Math.min(1, (a.portee - a.r) * 0.35)
    }
  }
  /** Un coup arrive sur le joueur ; rend ce qu'il en a fait. */
  frapper(p: Proie, c: CoupRecu): Reaction { return p.recevoir(Object.assign(this.recu, { lance: undefined }, c)) }

  /* ── orbes ── */
  lancer(o: OptionsOrbe) {
    const q = this.orbes.find(x => !x.actif), n = { rayon: 0.34, vie: 4, suit: 0, ...o, actif: true, t: 0, renvoye: false, eclat: 0, luit: false, traine: 0 }
    if (q) Object.assign(q, n)
    else if (this.orbes.length < NB_ORBES) this.orbes.push(n)
  }
  private orbesMaj(dt: number, p: Proie) {
    let n = 0
    for (const o of this.orbes) {
      if (!o.actif) continue
      o.t += dt
      const but = o.renvoye ? o.emetteur() : o.suit ? { x: p.x, y: p.y + 1, z: p.z } : null
      if (o.renvoye && !but) { o.actif = false; continue }
      if (but) {
        // courbe sa course sans changer d'allure
        const v = Math.hypot(o.vx, o.vy, o.vz), dx = but.x - o.x, dy = but.y - o.y, dz = but.z - o.z, d = Math.hypot(dx, dy, dz) + 1e-6, k = Math.min(1, (o.renvoye ? 10 : o.suit!) * dt)
        o.vx += (dx / d * v - o.vx) * k; o.vy += (dy / d * v - o.vy) * k; o.vz += (dz / d * v - o.vz) * k
      }
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt
      const bas = this.sol(o.x, o.z) + 0.12
      if (o.y < bas + 0.5 && !o.renvoye) o.y += (bas + 0.5 - o.y) * Math.min(1, dt * 6) // rase le sol au lieu de s'y briser
      if (o.t > o.vie! || o.y < bas - 0.6) { o.actif = false; this.jaillir(o.x, o.y, o.z, 8, { coul: o.coul, vitesse: 2.5, duree: 0.5 }); continue }
      if ((o.traine += dt) > 0.035) { o.traine = 0; this.jaillir(o.x, o.y, o.z, 1, { coul: o.coul, vitesse: 0.4, monte: 0.2, pesanteur: 0, duree: 0.55, taille: o.rayon! * 0.5, etendue: 0.06 }) }
      const dx = o.x - p.x, dy = o.y - (p.y + 1), dz = o.z - p.z, d = Math.hypot(dx, dy, dz)
      if (o.renvoye) { if (this.onRenvoi(o.x, o.y, o.z, o.degats)) { o.actif = false; this.jaillir(o.x, o.y, o.z, 26, { coul: o.coul, vitesse: 7 }) } }
      else {
        const v = Math.hypot(o.vx, o.vz)
        if (!o.luit && dx * o.vx + dz * o.vz < 0 && (d - 0.9) / Math.max(1, v) < PREVIENT) { o.luit = true; this.luire(() => this.v.set(o.x, o.y, o.z), 0.8) }
        if (d < 0.62 + o.rayon!) {
          const r = this.frapper(p, { degats: o.degats, x: o.x - o.vx * 0.2, z: o.z - o.vz * 0.2, de: o.de, parable: true })
          if (r === 'pare') { o.renvoye = true; o.t = 0; o.vie = 3; const k = 20 / Math.max(1, Math.hypot(o.vx, o.vy, o.vz)); o.vx *= -k; o.vy *= -k; o.vz *= -k }
          else if (r === 'touche' || r === 'garde') { o.actif = false; this.jaillir(o.x, o.y, o.z, 18, { coul: o.coul, vitesse: 5 }) }
        }
      }
      if (!o.actif) continue
      const s = o.rayon! * Math.min(1, o.t * 7)
      this.meshOrbes.setMatrixAt(n, this.m.compose(this.e.set(o.x, o.y, o.z), this.q.identity(), TAILLE.setScalar(s)))
      this.coulOrbes.setXYZW(n, o.coul.r, o.coul.g, o.coul.b, o.renvoye ? 1 : 0)
      this.halos.setMatrixAt(n, this.m.compose(this.e, this.q, TAILLE.setScalar(s * 5.2)))
      this.halos.setColorAt(n, this.col.copy(o.coul).multiplyScalar(o.renvoye ? 1.6 : 0.8))
      n++
    }
    this.meshOrbes.count = this.halos.count = n
    if (n) { this.meshOrbes.instanceMatrix.needsUpdate = this.coulOrbes.needsUpdate = this.halos.instanceMatrix.needsUpdate = true; this.halos.instanceColor!.needsUpdate = true }
  }

  /** À appeler une fois par image, après avoir demandé les ombres. */
  maj(dt: number, p: Proie) {
    this.temps.value += dt
    for (const s of this.signaux) s.maj(dt)
    this.anneauxMaj(dt, p)
    this.orbesMaj(dt, p)
    let n = 0
    for (const e of this.eclats) {
      e.t += dt / DUREE_ECLAT
      if (e.t >= 1) continue
      this.etoiles.setMatrixAt(n, this.m.makeTranslation(e.p()))
      this.etoileA.setXYZW(n++, e.t, e.taille, 0, 0)
    }
    if (this.eclats.length && this.eclats[0].t >= 1) this.eclats = this.eclats.filter(e => e.t < 1)
    this.etoiles.count = n
    if (n) this.etoiles.instanceMatrix.needsUpdate = this.etoileA.needsUpdate = true
    this.ombres.count = this.nbOmbres
    if (this.nbOmbres) this.ombres.instanceMatrix.needsUpdate = this.ombreA.needsUpdate = true
    this.nbOmbres = 0
  }
  /** Plus rien ne menace : fin d'un duel, changement de monde. */
  vider() {
    for (const s of this.signaux) s.vider()
    for (const a of this.anneaux) a.actif = a.mesh.visible = false
    for (const o of this.orbes) o.actif = false
    this.eclats.length = this.nbOmbres = 0
    this.meshOrbes.count = this.halos.count = this.etoiles.count = this.ombres.count = 0
  }
  dispose() {
    this.groupe.removeFromParent()
    for (const o of [...this.signaux.map(s => s.mesh), ...this.anneaux.map(a => a.mesh), this.meshOrbes, this.halos, this.etoiles, this.ombres, this.braises]) {
      o.geometry.dispose()
      o.material.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    }
  }
}
const AVANT = new THREE.Vector3(0, 0, 1)
const TAILLE = new THREE.Vector3()

/** Orbe lancé par un ennemi nommé : coque sombre, cœur vif de sa couleur. iC = couleur, renvoyé ou non. */
function matNote(u: UniformesMonde) {
  return new THREE.ShaderMaterial({
    uniforms: { ...u },
    vertexShader: /* glsl */`
      attribute vec4 iC; varying vec3 vMonde, vN, vL; varying vec4 vC;
      void main() {
        vec4 m = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vMonde = m.xyz; vC = iC; vL = position; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      varying vec3 vMonde, vN, vL; varying vec4 vC;
      void main() {
        vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN);
        float d = clamp(dot(n, v), 0.0, 1.0), fr = pow(1.0 - d, 2.2), b = bruitSol((vL.xy + vL.z) * 5.0 + uTemps * 3.0);
        vec3 c = vC.rgb * (0.06 + 1.5 * pow(d, 5.0) * (0.6 + 0.8 * b) + 1.1 * fr) + pow(d, 14.0) * 1.1;
        gl_FragColor = vec4(brume(mix(c, c * 1.5 + 0.2, vC.w), vMonde), 1.0);
      }`,
  })
}
