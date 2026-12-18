/* Un monde = un cerveau : terrain, flore, souvenirs-plantes, filaments, portails et obstacles. */
import * as THREE from 'three'
import { regionColor, type BrainGraph, type GNode } from '../api'
import { Rubans, type Arc } from '../rendu/synapses'
import { Alea, borner, lisse, melange } from './bruit'
import { LUNE, matVie, Semis, GLSL_MONDE, type UniformesMonde } from './commun'
import { arbre, arche, colonne, graine, monolithe, PLANTES, portail, roche } from './formes'
import { BIOMES, CENTRE, COURONNE, NIVEAU_EAU, Terrain, type Arene } from './terrain'

export interface Souvenir {
  i: number
  node: GNode
  comp: string
  x: number
  y: number
  z: number
  haut: number // hauteur de la fleur au-dessus du sol
  liens: { vers: number; poids: number; tisse?: boolean }[]
  isole: boolean
  eveille: boolean
  lu: boolean
}
export interface Portail { agent: string; total: number; x: number; y: number; z: number; angle: number; couleur: string }
export interface Voisin { agent: string; total: number; couleur: string }

const PORTEE_PLANTES = 85
const PORTEE_ARBRES = 230
type Item = Semis['items'][number]

export class Monde {
  readonly scene = new THREE.Scene()
  readonly terrain: Terrain
  readonly souvenirs: Souvenir[] = []
  readonly portails: Portail[] = []
  readonly alea: Alea
  /** Point d'arrivée au pied du grand tronc, tourné vers la lune. */
  readonly depart: { x: number; z: number; cap: number }
  private semis: Semis[] = []
  private itemsSouvenirs: Item[] = []
  private itemsGraines: Item[] = []
  private filaments: Rubans | null = null
  private tisses: Rubans | null = null // filaments tissés par le joueur (aventure)
  private ecran = [1, 1, 1]
  private halos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private obstacles = new Map<string, { x: number; z: number; r: number }[]>()
  private grille = new Map<string, Souvenir[]>()
  private jetables: { dispose(): void }[] = []
  private mat: THREE.ShaderMaterial
  private matPierre: THREE.ShaderMaterial
  private matBois: THREE.ShaderMaterial
  private herbe: THREE.Mesh | null = null
  private champ = new THREE.Frustum()
  private tour = 0

  constructor(readonly agent: string, graph: BrainGraph, voisins: Voisin[], private u: UniformesMonde, eveilles: Set<string>, lus: Set<string>, densite: number, arene: Arene | null = null) {
    this.alea = new Alea(agent)
    const comptes: Record<string, number> = {}
    for (const n of graph.nodes) comptes[this.compartiment(n)] = (comptes[this.compartiment(n)] ?? 0) + 1
    this.terrain = new Terrain(comptes, graph.nodes.length, this.alea, u, arene)
    this.scene.add(this.terrain.groupe)
    const cap = Math.atan2(LUNE.x, LUNE.z), r = Math.max(8.5, this.terrain.rayonCentre * 0.34)
    this.depart = { x: -Math.sin(cap - 0.28) * r, z: -Math.cos(cap - 0.28) * r, cap }
    this.mat = matVie(u, this.terrain, { portee: PORTEE_PLANTES, vent: 1 })
    this.matPierre = matVie(u, this.terrain, { portee: PORTEE_ARBRES, vent: 0, grain: [0.17, 0.17] })
    this.matBois = matVie(u, this.terrain, { portee: PORTEE_ARBRES, vent: 0.28, grain: [0.24, 0.045] })
    this.jetables.push(this.mat, this.matPierre, this.matBois)

    this.placerPortails(voisins)
    this.placerTotems(comptes)
    this.planter(graph, eveilles, lus)
    this.boiser(densite)
    this.eclairer()
    this.halos = this.creerHalos()
    this.filaments = this.tisser()
    this.semerHerbe(densite)
    this.semerSpores(densite)
  }

  private compartiment(n: GNode) { return BIOMES.includes(n.c) ? n.c : 'archives' }

  /* ── utilitaires de placement ── */
  private item(x: number, z: number, s: number, c: THREE.Color, o: { y?: number; az?: number; r?: number; eclat?: number; sommeil?: number; recent?: number; incline?: number } = {}): Item {
    const y = o.y ?? this.terrain.hauteur(x, z)
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.incline ?? 0, o.az ?? this.alea.suivant() * 6.28, 0))
    return {
      m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)),
      x, y, z, r: (o.r ?? 2) * s, c, e: new THREE.Vector4(o.eclat ?? 1, this.alea.suivant(), o.sommeil ?? 0, o.recent ?? 0),
    }
  }
  private ajouter(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], portee: number, max?: number) {
    this.jetables.push(geo)
    if (!items.length) return null
    const s = new Semis(geo, mat, items, portee, max)
    this.semis.push(s)
    this.scene.add(s.mesh)
    return s
  }
  private cle = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`
  obstacle(x: number, z: number, r: number) {
    const k = this.cle(x, z)
    if (!this.obstacles.has(k)) this.obstacles.set(k, [])
    const liste = this.obstacles.get(k)!
    const obstacle = { x, z, r }
    liste.push(obstacle)
    // Les décors temporaires ne retirent que leur propre collision.
    return () => {
      const index = liste.indexOf(obstacle)
      if (index >= 0) liste.splice(index, 1)
      if (!liste.length && this.obstacles.get(k) === liste) this.obstacles.delete(k)
    }
  }
  private *autour<T>(g: Map<string, T[]>, x: number, z: number, n = 1): Generator<T> {
    const a = Math.floor(x / 8), b = Math.floor(z / 8)
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const o of g.get(`${a + i},${b + j}`) ?? []) yield o
  }

  /** Repousse un cercle de rayon r hors des obstacles et de la paroi. */
  contenir(p: THREE.Vector3, r: number) {
    for (const o of this.autour(this.obstacles, p.x, p.z)) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r
      if (d < m && d > 1e-4) { p.x = o.x + (dx / d) * m; p.z = o.z + (dz / d) * m }
    }
    const d = Math.hypot(p.x, p.z)
    if (d > this.terrain.limite) { p.x *= this.terrain.limite / d; p.z *= this.terrain.limite / d }
  }

  /* ── portails vers les autres cerveaux, en cercle autour du tronc ── */
  private placerPortails(voisins: Voisin[]) {
    const r = Math.max(13, this.terrain.rayonCentre * 0.62)
    const items: Item[] = []
    voisins.forEach((v, i) => {
      const a = ((i + 0.5) / voisins.length) * Math.PI * 2 - Math.PI / 2
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = this.terrain.hauteur(x, z)
      const angle = Math.atan2(-x, -z) // l'anneau fait face au centre
      items.push(this.item(x, z, 1, new THREE.Color(v.couleur), { az: angle, r: 5, eclat: 1 }))
      this.portails.push({ ...v, x, y, z, angle })
      // les montants bloquent, l'ouverture laisse passer
      for (const c of [-1.95, 1.95]) this.obstacle(x + Math.cos(angle) * c, z - Math.sin(angle) * c, 0.35)
      this.scene.add(this.voilePortail(v, x, y, z, angle), this.enseigne(v, x, y + 4.9, z))
    })
    // l'anneau reste rond : lui ne suit pas la pente
    const mat = matVie(this.u, this.terrain, { portee: PORTEE_ARBRES, vent: 0, grain: [0.3, 0.3], pose: false })
    this.jetables.push(mat)
    this.ajouter(portail(), mat, items, PORTEE_ARBRES)
  }

  private voilePortail(v: Voisin, x: number, y: number, z: number, angle: number) {
    const g = new THREE.CircleGeometry(1.68, 40)
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...this.u, uC: { value: new THREE.Color(v.couleur) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vMonde; void main() { vUv = uv * 2.0 - 1.0; vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uC; varying vec2 vUv; varying vec3 vMonde;
        void main() {
          float r = length(vUv), a = atan(vUv.y, vUv.x);
          float w = a + r * 4.0 - uTemps * 0.5; vec2 q = vec2(cos(w), sin(w)) * (1.2 + r * 2.2);
          float s = bruitSol(q * 1.5 + 8.0) * bruitSol(q * 3.1 + vec2(uTemps * 0.3, 20.0)) * 1.5;
          float pres = smoothstep(16.0, 3.0, distance(uJoueur, vMonde));
          vec3 c = uC * (0.03 + 0.95 * s * s * (0.4 + r) + 0.35 * smoothstep(0.8, 1.0, r)) * (0.6 + 0.7 * pres);
          // s'efface quand la caméra le traverse
          float loin = smoothstep(0.8, 4.0, distance(cameraPosition, vMonde));
          gl_FragColor = vec4(brume(c, vMonde), (0.55 + 0.4 * s) * loin);
        }`,
    })
    this.jetables.push(g, mat)
    const m = new THREE.Mesh(g, mat)
    m.position.set(x, y + 2, z)
    m.rotation.y = angle
    return m
  }

  private enseigne(v: Voisin, x: number, y: number, z: number) {
    const cv = document.createElement('canvas')
    cv.width = 512
    cv.height = 112
    const c = cv.getContext('2d')!
    c.textAlign = 'center'
    c.shadowColor = 'rgba(0,4,12,.9)'
    c.shadowBlur = 10
    let t = 44
    do { c.font = `600 ${t--}px "Plus Jakarta Sans", sans-serif` } while (c.measureText(v.agent).width > 490 && t > 20)
    c.fillStyle = '#eef4ff'
    c.fillText(v.agent, 256, 50)
    c.font = '400 26px "JetBrains Mono", monospace'
    c.fillStyle = v.couleur
    c.fillText(`${v.total.toLocaleString('fr-FR')} souvenir${v.total > 1 ? 's' : ''}`, 256, 92)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: 0x9fa8b4 })
    this.jetables.push(tex, mat)
    const s = new THREE.Sprite(mat)
    s.position.set(x, y, z)
    s.scale.set(4.6, 1, 1)
    return s
  }

  /* ── repères géants : la plante emblème de chaque biome, visible de loin ── */
  private placerTotems(comptes: Record<string, number>) {
    const t = this.terrain, k = t.echelle
    // le tronc cérébral, au centre du monde
    const tronc = this.item(0, 0, 2.5 * (0.6 + 0.4 * k), new THREE.Color(regionColor(CENTRE)), { r: 16, eclat: 1.1, az: 0.4 })
    this.ajouter(arbre('tronc', 12, 11), this.matBois, [tronc], 600)
    this.obstacle(0, 0, 1.9 * (0.6 + 0.4 * k))
    for (const s of t.secteurs) {
      const c = new THREE.Color(regionColor(s.comp)), { x, z } = s.ancre
      const autour = (n: number, r: number, geo: THREE.BufferGeometry, ech: [number, number], rayonObs: number, oriente = false) => {
        const it: Item[] = []
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.3, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
          const ee = this.alea.entre(...ech)
          it.push(this.item(px, pz, ee, c, { r: 6, az: oriente ? Math.atan2(-Math.cos(a), -Math.sin(a)) : undefined, eclat: 0.8 }))
          if (rayonObs) this.obstacle(px, pz, rayonObs * ee)
        }
        this.ajouter(geo, this.matPierre, it, PORTEE_ARBRES)
      }
      if (s.comp === 'alertes') continue // la caldeira suffit
      if (s.comp === 'decisions') autour(9, 12 * k + 3, monolithe(), [0.7, 1.15], 0.9)
      if (s.comp === 'archives') autour(8, 9 * k + 4, colonne(), [0.7, 1.2], 0.7)
      if (s.comp === 'croyances') autour(6, 8.5, arche(), [0.95, 1.05], 0, true)
      const ech = (s.comp === 'croyances' ? 3.4 : s.comp === 'decisions' ? 6.5 : 8) * (0.55 + 0.45 * k)
      const dort = s.comp === 'croyances' && !comptes.croyances ? 1 : 0 // aucun souvenir : le sanctuaire dort
      this.ajouter(PLANTES[s.comp](), this.matPierre, [this.item(x, z, ech, c, { r: 2, eclat: 0.95, sommeil: dort, az: Math.atan2(-x, -z) })], 600)
      this.obstacle(x, z, s.comp === 'croyances' ? 1.1 : s.comp === 'decisions' ? 2.2 : 0.8)
    }
  }

  /* ── souvenirs ── */
  private planter(graph: BrainGraph, eveilles: Set<string>, lus: Set<string>) {
    const t = this.terrain
    const liens: Souvenir['liens'][] = graph.nodes.map(() => [])
    const index = new Map(graph.nodes.map((n, i) => [n.id, i]))
    for (const e of graph.edges) {
      const a = index.get(e.s), b = index.get(e.t)
      if (a === undefined || b === undefined || a === b) continue
      liens[a].push({ vers: b, poids: e.w })
      liens[b].push({ vers: a, poids: e.w })
    }
    const parBiome = new Map<string, number[]>()
    graph.nodes.forEach((n, i) => {
      const c = this.compartiment(n)
      if (!parBiome.has(c)) parBiome.set(c, [])
      parBiome.get(c)!.push(i)
    })
    const pos: [number, number][] = []
    const occupe = new Map<string, { x: number; z: number }[]>()
    const libre = (x: number, z: number, d: number) => { for (const o of this.autour(occupe, x, z)) if (Math.hypot(o.x - x, o.z - z) < d) return false; return true }
    const degage = (x: number, z: number) => {
      for (const p of this.portails) if (Math.hypot(p.x - x, p.z - z) < 4.5) return false
      for (const o of this.autour(this.obstacles, x, z)) if (Math.hypot(o.x - x, o.z - z) < o.r + 1.2) return false
      return Math.hypot(x - t.lave.x, z - t.lave.z) > t.vide + (t.arene ? 1 : 3) && Math.hypot(x, z) > 5
    }
    for (const [comp, ids] of parBiome) {
      ids.sort((a, b) => graph.nodes[a].ts.localeCompare(graph.nodes[b].ts)) // du plus ancien au plus récent
      const s = comp === CENTRE ? null : t.secteur(comp)
      ids.forEach((id, rang) => {
        let x = 0, z = 0
        for (let essai = 0; essai < 60; essai++) {
          if (comp === 'episodes' && s) {
            // chronologie le long de la rivière : la source est le passé
            const u = (rang + this.alea.suivant()) / ids.length
            const r0 = t.rayonCentre + 9, r1 = t.limite - 5
            const r = Math.sqrt(melange(r0 * r0, r1 * r1, u))
            const cote = this.alea.suivant() < 0.5 ? -1 : 1
            const lat = cote * (5.5 + Math.pow(this.alea.suivant(), 1.6 - Math.min(1, essai / 40)) * Math.max(6, ((s.fin - s.debut) * r) / 2 - 6)) + 8 * Math.sin(r * 0.07) * t.echelle
            const a = s.milieu + lat / r
            x = Math.cos(a) * r
            z = Math.sin(a) * r
          } else {
            const r0 = s ? t.rayonCentre : 5, r1 = s ? t.limite - 3 : t.rayonCentre
            const r = Math.sqrt(this.alea.entre(r0 * r0, r1 * r1))
            const a = s ? this.alea.entre(s.debut, s.fin) : this.alea.suivant() * Math.PI * 2
            x = Math.cos(a) * r
            z = Math.sin(a) * r
          }
          // au sec, à l'écart des obstacles, et de préférence sur une pente douce
          const bon = t.hauteur(x, z) > NIVEAU_EAU + 0.15 && degage(x, z) && t.raideur(x, z) < 0.55 + essai * 0.012
          if (bon && libre(x, z, 3.4 - essai * 0.04) && (essai > 40 || t.biome(x, z) === comp)) break
        }
        // aucune place trouvée : jamais dans l'arène, quitte à serrer les rangs sur son pourtour
        const dl = Math.hypot(x - t.lave.x, z - t.lave.z)
        if (t.arene && dl < t.vide + 1) { const f = (t.vide + 1.5 + (rang % 5)) / Math.max(dl, 0.1); x = t.lave.x + (x - t.lave.x) * f; z = t.lave.z + (z - t.lave.z) * f }
        pos[id] = [x, z]
        const k = this.cle(x, z)
        if (!occupe.has(k)) occupe.set(k, [])
        occupe.get(k)!.push({ x, z })
      })
    }

    const maintenant = Date.now()
    const parForme = new Map<string, Item[]>()
    graph.nodes.forEach((n, i) => {
      const comp = this.compartiment(n), [x, z] = pos[i], y = t.hauteur(x, z)
      const isole = liens[i].length === 0
      const age = (maintenant - Date.parse(n.ts)) / 86400000
      const ech = 0.72 + n.i * n.i * 1.15
      const s: Souvenir = { i, node: n, comp, x, y, z, haut: ech * 1.05, liens: liens[i].sort((a, b) => b.poids - a.poids), isole, eveille: !isole || eveilles.has(n.id), lu: lus.has(n.id) }
      this.souvenirs.push(s)
      const k = this.cle(x, z)
      if (!this.grille.has(k)) this.grille.set(k, [])
      this.grille.get(k)!.push(s)
      // l'âge patine la couleur, la récompense et les accès l'avivent
      const c = new THREE.Color(regionColor(comp))
      const gris = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
      c.lerp(new THREE.Color(gris, gris, gris), borner(age / 260, 0, 0.45))
      const eclat = borner(0.75 + n.r * 0.14 + Math.log1p(n.a) * 0.12, 0.5, 1.6)
      const it = this.item(x, z, ech, c, { eclat, sommeil: s.eveille ? 0 : 1, recent: age < 1 ? 1 : 0 })
      this.itemsSouvenirs[i] = it
      // une graine endormie garde sa cosse ; la plante ne sort qu'au réveil
      if (isole) {
        const g = this.item(x, z, ech * 1.15, c, { eclat: 0.6, sommeil: 1 })
        this.itemsGraines[i] = g
        if (s.eveille) g.m.scale(new THREE.Vector3(0, 0, 0))
        else it.m.scale(new THREE.Vector3(0, 0, 0))
      }
      if (!parForme.has(comp)) parForme.set(comp, [])
      parForme.get(comp)!.push(it)
    })
    for (const [comp, items] of parForme) this.ajouter(PLANTES[comp](), this.mat, items, PORTEE_PLANTES, 700)
    this.ajouter(graine(), this.mat, this.itemsGraines.filter(Boolean), PORTEE_PLANTES, 400)
  }

  /** Réveille une graine : la cosse disparaît, la plante pousse (u de 0 à 1). */
  pousser(s: Souvenir, u: number) {
    const ech = 0.72 + s.node.i * s.node.i * 1.15
    const pose = (it: Item, k: number) => {
      const p = new THREE.Vector3(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.e.y * 6.28)
      it.m.compose(p.set(it.x, it.y, it.z), q, new THREE.Vector3(k, k, k))
    }
    const elan = u < 1 ? 1 - Math.pow(1 - u, 3) * Math.cos(u * 7) : 1
    pose(this.itemsSouvenirs[s.i], Math.max(1e-4, ech * elan))
    pose(this.itemsGraines[s.i], Math.max(1e-4, ech * 1.15 * (1 - lisse(0, 0.35, u))))
    this.itemsSouvenirs[s.i].e.z = 1 - u
    this.itemsSouvenirs[s.i].e.x = 1.1 + 1.6 * (1 - u)
    if (u >= 1) this.terrain.eclairerSol(s.x, s.z, 1.7 + s.node.i * 1.3, this.itemsSouvenirs[s.i].c, 0.5)
    const a = this.halos.geometry.getAttribute('aForce') as THREE.BufferAttribute
    a.setX(s.i, melange(0.12, 1, u))
    a.needsUpdate = true
  }

  /** Souvenir le plus proche dans un rayon donné. */
  proche(x: number, z: number, rayon: number): Souvenir | null {
    let m: Souvenir | null = null
    let d = rayon
    for (const s of this.autour(this.grille, x, z)) {
      const e = Math.hypot(s.x - x, s.z - z)
      if (e < d) { d = e; m = s }
    }
    return m
  }

  grainePlusProche(x: number, z: number): Souvenir | null {
    let m: Souvenir | null = null
    let d = Infinity
    for (const s of this.souvenirs) {
      if (s.eveille) continue
      const e = (s.x - x) ** 2 + (s.z - z) ** 2
      if (e < d) { d = e; m = s }
    }
    return m
  }

  /* ── forêt et rochers ── */
  private boiser(densite: number) {
    const t = this.terrain
    const aire = Math.PI * t.limite * t.limite
    const DENSITE: Record<string, number> = { savoirs: 1.9, environnement: 1.1, episodes: 0.9, savoir_faire: 0.8, observations: 0.7, reflexes: 0.35, decisions: 0.45, croyances: 0.6, alertes: 0.35, archives: 0.15 }
    const arbres: Item[][] = [[], [], []], roches: Item[] = []
    const n = Math.round((aire / 210) * densite)
    for (let i = 0; i < n * 1.5; i++) {
      const r = Math.sqrt(this.alea.suivant()) * (t.limite + 8), a = this.alea.suivant() * Math.PI * 2
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = t.hauteur(x, z), b = t.biome(x, z)
      if (h < NIVEAU_EAU + 0.1 || Math.hypot(x - t.lave.x, z - t.lave.z) < t.vide + (t.arene ? 1 : 4) || r < 9) continue
      const bois = this.alea.suivant() < (DENSITE[b] ?? 0.5) * 0.36
      if (bois && t.raideur(x, z) > 0.8) continue // rien ne pousse droit sur une paroi
      if (!bois && this.alea.suivant() > 0.16) continue
      const marge = bois ? 2.2 : 1.6
      let gene = this.portails.some(p => Math.hypot(p.x - x, p.z - z) < 6) || t.secteurs.some(s => Math.hypot(s.ancre.x - x, s.ancre.z - z) < 9)
      for (const o of this.autour(this.obstacles, x, z)) gene ||= Math.hypot(o.x - x, o.z - z) < o.r + marge * 1.6
      for (const s of this.autour(this.grille, x, z)) gene ||= Math.hypot(s.x - x, s.z - z) < marge
      // la vue reste dégagée à l'arrivée, personnage et caméra compris
      gene ||= Math.hypot(x - this.depart.x * 1.25, z - this.depart.z * 1.25) < 9
      if (gene) continue
      const c = new THREE.Color(regionColor(b)).multiplyScalar(0.85)
      if (bois) {
        const e = this.alea.entre(0.55, 1.15) * (b === 'savoirs' ? 1.2 : 1)
        arbres[this.alea.entier(3)].push(this.item(x, z, e, c, { r: 15, eclat: 0.85 }))
        this.obstacle(x, z, 0.5 * e)
        this.ombres.push({ x, z, h: 9 * e, r: 4.2 * e, f: 0.55 })
        this.terrain.eclairerSol(x, z, 5.5 * e, c, 0.10)
      } else {
        const e = this.alea.entre(0.5, 2.1)
        roches.push(this.item(x, z, e, c, { y: h + 0.1 * e, r: 1.4 }))
        if (e > 0.8) this.obstacle(x, z, e * 0.85)
      }
    }
    ;[arbre(this.agent + 'a', 9, 6), arbre(this.agent + 'b', 12, 7), arbre(this.agent + 'c', 7, 8)].forEach((g, i) => this.ajouter(g, this.matBois, arbres[i], PORTEE_ARBRES, 260))
    this.ajouter(roche(this.agent), this.matPierre, roches, 140, 300)
  }

  private ombres: { x: number; z: number; h: number; r: number; f: number }[] = []
  /** Ombres portées et lumière des plantes, cuites dans les textures du sol. */
  private eclairer() {
    const t = this.terrain
    this.ombres.push({ x: 0, z: 0, h: 26 * t.echelle, r: 11, f: 0.6 })
    for (const p of this.portails) t.eclairerSol(p.x, p.z, 6, new THREE.Color(p.couleur), 0.55)
    // la lave rougeoie sur toute la paroi du cratère
    t.eclairerSol(t.lave.x, t.lave.z, t.lave.r * 2.5, new THREE.Color(1, 0.24, 0.04), 2.4)
    for (const s of this.souvenirs) if (s.eveille) t.eclairerSol(s.x, s.z, 1.7 + s.node.i * 1.3, this.itemsSouvenirs[s.i].c, 0.5)
    t.ombrer(this.ombres)
  }

  /* ── halos : chaque souvenir reste visible de loin comme une lueur ── */
  private creerHalos() {
    const n = this.souvenirs.length
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), f = new Float32Array(n)
    this.souvenirs.forEach((s, i) => {
      pos.set([s.x, s.y + s.haut, s.z], i * 3)
      this.itemsSouvenirs[i].c.toArray(col, i * 3)
      f[i] = s.eveille ? 0.7 + s.node.i * 0.5 : 0.12
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aC', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aForce', new THREE.BufferAttribute(f, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...this.u },
      vertexShader: /* glsl */`
        attribute vec3 aC; attribute float aForce; uniform float uHauteur, uTemps; varying vec3 vC; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
          gl_PointSize = clamp(1.5 * uHauteur * projectionMatrix[1][1] * 0.5 / max(d, 0.1), 2.0, 220.0);
          vC = aC; vA = aForce * (0.85 + 0.15 * sin(uTemps * 1.3 + position.x)) * exp(-d * 0.011) * smoothstep(1.2, 6.0, d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * vA * 0.34 * pow(max(0.0, 1.0 - d), 2.2), 1.0); }',
    })
    this.jetables.push(g, m)
    const p = new THREE.Points(g, m)
    p.frustumCulled = false
    p.renderOrder = 5
    this.scene.add(p)
    return p
  }

  /* ── filaments : les intrications tendues au-dessus du sol ── */
  private tisser() {
    const arcs: Arc[] = []
    for (const s of this.souvenirs) for (const l of s.liens) if (l.vers > s.i) arcs.push(this.brin(s, this.souvenirs[l.vers], borner(l.poids, 0, 1)))
    return this.rubans(arcs)
  }
  private brin(a: Souvenir, b: Souvenir, poids: number): Arc { return { ...this.arc(a, b), ca: this.itemsSouvenirs[a.i].c, cb: this.itemsSouvenirs[b.i].c, ia: a.i, ib: b.i, poids } }

  /** Filaments propres au joueur : remplace les précédents, et permet d'y glisser aussitôt. */
  relier(paires: readonly (readonly [string, string])[]) {
    for (const s of this.souvenirs) s.liens = s.liens.filter(l => !l.tisse)
    if (this.tisses) { this.scene.remove(this.tisses.mesh); this.tisses.dispose() }
    const parId = new Map(this.souvenirs.map(s => [s.node.id, s])), arcs: Arc[] = []
    for (const [x, y] of paires) {
      const a = parId.get(x), b = parId.get(y)
      if (!a || !b || a === b || a.liens.some(l => l.vers === b.i)) continue // souvenir disparu, ou lien apparu entre-temps dans le cerveau
      a.liens.push({ vers: b.i, poids: 0.8, tisse: true })
      b.liens.push({ vers: a.i, poids: 0.8, tisse: true })
      arcs.push(this.brin(a, b, 0.8))
    }
    this.tisses = this.rubans(arcs, false)
    if (this.tisses) this.tisses.u.uOpacite.value = 0.14 // l'œuvre du joueur se distingue
    this.majEcran(this.ecran[0], this.ecran[1], this.ecran[2])
  }

  private rubans(arcs: Arc[], garder = true) {
    if (!arcs.length) return null
    const r = new Rubans(arcs, { segments: 14, largeur: 0.7, largeurMonde: 0.012, trait: 1.6, vitesse: 9, brume: 0.045, depthTest: true })
    r.u.uOpacite.value = 0.055
    r.u.uActif.value = 5
    r.u.uFlux.value = 0.7
    r.mesh.renderOrder = 4
    if (garder) this.jetables.push(r)
    this.scene.add(r.mesh)
    return r
  }

  /** Courbe de glisse entre deux souvenirs : monte assez pour franchir le relief. */
  arc(de: Souvenir, vers: Souvenir) {
    const a = new THREE.Vector3(de.x, de.y + de.haut, de.z), b = new THREE.Vector3(vers.x, vers.y + vers.haut, vers.z)
    const d = a.distanceTo(b), c = a.clone().add(b).multiplyScalar(0.5)
    let sol = 0
    for (let i = 1; i < 6; i++) sol = Math.max(sol, this.terrain.hauteur(melange(a.x, b.x, i / 6), melange(a.z, b.z, i / 6)))
    c.y = Math.max(a.y, b.y, sol + 2) + 3 + d * 0.22
    return { a, b, c }
  }

  /** Met en valeur les filaments d'un souvenir (-1 = aucun). */
  surligner(i: number) { for (const r of [this.filaments, this.tisses]) if (r) r.u.uSel.value = i }

  /* ── herbe luminescente qui suit le joueur ── */
  private semerHerbe(densite: number) {
    const n = Math.round(11000 * densite), T = 54
    if (n < 100) return
    const base = new THREE.BufferGeometry()
    const pos: number[] = [], idx: number[] = []
    // une touffe : cinq lames effilées qui s'ouvrent en éventail (x, hauteur, z) + courbure au shader
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + 0.4, dx = Math.cos(a), dz = Math.sin(a), l = [1, 0.72, 0.86, 0.6, 0.93][b]
      const p = (w: number, h: number) => pos.push(dx * (0.05 + h * h * 0.24) - dz * w, h * l, dz * (0.05 + h * h * 0.24) + dx * w)
      const k = b * 5
      p(-0.016, 0); p(0.016, 0); p(-0.012, 0.55); p(0.012, 0.55); p(0, 1)
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4)
    }
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    base.setIndex(idx)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', base.getAttribute('position'))
    g.setIndex(base.getIndex())
    const o = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) o[i] = Math.random()
    g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4))
    g.instanceCount = n
    const t = this.terrain
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...this.u, uCarte: { value: t.carte }, uTeintes: { value: t.teintes }, uLueurs: { value: t.lueurs }, uEtendue: { value: t.etendue } },
      vertexShader: /* glsl */`
        ${GLSL_MONDE}
        attribute vec4 iO; uniform sampler2D uCarte, uTeintes, uLueurs; uniform float uEtendue;
        varying float vH, vOmbre; varying vec3 vC, vMonde, vLueur;
        void main() {
          vec2 b = iO.xy * ${T}.0; b += floor((uJoueur.xz - b) / ${T}.0 + 0.5) * ${T}.0;   // pavage qui suit le joueur
          vec2 uv = (b + uEtendue) / (2.0 * uEtendue);
          vec4 k = texture2D(uCarte, uv);
          float d = distance(b, uJoueur.xz), bord = 1.0 - smoothstep(${T * 0.36}, ${T * 0.49}, d);
          float touffe = smoothstep(0.30, 0.72, bruitSol(b * 0.17) * 0.7 + bruitSol(b * 0.6) * 0.3);   // clairières et fourrés
          float h = (0.20 + 0.75 * iO.z * iO.z) * (0.35 + 0.9 * touffe) * bord * step(iO.w, k.b) * step(0.16, touffe + iO.z * 0.25) * smoothstep(0.015, 0.07, abs(k.g));
          float a = iO.w * 40.0; mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
          vec3 p = position; p.xz = r * p.xz * (0.75 + 0.7 * iO.z);
          float y = p.y;
          vec2 vent = vec2(sin(uTemps * 1.4 + b.x * 0.22 + b.y * 0.13), cos(uTemps * 1.1 + b.y * 0.25)) * 0.16;
          vec2 e = b - uJoueur.xz; vent += e / max(length(e), 0.05) * 0.75 * smoothstep(1.35, 0.2, length(e));
          p.xz += vent * y * y; p.y *= h;
          p *= smoothstep(0.9, 2.4, distance(vec3(b.x, k.r + h * 0.5, b.y), cameraPosition));   // rien devant l'objectif
          vMonde = vec3(b.x + p.x, k.r + p.y - 0.04, b.y + p.z);
          if (h < 0.05) vMonde.y = -50.0;
          vH = y; vOmbre = k.a; vLueur = texture2D(uLueurs, uv).rgb; vC = texture2D(uTeintes, uv).rgb * (0.55 + 0.7 * iO.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vMonde, 1.0);
        }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        varying float vH, vOmbre; varying vec3 vC, vMonde, vLueur;
        void main() {
          // à contre-jour, la lame laisse passer la lune
          vec3 v = normalize(vMonde - cameraPosition);
          float trans = pow(max(0.0, dot(v, uLune)), 3.0) * 1.6;
          vec3 c = mix(vec3(0.003, 0.007, 0.014), vC * 0.085 + vec3(0.004, 0.010, 0.016), vH) * (vec3(0.24, 0.36, 0.58) + vec3(0.66, 0.84, 1.15) * (1.1 + trans) * vOmbre);
          c += vC * pow(vH, 6.0) * 0.16 + vLueur * vH * 0.34;
          c += (vC * 0.5 + uEclatJoueur * 0.4) * lueurJoueur(vMonde) * vH * 0.085 + vC * pasLumineux(vMonde) * 0.35 * vH;
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    this.jetables.push(g, m)
    this.herbe = new THREE.Mesh(g, m)
    this.herbe.frustumCulled = false
    this.scene.add(this.herbe)
  }

  /* ── spores en suspension ── */
  private semerSpores(densite: number) {
    const n = Math.round(700 * densite) + 120, T = 46
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, () => Math.random()), 3))
    const t = this.terrain
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...this.u, uTeintes: { value: t.teintes }, uCarte: { value: t.carte }, uEtendue: { value: t.etendue } },
      vertexShader: /* glsl */`
        uniform sampler2D uTeintes, uCarte; uniform float uEtendue, uTemps, uHauteur; uniform vec3 uJoueur; varying vec3 vC;
        void main() {
          vec2 b = position.xz * ${T}.0 + vec2(sin(uTemps * 0.21 + position.y * 40.0), cos(uTemps * 0.17 + position.x * 50.0)) * 2.2;
          b += floor((uJoueur.xz - b) / ${T}.0 + 0.5) * ${T}.0;
          vec2 uv = (b + uEtendue) / (2.0 * uEtendue);
          float y = texture2D(uCarte, uv).r + 0.3 + fract(position.y + uTemps * 0.012 * (0.4 + position.x)) * 9.0;
          vec4 mv = viewMatrix * vec4(b.x, y, b.y, 1.0);
          float cli = pow(0.5 + 0.5 * sin(uTemps * (0.8 + position.x) + position.z * 60.0), 3.0);
          vC = (texture2D(uTeintes, uv).rgb * 0.8 + 0.12) * cli * smoothstep(${T}.0 * 0.5, 12.0, distance(b, uJoueur.xz)) * smoothstep(0.8, 3.0, -mv.z);
          gl_PointSize = clamp(0.11 * uHauteur * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z), 1.5, 26.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * pow(max(0.0, 1.0 - d), 2.0), 1.0); }',
    })
    this.jetables.push(g, m)
    const p = new THREE.Points(g, m)
    p.frustumCulled = false
    p.renderOrder = 6
    this.scene.add(p)
  }

  /** Taille réelle du tampon, pour les points et rubans exprimés en pixels. */
  majEcran(l: number, h: number, px: number) {
    this.ecran = [l, h, px]
    this.u.uHauteur.value = h * px
    for (const r of [this.filaments, this.tisses]) if (r) {
      r.u.uEcran.value.set(l, h)
      r.u.uLargeur.value = Math.max(0.8, 0.9 / px)
    }
  }

  maj(dt: number, cam: THREE.PerspectiveCamera) {
    for (const r of [this.filaments, this.tisses]) if (r) r.u.uTemps.value += dt
    if (this.tour++ % 2) return // tri des visibles une image sur deux
    this.champ.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    for (const s of this.semis) s.maj(cam.position, this.champ)
  }

  get biomesPresents() { return [CENTRE, ...COURONNE] }

  dispose() {
    for (const s of this.semis) s.dispose()
    for (const j of this.jetables) j.dispose()
    this.tisses?.dispose()
    this.terrain.dispose()
    this.scene.clear()
  }
}
