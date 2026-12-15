/* Petit compagnon lumineux : il flotte près de l'explorateur et file vers la graine la plus proche quand on l'appelle. */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from './commun'

export class Compagnon {
  readonly groupe = new THREE.Group()
  private type = ''
  private mobiles: THREE.Object3D[] = []
  private jetables: { dispose(): void }[] = []
  private mat: THREE.ShaderMaterial
  private halo: THREE.Sprite
  private v = new THREE.Vector3()
  private cible = new THREE.Vector3()
  private but: THREE.Vector3 | null = null
  private finBut = 0

  constructor(private u: UniformesMonde) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...u, uC: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vN, vMonde; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: `${GLSL_MONDE} uniform vec3 uC; varying vec3 vN, vMonde;
        void main() {
          float fr = 1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vMonde)));
          gl_FragColor = vec4(uC * (0.16 + 0.75 * fr * fr) + 0.03, 1.0);
        }`,
    })
    const cv = document.createElement('canvas')
    cv.width = cv.height = 64
    const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }))
    this.halo.scale.setScalar(0.7)
  }

  habiller(type: string, eclat: THREE.Color) {
    this.mat.uniforms.uC.value.copy(eclat)
    this.halo.material.color.copy(eclat)
    if (type === this.type) return
    this.type = type
    for (const j of this.jetables) j.dispose()
    this.jetables = []
    this.mobiles = []
    this.groupe.clear()
    this.groupe.add(this.halo)
    const piece = (g: THREE.BufferGeometry, parent: THREE.Object3D = this.groupe) => {
      this.jetables.push(g)
      const m = new THREE.Mesh(g, this.mat)
      parent.add(m)
      return m
    }
    const aile = (pts: [number, number][]) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p)))).rotateX(-Math.PI / 2)
    if (type === 'luciole') {
      piece(new THREE.SphereGeometry(0.075, 12, 8).scale(1, 1, 1.5))
      for (const s of [1, -1]) {
        const p = new THREE.Group()
        piece(aile([[0, 0], [0.12 * s, 0.14], [0.3 * s, 0.1], [0.24 * s, -0.04], [0.08 * s, -0.05]]), p)
        p.userData.s = s
        this.groupe.add(p)
        this.mobiles.push(p)
      }
    } else if (type === 'meduse') {
      piece(new THREE.SphereGeometry(0.17, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52))
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, p = new THREE.Group()
        p.position.set(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09)
        piece(new THREE.CylinderGeometry(0.012, 0.003, 0.36, 4).translate(0, -0.18, 0), p)
        p.userData.s = a
        this.groupe.add(p)
        this.mobiles.push(p)
      }
    } else if (type === 'raie') {
      piece(new THREE.SphereGeometry(0.09, 12, 6).scale(1, 0.5, 2))
      piece(new THREE.ConeGeometry(0.02, 0.45, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.36))
      for (const s of [1, -1]) {
        const p = new THREE.Group()
        piece(aile([[0, -0.2], [0.2 * s, -0.12], [0.44 * s, 0.08], [0.2 * s, 0.1], [0, 0.2]]), p)
        p.userData.s = s
        this.groupe.add(p)
        this.mobiles.push(p)
      }
    } else {
      piece(new THREE.OctahedronGeometry(0.12).scale(1, 1.6, 1))
      const p = new THREE.Group()
      piece(new THREE.TorusGeometry(0.24, 0.012, 4, 28), p)
      p.userData.s = 1
      this.groupe.add(p)
      this.mobiles.push(p)
    }
  }

  placer(p: THREE.Vector3) { this.groupe.position.copy(p).add(new THREE.Vector3(0.8, 1.8, 0)); this.v.set(0, 0, 0) }
  /** Envoie le compagnon montrer une direction pendant quelques secondes. */
  montrer(p: THREE.Vector3, temps: number) { this.but = p.clone(); this.finBut = temps + 4.5 }

  maj(dt: number, temps: number, joueur: THREE.Vector3, cap: number, sol: (x: number, z: number) => number) {
    const g = this.groupe, c = this.cible
    if (this.but && temps < this.finBut) {
      // reste visible : il s'arrête à dix mètres dans la bonne direction
      c.copy(this.but).sub(joueur)
      const d = Math.hypot(c.x, c.z)
      c.multiplyScalar(Math.min(1, 10 / Math.max(d, 0.1))).add(joueur)
      c.y = sol(c.x, c.z) + 1.7
    } else {
      this.but = null
      const a = cap + 2.3 + Math.sin(temps * 0.4) * 0.5
      c.set(joueur.x + Math.sin(a) * 1.15, joueur.y + 1.75 + Math.sin(temps * 1.7) * 0.14, joueur.z + Math.cos(a) * 1.15)
    }
    // ressort amorti
    const k = this.but ? 22 : 34
    this.v.addScaledVector(c.sub(g.position), k * dt).multiplyScalar(Math.exp(-6.5 * dt))
    g.position.addScaledVector(this.v, dt)
    const h = sol(g.position.x, g.position.z) + 0.4
    if (g.position.y < h) g.position.y = h
    const v = Math.hypot(this.v.x, this.v.z)
    if (v > 0.5) {
      const voulu = Math.atan2(this.v.x, this.v.z)
      g.rotation.y += Math.atan2(Math.sin(voulu - g.rotation.y), Math.cos(voulu - g.rotation.y)) * Math.min(1, dt * 6)
    }
    for (const m of this.mobiles) {
      const s = m.userData.s as number
      if (this.type === 'luciole') m.rotation.z = s * Math.sin(temps * 26) * 0.75
      else if (this.type === 'raie') m.rotation.z = s * Math.sin(temps * 3.6) * 0.45
      else if (this.type === 'meduse') m.rotation.set(Math.sin(temps * 2.4 + s) * 0.3, 0, Math.cos(temps * 2.1 + s) * 0.3)
      else m.rotation.set(temps * 0.9, temps * 1.3, 0)
    }
    this.halo.material.opacity = 0.2 + 0.06 * Math.sin(temps * 2.6)
  }

  dispose() {
    for (const j of this.jetables) j.dispose()
    this.mat.dispose()
    this.halo.material.map?.dispose()
    this.halo.material.dispose()
  }
}
