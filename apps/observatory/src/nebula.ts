/* Constellation WebGL : chaque agent est un cerveau anatomique, chaque souvenir un neurone
   logé dans sa région, chaque intrication une synapse courbe parcourue d'influx. */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { REGIONS, regionColor, type BrainGraph, type GNode } from './api'
import { Chaine } from './rendu/chaine'
import { CIEL_CONSTELLATION, cuireCiel, semerEtoiles } from './rendu/ciel'
import { matCortex, matProfondeur, type Anatomie } from './rendu/cortex'
import { matNeurones } from './rendu/neurones'
import { Qualite, type ModeQualite } from './rendu/qualite'
import { Rubans, type Arc } from './rendu/synapses'

export interface PickResult { node: GNode; agent: string; screen: { x: number; y: number } }

export interface NodeFilterState {
  hiddenRegions: Set<string>
  maxAgeHours: number | null
  minImportance: number
  cutoffMs?: number | null
}

export interface RadarBrainPoint {
  agent: string
  x: number
  z: number
  radius: number
  color: string
  focused: boolean
  recentCount: number
}

export interface RadarSnapshot {
  brains: RadarBrainPoint[]
  maxExtent: number
  camX: number
  camZ: number
  targetX: number
  targetZ: number
  focused: string | null
}

/** Amas = tous les souvenirs d'un compartiment, logés dans une région du cerveau. */
interface ClusterSim {
  comp: string
  ancres: THREE.Vector3[] // une par hémisphère, en repère local du cerveau
  el: HTMLDivElement
  trait: SVGPolylineElement
  cote: number // -1 gauche, 1 droite, 0 pas encore placé
  x: number
  y: number
  visibles: number
}

interface BrainSim {
  agent: string
  group: THREE.Group
  radius: number
  echelle: number
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  rubans: Rubans | null
  cortex: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  profondeur: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  nodes: GNode[]
  nodeByIdIdx: Map<string, number>
  positions: Float32Array
  visAttr: THREE.BufferAttribute
  clusters: ClusterSim[]
  ageHours: Float32Array
  createdMs: Float64Array
  nodeVisible: Uint8Array
  recentCount24h: number
  orbitRadius: number
  orbitAngle: number
  orbitBaseY: number
  orbitAngularSpeed: number
  galaxyOrbitRing: THREE.LineLoop | null
  topColorCss: string
  nom: HTMLButtonElement
  densite: number // atténue les synapses des cerveaux très connectés
  voile: number // présence courante du cerveau (1 = plein, bas = en retrait)
  nomPlace: { choix: number; dx: number; dy: number } // emplacement du nom autour de son ancre
}

interface CameraAnim {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  elapsed: number
  duration: number
}

interface PlacedBox { l: number; t: number; r: number; b: number }

const easeInOutCubic = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const SVG = 'http://www.w3.org/2000/svg'
// trois quarts profil : l'angle sous lequel on reconnaît le mieux un cerveau
const VUE_PROFIL = new THREE.Vector3(0.86, 0.26, 0.52).normalize()
const VUE_ENSEMBLE = new THREE.Vector3(0, 92, 226)

/** Emplacements essayés pour le nom d'un cerveau : décalages relatifs à sa largeur et à sa hauteur. */
const PLACES_NOM = [[0, 0], [0.3, 0], [-0.3, 0], [0.55, 0], [-0.55, 0], [0, -0.6], [0.35, -0.6], [-0.35, -0.6], [0, -1.1], [0.35, 0.9], [-0.35, 0.9]] as const

export class Nebula {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private chaine: Chaine
  private qualite: Qualite
  private ciel: THREE.CubeTexture
  private etoiles = semerEtoiles()

  private pointScale = 1
  private flux = 1
  private opaciteCortex = 1
  private galaxyOrbit = 0.22
  private showOrbits = true

  private pinchDist = 0
  private raycaster = new THREE.Raycaster()
  private clock = new THREE.Clock()
  private elapsed = 0
  private brainSims = new Map<string, BrainSim>()
  private labelLayer: HTMLDivElement
  private planche: SVGSVGElement // traits de rappel façon planche d'anatomie
  private unitCircleGeo: THREE.BufferGeometry
  private orbitMat = new THREE.LineBasicMaterial({ color: 0x5a84c2, transparent: true, opacity: 0.12, depthWrite: false })

  private focusedAgent: string | null = null
  private focusedCluster: string | null = null
  private selectedNodeIdx = -1
  private camAnim: CameraAnim | null = null
  private zoomGoal: number | null = null
  private hovered: PickResult | null = null
  private filters: NodeFilterState = { hiddenRegions: new Set(), maxAgeHours: null, minImportance: 0, cutoffMs: null }
  private recentMode = false
  private theme: 'dark' | 'light' = 'dark'
  private marges = { g: 0, d: 0, gCible: 0, dCible: 0, basDroite: 0 }
  private downAt = { x: 0, y: 0 }
  private pointerDown = false
  private disposed = false
  private enPause = false
  private tmpV = new THREE.Vector3()
  private anchorBefore = new THREE.Vector3()
  private anchorAfter = new THREE.Vector3()
  private deltaVec = new THREE.Vector3()
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private canvas: HTMLCanvasElement,
    private anatomie: Anatomie,
    private onHover: (p: PickResult | null) => void,
    private onPick: (p: PickResult | null) => void,
    private onBrainClick: (agent: string) => void,
    private onClusterClick?: (agent: string, comp: string) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    this.renderer.setSize(innerWidth, innerHeight)

    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 3000)
    this.camera.position.copy(VUE_ENSEMBLE)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.06
    this.controls.rotateSpeed = 0.5
    this.controls.minDistance = 5
    this.controls.maxDistance = 460
    this.controls.autoRotate = !this.reducedMotion
    this.controls.autoRotateSpeed = 0.25
    // molette progressive : on gère le dolly nous-mêmes, lissé image par image
    this.controls.enableZoom = false
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('touchstart', this.onTouchStart, { passive: true })
    canvas.addEventListener('touchmove', this.onTouchMove, { passive: true })

    this.labelLayer = document.createElement('div')
    this.labelLayer.id = 'labels'
    this.planche = document.createElementNS(SVG, 'svg')
    this.planche.id = 'planche'
    this.planche.setAttribute('aria-hidden', 'true')
    this.labelLayer.appendChild(this.planche)
    document.body.appendChild(this.labelLayer)

    this.ciel = cuireCiel(this.renderer, CIEL_CONSTELLATION, 1024)
    this.scene.background = this.ciel
    this.scene.add(this.etoiles)

    // anticrénelage matériel dans la cible HDR : les plis du cortex restent nets
    this.chaine = new Chaine(this.renderer, 4)
    this.qualite = new Qualite(r => {
      this.renderer.setPixelRatio(r)
      this.chaine.taille()
      this.majEcran()
    }, undefined, 0.7) // on contemple plus qu'on ne bouge : mieux vaut une image nette que 60 images/s pendant un creux

    this.unitCircleGeo = new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 128 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI * 2), 0, Math.sin((i / 128) * Math.PI * 2))))

    addEventListener('resize', this.onResize)
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointerup', this.onPointerUp)
    this.renderer.setAnimationLoop(this.tick)
  }

  /* ── molette progressive ── */
  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const cur = this.zoomGoal ?? this.camera.position.distanceTo(this.controls.target)
    const factor = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0016)
    this.zoomGoal = THREE.MathUtils.clamp(cur * factor, this.controls.minDistance, this.controls.maxDistance)
    this.camAnim = null
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDown = true
    this.downAt = { x: e.clientX, y: e.clientY }
    this.canvas.classList.add('dragging')
  }

  private onPointerUp = (e: PointerEvent) => {
    this.pointerDown = false
    this.canvas.classList.remove('dragging')
    const dx = e.clientX - this.downAt.x
    const dy = e.clientY - this.downAt.y
    if (dx * dx + dy * dy >= 25) return
    if (e.pointerType === 'touch') this.onMove(e) // un doigt ne survole pas : on cherche le neurone à l'endroit touché
    // en vue d'ensemble un clic vise d'abord le cerveau ; une fois dedans, le souvenir
    const agent = this.brainUnderPointer(e)
    if (this.hovered && this.focusedAgent) this.onPick(this.hovered)
    else if (agent && agent !== this.focusedAgent) this.onBrainClick(agent)
    else this.onPick(this.hovered)
  }

  /* ── ajout d'un cerveau ── */
  addBrain(agent: string, graph: BrainGraph, center: THREE.Vector3, radius: number) {
    const group = new THREE.Group()
    const echelle = radius * 1.18
    group.position.copy(center)
    group.scale.setScalar(echelle)
    // chaque cerveau a son orientation propre, sinon la constellation ressemble à une vitrine
    group.rotation.y = this.brainSims.size * 2.1 + 0.4
    group.userData.agent = agent

    const nodes = graph.nodes
    const n = nodes.length
    const nodeByIdIdx = new Map(nodes.map((nd, i) => [nd.id, i]))
    const parRegion = new Map<string, number[]>()
    nodes.forEach((nd, i) => {
      if (!parRegion.has(nd.c)) parRegion.set(nd.c, [])
      parRegion.get(nd.c)!.push(i)
    })

    // chaque souvenir prend le prochain emplacement libre de sa région
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const taille = new Float32Array(n)
    const phase = new Float32Array(n)
    const ageHours = new Float32Array(n)
    const createdMs = new Float64Array(n)
    const clusters: ClusterSim[] = []
    for (const [comp, liste] of parRegion) {
      const pts = this.anatomie.regions.get(comp) ?? this.anatomie.regions.get('archives')!
      const nb = pts.length / 3
      const ancres = [new THREE.Vector3(), new THREE.Vector3()]
      const poids = [0, 0]
      for (let k = 0; k < nb; k++) {
        const h = pts[k * 3] < 0 ? 0 : 1
        ancres[h].x += pts[k * 3]
        ancres[h].y += pts[k * 3 + 1]
        ancres[h].z += pts[k * 3 + 2]
        poids[h]++
      }
      ancres.forEach((a, h) => a.divideScalar(Math.max(1, poids[h])))
      liste.forEach((idx, j) => {
        const k = (j % nb) * 3
        const ecart = Math.floor(j / nb) * 0.018 // au-delà de la capacité, on se serre
        for (let a = 0; a < 3; a++) pos[idx * 3 + a] = pts[k + a] + (Math.random() - 0.5) * ecart
      })
      clusters.push(this.creerAmas(agent, comp, liste.length, ancres))
    }

    const nowMs = Date.now()
    const finesse = THREE.MathUtils.clamp(1.12 - n / 5200, 0.6, 1.1) // un cerveau dense garde des neurones lisibles
    let recentCount24h = 0
    const couleurs = new Map([...parRegion.keys()].map(c => [c, new THREE.Color(regionColor(c))]))
    nodes.forEach((nd, i) => {
      const c = couleurs.get(nd.c)!
      const b = 0.62 + nd.i * 0.45
      col.set([c.r * b, c.g * b, c.b * b], i * 3)
      taille[i] = (0.0125 + nd.i * nd.i * 0.013 + Math.min(nd.a, 40) * 0.00018) * finesse
      phase[i] = Math.random()
      const t = Date.parse(nd.ts)
      createdMs[i] = Number.isFinite(t) ? t : 0
      ageHours[i] = Number.isFinite(t) ? Math.max(0, (nowMs - t) / 3600000) : 99999
      if (ageHours[i] <= 24) recentCount24h++
    })

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aCoul', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aTaille', new THREE.BufferAttribute(taille, 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
    g.setAttribute('aId', new THREE.BufferAttribute(Float32Array.from(nodes, (_, i) => i), 1))
    g.setAttribute('aAge', new THREE.BufferAttribute(ageHours, 1))
    const visAttr = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)
    g.setAttribute('aVisible', visAttr)
    const points = new THREE.Points(g, matNeurones())
    points.frustumCulled = false
    const pu = points.material.uniforms
    pu.uTaille.value = this.pointScale
    pu.uRecent.value = this.recentMode ? 1 : 0
    pu.uEchelle.value = echelle

    const rubans = this.tisser(graph, nodes, nodeByIdIdx, pos, couleurs)
    const profondeur = new THREE.Mesh(this.anatomie.geometries[1], matProfondeur())
    const cortex = new THREE.Mesh(this.anatomie.geometries[1], matCortex())
    cortex.material.uniforms.uEchelle.value = echelle
    // l'intérieur d'abord, la paroi translucide par-dessus
    profondeur.renderOrder = 0
    points.renderOrder = 2
    cortex.renderOrder = 3
    group.add(profondeur, points, cortex)
    if (rubans) {
      rubans.mesh.renderOrder = 1
      group.add(rubans.mesh)
    }

    const orbitRadius = Math.hypot(center.x, center.z)
    let galaxyOrbitRing: THREE.LineLoop | null = null
    if (orbitRadius > 1) {
      galaxyOrbitRing = new THREE.LineLoop(this.unitCircleGeo, this.orbitMat)
      galaxyOrbitRing.scale.set(orbitRadius, 1, orbitRadius)
      galaxyOrbitRing.position.y = center.y
      galaxyOrbitRing.visible = this.showOrbits && !this.focusedAgent
      galaxyOrbitRing.renderOrder = -1
      this.scene.add(galaxyOrbitRing)
    }

    const topComp = [...parRegion].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? ''
    const topColorCss = regionColor(topComp)
    const sim: BrainSim = {
      agent, group, radius, echelle, points, rubans, cortex, profondeur, nodes, nodeByIdIdx, positions: pos, visAttr, clusters,
      ageHours, createdMs, nodeVisible: new Uint8Array(n).fill(1), recentCount24h,
      orbitRadius, orbitAngle: Math.atan2(center.z, center.x), orbitBaseY: center.y,
      orbitAngularSpeed: orbitRadius > 1 ? 0.12 / Math.pow(orbitRadius / 70, 1.35) : 0,
      galaxyOrbitRing, topColorCss, nom: this.creerNom(agent, n, topColorCss), voile: 0, nomPlace: { choix: -1, dx: 0, dy: 0 },
      densite: THREE.MathUtils.clamp(Math.sqrt(700 / Math.max(1, graph.edges.length)), 0.4, 1),
    }
    this.brainSims.set(agent, sim)
    this.scene.add(group)
    group.updateMatrixWorld()
    this.majEcran()
    this.appliquerTheme(sim)
    this.applyFiltersToSim(sim)
    return group
  }

  /** Synapses : la courbe plonge vers la substance blanche, comme de vrais faisceaux. */
  private tisser(graph: BrainGraph, nodes: GNode[], index: Map<string, number>, pos: Float32Array, couleurs: Map<string, THREE.Color>): Rubans | null {
    const arcs: Arc[] = []
    for (const e of graph.edges) {
      const ia = index.get(e.s)
      const ib = index.get(e.t)
      if (ia === undefined || ib === undefined || ia === ib) continue
      const a = new THREE.Vector3().fromArray(pos, ia * 3)
      const b = new THREE.Vector3().fromArray(pos, ib * 3)
      const lon = a.distanceTo(b)
      const c = a.clone().add(b).multiplyScalar(0.5)
      // d'un hémisphère à l'autre, on passe par le corps calleux
      const pont = a.x * b.x < -0.002
        ? new THREE.Vector3(0, 0.14, c.z * 0.5)
        : new THREE.Vector3(Math.sign(c.x) * 0.16, 0.06, c.z * 0.55)
      c.lerp(pont, Math.min(0.75, 0.15 + lon * 0.7))
      const flou = () => (Math.random() - 0.5) * lon * 0.16
      c.add(new THREE.Vector3(flou(), flou(), flou()))
      arcs.push({ a, b, c, ca: couleurs.get(nodes[ia].c)!, cb: couleurs.get(nodes[ib].c)!, ia, ib, poids: Math.min(1, e.w) })
    }
    return arcs.length ? new Rubans(arcs, { segments: 16, largeur: 1, trait: 0.055, vitesse: 0.3 }) : null
  }

  private creerNom(agent: string, n: number, couleur: string): HTMLButtonElement {
    const nom = document.createElement('button')
    nom.type = 'button'
    nom.className = 'brain-label'
    nom.tabIndex = -1 // la liste latérale offre déjà l'accès clavier
    nom.style.setProperty('--c', couleur)
    const titre = document.createElement('b')
    const sous = document.createElement('span')
    titre.textContent = agent
    sous.textContent = `${n.toLocaleString('fr-FR')} souvenir${n > 1 ? 's' : ''}`
    nom.append(titre, sous)
    nom.addEventListener('click', () => this.onBrainClick(agent))
    this.labelLayer.appendChild(nom)
    return nom
  }

  private creerAmas(agent: string, comp: string, count: number, ancres: THREE.Vector3[]): ClusterSim {
    const r = REGIONS[comp]
    const couleur = regionColor(comp)
    const el = document.createElement('div')
    el.className = 'comp-label'
    el.style.opacity = '0'
    el.innerHTML = `<span class="cl-dot" style="background:${couleur};box-shadow:0 0 8px ${couleur}"></span>
      <span class="cl-title"></span><span class="cl-region">${r?.region ?? ''}</span><span class="cl-n">${count}</span>`
    el.querySelector('.cl-title')!.textContent = r?.title ?? comp
    el.addEventListener('click', e => {
      e.stopPropagation()
      this.focusCluster(agent, comp)
      this.onClusterClick?.(agent, comp)
    })
    this.labelLayer.appendChild(el)
    const trait = document.createElementNS(SVG, 'polyline')
    trait.setAttribute('stroke', couleur)
    trait.style.opacity = '0'
    this.planche.appendChild(trait)
    return { comp, ancres, el, trait, cote: 0, x: 0, y: 0, visibles: count }
  }

  brainCenter(agent: string): THREE.Vector3 | null {
    return this.brainSims.get(agent)?.group.position.clone() ?? null
  }

  private getNodeWorldPos(sim: BrainSim, idx: number, out: THREE.Vector3): THREE.Vector3 {
    return sim.group.localToWorld(out.fromArray(sim.positions, idx * 3))
  }

  /** Ancre d'un amas dans l'hémisphère le plus proche de la caméra. */
  private ancreMonde(sim: BrainSim, cl: ClusterSim, out: THREE.Vector3): THREE.Vector3 {
    const a = sim.group.localToWorld(cl.ancres[0].clone())
    const b = sim.group.localToWorld(cl.ancres[1].clone())
    const cam = this.camera.position
    return out.copy(a.distanceToSquared(cam) < b.distanceToSquared(cam) ? a : b)
  }

  /* ── clic : quel cerveau le rayon traverse-t-il ? ── */
  private brainUnderPointer(e: PointerEvent): string | null {
    const rect = this.canvas.getBoundingClientRect()
    this.raycaster.setFromCamera(new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    ), this.camera)
    const touche = (sim: BrainSim) => this.raycaster.ray.distanceToPoint(sim.group.position) < sim.radius
    // un voisin estompé, devant ou derrière, ne prend pas le clic destiné au cerveau étudié
    const etudie = this.focusedAgent ? this.brainSims.get(this.focusedAgent) : undefined
    if (etudie && touche(etudie)) return this.focusedAgent
    let best: string | null = null
    let bestDist = Infinity
    for (const [agent, sim] of this.brainSims) {
      if (!touche(sim)) continue
      const d = this.camera.position.distanceTo(sim.group.position)
      if (d < bestDist) { bestDist = d; best = agent }
    }
    return best
  }

  private startCameraAnim(toTarget: THREE.Vector3, toPos: THREE.Vector3, duration: number) {
    this.camAnim = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget,
      elapsed: 0,
      duration: this.reducedMotion ? 0.01 : duration,
    }
  }

  /** Recul nécessaire pour qu'une sphère de rayon r tienne dans la zone libre de l'écran. */
  private recul(r: number) {
    const libre = Math.max(0.35, (innerWidth - this.marges.gCible - this.marges.dCible) / innerWidth)
    const v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    return r / Math.min(v, v * this.camera.aspect * libre)
  }

  private resetSelection() {
    for (const sim of this.brainSims.values()) {
      sim.points.material.uniforms.uSel.value = -1
      if (sim.rubans) sim.rubans.u.uSel.value = -1
      if (sim.galaxyOrbitRing) sim.galaxyOrbitRing.visible = this.showOrbits && !this.focusedAgent
    }
  }

  focusBrain(agent: string | null) {
    this.focusedAgent = agent
    this.focusedCluster = null
    this.selectedNodeIdx = -1
    this.zoomGoal = null
    this.resetSelection()
    if (!agent) {
      this.startCameraAnim(new THREE.Vector3(0, 0, 0), VUE_ENSEMBLE.clone(), 1.1)
      return
    }
    const sim = this.brainSims.get(agent)
    if (!sim) return
    // on arrive toujours de trois quarts profil, du côté où se trouve déjà la caméra
    const dir = VUE_PROFIL.clone().applyQuaternion(sim.group.quaternion)
    const autre = VUE_PROFIL.clone().setX(-VUE_PROFIL.x).applyQuaternion(sim.group.quaternion)
    const actuel = this.camera.position.clone().sub(sim.group.position)
    if (autre.dot(actuel) > dir.dot(actuel)) dir.copy(autre)
    const target = sim.group.position.clone().add(new THREE.Vector3(0, -0.1 * sim.echelle, 0))
    this.startCameraAnim(target, target.clone().addScaledVector(dir, this.recul(sim.echelle * 1.22)), 1.15)
  }

  focusCluster(agent: string, comp: string) {
    const sim = this.brainSims.get(agent)
    const cl = sim?.clusters.find(c => c.comp === comp)
    if (!sim || !cl) return
    this.focusedAgent = agent
    this.focusedCluster = comp
    this.selectedNodeIdx = -1
    this.zoomGoal = null
    this.resetSelection()
    const cible = this.ancreMonde(sim, cl, new THREE.Vector3())
    // on regarde la région depuis l'extérieur du cerveau
    const dir = cible.clone().sub(sim.group.position).normalize().multiplyScalar(0.8)
      .add(this.camera.position.clone().sub(cible).normalize())
      .normalize()
    this.startCameraAnim(cible, cible.clone().addScaledVector(dir, sim.echelle * 1.15), 0.85)
  }

  selectNode(agent: string, id: string | null) {
    const sim = this.brainSims.get(agent)
    if (!sim) return
    if (id && this.focusedAgent !== agent) this.focusBrain(agent) // l'indice retenu n'a de sens que dans le cerveau étudié
    const idx = id ? (sim.nodeByIdIdx.get(id) ?? -1) : -1
    this.selectedNodeIdx = idx
    if (idx >= 0) this.focusedCluster = null
    sim.points.material.uniforms.uSel.value = idx
    if (sim.rubans) sim.rubans.u.uSel.value = idx
    if (idx < 0) return
    const world = this.getNodeWorldPos(sim, idx, new THREE.Vector3())
    const dir = this.camera.position.clone().sub(world)
    if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1)
    this.zoomGoal = null
    this.startCameraAnim(world, world.clone().addScaledVector(dir.normalize(), Math.max(8, sim.echelle * 0.75)), 0.75)
  }

  private applyFiltersToSim(sim: BrainSim) {
    const f = this.filters
    const compVisible = new Map<string, number>()
    sim.nodes.forEach((n, i) => {
      const ok = !f.hiddenRegions.has(n.c)
        && (f.maxAgeHours === null || sim.ageHours[i] <= f.maxAgeHours)
        && n.i >= f.minImportance
        && (f.cutoffMs == null || (sim.createdMs[i] > 0 && sim.createdMs[i] <= f.cutoffMs))
      sim.nodeVisible[i] = ok ? 1 : 0
      sim.visAttr.setX(i, ok ? 1 : 0)
      if (ok) compVisible.set(n.c, (compVisible.get(n.c) ?? 0) + 1)
    })
    sim.visAttr.needsUpdate = true
    sim.rubans?.filtrer(sim.nodeVisible)
    for (const cl of sim.clusters) cl.visibles = compVisible.get(cl.comp) ?? 0
  }

  setFilters(f: NodeFilterState) {
    this.filters = {
      hiddenRegions: new Set(f.hiddenRegions),
      maxAgeHours: f.maxAgeHours,
      minImportance: f.minImportance,
      // null lève la coupure temporelle, undefined garde celle en cours
      cutoffMs: f.cutoffMs === undefined ? this.filters.cutoffMs : f.cutoffMs,
    }
    for (const sim of this.brainSims.values()) this.applyFiltersToSim(sim)
  }

  getTimeRange(): { minMs: number; maxMs: number } {
    let minMs = Infinity
    let maxMs = -Infinity
    for (const sim of this.brainSims.values()) {
      for (const ms of sim.createdMs) {
        if (ms <= 0) continue
        if (ms < minMs) minMs = ms
        if (ms > maxMs) maxMs = ms
      }
    }
    if (!Number.isFinite(minMs)) {
      const now = Date.now()
      return { minMs: now - 86400000 * 30, maxMs: now }
    }
    return { minMs, maxMs }
  }

  setTimeCutoff(cutoffMs: number | null, scopeAgent: string | null = null): { visible: number; total: number } {
    this.filters.cutoffMs = cutoffMs
    for (const sim of this.brainSims.values()) this.applyFiltersToSim(sim)
    const c = this.getFilterCounts(scopeAgent)
    return { visible: c.visible, total: c.total }
  }

  getFilterCounts(scopeAgent: string | null): { visible: number; total: number; byRegion: Record<string, number> } {
    const f = this.filters
    const byRegion: Record<string, number> = {}
    let visible = 0
    let total = 0
    for (const sim of this.brainSims.values()) {
      if (scopeAgent && sim.agent !== scopeAgent) continue
      total += sim.nodes.length
      sim.nodes.forEach((n, i) => {
        const timeAndImp = (f.maxAgeHours === null || sim.ageHours[i] <= f.maxAgeHours) && n.i >= f.minImportance
        if (timeAndImp) byRegion[n.c] = (byRegion[n.c] ?? 0) + 1
        if (sim.nodeVisible[i] === 1) visible++
      })
    }
    return { visible, total, byRegion }
  }

  setRecentMode(active: boolean) {
    this.recentMode = active
    for (const sim of this.brainSims.values()) sim.points.material.uniforms.uRecent.value = active ? 1 : 0
  }

  getRecentCount24h(): number {
    let sum = 0
    for (const sim of this.brainSims.values()) sum += sim.recentCount24h
    return sum
  }

  getRadarSnapshot(): RadarSnapshot {
    let maxExtent = 60
    const brains = [...this.brainSims.values()].map(sim => {
      const { x, z } = sim.group.position
      maxExtent = Math.max(maxExtent, Math.hypot(x, z) + sim.radius + 15)
      return {
        agent: sim.agent, x, z, radius: sim.radius, color: sim.topColorCss,
        focused: this.focusedAgent === sim.agent, recentCount: sim.recentCount24h,
      }
    })
    return {
      brains,
      maxExtent,
      camX: this.camera.position.x,
      camZ: this.camera.position.z,
      targetX: this.controls.target.x,
      targetZ: this.controls.target.z,
      focused: this.focusedAgent,
    }
  }

  /* ── survol : le neurone le plus proche du pointeur, mesuré à l'écran ── */
  private onMove = (e: PointerEvent) => {
    if (this.pointerDown) {
      const dx = e.clientX - this.downAt.x
      const dy = e.clientY - this.downAt.y
      if (dx * dx + dy * dy > 16) this.camAnim = null
    }
    const M = new THREE.Matrix4()
    const v = this.tmpV
    let mieux: { sim: BrainSim; i: number; x: number; y: number } | null = null
    let score = Infinity
    const portee = e.pointerType === 'touch' ? 24 : 13 // un doigt vise moins juste qu'une souris
    for (const sim of this.brainSims.values()) {
      if (this.focusedAgent && sim.agent !== this.focusedAgent) continue
      // trop petit à l'écran pour viser un neurone
      if (!this.focusedAgent && this.camera.position.distanceTo(sim.group.position) > sim.radius * 7) continue
      M.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).multiply(sim.group.matrixWorld)
      for (let i = 0; i < sim.nodes.length; i++) {
        if (!sim.nodeVisible[i]) continue
        v.fromArray(sim.positions, i * 3).applyMatrix4(M)
        if (v.z > 1) continue
        const x = (v.x * 0.5 + 0.5) * innerWidth
        const y = (-v.y * 0.5 + 0.5) * innerHeight
        const d = Math.hypot(x - e.clientX, y - e.clientY)
        if (d > portee) continue
        const s = d + v.z * 40 // à distance égale, le plus proche de la caméra gagne
        if (s < score) { score = s; mieux = { sim, i, x, y } }
      }
    }
    for (const sim of this.brainSims.values()) sim.points.material.uniforms.uSurvol.value = mieux?.sim === sim ? mieux.i : -1
    this.hovered = mieux ? { node: mieux.sim.nodes[mieux.i], agent: mieux.sim.agent, screen: { x: mieux.x, y: mieux.y } } : null
    this.canvas.classList.toggle('pick', !!this.hovered)
    this.onHover(this.hovered)
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight
    this.renderer.setSize(innerWidth, innerHeight)
    this.chaine.taille()
    this.majEcran()
  }

  /** Répercute la taille réelle du tampon sur les shaders qui raisonnent en pixels. */
  private majEcran() {
    const px = this.renderer.getPixelRatio()
    this.etoiles.material.uniforms.uPx.value = Math.max(1, px)
    for (const sim of this.brainSims.values()) {
      sim.points.material.uniforms.uHauteur.value = innerHeight * px
      if (sim.rubans) {
        sim.rubans.u.uEcran.value.set(innerWidth, innerHeight)
        sim.rubans.u.uLargeur.value = Math.max(1.5, 1.6 / px)
      }
    }
  }

  /** Largeurs occupées par les panneaux : la vue se recentre dans l'espace libre. */
  setMarges(gauche: number, droite: number, basDroite = 0) {
    this.marges.basDroite = basDroite
    this.marges.gCible = gauche
    this.marges.dCible = droite
  }

  /* ── étiquettes ── */
  private projeter(v: THREE.Vector3): { x: number; y: number; devant: boolean } {
    v.project(this.camera)
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, devant: v.z <= 1 }
  }

  private updateLabels() {
    // noms des cerveaux (vue d'ensemble) : priorité aux plus gros, aucun chevauchement entre noms,
    // et de préférence jamais sur un autre cerveau que le sien
    const places: PlacedBox[] = []
    const sims = [...this.brainSims.values()].sort((a, b) => b.nodes.length - a.nodes.length)
    const focale = innerHeight / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
    const disques = this.focusedAgent ? [] : sims.map(sim => {
      const d = this.camera.position.distanceTo(sim.group.position), c = this.projeter(this.tmpV.copy(sim.group.position))
      return { sim, d, x: c.x, y: c.y, r: c.devant ? (sim.echelle * 0.62 * focale) / d : 0 }
    })
    for (const sim of sims) {
      const el = sim.nom, np = sim.nomPlace
      let mieux = -1, cout = 2.4, mx = 0, my = 0, boite: PlacedBox | null = null
      if (!this.focusedAgent) {
        this.tmpV.copy(sim.group.position)
        this.tmpV.y += sim.echelle * 0.86
        const p = this.projeter(this.tmpV), w = el.offsetWidth || 160, ht = el.offsetHeight || 40
        const moi = disques.find(q => q.sim === sim)!, large = w + moi.r * 1.2
        // un cerveau caché derrière un autre perd son nom : il se lirait comme celui du cerveau de devant
        const cache = disques.some(q => q.d < moi.d && Math.hypot(q.x - moi.x, q.y - moi.y) < q.r * (np.choix < 0 ? 0.95 : 0.8))
        if (p.devant && !cache) PLACES_NOM.forEach(([fx, fy], i) => {
          const dx = fx * large, dy = fy * (ht + 4), x = p.x + dx, y = p.y + dy
          const b = { l: x - w / 2 - 4, r: x + w / 2 + 4, t: y - ht - 2, b: y + 2 }
          if (b.l < this.marges.g + 6 || b.r > innerWidth - 8 || b.t < 70 || b.b > innerHeight - 30) return
          if (places.some(q => b.l < q.r && b.r > q.l && b.t < q.b && b.b > q.t)) return
          let c = Math.abs(fx) * 0.8 + Math.abs(fy) - (i === np.choix ? 0.35 : 0) // préfère ne pas bouger
          for (const q of disques) {
            if (q.sim === sim) continue
            const k = q.r * 0.8, lx = Math.min(b.r, q.x + k) - Math.max(b.l, q.x - k), ly = Math.min(b.b, q.y + k) - Math.max(b.t, q.y - k)
            if (lx > 0 && ly > 0) c += (3 * lx * ly) / ((b.r - b.l) * (b.b - b.t))
          }
          if (c < cout) { cout = c; mieux = i; mx = dx; my = dy; boite = b }
        })
        if (boite) {
          places.push(boite)
          // premier affichage : en place tout de suite ; ensuite le nom glisse vers sa nouvelle place
          const k = np.choix < 0 || this.reducedMotion ? 1 : 0.12
          np.dx += (mx - np.dx) * k
          np.dy += (my - np.dy) * k
          el.style.transform = `translate(${(p.x + np.dx - w / 2).toFixed(1)}px, ${(p.y + np.dy - ht).toFixed(1)}px)`
        }
      }
      np.choix = mieux
      el.classList.toggle('vu', mieux >= 0)
    }
    // planche anatomique du cerveau étudié
    for (const sim of sims) {
      if (sim.agent === this.focusedAgent) this.placerPlanche(sim)
      else for (const cl of sim.clusters) this.cacherAmas(cl)
    }
  }

  private cacherAmas(cl: ClusterSim) {
    if (cl.cote === 0) return
    cl.el.style.opacity = '0'
    cl.el.classList.remove('clickable')
    cl.trait.style.opacity = '0'
    cl.cote = 0
  }

  /** Régions en deux colonnes de part et d'autre du cerveau, reliées par un trait de rappel. */
  private placerPlanche(sim: BrainSim) {
    const c = this.projeter(this.tmpV.copy(sim.group.position))
    const dist = this.camera.position.distanceTo(sim.group.position)
    const rayon = (sim.echelle * innerHeight) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist)
    // de trop près, la planche ne ferait que masquer les souvenirs
    if (this.selectedNodeIdx >= 0 || rayon > innerHeight * 0.85) {
      for (const cl of sim.clusters) this.cacherAmas(cl)
      return
    }
    const g = this.marges.g + 12
    const d = innerWidth - this.marges.d - 12
    const colonnes: { cl: ClusterSim; ax: number; ay: number }[][] = [[], []]
    for (const cl of sim.clusters) {
      const a = cl.visibles > 0 ? this.projeter(this.ancreMonde(sim, cl, this.tmpV)) : null
      if (!a?.devant) { this.cacherAmas(cl); continue }
      // hystérésis : une étiquette ne change de côté que si l'ancre a franchement traversé
      const ecart = a.x - c.x
      if (cl.cote === 0) {
        cl.cote = ecart < 0 ? -1 : 1
        cl.x = a.x
        cl.y = a.y
      } else if (ecart * cl.cote < -26) cl.cote = -cl.cote
      colonnes[cl.cote < 0 ? 0 : 1].push({ cl, ax: a.x, ay: a.y })
    }
    const pas = innerWidth <= 900 ? 34 : 40
    const haut = 130
    colonnes.forEach((col, k) => {
      const bas = innerHeight - 60 - (k === 1 ? this.marges.basDroite : 0)
      col.sort((a, b) => a.ay - b.ay)
      let y = -Infinity
      const ys = col.map(o => (y = Math.max(o.ay, y + pas, haut)))
      for (let i = ys.length - 1, lim = bas; i >= 0; i--, lim -= pas) ys[i] = Math.min(ys[i], lim)
      col.forEach(({ cl, ax, ay }, i) => {
        const w = cl.el.offsetWidth || 180
        const x = k === 0 ? Math.max(g + w, c.x - rayon * 1.12) : Math.min(d - w, c.x + rayon * 1.12)
        cl.x += (x - cl.x) * 0.14
        cl.y += (ys[i] - cl.y) * 0.14
        cl.el.style.transform = `translate(${(k === 0 ? cl.x - w : cl.x).toFixed(1)}px, calc(${cl.y.toFixed(1)}px - 50%))`
        const actif = !this.focusedCluster || this.focusedCluster === cl.comp
        cl.el.style.opacity = actif ? '1' : '0.45'
        cl.el.classList.add('clickable')
        const coude = cl.x + (k === 0 ? 16 : -16)
        cl.trait.setAttribute('points', `${cl.x.toFixed(1)},${cl.y.toFixed(1)} ${coude.toFixed(1)},${cl.y.toFixed(1)} ${ax.toFixed(1)},${ay.toFixed(1)}`)
        // sur un petit écran l'étiquette peut recouvrir sa région : un trait qui reviendrait sur ses pas est masqué
        const aRebours = k === 0 ? ax < coude : ax > coude
        cl.trait.style.opacity = aRebours ? '0' : actif ? '0.55' : '0.15'
      })
    })
  }

  /* ── mouvements d'ensemble ── */
  private step(dt: number) {
    const foc = this.focusedAgent ? this.brainSims.get(this.focusedAgent) : undefined
    const ancre = (out: THREE.Vector3) => this.selectedNodeIdx >= 0
      ? this.getNodeWorldPos(foc!, this.selectedNodeIdx, out)
      : out.copy(foc!.group.position)
    if (foc) ancre(this.anchorBefore)

    // les plus lointains d'abord, pour que les cortex translucides se superposent correctement
    const ordre = [...this.brainSims.values()]
      .map(sim => ({ sim, d: this.camera.position.distanceTo(sim.group.position) }))
      .sort((a, b) => b.d - a.d)
    ordre.forEach(({ sim, d }, rang) => {
      // le cerveau étudié passe en premier : un voisin devant lui se superpose sans le découper
      sim.group.renderOrder = foc === sim ? 0 : rang + 1
      sim.orbitAngle += sim.orbitAngularSpeed * this.galaxyOrbit * dt
      sim.group.position.set(
        Math.cos(sim.orbitAngle) * sim.orbitRadius,
        sim.orbitBaseY + (this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.3 + sim.radius) * 0.6),
        Math.sin(sim.orbitAngle) * sim.orbitRadius,
      )
      sim.group.updateMatrixWorld()

      // niveau de détail selon la taille à l'écran
      const geo = this.anatomie.geometries[d < sim.echelle * 5.5 && (!foc || foc === sim) ? 0 : 1]
      if (sim.cortex.geometry !== geo) {
        sim.cortex.geometry = geo
        sim.profondeur.geometry = geo
      }

      // mise en retrait progressive des cerveaux non étudiés
      const vue = foc === sim
      sim.voile += ((!foc || vue ? 1 : 0.075) - sim.voile) * Math.min(1, dt * 3.5)
      sim.points.material.uniforms.uVoile.value = sim.voile
      const cu = sim.cortex.material.uniforms
      cu.uVoile.value = sim.voile * (vue && (this.focusedCluster || this.selectedNodeIdx >= 0) ? 0.62 : 1)
      cu.uOpacite.value = this.opaciteCortex * (vue ? 0.72 : 1)
      sim.cortex.visible = this.opaciteCortex > 0.02
      sim.profondeur.visible = sim.cortex.visible
      // opaque, la profondeur de tous les cerveaux précède tous les cortex : parfait en vue d'ensemble, mais un
      // voisin trouerait le cerveau étudié. Transparente, elle suit l'ordre des groupes, donc après lui.
      sim.profondeur.material.transparent = !!foc
      if (sim.rubans) {
        const proche = THREE.MathUtils.clamp(1.25 - d / (sim.echelle * 11), 0.35, 1)
        sim.rubans.u.uOpacite.value = (vue ? 0.17 : 0.11) * proche * sim.voile * sim.densite
        sim.rubans.u.uFlux.value = this.flux * sim.voile * proche * (vue ? 1 : 0.7) * sim.densite
      }
    })

    // accompagner la cible étudiée sans mal de mer
    if (foc) {
      this.deltaVec.subVectors(ancre(this.anchorAfter), this.anchorBefore)
      const suivis = [this.controls.target, this.camera.position]
      if (this.camAnim) suivis.push(this.camAnim.fromTarget, this.camAnim.toTarget, this.camAnim.fromPos, this.camAnim.toPos)
      for (const v of suivis) v.add(this.deltaVec)
    }
  }

  private tick = (maintenant: number) => {
    if (this.disposed || this.enPause || this.qualite.tropTot(maintenant)) return
    this.qualite.mesurer(maintenant)
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this.elapsed += dt
    for (const sim of this.brainSims.values()) {
      sim.points.material.uniforms.uTemps.value = this.elapsed
      sim.cortex.material.uniforms.uTemps.value = this.elapsed
      if (sim.rubans) sim.rubans.u.uTemps.value += dt * (0.4 + 0.6 * this.flux)
    }
    this.etoiles.material.uniforms.uTemps.value = this.elapsed
    this.step(dt)

    if (this.camAnim) {
      this.camAnim.elapsed += dt
      const u = Math.min(1, this.camAnim.elapsed / this.camAnim.duration)
      const e = easeInOutCubic(u)
      this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, e)
      this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, e)
      if (u >= 1) this.camAnim = null
    }

    // dolly lissé vers la distance demandée par la molette
    if (this.zoomGoal !== null) {
      const offset = this.camera.position.clone().sub(this.controls.target)
      const cur = offset.length()
      const next = cur + (this.zoomGoal - cur) * (1 - Math.exp(-9 * dt))
      if (Math.abs(next - this.zoomGoal) < 0.05) this.zoomGoal = null
      this.camera.position.copy(this.controls.target).add(offset.setLength(next))
    }

    // recentrage dans l'espace laissé libre par les panneaux
    const m = this.marges
    const k = Math.min(1, dt * 6)
    m.g += (m.gCible - m.g) * k
    m.d += (m.dCible - m.d) * k
    this.camera.setViewOffset(innerWidth, innerHeight, -(m.g - m.d) / 2, 0, innerWidth, innerHeight)

    this.controls.update()
    this.camera.updateMatrixWorld()
    this.updateLabels()
    this.chaine.rendre(this.scene, this.camera)
  }

  /** Suspend le rendu (la Sylve prend la main) ; la scène reste en mémoire. */
  pause() {
    this.enPause = true
    this.renderer.setAnimationLoop(null)
    this.labelLayer.hidden = true
  }

  reprendre() {
    if (!this.enPause) return
    this.enPause = false
    this.labelLayer.hidden = false
    this.clock.getDelta()
    this.renderer.setAnimationLoop(this.tick)
  }

  /* ── réglages de rendu ── */
  setBloom(v: number) { this.chaine.halo.strength = v }
  setPointScale(v: number) {
    this.pointScale = v
    for (const s of this.brainSims.values()) s.points.material.uniforms.uTaille.value = v
  }
  setRotation(v: number) {
    this.controls.autoRotate = v > 0
    this.controls.autoRotateSpeed = v
  }
  setFlux(v: number) { this.flux = THREE.MathUtils.clamp(v, 0, 2) }
  setCortex(v: number) { this.opaciteCortex = THREE.MathUtils.clamp(v, 0, 1.4) }
  setGalaxyOrbit(v: number) { this.galaxyOrbit = THREE.MathUtils.clamp(v, 0, 2) }
  setQualite(m: ModeQualite) { this.qualite.setMode(m) }
  setShowOrbits(show: boolean) {
    this.showOrbits = show
    for (const sim of this.brainSims.values()) {
      if (sim.galaxyOrbitRing) sim.galaxyOrbitRing.visible = show && !this.focusedAgent
    }
  }

  private appliquerTheme(sim: BrainSim) {
    const v = this.theme === 'light' ? 1 : 0
    sim.points.material.uniforms.uClair.value = v
    sim.cortex.material.uniforms.uClair.value = v
    if (sim.rubans) sim.rubans.u.uClair.value = v
  }

  setTheme(theme: 'dark' | 'light') {
    this.theme = theme
    const clair = theme === 'light'
    this.scene.background = clair ? new THREE.Color(0xe9eef5) : this.ciel
    this.renderer.toneMapping = clair ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
    this.chaine.halo.enabled = !clair
    this.etoiles.visible = !clair
    this.orbitMat.color.setHex(clair ? 0x64748b : 0x5a84c2)
    this.orbitMat.opacity = clair ? 0.24 : 0.12
    for (const sim of this.brainSims.values()) this.appliquerTheme(sim)
  }

  capturePNG(): string {
    this.chaine.rendre(this.scene, this.camera)
    return this.canvas.toDataURL('image/png')
  }

  /* ── pincement tactile : zoom à deux doigts ── */
  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      this.pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    }
  }
  private onTouchMove = (e: TouchEvent) => {
    if (e.touches.length !== 2 || this.pinchDist <= 0) return
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    if (d > 0) {
      const cur = this.zoomGoal ?? this.camera.position.distanceTo(this.controls.target)
      this.zoomGoal = THREE.MathUtils.clamp(cur * (this.pinchDist / d), this.controls.minDistance, this.controls.maxDistance)
      this.camAnim = null
      this.pinchDist = d
    }
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    removeEventListener('resize', this.onResize)
    this.labelLayer.remove()
    this.unitCircleGeo.dispose()
    this.chaine.dispose()
    this.renderer.dispose()
  }
}
