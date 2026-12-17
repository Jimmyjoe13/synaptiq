/* La Voix : l'esprit qui parle pour le cerveau visité et confie les quêtes, au pied du grand tronc. */
import * as THREE from 'three'
import { Alea } from '../bruit'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import { formerMasque } from '../explorateur'
import type { Monde } from '../monde'

const MASQUES = ['hibou', 'cerf', 'lune', 'renard', 'couronne']
const OR = new THREE.Color('#ffd36a')
/** Silhouette de l'esprit, du sommet du capuchon à l'ourlet : hauteur, rayon, part de drapé (0 = rigide). */
const PROFIL: [number, number, number][] = [
  [2.72, 0.02, 0], [2.68, 0.13, 0], [2.58, 0.235, 0], [2.42, 0.295, 0], [2.24, 0.285, 0], [2.08, 0.215, 0], [2.0, 0.19, 0], [1.94, 0.25, 0.02], [1.86, 0.345, 0.05],
  [1.74, 0.385, 0.1], [1.56, 0.39, 0.2], [1.36, 0.4, 0.32], [1.14, 0.425, 0.45], [0.92, 0.465, 0.58], [0.7, 0.52, 0.7], [0.5, 0.585, 0.82], [0.32, 0.65, 0.92], [0.16, 0.71, 1], [0.02, 0.76, 1],
]

export class Voix {
  readonly groupe = new THREE.Group()
  readonly x: number
  readonly z: number
  private u: Record<string, THREE.IUniform>
  private tete = new THREE.Group()
  private orbite = new THREE.Group()
  private marque: THREE.Mesh
  private jetables: { dispose(): void }[] = []
  private appel = false
  visee = false // elle est l'objectif suivi : le repère de quête remplace son losange
  private t = 0

  constructor(u: UniformesMonde, m: Monde, couleur: THREE.Color) {
    const p = Voix.place(m)
    this.x = p.x
    this.z = p.z
    this.groupe.position.set(p.x, m.terrain.hauteur(p.x, p.z), p.z)
    this.groupe.rotation.y = Math.atan2(m.depart.x - p.x, m.depart.z - p.z)
    m.obstacle(p.x, p.z, 0.55)
    m.terrain.eclairerSol(p.x, p.z, 4.5, couleur, 0.5)
    this.u = { ...u, uC: { value: couleur }, uVoix: { value: 0 } }

    /* drapé : une seule surface, du capuchon à l'ourlet qui se défait en brume */
    const N = 56, pos: number[] = [], drap: number[] = [], idx: number[] = []
    PROFIL.forEach(([y, r, d], j) => {
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2
        // capuchon ouvert devant : le visage est masqué, la capuche recule
        const creux = y > 2.02 ? 1 - 0.34 * Math.max(0, Math.cos(a)) : 1
        pos.push(Math.sin(a) * r * (y > 2.02 ? 1 : 1.14), y, Math.cos(a) * r * creux * (y > 2.02 ? 1.12 : 0.88))
        drap.push(a, d)
        if (j < PROFIL.length - 1 && i < N) { const k = j * (N + 1) + i; idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2) }
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aDrap', new THREE.Float32BufferAttribute(drap, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    const etoffe = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: /* glsl */`
        attribute vec2 aDrap; uniform float uTemps; varying vec3 vMonde, vN, vLoc; varying vec2 vDrap;
        void main() {
          float a = aDrap.x, d = aDrap.y, t = uTemps;
          // plis qui se creusent vers le bas, bercés par un courant lent
          float pli = 0.060 * sin(a * 8.0 + 1.2 * sin(a * 3.0) + t * 0.35) + 0.022 * sin(a * 15.0 - t * 0.5);
          float pente = 0.48 * cos(a * 8.0 + 1.2 * sin(a * 3.0) + t * 0.35) + 0.33 * cos(a * 15.0 - t * 0.5);
          vec3 p = position; p.xz *= 1.0 + pli * d * 2.6;
          p.xz += vec2(sin(t * 0.8 + p.y * 1.7), cos(t * 0.66 + p.y * 1.4)) * 0.075 * d * d;
          p.y += 0.06 * sin(t * 1.1);
          vec3 n = normalize(normal - vec3(cos(a), 0.0, -sin(a)) * pente * d * 0.9);
          vec4 m = modelMatrix * vec4(p, 1.0);
          vMonde = m.xyz; vLoc = p; vDrap = aDrap; vN = mat3(modelMatrix) * n;
          gl_Position = projectionMatrix * viewMatrix * m;
        }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uC; uniform float uVoix; varying vec3 vMonde, vN, vLoc; varying vec2 vDrap;
        void main() {
          // l'ourlet s'effiloche au ras du sol
          float file = bruitSol(vec2(vDrap.x * 5.0, vLoc.y * 2.6 + uTemps * 0.5)) * 0.75 + h21(floor(gl_FragCoord.xy)) * 0.25;
          if (vLoc.y < 0.62 * file) discard;
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN);
          bool dedans = !gl_FrontFacing; if (dot(n, v) < 0.0) n = -n;
          float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
          // trame sombre, où des influx montent vers la tête
          float trame = bruitSol(vec2(vDrap.x * 3.0, vLoc.y * 2.2)), fil = smoothstep(0.035, 0.0, abs(fract(trame * 3.0) - 0.5) * 0.35);
          float e = fract(vLoc.y * 0.42 - uTemps * (0.10 + 0.22 * uVoix)) - 0.5, onde = exp(-e * e * 38.0);
          vec3 c = mix(vec3(0.020, 0.028, 0.050), uC * 0.10, 0.5) * (0.5 + 0.8 * trame) * eclairer(n) * 0.75;
          c += uC * fil * (0.10 + 0.85 * onde) * (0.55 + 0.9 * uVoix) * smoothstep(0.02, 0.25, vDrap.y) + uC * fr * 0.26 + vec3(0.5, 0.7, 1.0) * fr * max(0.0, dot(n, uLune)) * 0.5;
          c += uC * smoothstep(0.75, 0.0, vLoc.y) * 0.16;
          if (dedans) c *= 0.12;
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })

    /* visage : le même masque d'os que l'explorateur, choisi par le nom du cerveau */
    const os = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'attribute float aLum; varying float vLum; varying vec3 vMonde, vN, vLoc; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vLoc = position; vN = mat3(modelMatrix) * normal; vLum = aLum; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uC; uniform float uVoix; varying float vLum; varying vec3 vMonde, vN, vLoc;
        void main() {
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN), rien = vec3(0.0); if (dot(n, v) < 0.0) n = -n;
          float grave = repli(vLoc * 0.4 + 0.13, axes(n), 0.0, rien).b, fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
          vec3 c = vec3(0.34, 0.33, 0.30) * (0.35 + 0.8 * grave) * (eclairer(n) * 0.5 + 0.12) + uC * (smoothstep(0.30, 0.06, grave) * 0.10 + fr * 0.3);
          c = mix(c, uC * (1.0 + 0.9 * uVoix * (0.6 + 0.4 * sin(uTemps * 9.0))) + 0.08, vLum);
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    const masque = formerMasque(MASQUES[new Alea(`voix ${m.agent}`).entier(MASQUES.length)])
    const visage = new THREE.Mesh(masque, os)
    visage.scale.setScalar(0.62)
    visage.position.set(0, -0.27, 0.02) // les yeux tombent au centre de la capuche
    this.tete.position.y = 2.34
    this.tete.add(visage)

    /* lumière pure : anneau derrière la tête, graine de mémoire devant la poitrine, éclats en orbite */
    const pur = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'varying vec3 vMonde, vN; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uC; uniform float uVoix; varying vec3 vMonde, vN;
        void main() {
          vec3 v = normalize(cameraPosition - vMonde); float fr = 1.0 - abs(dot(normalize(vN), v));
          gl_FragColor = vec4(uC * (0.25 + 0.75 * fr * fr) * (0.75 + 0.7 * uVoix) * exp(-distance(vMonde, cameraPosition) * 0.012), 1.0);
        }`,
    })
    const anneau: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.62, 0.009, 5, 72)]
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, l = i % 6 ? 0.035 : 0.12
      anneau.push(new THREE.BoxGeometry(0.011, l, 0.011).translate(0, 0.66 + l / 2, 0).rotateZ(a))
    }
    const aureole = new THREE.Group()
    aureole.position.set(0, 2.36, -0.3)
    for (const a of anneau) aureole.add(new THREE.Mesh(a, pur))
    const graine = new THREE.Mesh(new THREE.OctahedronGeometry(0.11).scale(1, 1.7, 1), pur)
    graine.position.set(0, 1.42, 0.62)
    const eclat = new THREE.OctahedronGeometry(0.035).scale(1, 1.9, 1)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, e = new THREE.Mesh(eclat, pur)
      e.position.set(Math.sin(a) * (0.82 + (i % 3) * 0.12), 0.9 + ((i * 5) % 7) * 0.17, Math.cos(a) * (0.82 + (i % 3) * 0.12))
      this.orbite.add(e)
    }

    /* losange doré : des quêtes attendent */
    const or = new THREE.ShaderMaterial({
      uniforms: { uOr: { value: OR } },
      vertexShader: 'varying vec3 vN, vV; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vV = cameraPosition - m.xyz; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: 'uniform vec3 uOr; varying vec3 vN, vV; void main() { gl_FragColor = vec4(uOr * (0.5 + 1.1 * abs(dot(normalize(vN), normalize(vV)))), 1.0); }',
    })
    this.marque = new THREE.Mesh(new THREE.OctahedronGeometry(0.15).scale(0.75, 1.25, 0.75), or)
    this.marque.position.y = 3.35
    this.marque.visible = false
    this.groupe.add(new THREE.Mesh(g, etoffe), this.tete, aureole, graine, this.orbite, this.marque)
    this.jetables.push(g, masque, ...anneau, graine.geometry, eclat, this.marque.geometry, etoffe, os, pur, or)
  }

  /** Devant l'arrivée, du côté opposé au tronc : la place la plus dégagée parmi quelques-unes. */
  private static place(m: Monde) {
    const { x, z, cap } = m.depart, r = Math.hypot(x, z)
    let mieux = { x: 0, z: 0, note: -99 }
    for (let i = 0; i < 40; i++) {
      const a = cap + 0.38 + (i % 8) * 0.05, l = r * 0.66 + Math.floor(i / 8) * 0.8
      const px = x + Math.sin(a) * l, pz = z + Math.cos(a) * l, s = m.proche(px, pz, 4)
      const note = (s ? Math.hypot(s.x - px, s.z - pz) : 4) - i * 0.01 - m.terrain.raideur(px, pz) * 2
      if (note > mieux.note) mieux = { x: px, z: pz, note }
    }
    return mieux
  }

  /** Des quêtes sont prêtes : le losange doré apparaît. */
  appeler(oui: boolean) { this.appel = oui }
  distance(p: { x: number; z: number }) { return Math.hypot(p.x - this.x, p.z - this.z) }

  maj(dt: number, joueur: THREE.Vector3, parle: boolean) {
    this.t += dt
    const d = this.distance(joueur)
    this.groupe.visible = d < 150
    if (!this.groupe.visible) return
    // se tourne vers qui s'approche, la tête un peu plus vite que le corps
    const voulu = d < 16 ? Math.atan2(joueur.x - this.x, joueur.z - this.z) : this.groupe.rotation.y
    const ecart = (a: number) => Math.atan2(Math.sin(voulu - a), Math.cos(voulu - a))
    this.groupe.rotation.y += ecart(this.groupe.rotation.y) * (1 - Math.exp(-1.6 * dt))
    const cou = THREE.MathUtils.clamp(ecart(this.groupe.rotation.y), -0.7, 0.7)
    this.tete.rotation.y += (cou - this.tete.rotation.y) * (1 - Math.exp(-4 * dt))
    this.tete.rotation.z = Math.sin(this.t * 0.7) * 0.04
    this.tete.position.y = 2.34 + 0.06 * Math.sin(this.u.uTemps.value * 1.1)
    this.orbite.rotation.y = this.t * 0.35
    this.u.uVoix.value += ((parle ? 1 : 0) - this.u.uVoix.value) * (1 - Math.exp(-5 * dt))
    this.marque.visible = this.appel && !this.visee
    this.marque.rotation.y = this.t * 1.6
    this.marque.position.y = 3.35 + Math.sin(this.t * 2.1) * 0.07
    this.marque.scale.setScalar(Math.max(1, d * 0.045)) // reste lisible de loin
  }

  dispose() { this.groupe.removeFromParent(); for (const j of this.jetables) j.dispose() }
}
