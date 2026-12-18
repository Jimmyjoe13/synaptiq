/* Les armes de l'explorateur : modèles (public/sylve/armes.glb), pose dans la main et sillage d'un coup.
   Métal et bois presque noirs, patinés par les replis du monde ; ce qui brille prend la couleur d'éclat du joueur. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import type { TypeArme } from './types'

const BASE = `${import.meta.env.BASE_URL}sylve/`
let modeles: Promise<THREE.Group> | null = null

/** Durée de vie du sillage : net et bref. */
const VIE = 0.2
const NS = 24 // échantillons conservés
const SUB = 3 // points ajoutés entre deux échantillons, pour arrondir l'arc
const NP = (NS - 1) * SUB + 1

/** Ce qui se tient en main : les trois armes du joueur, et la hache du Bourreau, dessinée ici. */
export type Tenue = TypeArme | 'hache'
interface Piece { objet: THREE.Object3D; pointe: THREE.Vector3; tranchant: [THREE.Vector3, THREE.Vector3] | null }
interface Echantillon { a: THREE.Vector3; b: THREE.Vector3; t: number }

const vec3 = (t: number[]) => new THREE.Vector3(t[0], t[1], t[2])
/** Catmull-Rom uniforme entre p1 et p2 (p0 et p3 voisins), avec `u` dans 0..1. */
function catmull(out: THREE.Vector3, p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, u: number) {
  const u2 = u * u, u3 = u2 * u
  return out.set(
    0.5 * (2 * p1.x + (p2.x - p0.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (3 * p1.x - p0.x - 3 * p2.x + p3.x) * u3),
    0.5 * (2 * p1.y + (p2.y - p0.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (3 * p1.y - p0.y - 3 * p2.y + p3.y) * u3),
    0.5 * (2 * p1.z + (p2.z - p0.z) * u + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 + (3 * p1.z - p0.z - 3 * p2.z + p3.z) * u3))
}

/** Hache de bourreau : long manche, fer en croissant, contrepoids. Même repère que les autres armes : la prise à l'origine, le fer vers +y. */
function forgerHache(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], mat: number[] = [], lum: number[] = []
  const ajouter = (g: THREE.BufferGeometry, m: number, l: number | ((x: number, y: number) => number), facettes = true) => {
    const s = g.index ? g.toNonIndexed() : g
    if (facettes) s.computeVertexNormals()
    const p = s.getAttribute('position')
    pos.push(...(p.array as Float32Array)); nor.push(...(s.getAttribute('normal').array as Float32Array))
    for (let i = 0; i < p.count; i++) { mat.push(m); lum.push(typeof l === 'number' ? l : l(p.getX(i), p.getY(i))) }
    g.dispose()
  }
  ajouter(new THREE.CylinderGeometry(0.028, 0.034, 1.86, 8).translate(0, 0.3, 0), 1, 0, false)
  for (const y of [-0.5, -0.1, 0.3, 0.7]) ajouter(new THREE.TorusGeometry(0.038, 0.01, 4, 8).rotateX(Math.PI / 2).translate(0, y, 0), 0, 0, false)
  ajouter(new THREE.OctahedronGeometry(0.075).scale(1, 1.5, 1).translate(0, -0.7, 0), 0, 0.5)
  // fer : un croissant tourné vers +x, évidé du côté du manche ; son fil luit
  const f = new THREE.Shape()
  f.moveTo(0.02, 0.84); f.lineTo(0.16, 0.82)
  f.quadraticCurveTo(0.30, 0.62, 0.40, 0.44)
  f.quadraticCurveTo(0.66, 0.98, 0.36, 1.56)
  f.quadraticCurveTo(0.28, 1.34, 0.15, 1.2); f.lineTo(0.02, 1.18); f.closePath()
  const fil = (x: number, y: number) => { const b = 0.40 + 0.155 * (1 - ((y - 1) / 0.56) ** 2); return THREE.MathUtils.smoothstep(x, b - 0.055, b - 0.005) }
  const fer = new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -0.01)
  ajouter(fer, 0, fil)
  // pointe au dos, collier
  ajouter(new THREE.ConeGeometry(0.07, 0.34, 4).rotateZ(Math.PI / 2).translate(-0.2, 1.0, 0), 0, (x: number) => THREE.MathUtils.smoothstep(-x, 0.28, 0.36) * 0.7)
  ajouter(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8).translate(0, 1.01, 0), 0, 0)
  ajouter(new THREE.ConeGeometry(0.045, 0.22, 6).translate(0, 1.33, 0), 0, 0)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('_matiere', new THREE.Float32BufferAttribute(mat, 1))
  g.setAttribute('_lum', new THREE.Float32BufferAttribute(lum, 1))
  return g.rotateY(Math.PI) // comme les armes du pack, tournées d'un demi-tour dans la main
}

export class Armes {
  /** Taille de l'arme : celle du corps qui la porte. */
  echelle = 1
  /** À ajouter à la scène de chaque monde. */
  readonly objets: THREE.Object3D[]
  private groupe = new THREE.Group()
  private pieces = new Map<Tenue, Piece>()
  private courante: Piece | null = null
  private mat: THREE.ShaderMaterial
  private ruban: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private main: THREE.Object3D | null = null
  private p = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private trace: Echantillon[] = []
  private trainant = false
  private temps = 0
  private libre = false
  private voulue: Tenue | null = null // choix fait avant la fin du chargement
  private tmp = new THREE.Vector3()

  constructor(u: UniformesMonde) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...u, uEclat: { value: new THREE.Color(0.5, 0.8, 1) }, uLegende: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float _matiere, _lum;
        varying float vMat, vLum; varying vec3 vMonde, vN, vLoc, vNl;
        void main() {
          vec4 m = modelMatrix * vec4(position, 1.0);
          vMonde = m.xyz; vLoc = position; vNl = normal; vN = mat3(modelMatrix) * normal; vMat = _matiere; vLum = _lum;
          gl_Position = projectionMatrix * viewMatrix * m;
        }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uEclat; uniform float uLegende; varying float vMat, vLum; varying vec3 vMonde, vN, vLoc, vNl;
        void main() {
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN), rien = vec3(0.0);
          if (dot(n, v) < 0.0) n = -n;
          // patine : replis fins lus selon les trois axes, comme sur le masque
          float grave = repli(vLoc * 2.6 + 0.31, axes(normalize(vNl)), 0.0, rien).b;
          vec3 metal = vec3(0.075, 0.085, 0.11) * (0.55 + 1.0 * grave), bois = vec3(0.075, 0.05, 0.034) * (0.5 + 1.0 * grave);
          vec3 base = mix(metal, bois, vMat);
          float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
          // le métal accroche le clair de lune par un reflet vif sur les arêtes
          float luisant = pow(max(0.0, dot(reflect(-v, n), uLune)), 14.0) * (1.0 - vMat);
          vec3 c = base * (eclairer(n) + appoint(n, v) + lueurBraise(vMonde, n) * 1.5) * 0.55 + vec3(0.55, 0.72, 1.0) * luisant * 0.6 + uEclat * fr * 0.26;
          // pièce légendaire : des veines d'or courent dans la matière, et le fil bat doucement
          float veine = smoothstep(0.34, 0.10, grave) * (0.55 + 0.45 * sin(uTemps * 2.2 - vLoc.y * 5.0));
          c += vec3(1.0, 0.66, 0.22) * uLegende * (veine * 0.9 + fr * 0.35);
          c = mix(c, mix(uEclat, vec3(1.0, 0.78, 0.36), 0.45 * uLegende) * (1.25 + 0.35 * uLegende * sin(uTemps * 2.2)) + 0.08, vLum * vLum);
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    // sillage : ruban additif entre la garde et la pointe, qui s'éteint en 0,2 s
    const g = new THREE.BufferGeometry(), idx: number[] = []
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 6), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(NP * 4), 2).setUsage(THREE.DynamicDrawUsage))
    for (let i = 0; i < NP - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    g.setDrawRange(0, 0)
    this.ruban = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color() } },
      vertexShader: 'attribute vec2 aT; varying vec2 vT; void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      // aT.x : âge (0 neuf, 1 éteint) ; aT.y : -1 côté garde, +1 côté pointe, où la lumière se concentre
      fragmentShader: 'uniform vec3 uC; varying vec2 vT; void main() { float a = pow(max(0.0, 1.0 - vT.x), 1.7) * pow(smoothstep(-1.0, 1.0, vT.y), 1.6); gl_FragColor = vec4(uC * 1.7 * a + vec3(0.5) * a * a * a, 1.0); }',
    }))
    this.ruban.frustumCulled = false
    this.ruban.visible = false
    this.ruban.renderOrder = 8
    this.groupe.visible = false
    this.objets = [this.groupe, this.ruban]
  }

  /** Charge les modèles ; un échec ne reste pas en cache, l'appel suivant réessaie. */
  async charger() {
    if (this.pieces.size) return
    const m = await (modeles ??= new GLTFLoader().loadAsync(BASE + 'armes.glb').then(g => g.scene).catch(e => { modeles = null; throw e }))
    if (this.libre || this.pieces.size) return
    const hache = new THREE.Mesh(forgerHache(), this.mat)
    hache.frustumCulled = hache.visible = false
    this.groupe.add(hache)
    this.pieces.set('hache', { objet: hache, pointe: new THREE.Vector3(-0.45, 1.05, 0), tranchant: [new THREE.Vector3(-0.1, 0.8, 0), new THREE.Vector3(-0.42, 1.5, 0)] })
    for (const o of [...m.children]) {
      const type = o.name as Tenue, e = o.userData as { pointe: number[]; tranchant: number[][] | null }
      const objet = o.clone()
      objet.traverse(c => { const x = c as THREE.Mesh; if (x.isMesh) { x.material = this.mat; x.frustumCulled = false } })
      objet.visible = false
      this.groupe.add(objet)
      this.pieces.set(type, { objet, pointe: vec3(e.pointe), tranchant: e.tranchant ? [vec3(e.tranchant[0]), vec3(e.tranchant[1])] : null })
    }
    if (this.voulue) this.equiper(this.voulue, this.mat.uniforms.uEclat.value)
  }

  /** Arme en main (`null` : mains nues). `eclat` : couleur de ce qui brille. */
  equiper(type: Tenue | null, eclat: THREE.Color, legende = this.mat.uniforms.uLegende.value > 0) {
    this.voulue = type
    this.mat.uniforms.uLegende.value = legende ? 1 : 0
    this.mat.uniforms.uEclat.value.copy(eclat)
    this.ruban.material.uniforms.uC.value.copy(eclat)
    this.courante = null
    for (const [t, p] of this.pieces) { p.objet.visible = t === type; if (t === type) this.courante = p }
    this.vider()
    this.trainant = false
  }

  /** Os de la main : change avec la silhouette. */
  attacher(main: THREE.Object3D | null) { this.main = main }

  /** Sillage lumineux pendant un coup. */
  trainer(oui: boolean) { this.trainant = oui }

  /** Bout de l'arme, dans le monde : départ des projectiles. */
  pointe(out: THREE.Vector3) { return this.courante ? out.copy(this.courante.pointe).multiplyScalar(this.echelle).applyQuaternion(this.q).add(this.p) : out.copy(this.p) }

  /** À appeler après la mise à jour de l'explorateur (les os doivent être à jour dans le monde). */
  maj(dt: number) {
    this.temps += dt
    const piece = this.courante, main = this.main
    this.groupe.visible = !!piece && !!main
    if (piece && main) {
      // le corps est mis à l'échelle de façon inégale : l'arme ne peut pas être enfant de l'os, elle en recopie
      // la position (dans le monde) et l'orientation (produit des rotations, sans échelle)
      this.p.setFromMatrixPosition(main.matrixWorld)
      this.q.copy(main.quaternion)
      for (let o = main.parent; o; o = o.parent) this.q.premultiply(o.quaternion)
      this.groupe.position.copy(this.p)
      this.groupe.quaternion.copy(this.q)
      this.groupe.scale.setScalar(this.echelle)
    }
    // sillage : un échantillon par image tant que le coup dure, les plus vieux s'éteignent
    const t = this.temps
    while (this.trace.length && t - this.trace[0].t > VIE) this.trace.shift()
    if (this.trainant && piece?.tranchant && main) {
      const e: Echantillon = this.trace.length >= NS ? this.trace.shift()! : { a: new THREE.Vector3(), b: new THREE.Vector3(), t }
      e.t = t
      e.a.copy(piece.tranchant[0]).multiplyScalar(this.echelle).applyQuaternion(this.q).add(this.p)
      e.b.copy(piece.tranchant[1]).multiplyScalar(this.echelle).applyQuaternion(this.q).add(this.p)
      this.trace.push(e)
    }
    this.dessiner()
  }

  private dessiner() {
    const tr = this.trace, n = tr.length
    this.ruban.visible = n > 1
    if (n < 2) return
    const pos = this.ruban.geometry.getAttribute('position') as THREE.BufferAttribute, aT = this.ruban.geometry.getAttribute('aT') as THREE.BufferAttribute
    let k = 0
    // du plus récent au plus ancien, les deux bords étant arrondis séparément
    for (let i = n - 1; i >= 0; i--) {
      const dernier = i === 0
      for (let s = 0; s < (dernier ? 1 : SUB); s++) {
        const u = s / SUB, ia = Math.min(n - 1, i + 1), ib = i, ic = Math.max(0, i - 1), id = Math.max(0, i - 2)
        // entre l'échantillon i (récent) et i-1 (plus ancien) : voisins ia, id
        const age = THREE.MathUtils.lerp((this.temps - tr[ib].t) / VIE, (this.temps - tr[ic].t) / VIE, dernier ? 0 : u)
        for (const bord of [0, 1]) {
          const pt = (j: number) => (bord ? tr[j].b : tr[j].a)
          catmull(this.tmp, pt(ia), pt(ib), pt(ic), pt(id), dernier ? 0 : u)
          pos.setXYZ(k * 2 + bord, this.tmp.x, this.tmp.y, this.tmp.z)
          aT.setXY(k * 2 + bord, THREE.MathUtils.clamp(age, 0, 1), bord ? 1 : -1)
        }
        k++
      }
    }
    pos.needsUpdate = aT.needsUpdate = true
    this.ruban.geometry.setDrawRange(0, Math.max(0, (k - 1) * 6))
  }

  /** Efface le sillage : après une téléportation, il ne doit pas traverser la carte. */
  vider() { this.trace.length = 0; this.ruban.visible = false }

  dispose() {
    this.libre = true
    this.groupe.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
    this.groupe.clear()
    this.pieces.clear()
    this.mat.dispose()
    this.ruban.geometry.dispose()
    this.ruban.material.dispose()
  }
}
