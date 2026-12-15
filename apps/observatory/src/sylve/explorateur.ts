/* L'explorateur masqué : corps animé (KayKit, CC0) réhabillé par shader, masque lumineux, cape, traînée. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Cape } from './cape'
import { GLSL_MONDE, NB_PAS, type UniformesMonde } from './commun'
import { CATALOGUE, type Apparence } from './progression'

/** Proportions : jambes et buste allongés, tête réduite, pour quitter l'allure « jouet ». */
const JAMBE = 1.5
const TETE = 0.64
const CARRURE = 0.84 // resserre le corps
const HANCHES = 0.41

export type Allure = 'repos' | 'marche' | 'course' | 'saut' | 'plane' | 'glisse'
const CLIPS: Record<Allure, string> = { repos: 'Idle', marche: 'Walking_A', course: 'Running_A', saut: 'Jump_Idle', plane: 'Jump_Idle', glisse: 'Jump_Idle' }

const chargeur = new GLTFLoader()
const BASE = `${import.meta.env.BASE_URL}sylve/`
let clips: Promise<THREE.AnimationClip[]> | null = null

/** Adapte les animations aux nouvelles proportions : seules les hanches gardent leur déplacement. */
function chargerClips() {
  return (clips ??= chargeur.loadAsync(BASE + 'animations.glb').then(g => {
    for (const c of g.animations) {
      c.tracks = c.tracks.filter(t => !t.name.endsWith('.position') || t.name === 'hips.position')
      for (const t of c.tracks) if (t.name === 'hips.position') for (let i = 1; i < t.values.length; i += 3) t.values[i] *= JAMBE
    }
    return g.animations
  }).catch(e => { clips = null; throw e })) // un échec ne doit pas rester en cache : l'ouverture suivante réessaie
}

const couleurDe = (k: keyof Apparence, id: string) => new THREE.Color(CATALOGUE[k].choix.find(c => c.id === id)?.couleur ?? '#ffffff')

export class Explorateur {
  readonly racine = new THREE.Group()
  readonly cape: Cape
  readonly trainee: Trainee
  readonly position = this.racine.position
  cap = 0
  private corps: THREE.Object3D | null = null
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private courante = ''
  private geste: { nom: string; fin: number } | null = null
  private mat: THREE.ShaderMaterial
  private matMasque: THREE.ShaderMaterial
  private masque = new THREE.Group()
  private buste: THREE.Object3D | null = null
  private bassin: THREE.Object3D | null = null
  private silhouette = '' // silhouette réellement chargée
  private voulue = '' // dernier choix demandé : il gagne si plusieurs chargements se croisent
  private libre = false
  private formeMasque = ''
  private penche = 0
  private roulis = 0
  private dernierCap = 0
  private chemin = 0
  private pied = 1
  private iPas = 0
  private temps = 0

  constructor(private u: UniformesMonde) {
    this.cape = new Cape(u)
    this.trainee = new Trainee(u)
    this.racine.rotation.order = 'YXZ'
    const uniforms = { ...u, map: { value: null as THREE.Texture | null }, uEtoffe: { value: new THREE.Color() }, uEclat: { value: new THREE.Color() } }
    this.mat = new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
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
        uniform sampler2D map; uniform vec3 uEtoffe, uEclat;
        varying vec3 vMonde, vN; varying vec2 vUv;
        void main() {
          vec3 t = texture2D(map, vUv).rgb, v = normalize(cameraPosition - vMonde), n = normalize(vN);
          if (dot(n, v) < 0.0) n = -n;
          float l = dot(t, vec3(0.3, 0.59, 0.11)), s = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b));
          // la texture d'origine ne sert plus qu'à distinguer étoffe, cuir et métal
          vec3 c = mix(uEtoffe * (0.25 + 1.1 * l), vec3(0.13, 0.14, 0.17) * (0.4 + 1.4 * l), smoothstep(0.22, 0.02, s) * 0.7);
          c = mix(c, uEtoffe.gbr * (0.25 + 0.7 * l), smoothstep(0.25, 0.5, s) * 0.18);
          float fr = pow(1.0 - max(0.0, dot(n, v)), 3.0);
          c = c * (eclairer(n) + appoint(n, v)) * 0.50 + uEclat * fr * 0.12 + vec3(0.5, 0.7, 1.0) * fr * max(0.0, dot(n, uLune)) * 0.5;
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    this.matMasque = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...u, uEclat: uniforms.uEclat },
      vertexShader: 'attribute float aLum; varying float vLum; varying vec3 vMonde, vN, vLoc, vNl; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vLoc = position; vNl = normal; vN = mat3(modelMatrix) * normal; vLum = aLum; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: `${GLSL_MONDE} uniform vec3 uEclat; varying float vLum; varying vec3 vMonde, vN, vLoc, vNl;
        void main() {
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN), rien = vec3(0.0); if (dot(n, v) < 0.0) n = -n;
          // os patiné, gravé de fins replis
          float grave = repli(vLoc * 0.40 + 0.13, axes(normalize(vNl)), 0.0, rien).b;
          vec3 os = vec3(0.26, 0.25, 0.23) * (0.30 + 0.80 * grave) * (eclairer(n) + appoint(n, v) * 0.42) * 0.5 + uEclat * smoothstep(0.30, 0.06, grave) * 0.06 + uEclat * pow(1.0 - max(0.0, dot(n, v)), 3.0) * 0.2;
          gl_FragColor = vec4(brume(mix(os, uEclat * 1.15 + 0.06, vLum), vMonde), 1.0);
        }`,
    })
  }

  /** Objets à ajouter à chaque nouveau monde. */
  get objets() { return [this.racine, this.cape.mesh, this.trainee.ruban, this.trainee.grains] }

  async habiller(a: Apparence) {
    const etoffe = couleurDe('etoffe', a.etoffe), eclat = couleurDe('eclat', a.eclat)
    this.mat.uniforms.uEtoffe.value.copy(etoffe)
    this.mat.uniforms.uEclat.value.copy(eclat)
    this.u.uEclatJoueur.value.copy(eclat)
    this.cape.habiller(etoffe, eclat, a.cape)
    this.trainee.habiller(a.trainee, eclat)
    if (a.masque !== this.formeMasque) {
      this.formeMasque = a.masque
      for (const m of this.masque.children) (m as THREE.Mesh).geometry.dispose()
      this.masque.clear()
      this.masque.add(new THREE.Mesh(formerMasque(a.masque), this.matMasque))
    }
    this.voulue = a.silhouette
    if (a.silhouette === this.silhouette) return
    let gltf, anims
    try {
      ;[gltf, anims] = await Promise.all([chargeur.loadAsync(`${BASE}${a.silhouette}.glb`), chargerClips()])
    } catch (e) {
      if (this.voulue !== a.silhouette) return // un autre choix est passé devant : l'échec ne compte plus
      throw e
    }
    if (this.libre || this.voulue !== a.silhouette || this.silhouette === a.silhouette) return // un autre choix est passé devant, ou déjà posé
    this.silhouette = a.silhouette // posée seulement une fois chargée : un échec sera retenté
    this.retirerCorps()
    const corps = gltf.scene
    corps.traverse(o => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      const src = m.material as THREE.MeshStandardMaterial
      if (src.map) this.mat.uniforms.map.value = src.map
      m.material = this.mat
      m.frustumCulled = false
    })
    const os = (n: string) => corps.getObjectByName(n)
    for (const n of ['lowerlegl', 'lowerlegr', 'footl', 'footr']) { const o = os(n); if (o) o.position.y *= JAMBE }
    const hanches = os('hips')
    if (hanches) hanches.position.y = HANCHES * JAMBE
    os('head')?.scale.setScalar(TETE)
    os('head')?.add(this.masque)
    corps.scale.set(CARRURE, 1.04, CARRURE)
    this.buste = os('chest') ?? corps
    this.bassin = hanches ?? corps
    this.corps = corps
    this.racine.add(corps)
    this.mixer = new THREE.AnimationMixer(corps)
    this.actions.clear()
    for (const c of anims) this.actions.set(c.name, this.mixer.clipAction(c))
    this.courante = ''
    this.geste = null
    this.cape.reposer()
  }

  private retirerCorps() {
    if (!this.corps) return
    this.masque.removeFromParent()
    this.mixer?.stopAllAction()
    this.corps.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.geometry.dispose(); m.skeleton.dispose() } })
    this.racine.remove(this.corps)
    this.corps = null
  }

  private jouer(nom: string, vitesse = 1, fondu = 0.18, boucle = true) {
    const a = this.actions.get(nom)
    if (!a) return
    a.timeScale = vitesse
    if (nom === this.courante) return
    const avant = this.actions.get(this.courante)
    a.reset()
    a.setLoop(boucle ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
    a.clampWhenFinished = !boucle
    a.fadeIn(fondu).play()
    avant?.fadeOut(fondu)
    this.courante = nom
  }

  /** Geste ponctuel (saluer, ramasser…), interrompu par tout déplacement. */
  faire(nom: string, vitesse = 1) {
    const c = this.actions.get(nom)?.getClip()
    if (!c) return
    if (this.courante === nom) this.courante = ''
    this.jouer(nom, vitesse, 0.15, false)
    this.geste = { nom, fin: this.temps + c.duration / vitesse - 0.1 }
  }

  teleporter(p: THREE.Vector3, cap: number) {
    this.position.copy(p)
    this.cap = this.dernierCap = cap
    this.penche = this.roulis = 0
    this.cape.reposer()
    this.trainee.vider()
  }

  /** @param v vitesse réelle (m/s) */
  maj(dt: number, allure: Allure, v: THREE.Vector3, auSol: boolean, sol: (x: number, z: number) => number) {
    this.temps += dt
    const vh = Math.hypot(v.x, v.z)
    if (this.geste && (allure !== 'repos' || this.temps > this.geste.fin)) this.geste = null
    if (!this.geste) {
      const rythme = allure === 'marche' ? vh / 3.1 : allure === 'course' ? vh / 7.2 : 1
      this.jouer(CLIPS[allure], Math.max(0.5, rythme), allure === 'saut' ? 0.1 : 0.2)
    }
    this.mixer?.update(dt)

    // inclinaison : en avant en plané, sur le côté dans les virages
    const tourne = Math.atan2(Math.sin(this.cap - this.dernierCap), Math.cos(this.cap - this.dernierCap)) / Math.max(dt, 1e-3)
    this.dernierCap = this.cap
    const k = 1 - Math.exp(-7 * dt)
    const pencheVoulu = allure === 'plane' ? 1.02 : allure === 'glisse' ? 0.5 : Math.min(0.16, vh * 0.014)
    this.penche += (pencheVoulu - this.penche) * k
    this.roulis += (THREE.MathUtils.clamp(-tourne * 0.055 * Math.min(1, vh / 6), -0.45, 0.45) - this.roulis) * k
    this.racine.rotation.set(this.penche, this.cap, this.roulis)
    if (this.corps) this.corps.position.y = allure === 'plane' ? -0.5 * this.penche : 0 // pivote autour du bassin
    this.racine.updateMatrixWorld(true)

    // empreintes lumineuses
    if (auSol && vh > 0.6) {
      this.chemin += vh * dt
      const enjambee = vh > 5.5 ? 1.75 : 1.05
      if (this.chemin > enjambee) {
        this.chemin = 0
        this.pied = -this.pied
        const c = Math.cos(this.cap) * 0.16 * this.pied, s = -Math.sin(this.cap) * 0.16 * this.pied
        this.poserPas(this.position.x + c, this.position.z + s, this.position.y)
      }
    }
    if (this.buste && this.bassin) this.cape.maj(dt, this.temps, this.buste, this.bassin, sol, allure === 'plane' ? 1 : allure === 'glisse' ? 0.45 : 0)
    this.trainee.maj(dt, this.temps, this.position, vh, allure)
  }

  poserPas(x: number, z: number, y: number) {
    this.u.uPas.value[this.iPas = (this.iPas + 1) % NB_PAS].set(x, z, y, this.u.uTemps.value)
  }

  dispose() {
    this.libre = true
    this.retirerCorps()
    for (const m of this.masque.children) (m as THREE.Mesh).geometry.dispose()
    this.mat.uniforms.map.value?.dispose()
    this.mat.dispose()
    this.matMasque.dispose()
    this.cape.dispose()
    this.trainee.dispose()
  }
}

/* ── masques, dans le repère de l'os « head » (face vers +z, tête d'environ 1 unité) ── */
function formerMasque(type: string): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], lum: number[] = []
  const ajouter = (g: THREE.BufferGeometry, l: number) => {
    const s = g.index ? g.toNonIndexed() : g
    pos.push(...(s.getAttribute('position').array as Float32Array))
    nor.push(...(s.getAttribute('normal').array as Float32Array))
    lum.push(...new Array<number>(s.getAttribute('position').count).fill(l))
    g.dispose()
  }
  const tube = (pts: number[][], r: number, l: number, n = 12) =>
    ajouter(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...(p as [number, number, number])))), n, r, 5), l)
  const Y = 0.44 // hauteur des yeux
  // point de la coque du visage : bombée, orbites creusées, arête du nez
  const coque = (x: number, y: number): [number, number, number] => [x, Y + y,
    Math.sqrt(Math.max(0.03, 0.345 - x * x - y * y * 0.74)) + 0.045 * Math.exp(-((x / 0.055) ** 2)) * THREE.MathUtils.smoothstep(0.2 - y, 0, 0.3)
    - 0.05 * Math.exp(-(((Math.abs(x) - 0.2) / 0.11) ** 2 + ((y - 0.02) / 0.1) ** 2))
    + 0.1 * Math.exp(-((x / 0.11) ** 2 + ((y - 0.24) / 0.15) ** 2))] // le front passe devant la pointe du capuchon
  // contour propre à chaque animal (c, s = cosinus et sinus de l'angle)
  const CONTOURS: Record<string, (c: number, s: number) => [number, number]> = {
    hibou: (c, s) => [0.47 * c * (1 - 0.2 * Math.max(0, -s)), (s > 0 ? 0.36 : 0.47) * s - 0.11 * Math.exp(-(c * c) / 0.07) * Math.max(0, s)],
    cerf: (c, s) => [0.4 * c * (1 - 0.46 * Math.max(0, -s)), (s > 0 ? 0.38 : 0.54) * s],
    lune: (c, s) => [0.43 * c, 0.43 * s],
    renard: (c, s) => [0.48 * c * (1 - 0.66 * Math.max(0, -s)), (s > 0 ? 0.3 : 0.5) * s + 0.07 * c ** 4],
    couronne: (c, s) => { const a = Math.atan2(s, c), k = 0.44 / Math.cos(((a + Math.PI * 2.5) % (Math.PI / 3)) - Math.PI / 6); return [k * c * 0.92, k * s] },
  }
  const contour = (a: number) => (CONTOURS[type] ?? CONTOURS.lune)(Math.cos(a), Math.sin(a))
  {
    const N = 48, M = 8, v: number[] = [], ix: number[] = []
    for (let m = 0; m <= M; m++) for (let n = 0; n <= N; n++) {
      const [x, y] = contour((n / N) * Math.PI * 2), q = m / M
      v.push(...coque(x * q, y * q))
      if (m < M && n < N) { const k = m * (N + 1) + n; ix.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2) }
    }
    const plaque = new THREE.BufferGeometry()
    plaque.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    plaque.setIndex(ix)
    plaque.computeVertexNormals()
    ajouter(plaque, 0)
    tube(Array.from({ length: N + 1 }, (_, n) => coque(...contour((n / N) * Math.PI * 2))), 0.015, 0.7, 96) // liseré
  }
  const yeux = (rx: number, ry: number, ecart: number, pente = 0) => {
    for (const s of [1, -1]) ajouter(new THREE.SphereGeometry(1, 14, 8).scale(rx, ry, 0.03).rotateZ(s * pente).rotateY(s * ecart * 1.6).translate(s * ecart, Y + 0.02, coque(ecart, 0.02)[2] + 0.02), 1)
  }
  if (type === 'hibou') {
    yeux(0.105, 0.105, 0.2)
    for (const s of [1, -1]) {
      ajouter(new THREE.TorusGeometry(0.15, 0.018, 5, 24).rotateY(s * 0.32).translate(s * 0.2, Y + 0.02, coque(0.2, 0.02)[2] + 0.035), 1)
      // aigrettes de plumes
      for (const [q, h] of [[0.34, 0.5], [0.44, 0.4], [0.5, 0.28]]) ajouter(new THREE.ConeGeometry(0.06, h, 4).scale(1, 1, 0.5).rotateX(-0.5).rotateZ(-s * (0.35 + q * 0.5)).translate(s * q, Y + 0.42 + h * 0.5, 0.14), 0)
    }
    ajouter(new THREE.ConeGeometry(0.055, 0.17, 4).rotateX(Math.PI).translate(0, Y - 0.12, 0.58), 0)
  } else if (type === 'cerf') {
    yeux(0.085, 0.045, 0.19, 0.25)
    for (const s of [1, -1]) {
      tube([[s * 0.2, Y + 0.36, 0.22], [s * 0.42, Y + 0.72, 0.04], [s * 0.5, Y + 1.08, -0.06], [s * 0.36, Y + 1.42, -0.08]], 0.034, 0)
      tube([[s * 0.42, Y + 0.72, 0.04], [s * 0.68, Y + 0.88, 0.1], [s * 0.76, Y + 1.12, 0.12]], 0.026, 0, 8)
      tube([[s * 0.5, Y + 1.05, -0.06], [s * 0.72, Y + 1.22, -0.1], [s * 0.74, Y + 1.42, -0.14]], 0.022, 0, 8)
      for (const p of [[0.36, 1.44, -0.08], [0.76, 1.14, 0.12], [0.74, 1.44, -0.14]]) ajouter(new THREE.SphereGeometry(0.052, 8, 6).translate(s * p[0], Y + p[1], p[2]), 1)
    }
  } else if (type === 'lune') {
    yeux(0.09, 0.034, 0.19, -0.18)
    // croissant couché au-dessus de la tête, visible de dos
    const pts = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1.12 + (i / 12) * 0.76); return [Math.cos(a) * 0.52, Y + 1.2 + Math.sin(a) * 0.52, -0.02] })
    tube(pts, 0.04, 1, 22)
    tube([[0, Y + 0.5, 0.06], [0, Y + 0.7, 0]], 0.03, 0, 3)
  } else if (type === 'renard') {
    yeux(0.1, 0.036, 0.19, 0.42)
    for (const s of [1, -1]) {
      ajouter(new THREE.ConeGeometry(0.15, 0.42, 4).rotateZ(-s * 0.3).translate(s * 0.34, Y + 0.64, 0.08), 0)
      ajouter(new THREE.ConeGeometry(0.075, 0.26, 4).rotateZ(-s * 0.3).translate(s * 0.34, Y + 0.6, 0.16), 1)
    }
    ajouter(new THREE.ConeGeometry(0.15, 0.36, 5).rotateX(Math.PI / 2 + 0.25).translate(0, Y - 0.14, 0.62), 0)
  } else {
    yeux(0.07, 0.07, 0.18)
    // couronne de prismes en lévitation
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      ajouter(new THREE.OctahedronGeometry(0.065).scale(1, i % 3 ? 2 : 3.2, 1).translate(Math.sin(a) * 0.5, Y + 0.82, Math.cos(a) * 0.5), 1)
    }
    ajouter(new THREE.TorusGeometry(0.5, 0.014, 4, 40).rotateX(Math.PI / 2).translate(0, Y + 0.7, 0), 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aLum', new THREE.Float32BufferAttribute(lum, 1))
  return g
}

/* ── traînée : ruban derrière les épaules et grains qui s'attardent ── */
const NR = 44
const NG = 130
class Trainee {
  readonly ruban: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly grains: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private hist: THREE.Vector3[] = []
  private force = 0
  private type = 'pollen'
  private iG = 0
  private reste = 0

  constructor(u: UniformesMonde) {
    const g = new THREE.BufferGeometry(), idx: number[] = []
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aT', new THREE.BufferAttribute(Float32Array.from({ length: NR * 4 }, (_, i) => (i % 2 ? ((i >> 1) % 2) * 2 - 1 : Math.floor(i / 4) / (NR - 1))), 2))
    for (let i = 0; i < NR - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.ruban = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color() }, uForce: { value: 0 } },
      vertexShader: 'attribute vec2 aT; varying vec2 vT; void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uForce; varying vec2 vT; void main() { float b = 1.0 - abs(vT.y); gl_FragColor = vec4(uC * b * b * pow(max(0.0, 1.0 - vT.x), 1.6) * smoothstep(0.0, 0.06, vT.x) * uForce, 1.0); }',
    }))
    this.ruban.frustumCulled = false
    const h = new THREE.BufferGeometry()
    h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NG * 3), 3).setUsage(THREE.DynamicDrawUsage))
    h.setAttribute('aNe', new THREE.BufferAttribute(new Float32Array(NG).fill(-99), 1).setUsage(THREE.DynamicDrawUsage))
    this.grains = new THREE.Points(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTemps: u.uTemps, uC: { value: new THREE.Color() } },
      vertexShader: 'attribute float aNe; uniform float uTemps; varying float vA; void main() { float a = (uTemps - aNe) / 2.6; vA = a < 1.0 ? (1.0 - a) * (1.0 - a) : 0.0; vec3 p = position + vec3(sin(aNe * 91.0 + a * 3.0), a * 1.6, cos(aNe * 57.0 + a * 3.0)) * 0.35 * a; vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = vA > 0.0 ? clamp(50.0 / max(0.5, -mv.z), 1.5, 16.0) : 0.0; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4((uC + 0.15) * vA * pow(max(0.0, 1.0 - d), 2.0) * 0.7, 1.0); }',
    }))
    this.grains.frustumCulled = false
    this.ruban.renderOrder = this.grains.renderOrder = 7
  }

  habiller(type: string, c: THREE.Color) {
    this.type = type
    this.ruban.material.uniforms.uC.value.copy(c)
    this.grains.material.uniforms.uC.value.copy(c)
  }
  vider() { this.hist = [] }

  /** Gerbe de grains à un endroit donné (réveil d'une graine, atterrissage…). */
  eclat(p: THREE.Vector3, n: number, r = 0.6) {
    for (let i = 0; i < n; i++) this.semer(p.x + (Math.random() - 0.5) * r * 2, p.y + Math.random() * r, p.z + (Math.random() - 0.5) * r * 2)
  }
  private semer(x: number, y: number, z: number) {
    const g = this.grains.geometry, i = (this.iG = (this.iG + 1) % NG)
    g.getAttribute('position').setXYZ(i, x, y, z)
    g.getAttribute('aNe').setX(i, this.grains.material.uniforms.uTemps.value - Math.random() * 0.2)
    g.getAttribute('position').needsUpdate = g.getAttribute('aNe').needsUpdate = true
  }

  maj(dt: number, _temps: number, p: THREE.Vector3, v: number, allure: Allure) {
    const vif = allure === 'plane' || allure === 'glisse' ? 1 : THREE.MathUtils.smoothstep(v, 4.5, 8)
    const avecRuban = this.type === 'ruban' || this.type === 'comete'
    this.force += ((avecRuban ? vif : 0) - this.force) * Math.min(1, dt * 4)
    const t = new THREE.Vector3(p.x, p.y + 1.05, p.z)
    if (!this.hist.length) this.hist = Array.from({ length: NR }, () => t.clone())
    // un point tous les 25 cm environ, la tête suit en continu
    if (this.hist[1].distanceTo(t) > 0.25) { const f = this.hist.pop()!; this.hist.unshift(f.copy(t)) } else this.hist[0].copy(t)
    this.ruban.visible = this.force > 0.01
    if (this.ruban.visible) {
      this.ruban.material.uniforms.uForce.value = this.force * 0.65
      const a = this.ruban.geometry.getAttribute('position')
      for (let i = 0; i < NR; i++) { const q = this.hist[i], l = 0.11 * (1 - i / NR) + 0.02; a.setXYZ(i * 2, q.x, q.y - l, q.z); a.setXYZ(i * 2 + 1, q.x, q.y + l, q.z) }
      a.needsUpdate = true
    }
    if (this.type === 'pollen' || this.type === 'comete') {
      this.reste += dt * vif * 34
      for (; this.reste > 1; this.reste--) this.semer(p.x + (Math.random() - 0.5) * 0.5, p.y + Math.random() * 1.3, p.z + (Math.random() - 0.5) * 0.5)
    }
  }

  dispose() { for (const o of [this.ruban, this.grains]) { o.geometry.dispose(); o.material.dispose() } }
}
