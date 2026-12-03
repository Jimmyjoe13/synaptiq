/* Nébuleuse WebGL — cerveaux SynaptiQ en galaxies de souvenirs & mécanique céleste. */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { REGIONS, regionColor, type BrainGraph, type GNode } from './api'

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const MAX_BRAINS = 32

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

interface ClusterSim {
  comp: string
  count: number
  baseRadiusXZ: number
  baseAngle: number
  baseY: number
  orbitAngularSpeed: number
  currentAngle: number
  currentCentroid: THREE.Vector3
  el: HTMLDivElement
  ring: THREE.LineLoop
}

interface BrainSim {
  agent: string
  group: THREE.Group
  radius: number
  points: THREE.Points
  pointMat: THREE.ShaderMaterial
  lines: THREE.LineSegments | null
  lineMat: THREE.LineBasicMaterial | null
  nodes: GNode[]
  nodeByIdIdx: Map<string, number>
  posAttr: THREE.BufferAttribute
  clusters: ClusterSim[]
  nodeClusterIdx: Uint16Array
  starLocalR: Float32Array
  starLocalAngle: Float32Array
  starLocalY: Float32Array
  starOmega: Float32Array
  ageHours: Float32Array
  createdMs: Float64Array
  nodeVisible: Uint8Array
  recentCount24h: number
  positionsInitialized: boolean
  orbitRadius: number
  orbitAngle: number
  orbitBaseY: number
  orbitAngularSpeed: number
  galaxyOrbitRing: THREE.LineLoop | null
  galaxyOrbitMat: THREE.LineBasicMaterial | null
  clusterOrbitMat: THREE.LineBasicMaterial
  coreMeshMat: THREE.MeshBasicMaterial
  instanceIdx: number
  topColor: THREE.Color
  topColorCss: string
  nameSprite: THREE.Sprite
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

function easeInOutCubic(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
}

export class Nebula {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private composer: EffectComposer
  private bloomPass: UnrealBloomPass

  private rotationSpeed = 0.25
  private pointScale = 1
  private gravityTarget = 1
  private gravityCurrent = 1
  private starOrbit = 0.35
  private clusterOrbit = 0.30
  private galaxyOrbit = 0.22
  private showOrbits = true

  private pinchDist = 0
  private raycaster = new THREE.Raycaster()
  private clock = new THREE.Clock()
  private elapsed = 0
  private brainSims = new Map<string, BrainSim>()
  private pointClouds: THREE.Points[] = []
  private nodeIndex = new Map<THREE.Points, GNode[]>()
  private bgMaterials: THREE.ShaderMaterial[] = []
  private labelLayer: HTMLDivElement

  private coreRingsMesh: THREE.InstancedMesh
  private unitCircleGeo: THREE.BufferGeometry
  private dummyObj = new THREE.Object3D()

  private focusedAgent: string | null = null
  private focusedCluster: string | null = null
  private selectedNodeIdx = -1
  private camAnim: CameraAnim | null = null
  private zoomGoal: number | null = null
  private hovered: PickResult | null = null
  private filters: NodeFilterState = { hiddenRegions: new Set(), maxAgeHours: null, minImportance: 0, cutoffMs: null }
  private recentMode = false
  private theme: 'dark' | 'light' = 'dark'
  private onHover: (p: PickResult | null) => void
  private onPick: (p: PickResult | null) => void
  private onBrainClick: (agent: string) => void
  private onClusterClick?: (agent: string, comp: string) => void
  private canvas: HTMLCanvasElement
  private downAt = { x: 0, y: 0 }
  private pointerDown = false
  private disposed = false
  private tmpV = new THREE.Vector3()
  private anchorBefore = new THREE.Vector3()
  private anchorAfter = new THREE.Vector3()
  private deltaVec = new THREE.Vector3()
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    canvas: HTMLCanvasElement,
    onHover: (p: PickResult | null) => void,
    onPick: (p: PickResult | null) => void,
    onBrainClick: (agent: string) => void,
    onClusterClick?: (agent: string, comp: string) => void,
  ) {
    this.canvas = canvas
    this.onHover = onHover
    this.onPick = onPick
    this.onBrainClick = onBrainClick
    this.onClusterClick = onClusterClick

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x03060d)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth <= 900 ? 1.5 : 2))
    this.renderer.setSize(innerWidth, innerHeight)

    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 3000)
    this.camera.position.set(0, 58, 158)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.06
    this.controls.rotateSpeed = 0.5
    this.controls.minDistance = 6
    this.controls.maxDistance = 420
    this.controls.autoRotate = !this.reducedMotion
    this.controls.autoRotateSpeed = 0.25
    // molette progressive : on gère le dolly nous-mêmes, lissé image par image
    this.controls.enableZoom = false
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('touchstart', this.onTouchStart, { passive: true })
    canvas.addEventListener('touchmove', this.onTouchMove, { passive: true })

    this.labelLayer = document.createElement('div')
    this.labelLayer.id = 'labels'
    document.body.appendChild(this.labelLayer)

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.55, 0.38)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())

    this.unitCircleGeo = this.buildUnitCircleGeometry(96)

    // anneaux de cœur instanciés pour l'ensemble des galaxies
    const torusGeo = new THREE.TorusGeometry(1, 0.025, 8, 48)
    const torusMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.coreRingsMesh = new THREE.InstancedMesh(torusGeo, torusMat, MAX_BRAINS)
    this.coreRingsMesh.count = 0
    this.coreRingsMesh.frustumCulled = false
    this.scene.add(this.coreRingsMesh)

    this.buildStarfield()
    this.buildDust()

    addEventListener('resize', this.onResize)
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointerup', this.onPointerUp)
    this.renderer.setAnimationLoop(this.tick)
  }

  private buildUnitCircleGeometry(segments: number): THREE.BufferGeometry {
    const pts = new Float32Array(segments * 3)
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2
      pts[i * 3] = Math.cos(a)
      pts[i * 3 + 1] = 0
      pts[i * 3 + 2] = Math.sin(a)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    return g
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
    if (dx * dx + dy * dy < 25) {
      if (this.hovered) this.onPick(this.hovered)
      else {
        const agent = this.brainUnderPointer(e)
        if (agent) this.onBrainClick(agent)
        else this.onPick(null)
      }
    }
  }

  /* ── décor ── */
  private buildStarfield() {
    const n = 2600
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const r = 700 + Math.random() * 900
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1)
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
      pos[i * 3 + 1] = r * Math.cos(ph) * 0.6
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
      const c = new THREE.Color().setHSL(0.58 + Math.random() * 0.12, 0.5, 0.55 + Math.random() * 0.3)
      col.set([c.r, c.g, c.b], i * 3)
      size[i] = 0.6 + Math.random() * 1.8
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    const mat = this.starMaterial(0.4)
    mat.userData.baseOpacity = 0.4
    this.bgMaterials.push(mat)
    this.scene.add(new THREE.Points(g, mat))
  }

  private buildDust() {
    const n = 900
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const r = 30 + Math.random() * 260
      const th = Math.random() * Math.PI * 2
      pos[i * 3] = Math.cos(th) * r
      pos[i * 3 + 1] = (Math.random() - 0.5) * 90
      pos[i * 3 + 2] = Math.sin(th) * r
      const c = new THREE.Color().setHSL(0.62, 0.7, 0.28)
      col.set([c.r, c.g, c.b], i * 3)
      size[i] = 2 + Math.random() * 5
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    const mat = this.starMaterial(0.10)
    mat.userData.baseOpacity = 0.10
    this.bgMaterials.push(mat)
    this.scene.add(new THREE.Points(g, mat))
  }

  private starMaterial(opacity: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: opacity }, uTime: { value: 0 } },
      vertexShader: `
        attribute float aSize; varying vec3 vColor; uniform float uTime;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float tw = 0.85 + 0.15 * sin(uTime * 1.7 + position.x * 12.3);
          gl_PointSize = aSize * tw * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; uniform float uOpacity;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(vColor, a * uOpacity);
        }`,
      vertexColors: true,
    })
  }

  /* ── étiquette nom de cerveau (sprite 3D) ── */
  private renderNameTexture(agent: string, total: number, color: string, light: boolean): { tex: THREE.CanvasTexture; w: number; h: number } {
    const pad = 28
    const cv = document.createElement('canvas')
    const ctx = cv.getContext('2d')!
    const font = '700 42px "Syne", sans-serif'
    ctx.font = font
    const w = Math.max(Math.ceil(ctx.measureText(agent).width) + pad * 2, 260)
    const h = 96
    cv.width = w
    cv.height = h
    ctx.font = font
    ctx.textBaseline = 'middle'
    ctx.shadowColor = light ? 'rgba(15, 23, 42, 0.14)' : color
    ctx.shadowBlur = light ? 6 : 12
    ctx.fillStyle = light ? '#0f172a' : '#dde7ff'
    ctx.fillText(agent, pad, 38)
    ctx.shadowBlur = 0
    ctx.font = '400 24px "JetBrains Mono", monospace'
    ctx.fillStyle = light ? 'rgba(51, 65, 85, 0.92)' : 'rgba(180, 195, 223, 0.88)'
    ctx.fillText(`${total.toLocaleString('fr-FR')} souvenirs`, pad, 74)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    return { tex, w, h }
  }

  private makeNameSprite(agent: string, total: number, color: string, light = false): THREE.Sprite {
    const { tex, w, h } = this.renderNameTexture(agent, total, color, light)
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 })
    const sprite = new THREE.Sprite(mat)
    const scale = 0.055
    sprite.scale.set(w * scale, h * scale, 1)
    return sprite
  }

  /* ── ajout d'un cerveau & physique orbitale à 3 échelles ── */
  addBrain(agent: string, graph: BrainGraph, center: THREE.Vector3, radius: number) {
    const group = new THREE.Group()
    group.position.copy(center)
    group.userData.agent = agent

    const nodes = graph.nodes
    const byCompartment = new Map<string, GNode[]>()
    for (const n of nodes) {
      if (!byCompartment.has(n.c)) byCompartment.set(n.c, [])
      byCompartment.get(n.c)!.push(n)
    }
    const comps = [...byCompartment.keys()]
    const nodeByIdIdx = new Map<string, number>()
    nodes.forEach((n, i) => nodeByIdIdx.set(n.id, i))

    const clusterIdxByNode = new Uint16Array(nodes.length)
    const starLocalR = new Float32Array(nodes.length)
    const starLocalAngle = new Float32Array(nodes.length)
    const starLocalY = new Float32Array(nodes.length)
    const starOmega = new Float32Array(nodes.length)
    const clusters: ClusterSim[] = []

    const clusterOrbitMat = new THREE.LineBasicMaterial({
      color: 0x7ca6de,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    })

    // amas (compartiments) sur une coque fibonacci autour du noyau galactique
    comps.forEach((comp, ci) => {
      const list = byCompartment.get(comp)!
      const yNorm = 1 - (2 * (ci + 0.5)) / comps.length
      const rr = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
      const th = GOLDEN * ci
      const shellR = radius * 0.62
      const baseRadiusXZ = Math.max(rr * shellR, radius * 0.18)
      const baseY = yNorm * shellR * 0.72
      const orbitAngularSpeed = 0.24 / Math.pow(Math.max(baseRadiusXZ / (radius * 0.5), 0.38), 1.15)
      const spread = radius * (0.16 + 0.2 * Math.cbrt(list.length / Math.max(nodes.length, 1)))

      list.forEach((n, j) => {
        const idx = nodeByIdIdx.get(n.id)!
        clusterIdxByNode[idx] = ci
        const t = GOLDEN * j
        const u = (j + 0.5) / list.length
        const yr = 1 - 2 * u
        const rrr = Math.sqrt(Math.max(0, 1 - yr * yr))
        const gr = spread * Math.cbrt(((j * 2654435761) % 1000) / 1000 + 0.05)
        const rx = Math.max(rrr * gr, 0.35)
        starLocalR[idx] = rx
        starLocalAngle[idx] = t
        starLocalY[idx] = yr * gr * 0.85
        starOmega[idx] = 0.48 / Math.pow(Math.max(rx / Math.max(spread, 0.5), 0.25), 0.9)
      })

      const r = REGIONS[comp]
      const el = document.createElement('div')
      el.className = 'comp-label'
      el.style.opacity = '0'
      el.innerHTML = `<span class="cl-dot" style="background:${r?.color ?? '#7eb8ff'};box-shadow:0 0 8px ${r?.color ?? '#7eb8ff'}"></span>
        <span class="cl-title">${r?.title ?? comp}</span>
        <span class="cl-region">${r?.region ?? ''}</span>
        <span class="cl-n">${list.length}</span>`
      el.addEventListener('click', e => {
        e.stopPropagation()
        this.focusCluster(agent, comp)
        this.onClusterClick?.(agent, comp)
      })
      this.labelLayer.appendChild(el)

      const ring = new THREE.LineLoop(this.unitCircleGeo, clusterOrbitMat)
      ring.scale.set(baseRadiusXZ, 1, baseRadiusXZ)
      ring.position.y = baseY
      ring.visible = false
      group.add(ring)

      clusters.push({
        comp,
        count: list.length,
        baseRadiusXZ,
        baseAngle: th,
        baseY,
        orbitAngularSpeed,
        currentAngle: th,
        currentCentroid: new THREE.Vector3(Math.cos(th) * baseRadiusXZ, baseY, Math.sin(th) * baseRadiusXZ),
        el,
        ring,
      })
    })

    // attributs géométriques des étoiles
    const pos = new Float32Array(nodes.length * 3)
    const col = new Float32Array(nodes.length * 3)
    const size = new Float32Array(nodes.length)
    const phase = new Float32Array(nodes.length)
    const ageHours = new Float32Array(nodes.length)
    const createdMs = new Float64Array(nodes.length)
    const nodeVisible = new Uint8Array(nodes.length)
    const nowMs = Date.now()
    let recentCount24h = 0

    nodes.forEach((n, i) => {
      const c = new THREE.Color(regionColor(n.c))
      const boost = 0.55 + n.i * 0.45
      col.set([c.r * boost, c.g * boost, c.b * boost], i * 3)
      size[i] = 1.0 + n.i * 2.6 + Math.min(n.a, 40) * 0.04
      phase[i] = Math.random() * Math.PI * 2
      const parsed = Date.parse(n.ts)
      createdMs[i] = Number.isFinite(parsed) ? parsed : 0
      const hrs = Number.isFinite(parsed) ? Math.max(0, (nowMs - parsed) / 3600000) : 99999
      ageHours[i] = hrs
      if (hrs <= 24) recentCount24h++
      nodeVisible[i] = 1
    })

    const g = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(pos, 3)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    const colAttr = new THREE.BufferAttribute(col, 3)
    g.setAttribute('position', posAttr)
    g.setAttribute('color', colAttr)
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
    g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(nodes.map((_, i) => i)), 1))
    g.setAttribute('aAgeHours', new THREE.BufferAttribute(ageHours, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), radius * 3.0)

    const isLight = this.theme === 'light'
    const pointMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: {
        uTime: { value: 0 },
        uSelected: { value: -1 },
        uHovered: { value: -1 },
        uDim: { value: 1 },
        uScale: { value: this.pointScale },
        uRecentMode: { value: this.recentMode ? 1 : 0 },
        uLight: { value: isLight ? 1 : 0 },
      },
      vertexShader: `
        attribute float aSize; attribute float aPhase; attribute float aId; attribute float aAgeHours;
        varying vec3 vColor; varying float vSel; varying float vHov; varying float vRecent;
        uniform float uTime; uniform float uSelected; uniform float uHovered; uniform float uScale; uniform float uRecentMode;
        void main() {
          vColor = color;
          float rec24 = step(aAgeHours, 24.0);
          vRecent = rec24;
          float breathe = 0.88 + 0.12 * sin(uTime * 1.3 + aPhase);
          float pulse = uRecentMode * rec24 * (0.5 + 0.5 * sin(uTime * 3.4 + aPhase)) * 0.72;
          vSel = (abs(aId - uSelected) < 0.5) ? 1.0 : 0.0;
          vHov = (abs(aId - uHovered) < 0.5) ? 1.0 : 0.0;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * breathe * (1.0 + vSel * 1.45 + vHov * 0.85 + pulse) * uScale * (260.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vSel; varying float vHov; varying float vRecent;
        uniform float uDim; uniform float uRecentMode; uniform float uLight;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.02, d);
          float halo = smoothstep(0.5, 0.30, d) * 0.16;
          float ring = smoothstep(0.50, 0.43, d) * smoothstep(0.31, 0.39, d) * max(vHov, vSel) * 0.65;
          float recRing = uRecentMode * vRecent * smoothstep(0.50, 0.40, d) * smoothstep(0.28, 0.36, d) * 0.42;
          float recDim = mix(1.0, mix(0.18, 1.0, max(vRecent, step(0.5, vSel))), uRecentMode);
          vec3 darkBase = mix(vColor, vec3(0.96, 0.72, 0.38), uRecentMode * vRecent * 0.38);
          vec3 lightBase = mix(vColor * 0.58, vec3(0.75, 0.42, 0.06), uRecentMode * vRecent * 0.55);
          vec3 baseC = mix(darkBase, lightBase, uLight);
          vec3 hiC = mix(vec3(0.88, 0.96, 1.0), vec3(0.02, 0.35, 0.58), uLight);
          vec3 c = mix(baseC, hiC, max(vSel * 0.55, vHov * 0.38));
          float alpha = (core + halo + ring + recRing) * uDim * recDim;
          if (uLight > 0.5) alpha = min(1.0, alpha * 1.15);
          gl_FragColor = vec4(c, alpha);
        }`,
    })
    const points = new THREE.Points(g, pointMat)
    points.userData.agent = agent
    points.frustumCulled = false
    group.add(points)
    this.pointClouds.push(points)
    this.nodeIndex.set(points, nodes)

    // arêtes d'intrication : géométrie indexée partageant position & color avec Points
    let lines: THREE.LineSegments | null = null
    let lineMat: THREE.LineBasicMaterial | null = null
    if (graph.edges.length) {
      const edgeIndices: number[] = []
      for (const e of graph.edges) {
        const si = nodeByIdIdx.get(e.s)
        const ti = nodeByIdIdx.get(e.t)
        if (si === undefined || ti === undefined) continue
        edgeIndices.push(si, ti)
      }
      if (edgeIndices.length) {
        const eg = new THREE.BufferGeometry()
        eg.setAttribute('position', posAttr)
        eg.setAttribute('color', colAttr)
        eg.setIndex(edgeIndices)
        eg.boundingSphere = g.boundingSphere
        lineMat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.20,
          blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
        })
        lines = new THREE.LineSegments(eg, lineMat)
        lines.frustumCulled = false
        group.add(lines)
      }
    }

    // cœur lumineux du cerveau (calibré pour éviter toute saturation)
    const coreGeo = new THREE.SphereGeometry(radius * 0.048, 16, 16)
    const coreMat = new THREE.MeshBasicMaterial({ color: isLight ? 0x3b6ea8 : 0x7fa4d8, transparent: true, opacity: 0.48 })
    group.add(new THREE.Mesh(coreGeo, coreMat))

    // nom du cerveau flottant au-dessus de la galaxie
    const topComp = [...comps].sort((a, b) => (byCompartment.get(b)?.length ?? 0) - (byCompartment.get(a)?.length ?? 0))[0]
    const topColor = regionColor(topComp ?? '')
    const nameSprite = this.makeNameSprite(agent, nodes.length, topColor, isLight)
    nameSprite.position.set(0, radius * 1.25, 0)
    group.add(nameSprite)

    // orbite galactique autour du centre de la constellation
    const orbitRadius = Math.hypot(center.x, center.z)
    const orbitAngle = Math.atan2(center.z, center.x)
    const orbitBaseY = center.y
    const orbitAngularSpeed = orbitRadius > 1 ? 0.12 / Math.pow(orbitRadius / 70, 1.35) : 0

    let galaxyOrbitRing: THREE.LineLoop | null = null
    let galaxyOrbitMat: THREE.LineBasicMaterial | null = null
    if (orbitRadius > 1) {
      galaxyOrbitMat = new THREE.LineBasicMaterial({
        color: isLight ? 0x64748b : 0x5a84c2,
        transparent: true,
        opacity: isLight ? 0.22 : 0.11,
        depthWrite: false,
      })
      galaxyOrbitRing = new THREE.LineLoop(this.unitCircleGeo, galaxyOrbitMat)
      galaxyOrbitRing.scale.set(orbitRadius, 1, orbitRadius)
      galaxyOrbitRing.position.y = orbitBaseY
      galaxyOrbitRing.visible = this.showOrbits && !this.focusedAgent
      this.scene.add(galaxyOrbitRing)
    }

    const instanceIdx = this.brainSims.size
    const topC = new THREE.Color(topColor)
    if (instanceIdx < MAX_BRAINS) {
      this.coreRingsMesh.setColorAt(instanceIdx, topC)
      if (this.coreRingsMesh.instanceColor) this.coreRingsMesh.instanceColor.needsUpdate = true
      this.coreRingsMesh.count = instanceIdx + 1
    }

    const sim: BrainSim = {
      agent,
      group,
      radius,
      points,
      pointMat,
      lines,
      lineMat,
      nodes,
      nodeByIdIdx,
      posAttr,
      clusters,
      nodeClusterIdx: clusterIdxByNode,
      starLocalR,
      starLocalAngle,
      starLocalY,
      starOmega,
      ageHours,
      createdMs,
      nodeVisible,
      recentCount24h,
      positionsInitialized: false,
      orbitRadius,
      orbitAngle,
      orbitBaseY,
      orbitAngularSpeed,
      galaxyOrbitRing,
      galaxyOrbitMat,
      clusterOrbitMat,
      coreMeshMat: coreMat,
      instanceIdx,
      topColor: topC,
      topColorCss: topColor,
      nameSprite,
    }

    // initialiser immédiatement les positions à t=0 pour que raycast/selectNode fonctionnent dès addBrain
    this.updateBrainPositions(sim, 0, true)
    this.updateCoreRingInstance(sim, 0)

    this.brainSims.set(agent, sim)
    this.scene.add(group)
    this.applyFiltersToSim(sim)
    return group
  }

  brainCenter(agent: string): THREE.Vector3 | null {
    const sim = this.brainSims.get(agent)
    return sim ? sim.group.position.clone() : null
  }

  private getNodeWorldPos(sim: BrainSim, idx: number, out: THREE.Vector3): THREE.Vector3 {
    const arr = sim.posAttr.array as Float32Array
    out.set(arr[idx * 3], arr[idx * 3 + 1], arr[idx * 3 + 2])
    return sim.group.localToWorld(out)
  }

  private gravityFactors(g: number) {
    const clusterScale = g <= 1 ? 1.38 - 0.38 * g : 1.0 - 0.42 * (g - 1)
    const starScale = g <= 1 ? 1.46 - 0.46 * g : 1.0 - 0.52 * (g - 1)
    const gravBoost = 0.65 + 0.35 * g
    return { clusterScale, starScale, gravBoost }
  }

  private updateBrainPositions(sim: BrainSim, dt: number, force: boolean) {
    const { clusterScale, starScale, gravBoost } = this.gravityFactors(this.gravityCurrent)
    const needStars = force || !sim.positionsInitialized || this.starOrbit > 0 || this.clusterOrbit > 0
    if (!needStars) return

    const cSpeed = this.clusterOrbit * gravBoost
    for (const cl of sim.clusters) {
      cl.currentAngle += cl.orbitAngularSpeed * cSpeed * dt
      const cr = cl.baseRadiusXZ * clusterScale
      const cy = cl.baseY * clusterScale
      cl.currentCentroid.set(Math.cos(cl.currentAngle) * cr, cy, Math.sin(cl.currentAngle) * cr)
      cl.ring.scale.set(cr, 1, cr)
      cl.ring.position.y = cy
    }

    const sSpeed = this.starOrbit * gravBoost
    const arr = sim.posAttr.array as Float32Array
    const n = sim.nodes.length
    for (let i = 0; i < n; i++) {
      const cl = sim.clusters[sim.nodeClusterIdx[i]]
      const ang = sim.starLocalAngle[i] + sim.starOmega[i] * sSpeed * dt
      sim.starLocalAngle[i] = ang
      const sr = sim.starLocalR[i] * starScale
      const sy = sim.starLocalY[i] * starScale
      const i3 = i * 3
      arr[i3] = cl.currentCentroid.x + Math.cos(ang) * sr
      arr[i3 + 1] = cl.currentCentroid.y + sy
      arr[i3 + 2] = cl.currentCentroid.z + Math.sin(ang) * sr
    }
    sim.posAttr.needsUpdate = true
    sim.positionsInitialized = true
  }

  private updateCoreRingInstance(sim: BrainSim, t: number) {
    if (sim.instanceIdx >= MAX_BRAINS) return
    const { clusterScale } = this.gravityFactors(this.gravityCurrent)
    const s = sim.radius * 0.24 * clusterScale
    this.dummyObj.position.copy(sim.group.position)
    this.dummyObj.rotation.set(
      Math.PI * 0.38 + Math.sin(t * 0.25 + sim.instanceIdx) * 0.14,
      t * 0.22 + sim.instanceIdx * 0.9,
      Math.cos(t * 0.18 + sim.instanceIdx) * 0.1,
    )
    this.dummyObj.scale.set(s, s, s)
    this.dummyObj.updateMatrix()
    this.coreRingsMesh.setMatrixAt(sim.instanceIdx, this.dummyObj.matrix)
  }

  /* ── clic dans le vide : quel cerveau le rayon traverse-t-il ? ── */
  private brainUnderPointer(e: PointerEvent): string | null {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    let best: string | null = null
    let bestDist = Infinity
    for (const [agent, sim] of this.brainSims) {
      const d = this.raycaster.ray.distanceToPoint(sim.group.position)
      if (d < sim.radius * 1.15) {
        const camDist = this.camera.position.distanceTo(sim.group.position)
        if (camDist < bestDist) { bestDist = camDist; best = agent }
      }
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

  focusBrain(agent: string | null) {
    this.focusedAgent = agent
    this.focusedCluster = null
    this.selectedNodeIdx = -1
    this.zoomGoal = null
    for (const sim of this.brainSims.values()) {
      sim.pointMat.uniforms.uSelected.value = -1
      sim.pointMat.uniforms.uDim.value = !agent || sim.agent === agent ? 1 : 0.12
      if (sim.galaxyOrbitRing) sim.galaxyOrbitRing.visible = this.showOrbits && !agent
      const showCl = this.showOrbits && agent === sim.agent
      for (const cl of sim.clusters) cl.ring.visible = showCl
    }
    if (!agent) {
      this.startCameraAnim(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 58, 165), 0.9)
      return
    }
    const sim = this.brainSims.get(agent)
    if (!sim) return
    const target = sim.group.position.clone()
    const dir = this.camera.position.clone().sub(target)
    if (dir.lengthSq() < 0.01) dir.set(0, 0.3, 1)
    dir.normalize()
    const toPos = target.clone().add(dir.multiplyScalar(sim.radius * 2.6)).add(new THREE.Vector3(0, sim.radius * 0.45, 0))
    this.startCameraAnim(target, toPos, 0.85)
  }

  focusCluster(agent: string, comp: string) {
    const sim = this.brainSims.get(agent)
    if (!sim) return
    if (this.focusedAgent !== agent) {
      this.focusedAgent = agent
      for (const s of this.brainSims.values()) {
        s.pointMat.uniforms.uSelected.value = -1
        s.pointMat.uniforms.uDim.value = s.agent === agent ? 1 : 0.12
        if (s.galaxyOrbitRing) s.galaxyOrbitRing.visible = false
        const showCl = this.showOrbits && s.agent === agent
        for (const cl of s.clusters) cl.ring.visible = showCl
      }
    }
    const cl = sim.clusters.find(c => c.comp === comp)
    if (!cl) return
    this.focusedCluster = comp
    this.selectedNodeIdx = -1
    sim.pointMat.uniforms.uSelected.value = -1
    this.zoomGoal = null
    const worldTarget = sim.group.localToWorld(cl.currentCentroid.clone())
    const dir = this.camera.position.clone().sub(worldTarget)
    if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1)
    dir.normalize()
    const dist = Math.max(sim.radius * 0.92, 16)
    this.startCameraAnim(worldTarget, worldTarget.clone().add(dir.multiplyScalar(dist)), 0.72)
  }

  selectNode(agent: string, id: string | null) {
    const sim = this.brainSims.get(agent)
    if (!sim) return
    const idx = id ? (sim.nodeByIdIdx.get(id) ?? -1) : -1
    this.selectedNodeIdx = idx
    if (idx >= 0) this.focusedCluster = null
    sim.pointMat.uniforms.uSelected.value = idx
    if (idx >= 0) {
      const world = this.getNodeWorldPos(sim, idx, new THREE.Vector3())
      const dir = this.camera.position.clone().sub(world)
      if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1)
      dir.normalize()
      this.zoomGoal = null
      this.startCameraAnim(world, world.clone().add(dir.multiplyScalar(14)), 0.62)
    }
  }

  private applyFiltersToSim(sim: BrainSim) {
    const f = this.filters
    const colAttr = sim.points.geometry.getAttribute('color') as THREE.BufferAttribute
    const compVisible = new Map<string, number>()

    sim.nodes.forEach((n, i) => {
      const ok = !f.hiddenRegions.has(n.c)
        && (f.maxAgeHours === null || sim.ageHours[i] <= f.maxAgeHours)
        && n.i >= f.minImportance
        && (f.cutoffMs == null || (sim.createdMs[i] > 0 && sim.createdMs[i] <= f.cutoffMs))
      sim.nodeVisible[i] = ok ? 1 : 0
      if (ok) compVisible.set(n.c, (compVisible.get(n.c) ?? 0) + 1)
      const c = new THREE.Color(regionColor(n.c))
      const boost = ok ? (0.55 + n.i * 0.45) : 0.025
      colAttr.setXYZ(i, c.r * boost, c.g * boost, c.b * boost)
    })
    colAttr.needsUpdate = true

    for (const cl of sim.clusters) {
      cl.el.dataset.off = (compVisible.get(cl.comp) ?? 0) > 0 ? '' : '1'
    }
  }

  setFilters(f: NodeFilterState) {
    this.filters = {
      hiddenRegions: new Set(f.hiddenRegions),
      maxAgeHours: f.maxAgeHours,
      minImportance: f.minImportance,
      cutoffMs: f.cutoffMs ?? this.filters.cutoffMs ?? null,
    }
    for (const sim of this.brainSims.values()) {
      this.applyFiltersToSim(sim)
    }
  }

  getTimeRange(): { minMs: number; maxMs: number } {
    let minMs = Infinity
    let maxMs = -Infinity
    for (const sim of this.brainSims.values()) {
      for (let i = 0; i < sim.createdMs.length; i++) {
        const ms = sim.createdMs[i]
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
    for (const sim of this.brainSims.values()) {
      this.applyFiltersToSim(sim)
    }
    const c = this.getFilterCounts(scopeAgent)
    return { visible: c.visible, total: c.total }
  }

  setRegionFilter(hidden: Set<string>) {
    this.setFilters({ ...this.filters, hiddenRegions: hidden })
  }

  getFilterCounts(scopeAgent: string | null): { visible: number; total: number; byRegion: Record<string, number> } {
    const f = this.filters
    const byRegion: Record<string, number> = {}
    let visible = 0
    let total = 0
    for (const sim of this.brainSims.values()) {
      if (scopeAgent && sim.agent !== scopeAgent) continue
      total += sim.nodes.length
      for (let i = 0; i < sim.nodes.length; i++) {
        const n = sim.nodes[i]
        const timeAndImp = (f.maxAgeHours === null || sim.ageHours[i] <= f.maxAgeHours) && n.i >= f.minImportance
        if (timeAndImp) byRegion[n.c] = (byRegion[n.c] ?? 0) + 1
        if (sim.nodeVisible[i] === 1) visible++
      }
    }
    return { visible, total, byRegion }
  }

  setRecentMode(active: boolean) {
    this.recentMode = active
    for (const sim of this.brainSims.values()) {
      sim.pointMat.uniforms.uRecentMode.value = active ? 1 : 0
    }
  }

  getRecentCount24h(): number {
    let sum = 0
    for (const sim of this.brainSims.values()) sum += sim.recentCount24h
    return sum
  }

  getRadarSnapshot(): RadarSnapshot {
    const brains: RadarBrainPoint[] = []
    let maxExtent = 60
    for (const sim of this.brainSims.values()) {
      const x = sim.group.position.x
      const z = sim.group.position.z
      maxExtent = Math.max(maxExtent, Math.hypot(x, z) + sim.radius + 15)
      brains.push({
        agent: sim.agent,
        x,
        z,
        radius: sim.radius,
        color: sim.topColorCss,
        focused: this.focusedAgent === sim.agent,
        recentCount: sim.recentCount24h,
      })
    }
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

  /* ── interaction & hover magnétique ── */
  private onMove = (e: PointerEvent) => {
    if (this.pointerDown) {
      const dx = e.clientX - this.downAt.x
      const dy = e.clientY - this.downAt.y
      if (dx * dx + dy * dy > 16) this.camAnim = null
    }
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    this.raycaster.params.Points.threshold = 0.95
    const hits = this.raycaster.intersectObjects(this.pointClouds, false)
    let found: PickResult | null = null
    let hoveredCloud: THREE.Points | null = null
    let hoveredIdx = -1

    for (const h of hits) {
      const pts = h.object as THREE.Points
      const nodes = this.nodeIndex.get(pts)!
      const idx = h.index!
      const n = nodes[idx]
      const agent = pts.userData.agent as string
      const sim = this.brainSims.get(agent)
      if (!n || (sim && sim.nodeVisible[idx] === 0)) continue
      const dim = (pts.material as THREE.ShaderMaterial).uniforms.uDim.value as number
      if (dim < 0.5) continue
      let sx = e.clientX
      let sy = e.clientY
      if (sim) {
        this.getNodeWorldPos(sim, idx, this.tmpV)
        this.tmpV.project(this.camera)
        if (this.tmpV.z <= 1) {
          sx = (this.tmpV.x * 0.5 + 0.5) * innerWidth
          sy = (-this.tmpV.y * 0.5 + 0.5) * innerHeight
        }
      }
      found = { node: n, agent, screen: { x: sx, y: sy } }
      hoveredCloud = pts
      hoveredIdx = idx
      break
    }

    for (const pts of this.pointClouds) {
      ;(pts.material as THREE.ShaderMaterial).uniforms.uHovered.value = pts === hoveredCloud ? hoveredIdx : -1
    }

    this.hovered = found
    this.canvas.classList.toggle('pick', !!found)
    this.onHover(found)
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth <= 900 ? 1.5 : 2))
    this.renderer.setSize(innerWidth, innerHeight)
    this.composer.setSize(innerWidth, innerHeight)
  }

  /* ── LOD & déconfliction des étiquettes de compartiments ── */
  private updateLabels() {
    const w = innerWidth
    const h = innerHeight
    const candidates: {
      ci: ClusterSim
      x: number
      y: number
      priority: number
    }[] = []

    for (const [agent, sim] of this.brainSims) {
      const isFocus = this.focusedAgent === agent
      const hoverComp = !this.focusedAgent && this.hovered?.agent === agent ? this.hovered.node.c : null

      // LOD des synapses selon la distance caméra
      if (sim.lineMat) {
        const dist = this.camera.position.distanceTo(sim.group.position)
        const baseOp = isFocus ? 0.28 : this.focusedAgent ? 0.05 : 0.22
        const lodFactor = THREE.MathUtils.clamp(1.3 - dist / 260, 0.45, 1.0)
        sim.lineMat.opacity = baseOp * lodFactor
      }

      // noms des cerveaux : visibles en constellation, discrets en plongée
      const sMat = sim.nameSprite.material as THREE.SpriteMaterial
      const goal = this.focusedAgent ? (isFocus ? 0.28 : 0.05) : 0.92
      sMat.opacity += (goal - sMat.opacity) * 0.09

      for (const ci of sim.clusters) {
        const show = !ci.el.dataset.off && (isFocus || ci.comp === hoverComp)
        if (!show) {
          ci.el.style.opacity = '0'
          ci.el.classList.remove('clickable')
          continue
        }
        this.tmpV.copy(ci.currentCentroid)
        sim.group.localToWorld(this.tmpV)
        this.tmpV.project(this.camera)
        if (this.tmpV.z > 1) {
          ci.el.style.opacity = '0'
          ci.el.classList.remove('clickable')
          continue
        }
        const x = (this.tmpV.x * 0.5 + 0.5) * w
        const y = (-this.tmpV.y * 0.5 + 0.5) * h
        if (x < 40 || x > w - 40 || y < 74 || y > h - 28) {
          ci.el.style.opacity = '0'
          ci.el.classList.remove('clickable')
          continue
        }
        candidates.push({
          ci,
          x,
          y,
          priority: (ci.comp === hoverComp ? 100000 : 0) + ci.count,
        })
      }
    }

    candidates.sort((a, b) => b.priority - a.priority)
    const placed: PlacedBox[] = []
    const offsets = [0, 34, -34, 68, -68]
    const margin = 6

    for (const item of candidates) {
      const el = item.ci.el
      const bw = el.offsetWidth || 180
      const bh = el.offsetHeight || 28
      let placedY: number | null = null

      for (const dy of offsets) {
        const cy = item.y + dy
        // transform: translate(-50%, -130%)
        const l = item.x - bw * 0.5 - margin
        const r = item.x + bw * 0.5 + margin
        const t = cy - bh * 1.3 - margin
        const b = cy - bh * 0.3 + margin
        if (t < 64 || b > h - 24 || l < 12 || r > w - 12) continue
        const hit = placed.some(p => l < p.r && r > p.l && t < p.b && b > p.t)
        if (!hit) {
          placed.push({ l, t, r, b })
          placedY = cy
          break
        }
      }

      if (placedY === null) {
        el.style.opacity = '0'
        el.classList.remove('clickable')
      } else {
        el.style.left = `${item.x}px`
        el.style.top = `${placedY}px`
        el.style.opacity = this.focusedAgent ? '1' : '0.95'
        el.classList.toggle('clickable', !!this.focusedAgent)
      }
    }
  }

  private stepPhysicsAndOrbits(dt: number) {
    const prevG = this.gravityCurrent
    this.gravityCurrent += (this.gravityTarget - this.gravityCurrent) * Math.min(1, dt * 6)
    const gravityMoved = Math.abs(this.gravityCurrent - prevG) > 0.0004 || Math.abs(this.gravityTarget - this.gravityCurrent) > 0.0004
    const { gravBoost } = this.gravityFactors(this.gravityCurrent)

    // mémoriser le point d'ancrage caméra avant de déplacer les corps célestes
    const focusedSim = this.focusedAgent ? this.brainSims.get(this.focusedAgent) : undefined
    const focusedCl = focusedSim && this.selectedNodeIdx < 0 && this.focusedCluster
      ? focusedSim.clusters.find(c => c.comp === this.focusedCluster)
      : undefined
    let hasAnchor = false
    if (focusedSim) {
      if (this.selectedNodeIdx >= 0) this.getNodeWorldPos(focusedSim, this.selectedNodeIdx, this.anchorBefore)
      else if (focusedCl) {
        this.anchorBefore.copy(focusedCl.currentCentroid)
        focusedSim.group.localToWorld(this.anchorBefore)
      } else this.anchorBefore.copy(focusedSim.group.position)
      hasAnchor = true
    }

    let instancesUpdated = false
    for (const sim of this.brainSims.values()) {
      // 1. Orbite des galaxies dans le super-amas
      if (sim.orbitRadius > 1 && this.galaxyOrbit > 0) {
        sim.orbitAngle += sim.orbitAngularSpeed * this.galaxyOrbit * gravBoost * dt
        sim.group.position.set(
          Math.cos(sim.orbitAngle) * sim.orbitRadius,
          sim.orbitBaseY,
          Math.sin(sim.orbitAngle) * sim.orbitRadius,
        )
      }

      // 2. Orbites des amas & des étoiles
      this.updateBrainPositions(sim, dt, gravityMoved)

      // 3. Mise à jour du halo instancié du cœur
      this.updateCoreRingInstance(sim, this.elapsed)
      instancesUpdated = true
    }

    if (instancesUpdated && this.coreRingsMesh.count > 0) {
      this.coreRingsMesh.instanceMatrix.needsUpdate = true
    }

    // accompagner la cible focalisée sans mal de mer
    if (hasAnchor && focusedSim) {
      if (this.selectedNodeIdx >= 0) this.getNodeWorldPos(focusedSim, this.selectedNodeIdx, this.anchorAfter)
      else if (focusedCl) {
        this.anchorAfter.copy(focusedCl.currentCentroid)
        focusedSim.group.localToWorld(this.anchorAfter)
      } else this.anchorAfter.copy(focusedSim.group.position)
      this.deltaVec.subVectors(this.anchorAfter, this.anchorBefore)
      if (this.deltaVec.lengthSq() > 1e-10) {
        this.controls.target.add(this.deltaVec)
        this.camera.position.add(this.deltaVec)
        if (this.camAnim) {
          this.camAnim.fromTarget.add(this.deltaVec)
          this.camAnim.toTarget.add(this.deltaVec)
          this.camAnim.fromPos.add(this.deltaVec)
          this.camAnim.toPos.add(this.deltaVec)
        }
      }
    }
  }

  private tick = () => {
    if (this.disposed) return
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this.elapsed += dt
    const t = this.elapsed

    for (const p of this.pointClouds) (p.material as THREE.ShaderMaterial).uniforms.uTime.value = t
    for (const m of this.bgMaterials) m.uniforms.uTime.value = t

    // pas de simulation orbitale & gravité
    this.stepPhysicsAndOrbits(dt)

    // animation cinématique de caméra indépendante du framerate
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
      const factor = 1 - Math.exp(-9 * dt)
      const next = cur + (this.zoomGoal - cur) * factor
      if (Math.abs(next - this.zoomGoal) < 0.05) this.zoomGoal = null
      offset.setLength(next)
      this.camera.position.copy(this.controls.target).add(offset)
    }

    this.controls.update()
    this.updateLabels()
    this.composer.render()
  }

  /* ── réglages de rendu & mécanique céleste ── */
  setBloom(v: number) { this.bloomPass.strength = v }
  setPointScale(v: number) {
    this.pointScale = v
    for (const p of this.pointClouds) (p.material as THREE.ShaderMaterial).uniforms.uScale.value = v
  }
  setRotation(v: number) {
    this.rotationSpeed = v
    this.controls.autoRotate = v > 0
    this.controls.autoRotateSpeed = v
  }
  setGravity(v: number) { this.gravityTarget = THREE.MathUtils.clamp(v, 0, 2) }
  setStarOrbit(v: number) { this.starOrbit = THREE.MathUtils.clamp(v, 0, 2) }
  setClusterOrbit(v: number) { this.clusterOrbit = THREE.MathUtils.clamp(v, 0, 2) }
  setGalaxyOrbit(v: number) { this.galaxyOrbit = THREE.MathUtils.clamp(v, 0, 2) }
  setShowOrbits(show: boolean) {
    this.showOrbits = show
    for (const sim of this.brainSims.values()) {
      if (sim.galaxyOrbitRing) sim.galaxyOrbitRing.visible = show && !this.focusedAgent
      const showCl = show && this.focusedAgent === sim.agent
      for (const cl of sim.clusters) cl.ring.visible = showCl
    }
  }

  setTheme(theme: 'dark' | 'light') {
    this.theme = theme
    const isLight = theme === 'light'
    this.renderer.setClearColor(isLight ? 0xeef2f7 : 0x03060d)
    this.bloomPass.enabled = !isLight

    const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending
    for (const mat of this.bgMaterials) {
      const base = (mat.userData.baseOpacity as number) ?? 0.2
      mat.uniforms.uOpacity.value = isLight ? base * 0.18 : base
    }
    const ringMat = this.coreRingsMesh.material as THREE.MeshBasicMaterial
    ringMat.blending = blend
    ringMat.opacity = isLight ? 0.25 : 0.15
    ringMat.needsUpdate = true

    for (const sim of this.brainSims.values()) {
      sim.pointMat.uniforms.uLight.value = isLight ? 1 : 0
      sim.pointMat.blending = blend
      sim.pointMat.needsUpdate = true

      if (sim.lineMat) {
        sim.lineMat.blending = blend
        sim.lineMat.needsUpdate = true
      }
      if (sim.galaxyOrbitMat) {
        sim.galaxyOrbitMat.color.setHex(isLight ? 0x64748b : 0x5a84c2)
        sim.galaxyOrbitMat.opacity = isLight ? 0.22 : 0.11
      }
      sim.clusterOrbitMat.color.setHex(isLight ? 0x475569 : 0x7ca6de)
      sim.clusterOrbitMat.opacity = isLight ? 0.24 : 0.13
      sim.coreMeshMat.color.setHex(isLight ? 0x3b6ea8 : 0x7fa4d8)

      const sMat = sim.nameSprite.material as THREE.SpriteMaterial
      const oldMap = sMat.map
      const { tex, w, h } = this.renderNameTexture(sim.agent, sim.nodes.length, sim.topColorCss, isLight)
      sMat.map = tex
      sMat.needsUpdate = true
      sim.nameSprite.scale.set(w * 0.055, h * 0.055, 1)
      oldMap?.dispose()
    }
  }

  capturePNG(): string {
    this.composer.render()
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
    this.canvas.removeEventListener('wheel', this.onWheel)
    this.canvas.removeEventListener('touchstart', this.onTouchStart)
    this.canvas.removeEventListener('touchmove', this.onTouchMove)
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.labelLayer.remove()
    this.unitCircleGeo.dispose()
    this.coreRingsMesh.geometry.dispose()
    this.renderer.dispose()
  }
}
