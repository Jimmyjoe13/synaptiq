/* Le décor d'une arène : orgues de basalte, cercle de flammes, braises qui montent, et la cloche de défi près de l'entrée.
   Le relief, la lave et les gravures du sol appartiennent au terrain ; ici, on ne pose que ce qui tient debout. */
import * as THREE from 'three'
import { Alea } from '../bruit'
import { GLSL_MONDE, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { BRUIT } from './creatures-formes.ts'
import { ACIER, BRONZE, ecrireOs, Forge, matAirain, uniformesAirain } from './forge.ts'
import { coulerCloche } from './tocsin-corps'

const ecart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const OUVERTURE = 0.21 // demi-angle laissé libre à l'entrée
const NB_BRAISES = 320
/** Rien ne doit cacher le joueur : ce qui passe entre lui et la caméra s'efface. Rend 0 sur la ligne de vue, 1 à l'écart. */
const GLSL_VOIE = /* glsl */`
  float voie(vec3 m, float r) {
    vec3 a = m - cameraPosition, d = uJoueur + vec3(0.0, 1.2, 0.0) - cameraPosition;
    float t = dot(a, d) / max(dot(d, d), 1e-3);
    return t > 1.05 ? 1.0 : max(smoothstep(r * 0.35, r, length(a - d * clamp(t, 0.0, 1.0))), smoothstep(1.0, 1.05, t));
  }`

export class DecorArene {
  readonly groupe = new THREE.Group()
  /** Cloche de défi : où la sonner. */
  readonly cloche: { x: number; y: number; z: number }
  /** Force du cercle de flammes, de 0 à 1 : il se referme pendant le duel. */
  feu = 0
  private orgues: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private flammes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private braises: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private defi: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private etat = uniformesAirain(3)
  private os = [0, 1, 2].map(() => new THREE.Object3D())
  private bal = { a: 0, v: 0, b: 0, w: 0 }

  constructor(u: UniformesMonde, m: Monde) {
    const t = m.terrain, ar = t.arene!, L = t.lave, alea = new Alea(`arene:${m.agent}`)

    /* ── orgues de basalte : trois rangs d'hexagones, plus hauts au fond, ouverts du côté de l'entrée ── */
    const l: { m: THREE.Matrix4; g: number }[] = [], q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
    for (let rang = 0; rang < 3; rang++) {
      const R = ar.rayon + 1.15 + rang * 1.55, n = Math.floor((Math.PI * 2 * R) / 1.95)
      for (let i = 0; i < n; i++) {
        const a = ((i + (rang % 2) * 0.5) / n) * Math.PI * 2 + alea.entre(-0.012, 0.012), d = ecart(a, t.entree)
        if (d < OUVERTURE + rang * 0.03) continue
        const r = R + alea.entre(-0.22, 0.22), x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r, y = t.hauteur(x, z)
        // par vagues, avec deux piliers qui gardent l'entrée
        const vague = 0.5 + 0.5 * Math.sin(a * 5 + 1.3) * Math.sin(a * 2.3 + 0.4), pilier = d < OUVERTURE + 0.12 && rang === 0 ? 1 : 0
        const h = pilier ? 6.4 + alea.entre(0, 0.8) : (1.1 + rang * 1.3 + 4.4 * vague * (0.35 + 0.65 * (d / Math.PI)) + alea.entre(0, 1.1)) * (0.75 + 0.5 * (d / Math.PI))
        q.setFromAxisAngle(Y, alea.entre(0, 1)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(alea.entre(-0.035, 0.035), 0, alea.entre(-0.035, 0.035))))
        l.push({ m: new THREE.Matrix4().compose(p.set(x, y - 1.2, z), q, e.set(alea.entre(0.98, 1.16), h + 1.2, alea.entre(0.98, 1.16))), g: alea.entre(0, 1) })
        if (rang === 0) m.obstacle(x, z, 0.95)
      }
    }
    const g = prisme()
    g.setAttribute('iG', new THREE.InstancedBufferAttribute(new Float32Array(l.map(c => c.g)), 1))
    this.orgues = new THREE.InstancedMesh(g, matBasalte(u, t.pouls), l.length)
    l.forEach((c, i) => this.orgues.setMatrixAt(i, c.m))
    this.orgues.frustumCulled = false

    /* ── cercle de flammes ── */
    const N = 132, v: number[] = [], ix: number[] = [], R = ar.rayon + 0.35
    for (let j = 0; j < 2; j++) for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, x = L.x + Math.cos(a) * R, z = L.z + Math.sin(a) * R
      v.push(x, t.hauteur(x, z) - 0.1 + j * 4.4, z)
      if (j && i < N) { const b = i, h = N + 1 + i; ix.push(b, b + 1, h, b + 1, h + 1, h) }
    }
    const gf = new THREE.BufferGeometry()
    gf.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    gf.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: 2 * (N + 1) }, (_, i) => [(i % (N + 1)) / N, i > N ? 1 : 0]).flat(), 2))
    gf.setIndex(ix)
    this.flammes = new THREE.Mesh(gf, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...u, uFeu: { value: 0 }, uGlas: t.pouls },
      vertexShader: 'varying vec3 vMonde; varying vec2 vUv; void main() { vMonde = position; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        ${BRUIT}
        ${GLSL_VOIE}
        uniform float uFeu, uGlas; varying vec3 vMonde; varying vec2 vUv;
        void main() {
          // le bruit tourne avec le cercle : pas de couture, et les langues montent
          vec3 p = vec3(cos(vUv.x * 6.28318) * 26.0, vUv.y * 2.6 - uTemps * 1.9, sin(vUv.x * 6.28318) * 26.0);
          float b = vn(p) * 0.6 + vn(p * 2.3 + vec3(0.0, -uTemps * 1.1, 0.0)) * 0.4, haut = uFeu * (0.50 + 0.22 * uGlas + 0.35 * vn(vec3(p.x * 0.35, uTemps * 0.6, p.z * 0.35)));
          float y = vUv.y / max(haut, 0.02), f = smoothstep(0.0, 0.55, b * 1.45 - y) * smoothstep(1.05, 0.6, y);
          float coeur = smoothstep(0.35, 1.1, b * 1.6 - y * 1.1);
          vec3 c = mix(vec3(0.75, 0.10, 0.012), vec3(1.30, 0.62, 0.16), coeur) * f * 1.15 + vec3(1.1, 0.25, 0.04) * exp(-vUv.y * 16.0) * 0.8 * uFeu;
          gl_FragColor = vec4(clamp(c * smoothstep(0.0, 0.05, uFeu) * voie(vMonde, 4.2) * smoothstep(1.0, 4.0, distance(vMonde, cameraPosition)), 0.0, 20.0), 1.0);
        }`,
    }))
    this.flammes.frustumCulled = this.flammes.visible = false
    this.flammes.renderOrder = 4

    /* ── braises au-dessus du lac ── */
    const b: number[] = [], k: number[] = []
    for (let i = 0; i < NB_BRAISES; i++) { const a = alea.entre(0, 6.283), r = Math.sqrt(alea.entre(0, 1)) * (ar.lac + 6); b.push(L.x + Math.cos(a) * r, 0, L.z + Math.sin(a) * r); k.push(alea.entre(0, 1), alea.entre(0.6, 1.5), alea.entre(0, 1)) }
    const gb = new THREE.BufferGeometry()
    gb.setAttribute('position', new THREE.Float32BufferAttribute(b, 3))
    gb.setAttribute('aK', new THREE.Float32BufferAttribute(k, 3))
    this.braises = new THREE.Points(gb, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...u, uFeu: { value: 0 } },
      vertexShader: /* glsl */`
        attribute vec3 aK; uniform float uTemps, uHauteur, uFeu; uniform vec4 uBraise; varying vec3 vC;
        void main() {
          float t = fract(aK.x + uTemps * 0.075 * aK.y), h = t * (8.0 + 6.0 * aK.z);
          vec3 p = vec3(position.x + sin(uTemps * 0.7 * aK.y + aK.x * 40.0) * (0.4 + h * 0.16), uBraise.z + h, position.z + cos(uTemps * 0.6 * aK.y + aK.z * 40.0) * (0.4 + h * 0.16));
          vec4 m = viewMatrix * vec4(p, 1.0);
          vC = mix(vec3(1.2, 0.42, 0.08), vec3(0.9, 0.12, 0.02), t) * smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.4) * (0.6 + 0.5 * uFeu) * (0.55 + 0.45 * sin(uTemps * 9.0 * aK.y + aK.x * 90.0));
          gl_Position = projectionMatrix * m;
          gl_PointSize = clamp((0.05 + 0.06 * aK.z) * uHauteur / max(0.5, -m.z), 1.0, 26.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(max(vC, 0.0) * (pow(max(0.0, 1.0 - d), 2.0) + 1.5 * exp(-d * d * 14.0)), 1.0); }',
    }))
    this.braises.frustumCulled = false
    this.braises.renderOrder = 7

    /* ── cloche de défi : un portique de fer, une petite sœur du Tocsin ── */
    const ac = t.entree + 0.13, rc = ar.rayon - 1.7, x = L.x + Math.cos(ac) * rc, z = L.z + Math.sin(ac) * rc, y = t.hauteur(x, z)
    this.cloche = { x, y, z }
    const f = new Forge()
    f.sur(0, 0).en(ACIER)
    for (const s of [1, -1]) {
      f.a(s * 0.95, 0, 0, -Math.PI / 2, 0, s * 0.07).bloc([[-0.5, 1.5], [0, 1.4], [0.12, 1.0], [1.5, 0.82], [2.78, 0.9], [2.95, 0.6], [3.0, 0]], 0.13, 0.13, 10, 0.7)
      f.a(s * 0.95, 0.16, 0, 0, 0, 0).tour([[0, -0.4], [0.42, -0.4], [0.42, 0.02], [0.30, 0.12], [0, 0.14]], 8)
      f.a(s * 0.42, 2.28, 0, -0.9 * 0, (s * Math.PI) / 2, 0).bloc([[-0.1, 0.6], [0, 1], [0.5, 1], [0.56, 0.5]], 0.05, 0.05, 8)
    }
    f.a(-1.35, 2.62, 0, 0, Math.PI / 2).bloc([[0, 0], [0.02, 0.8], [0.12, 1], [1.35, 1.25], [2.58, 1], [2.68, 0.8], [2.7, 0]], 0.15, 0.14, 12, 0.6)
    for (const s of [1, -1]) f.en(BRONZE).a(s * 1.22 - 0.07, 2.62, 0, 0, Math.PI / 2).bloc([[0, 0.9], [0.02, 1.2], [0.12, 1.2], [0.14, 0.9]], 0.16, 0.15, 12, 0.6)
    coulerCloche(f, 1, 2, 0.40)
    this.defi = new THREE.Mesh(f.coudre(), matAirain(u, this.etat))
    this.defi.frustumCulled = false
    this.os[0].position.set(x, y, z)
    this.os[0].rotation.y = Math.PI / 2 - ac
    this.os[0].add(this.os[1])
    this.os[1].position.y = 2.46
    this.os[1].add(this.os[2])
    this.os[2].position.y = -0.04
    for (const s of [1, -1]) m.obstacle(x + Math.cos(this.os[0].rotation.y) * 0.95 * s, z - Math.sin(this.os[0].rotation.y) * 0.95 * s, 0.24)

    this.groupe.add(this.orgues, this.flammes, this.braises, this.defi)
    this.maj(0.016)
  }

  /** La cloche de défi prend un coup : elle balance, et ses gravures s'allument. */
  sonner(f = 1) { this.bal.v += 3.4 * f; this.bal.w -= 5 * f; this.etat.uPouls.value = Math.max(this.etat.uPouls.value, f) }
  /** Elle appelle quand un combat est possible : ses gravures respirent. */
  appel = 0

  maj(dt: number) {
    const b = this.bal, F = this.flammes.material.uniforms.uFeu
    b.v += (-22 * b.a - 0.75 * b.v) * dt
    b.a += b.v * dt
    b.w += (-30 * (b.b + b.a * 0.9) - 1.1 * b.w) * dt
    b.b = THREE.MathUtils.clamp(b.b + b.w * dt, -0.42, 0.42)
    this.os[1].rotation.x = b.a
    this.os[2].rotation.x = b.b
    this.os[0].updateMatrixWorld(true)
    this.os.forEach((o, i) => ecrireOs(this.etat.uOs.value, i, o.matrixWorld))
    this.etat.uPouls.value *= Math.exp(-1.7 * dt)
    this.etat.uRage.value += (this.appel - this.etat.uRage.value) * Math.min(1, dt * 2)
    F.value += (this.feu - F.value) * (1 - Math.exp(-(this.feu > F.value ? 2.4 : 1.6) * dt))
    this.braises.material.uniforms.uFeu.value = F.value
    this.flammes.visible = F.value > 0.01
  }

  dispose() {
    this.groupe.removeFromParent()
    for (const o of [this.orgues, this.flammes, this.braises, this.defi]) { o.geometry.dispose(); o.material.dispose() }
    this.orgues.dispose()
  }
}

/** Colonne à six pans, haute d'un mètre, au sommet légèrement cassé. */
function prisme() {
  const p: number[] = [], n: number[] = [], b: number[] = [], ix: number[] = [], S = 6
  const point = (x: number, y: number, z: number, nx: number, ny: number, nz: number, arete: number) => { p.push(x, y, z); n.push(nx, ny, nz); b.push(arete); return p.length / 3 - 1 }
  for (let i = 0; i < S; i++) {
    const a = (i / S) * Math.PI * 2, c = ((i + 1) / S) * Math.PI * 2, m = (a + c) / 2, nx = Math.cos(m), nz = Math.sin(m), A = [Math.cos(a), Math.sin(a)], C = [Math.cos(c), Math.sin(c)], M = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2]
    const l = [0, 0.97].map(y => [point(A[0], y, A[1], nx, 0, nz, 1), point(M[0], y, M[1], nx, 0, nz, 0), point(C[0], y, C[1], nx, 0, nz, 1)])
    for (let k = 0; k < 2; k++) ix.push(l[0][k], l[1][k], l[0][k + 1], l[0][k + 1], l[1][k], l[1][k + 1])
    // chanfrein, puis dessus
    const e = 0.9, r = [point(A[0] * e, 1, A[1] * e, nx * 0.6, 0.8, nz * 0.6, 1), point(C[0] * e, 1, C[1] * e, nx * 0.6, 0.8, nz * 0.6, 1)], s = [point(A[0], 0.97, A[1], nx * 0.6, 0.8, nz * 0.6, 1), point(C[0], 0.97, C[1], nx * 0.6, 0.8, nz * 0.6, 1)]
    ix.push(s[0], r[0], s[1], s[1], r[0], r[1])
    ix.push(point(0, 1, 0, 0, 1, 0, 0), point(C[0] * e, 1, C[1] * e, 0, 1, 0, 0.6), point(A[0] * e, 1, A[1] * e, 0, 1, 0, 0.6))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  g.setAttribute('aArete', new THREE.Float32BufferAttribute(b, 1))
  g.setIndex(ix)
  return g
}

function matBasalte(u: UniformesMonde, glas: { value: number }) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...u, uGlas: glas },
    vertexShader: /* glsl */`
      attribute float aArete, iG; varying vec3 vMonde, vN; varying float vArete, vG, vPied;
      void main() {
        vec4 m = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vMonde = m.xyz; vArete = aArete; vG = iG;
        vPied = m.y - (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y - 1.2;
        vec3 e = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vN = mat3(instanceMatrix) * (normal / (e * e));
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_MONDE}
      ${GLSL_VOIE}
      uniform float uGlas; varying vec3 vMonde, vN; varying float vArete, vG, vPied;
      void main() {
        if (voie(vMonde, 3.6) < h21(floor(gl_FragCoord.xy)) || distance(vMonde, cameraPosition) < 1.0 + 3.0 * h21(floor(gl_FragCoord.xy) + 7.0)) discard;
        vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN), pente = vec3(0.0); if (dot(n, v) < 0.0) n = -n;
        vec4 r = repli(vec3(vMonde.x, vMonde.y * 0.45, vMonde.z) * 0.31 + vG * 5.0, axes(n), 0.42, pente);
        n = normalize(n + pente);
        float arete = smoothstep(0.80, 1.0, vArete + (r.b - 0.5) * 0.12), fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), joint = smoothstep(0.06, 0.0, abs(fract(vMonde.y * 0.42 + vG * 3.0 + r.b * 0.05) - 0.5) - 0.01);
        vec3 c = vec3(0.020, 0.022, 0.029) * (0.35 + 1.1 * r.b + 1.3 * arete) * (1.0 - 0.5 * joint) * (0.75 + 0.5 * vG);
        c = c * (eclairer(n) + lueurBraise(vMonde, n) * 3.4) + vec3(0.35, 0.50, 0.80) * (fr * 0.05 + arete * max(0.0, dot(n, uLune)) * 0.10);
        // la chaleur remonte par les fentes du pied, et bat avec la cloche
        float fente = smoothstep(0.30, 0.06, r.b) + 0.5 * joint, bas = exp(-max(0.0, vPied) * 0.75);
        c += vec3(1.2, 0.24, 0.035) * fente * (bas * 0.55 + uGlas * (0.15 + 0.6 * exp(-max(0.0, vPied) * 0.28)));
        gl_FragColor = vec4(brume(c, vMonde), 1.0);
      }`,
  })
}
