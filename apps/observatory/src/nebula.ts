/* Nébuleuse WebGL — cerveaux SynaptiQ en galaxies de souvenirs. */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { REGIONS, regionColor, type BrainGraph, type GNode } from './api'

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

export interface PickResult { node: GNode; agent: string; screen: { x: number; y: number } }

interface CompInfo { comp: string; count: number; centroid: THREE.Vector3; el: HTMLDivElement }

export class Nebula {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private composer: EffectComposer
  private bloomPass: UnrealBloomPass
  private rotationSpeed = 0.25
  private pointScale = 1
  private pinchDist = 0
  private raycaster = new THREE.Raycaster()
  private clock = new THREE.Clock()
  private brainGroups = new Map<string, THREE.Group>()
  private pointClouds: THREE.Points[] = []
  private nodeIndex = new Map<THREE.Points, GNode[]>()
  private edgeLines: THREE.LineSegments[] = []
  private nameSprites = new Map<string, THREE.Sprite>()
  private compLabels = new Map<string, CompInfo[]>()
  private labelLayer: HTMLDivElement
  private focusedAgent: string | null = null
  private focusTarget: THREE.Vector3 | null = null
  private focusCam: THREE.Vector3 | null = null
  private zoomGoal: number | null = null
  private hovered: PickResult | null = null
  private highlight: THREE.Points | null = null
  private hiddenRegions = new Set<string>()
  private onHover: (p: PickResult | null) => void
  private onPick: (p: PickResult | null) => void
  private onBrainClick: (agent: string) => void
  private canvas: HTMLCanvasElement
  private downAt = { x: 0, y: 0 }
  private disposed = false
  private tmpV = new THREE.Vector3()
  private bgMaterials: THREE.ShaderMaterial[] = []
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    canvas: HTMLCanvasElement,
    onHover: (p: PickResult | null) => void,
    onPick: (p: PickResult | null) => void,
    onBrainClick: (agent: string) => void,
  ) {
    this.canvas = canvas
    this.onHover = onHover
    this.onPick = onPick
    this.onBrainClick = onBrainClick
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x03060d)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth <= 900 ? 1.5 : 2))
    this.renderer.setSize(innerWidth, innerHeight)

    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 3000)
    this.camera.position.set(0, 55, 150)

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

    this.buildStarfield()
    this.buildDust()

    addEventListener('resize', this.onResize)
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerdown', e => { this.downAt = { x: e.clientX, y: e.clientY }; canvas.classList.add('dragging') })
    canvas.addEventListener('pointerup', e => {
      canvas.classList.remove('dragging')
      const dx = e.clientX - this.downAt.x, dy = e.clientY - this.downAt.y
      if (dx * dx + dy * dy < 25) {
        if (this.hovered) this.onPick(this.hovered)
        else {
          const agent = this.brainUnderPointer(e)
          if (agent) this.onBrainClick(agent)
          else this.onPick(null)
        }
      }
    })
    this.renderer.setAnimationLoop(this.tick)
  }

  /* ── molette progressive ── */
  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const cur = this.zoomGoal ?? this.camera.position.distanceTo(this.controls.target)
    const factor = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0016)
    this.zoomGoal = THREE.MathUtils.clamp(cur * factor, this.controls.minDistance, this.controls.maxDistance)
    this.focusCam = null // la main reprend sur la distance, la cible reste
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
  private makeNameSprite(agent: string, total: number, color: string): THREE.Sprite {
    const pad = 28
    const cv = document.createElement('canvas')
    const ctx = cv.getContext('2d')!
    const font = '700 42px "Syne", sans-serif'
    ctx.font = font
    const w = Math.ceil(ctx.measureText(agent).width) + pad * 2
    cv.width = Math.max(w, 260)
    cv.height = 96
    ctx.font = font
    ctx.textBaseline = 'middle'
    ctx.shadowColor = color
    ctx.shadowBlur = 12
    ctx.fillStyle = '#dde7ff'
    ctx.fillText(agent, pad, 38)
    ctx.shadowBlur = 0
    ctx.font = '400 24px "JetBrains Mono", monospace'
    ctx.fillStyle = 'rgba(180, 195, 223, 0.88)'
    ctx.fillText(`${total.toLocaleString('fr-FR')} souvenirs`, pad, 74)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 })
    const sprite = new THREE.Sprite(mat)
    const scale = 0.055
    sprite.scale.set(cv.width * scale, cv.height * scale, 1)
    return sprite
  }

  /* ── cerveaux ── */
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
    const localPos = new Map<string, THREE.Vector3>()
    const compInfos: CompInfo[] = []

    // chaque compartiment : sous-amas sur une sphère fibonacci, gaussienne locale
    comps.forEach((comp, ci) => {
      const list = byCompartment.get(comp)!
      const y = 1 - (2 * (ci + 0.5)) / comps.length
      const rr = Math.sqrt(1 - y * y)
      const th = GOLDEN * ci
      const shellR = radius * 0.62
      const cc = new THREE.Vector3(Math.cos(th) * rr * shellR, y * shellR * 0.72, Math.sin(th) * rr * shellR)
      const spread = radius * (0.16 + 0.2 * Math.cbrt(list.length / Math.max(nodes.length, 1)))
      list.forEach((n, j) => {
        const t = GOLDEN * j
        const u = (j + 0.5) / list.length
        const yr = 1 - 2 * u
        const rrr = Math.sqrt(Math.max(0, 1 - yr * yr))
        const gr = spread * Math.cbrt(((j * 2654435761) % 1000) / 1000 + 0.05)
        const p = new THREE.Vector3(
          cc.x + Math.cos(t) * rrr * gr,
          cc.y + yr * gr * 0.85,
          cc.z + Math.sin(t) * rrr * gr,
        )
        localPos.set(n.id, p)
      })
      const r = REGIONS[comp]
      const el = document.createElement('div')
      el.className = 'comp-label'
      el.style.opacity = '0'
      el.innerHTML = `<span class="cl-dot" style="background:${r?.color ?? '#8fb7ff'};box-shadow:0 0 8px ${r?.color ?? '#8fb7ff'}"></span>
        <span class="cl-title">${r?.title ?? comp}</span>
        <span class="cl-region">${r?.region ?? ''}</span>
        <span class="cl-n">${list.length}</span>`
      this.labelLayer.appendChild(el)
      compInfos.push({ comp, count: list.length, centroid: cc, el })
    })
    this.compLabels.set(agent, compInfos)

    // points
    const pos = new Float32Array(nodes.length * 3)
    const col = new Float32Array(nodes.length * 3)
    const size = new Float32Array(nodes.length)
    const phase = new Float32Array(nodes.length)
    nodes.forEach((n, i) => {
      const p = localPos.get(n.id)!
      pos.set([p.x, p.y, p.z], i * 3)
      const c = new THREE.Color(regionColor(n.c))
      const boost = 0.55 + n.i * 0.45
      col.set([c.r * boost, c.g * boost, c.b * boost], i * 3)
      size[i] = 1.0 + n.i * 2.6 + Math.min(n.a, 40) * 0.04
      phase[i] = Math.random() * Math.PI * 2
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
    g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(nodes.map((_, i) => i)), 1))
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { uTime: { value: 0 }, uSelected: { value: -1 }, uDim: { value: 1 }, uScale: { value: this.pointScale } },
      vertexShader: `
        attribute float aSize; attribute float aPhase; attribute float aId;
        varying vec3 vColor; varying float vSel;
        uniform float uTime; uniform float uSelected; uniform float uScale;
        void main() {
          vColor = color;
          float breathe = 0.88 + 0.12 * sin(uTime * 1.3 + aPhase);
          vSel = (abs(aId - uSelected) < 0.5) ? 1.0 : 0.0;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * breathe * (1.0 + vSel * 1.6) * uScale * (260.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vSel; uniform float uDim;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.02, d);
          float halo = smoothstep(0.5, 0.32, d) * 0.16;
          vec3 c = mix(vColor, vec3(1.0), vSel * 0.55);
          gl_FragColor = vec4(c, (core + halo) * uDim);
        }`,
    })
    const points = new THREE.Points(g, mat)
    points.userData.agent = agent
    group.add(points)
    this.pointClouds.push(points)
    this.nodeIndex.set(points, nodes)

    // arêtes d'intrication
    if (graph.edges.length) {
      const nodeById = new Map<string, GNode>(nodes.map(n => [n.id, n]))
      const ep: number[] = [], ec: number[] = []
      for (const e of graph.edges) {
        const a = localPos.get(e.s), b = localPos.get(e.t)
        if (!a || !b) continue
        ep.push(a.x, a.y, a.z, b.x, b.y, b.z)
        const c = new THREE.Color(regionColor(nodeById.get(e.s)?.c ?? ''))
        const dim = e.k === 'entangled_with' ? 0.3 : 0.12
        ec.push(c.r * dim, c.g * dim, c.b * dim, c.r * dim, c.g * dim, c.b * dim)
      }
      const eg = new THREE.BufferGeometry()
      eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3))
      eg.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3))
      const em = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false })
      const lines = new THREE.LineSegments(eg, em)
      group.add(lines)
      this.edgeLines.push(lines)
    }

    // cœur lumineux du cerveau
    const coreGeo = new THREE.SphereGeometry(radius * 0.05, 16, 16)
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x9fb8e8, transparent: true, opacity: 0.75 })
    group.add(new THREE.Mesh(coreGeo, coreMat))

    // nom du cerveau flottant au-dessus de la galaxie
    const topComp = comps.sort((a, b) => (byCompartment.get(b)?.length ?? 0) - (byCompartment.get(a)?.length ?? 0))[0]
    const sprite = this.makeNameSprite(agent, nodes.length, regionColor(topComp ?? ''))
    sprite.position.set(0, radius * 1.25, 0)
    group.add(sprite)
    this.nameSprites.set(agent, sprite)

    group.userData.localPos = localPos
    group.userData.radius = radius
    this.brainGroups.set(agent, group)
    this.scene.add(group)
    return group
  }

  brainCenter(agent: string): THREE.Vector3 | null {
    const g = this.brainGroups.get(agent)
    return g ? g.position.clone() : null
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
    for (const [agent, g] of this.brainGroups) {
      const r = (g.userData.radius as number) ?? 20
      const d = this.raycaster.ray.distanceToPoint(g.position)
      if (d < r * 1.15) {
        const camDist = this.camera.position.distanceTo(g.position)
        if (camDist < bestDist) { bestDist = camDist; best = agent }
      }
    }
    return best
  }

  focusBrain(agent: string | null) {
    this.focusedAgent = agent
    this.zoomGoal = null
    if (!agent) {
      this.focusTarget = new THREE.Vector3(0, 0, 0)
      this.focusCam = new THREE.Vector3(0, 60, 165)
      for (const p of this.pointClouds) (p.material as THREE.ShaderMaterial).uniforms.uDim.value = 1
      return
    }
    const g = this.brainGroups.get(agent)
    if (!g) return
    const r = (g.userData.radius as number) ?? 20
    this.focusTarget = g.position.clone()
    const dir = this.camera.position.clone().sub(g.position).normalize()
    this.focusCam = g.position.clone().add(dir.multiplyScalar(r * 2.6)).add(new THREE.Vector3(0, r * 0.5, 0))
    for (const p of this.pointClouds) {
      ;(p.material as THREE.ShaderMaterial).uniforms.uDim.value = p.userData.agent === agent ? 1 : 0.12
    }
  }

  selectNode(agent: string, id: string | null) {
    const g = this.brainGroups.get(agent)
    if (!g) return
    const points = g.children.find(c => c instanceof THREE.Points) as THREE.Points | undefined
    if (!points) return
    const nodes = this.nodeIndex.get(points)!
    const idx = id ? nodes.findIndex(n => n.id === id) : -1
    ;(points.material as THREE.ShaderMaterial).uniforms.uSelected.value = idx
    if (idx >= 0) {
      const local = (g.userData.localPos as Map<string, THREE.Vector3>).get(id!)!
      const world = g.localToWorld(local.clone())
      this.focusTarget = world
      const dir = this.camera.position.clone().sub(world).normalize()
      this.focusCam = world.clone().add(dir.multiplyScalar(14))
      this.zoomGoal = null
    }
  }

  setRegionFilter(hidden: Set<string>) {
    this.hiddenRegions = hidden
    for (const points of this.pointClouds) {
      const nodes = this.nodeIndex.get(points)!
      const colAttr = points.geometry.getAttribute('color') as THREE.BufferAttribute
      nodes.forEach((n, i) => {
        const c = new THREE.Color(regionColor(n.c))
        const off = hidden.has(n.c)
        const boost = off ? 0.04 : 0.55 + n.i * 0.45
        colAttr.setXYZ(i, c.r * boost, c.g * boost, c.b * boost)
      })
      colAttr.needsUpdate = true
    }
    for (const infos of this.compLabels.values()) {
      for (const ci of infos) ci.el.dataset.off = hidden.has(ci.comp) ? '1' : ''
    }
  }

  /* ── interaction ── */
  private onMove = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    this.raycaster.params.Points.threshold = 0.9
    const hits = this.raycaster.intersectObjects(this.pointClouds, false)
    let found: PickResult | null = null
    for (const h of hits) {
      const pts = h.object as THREE.Points
      const nodes = this.nodeIndex.get(pts)!
      const n = nodes[h.index!]
      if (this.hiddenRegions.has(n.c)) continue
      const dim = (pts.material as THREE.ShaderMaterial).uniforms.uDim.value as number
      if (dim < 0.5) continue
      found = { node: n, agent: pts.userData.agent as string, screen: { x: e.clientX, y: e.clientY } }
      break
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

  /* ── étiquettes de compartiments projetées à l'écran ── */
  private updateLabels() {
    const w = innerWidth, h = innerHeight
    for (const [agent, infos] of this.compLabels) {
      const g = this.brainGroups.get(agent)!
      const isFocus = this.focusedAgent === agent
      const hoverComp = !this.focusedAgent && this.hovered?.agent === agent ? this.hovered.node.c : null
      for (const ci of infos) {
        const show = !ci.el.dataset.off && (isFocus || ci.comp === hoverComp)
        if (!show) { ci.el.style.opacity = '0'; continue }
        this.tmpV.copy(ci.centroid)
        g.localToWorld(this.tmpV)
        this.tmpV.project(this.camera)
        if (this.tmpV.z > 1) { ci.el.style.opacity = '0'; continue }
        const x = (this.tmpV.x * 0.5 + 0.5) * w
        const y = (-this.tmpV.y * 0.5 + 0.5) * h
        if (x < -80 || x > w + 80 || y < -40 || y > h + 40) { ci.el.style.opacity = '0'; continue }
        ci.el.style.left = `${x}px`
        ci.el.style.top = `${y}px`
        ci.el.style.opacity = isFocus ? '1' : '0.95'
      }
    }
    // noms des cerveaux : visibles en constellation, discrets en plongée
    for (const [agent, sprite] of this.nameSprites) {
      const mat = sprite.material as THREE.SpriteMaterial
      const goal = this.focusedAgent ? (this.focusedAgent === agent ? 0.25 : 0.06) : 0.95
      mat.opacity += (goal - mat.opacity) * 0.08
    }
  }

  private tick = () => {
    if (this.disposed) return
    const t = this.clock.getElapsedTime()
    for (const p of this.pointClouds) (p.material as THREE.ShaderMaterial).uniforms.uTime.value = t
    for (const m of this.bgMaterials) m.uniforms.uTime.value = t
    // lente respiration des cerveaux
    if (!this.reducedMotion) {
      let i = 0
      for (const g of this.brainGroups.values()) {
        g.rotation.y = Math.sin(t * 0.05 + i * 1.7) * 0.12 + t * 0.048 * this.rotationSpeed
        i++
      }
    }
    if (this.focusTarget && this.focusCam) {
      this.controls.target.lerp(this.focusTarget, 0.06)
      this.camera.position.lerp(this.focusCam, 0.06)
      if (this.camera.position.distanceTo(this.focusCam) < 0.4) { this.focusTarget = null; this.focusCam = null }
    }
    // dolly lissé vers la distance demandée par la molette
    if (this.zoomGoal !== null) {
      const offset = this.camera.position.clone().sub(this.controls.target)
      const cur = offset.length()
      const next = cur + (this.zoomGoal - cur) * 0.12
      if (Math.abs(next - this.zoomGoal) < 0.05) this.zoomGoal = null
      offset.setLength(next)
      this.camera.position.copy(this.controls.target).add(offset)
    }
    this.controls.update()
    this.updateLabels()
    this.composer.render()
  }

  /* ── réglages de rendu (panneau ⚙) ── */
  setBloom(v: number) { this.bloomPass.strength = v }
  setPointScale(v: number) {
    this.pointScale = v
    for (const p of this.pointClouds) (p.material as THREE.ShaderMaterial).uniforms.uScale.value = v
  }
  setRotation(v: number) {
    this.rotationSpeed = v
    this.controls.autoRotateSpeed = v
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
      this.focusCam = null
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
    this.labelLayer.remove()
    this.renderer.dispose()
  }
}