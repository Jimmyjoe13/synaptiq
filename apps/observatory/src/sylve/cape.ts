/* Cape en tissu simulé (intégration de Verlet) : accrochée aux épaules, elle bute sur le corps et le sol. */
import * as THREE from 'three'
import { GLSL_MONDE, type UniformesMonde } from './commun'

const C = 13, L = 10 // colonnes, lignes
const LONG = 1.26 // longueur du tombé
const DEPLI = 0.75 // durée du dépliage, en secondes

export const MOTIFS = ['unie', 'neurone', 'sillons', 'constellation', 'influx']

export class Cape {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private p = new Float32Array(C * L * 3)
  private q = new Float32Array(C * L * 3) // positions précédentes
  private repos: [number, number, number, number][] = [] // deux points, longueur drapée, longueur dégagée
  private attaches: THREE.Vector3[] = []
  private t = new THREE.Vector3()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private neuf = true
  private degage = -1
  private avant = new THREE.Vector3()
  private vit = new THREE.Vector3() // vitesse lissée du bassin
  private epaules = new THREE.Vector3(1, 0, 0) // axe des épaules à l'image précédente
  private vol = false // a plané : la cape retombe pliée
  private calme = 0 // secondes passées à l'arrêt
  private depli = 0 // secondes de dépliage restantes
  private cotes = new Float32Array(C * 2) // côté du corps où chaque colonne doit pendre
  private drape = new Float32Array(C * L * 3) // pose au repos, recalculée à chaque image

  /** @param e échelle du corps @param dechiree ourlet en lambeaux */
  constructor(u: UniformesMonde, private e = 1, dechiree = false) {
    for (let i = 0; i < C; i++) this.attaches.push(new THREE.Vector3())
    this.placer(0)
    const uv: number[] = [], idx: number[] = []
    for (let j = 0; j < L; j++) for (let i = 0; i < C; i++) {
      uv.push(i / (C - 1), j / (L - 1))
      const k = j * C + i
      if (i < C - 1 && j < L - 1) idx.push(k, k + C, k + 1, k + 1, k + C, k + C + 1)
      // la cape s'évase vers le bas
      const large = e * this.attaches[0].distanceTo(this.attaches[1]) * (1 + 2.1 * Math.pow(j / (L - 1), 0.55))
      const h = (LONG * e) / (L - 1)
      const serre = large * 0.6, d0 = Math.hypot(large, h), d1 = Math.hypot(serre, h)
      if (i < C - 1) this.repos.push([k, k + 1, large, serre])
      if (j < L - 1) this.repos.push([k, k + C, h, h])
      if (j < L - 2) this.repos.push([k, k + 2 * C, h * 2, h * 2]) // raideur à la flexion
      if (i < C - 1 && j < L - 1) this.repos.push([k, k + C + 1, d0, d1], [k + 1, k + C, d0, d1])
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(C * L * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, defines: dechiree ? { DECHIREE: '' } : {},
      uniforms: { ...u, uEtoffe: { value: new THREE.Color() }, uEclat: { value: new THREE.Color() }, uMotif: { value: 1 }, uDiss: { value: 0 } },
      vertexShader: 'varying vec3 vMonde, vN; varying vec2 vUv; void main() { vMonde = position; vN = normal; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform vec3 uEtoffe, uEclat; uniform float uMotif, uDiss;
        varying vec3 vMonde, vN; varying vec2 vUv;
        float trait(float d, float l) { return smoothstep(l, l * 0.35, abs(d)); }
        float segment(vec2 p, vec2 a, vec2 b) { vec2 k = b - a; return length(p - a - k * clamp(dot(p - a, k) / dot(k, k), 0.0, 1.0)); }
        void main() {
          #ifdef DECHIREE
            // lambeaux : le bas se défait en pointes, puis tout s'effiloche quand le porteur tombe
            float lam = 0.55 * abs(fract(vUv.x * 6.0 + 0.2) - 0.5) + 0.5 * bruitSol(vec2(vUv.x * 46.0, vUv.y * 9.0)) * vUv.y;
            if (vUv.y > 1.0 - lam * 0.62 || bruitSol(vUv * vec2(30.0, 26.0)) < uDiss * 1.15 - 0.06) discard;
          #endif
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN);
          if (dot(n, v) < 0.0) n = -n;
          float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), t = 0.0;
          vec2 p = (vUv - vec2(0.5, 0.48)) * vec2(1.9, 1.0);
          if (uMotif > 0.5 && uMotif < 1.5) {                       // neurone : noyau et dendrites
            float r = length(p), a = atan(p.y, p.x);
            t = trait(r - 0.065, 0.014) + smoothstep(0.032, 0.018, r);
            float q = abs(mod(a + 0.2, 1.0472) - 0.5236), l = 0.19 + 0.06 * sin(a * 3.0);
            t += smoothstep(0.016, 0.005, q * r) * step(0.07, r) * step(r, l);
            t += smoothstep(0.020, 0.010, length(vec2(r - l - 0.015, q * r)));
          } else if (uMotif < 2.5 && uMotif > 1.5) {                // sillons du cortex
            float w = bruitSol(vUv * vec2(3.2, 4.0) + 3.0) + 0.5 * bruitSol(vUv * vec2(7.0, 8.0));
            t = trait(fract(w * 3.2) - 0.5, 0.085) * smoothstep(0.1, 0.35, vUv.y) * 0.75;
          } else if (uMotif < 3.5 && uMotif > 2.5) {                // constellation
            vec2 e[6]; e[0] = vec2(-.28, -.2); e[1] = vec2(-.08, -.1); e[2] = vec2(.06, .06); e[3] = vec2(.26, -.02); e[4] = vec2(.18, .26); e[5] = vec2(-.16, .24);
            for (int i = 0; i < 6; i++) t += smoothstep(0.030, 0.008, length(p - e[i])) * (0.8 + 0.4 * sin(uTemps * 2.0 + float(i) * 2.0));
            float s = min(min(segment(p, e[0], e[1]), segment(p, e[1], e[2])), min(segment(p, e[2], e[3]), min(segment(p, e[2], e[4]), segment(p, e[2], e[5]))));
            t += smoothstep(0.009, 0.003, s) * 0.5;
          } else if (uMotif > 3.5) {                                // influx qui descendent
            float c = vUv.x * 9.0, k = floor(c);
            t = trait(fract(c) - 0.5, 0.10) * (0.12 + exp(-5.0 * fract(h21(vec2(k, 3.0)) + uTemps * 0.45 - vUv.y * 0.8)));
          }
          // liseré lumineux, plus vif à l'ourlet
          float bord = smoothstep(0.035, 0.012, min(vUv.x, 1.0 - vUv.x)) * 0.5 + smoothstep(0.965, 0.988, vUv.y);
          vec3 tissu = uEtoffe * (0.34 + 0.18 * bruitSol(vUv * vec2(60.0, 70.0))) * (1.0 - 0.35 * vUv.y);
          vec3 c = tissu * (eclairer(n) + appoint(n, v) + lueurBraise(vMonde, n) * 1.5) * 0.55 + uEclat * fr * 0.06;
          c += uEclat * (t * 0.62 + bord * 0.6) * (0.85 + 0.15 * sin(uTemps * 1.8));
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.frustumCulled = false
  }

  habiller(etoffe: THREE.Color, eclat: THREE.Color, motif: string) {
    const u = this.mesh.material.uniforms
    u.uEtoffe.value.copy(etoffe)
    u.uEclat.value.copy(eclat)
    u.uMotif.value = MOTIFS.indexOf(motif)
  }

  /** Taille du porteur : les longueurs du tissu suivent. */
  tailler(e: number) {
    if (e === this.e) return
    const k = e / this.e
    for (const r of this.repos) { r[2] *= k; r[3] *= k }
    this.e = e
    this.reposer()
  }

  /** Ligne d'attache : un arc autour des épaules, ouvert devant. `degage` (0 à 1) ramène le bord droit vers la colonne :
      la cape ne tient plus que par l'épaule gauche et libère le bras qui porte l'arme. */
  private placer(degage: number) {
    if (degage === this.degage) return
    this.degage = degage
    for (let i = 0; i < C; i++) {
      const w = (THREE.MathUtils.lerp(-0.5, -0.1, degage) + (i / (C - 1)) * THREE.MathUtils.lerp(1, 0.6, degage)) * Math.PI * 1.42
      // collée au cou, la cape passe ensuite par-dessus les épaules
      this.attaches[i].set(Math.sin(w) * 0.27, 0.30 - Math.abs(Math.sin(w)) * 0.03, -Math.cos(w) * 0.23)
    }
  }

  /** Après une téléportation : le tissu repart au repos. */
  reposer() { this.neuf = true }

  /** @param buste os du torse @param bassin os des hanches @param portance 0 = au repos, 1 = plané, ailes ouvertes
      @param degage 1 = arme en main : bras droit libre, tissu plus sage */
  maj(dt: number, temps: number, buste: THREE.Object3D, bassin: THREE.Object3D, sol: (x: number, z: number) => number, portance: number, degage = 0) {
    const { p, q, t, a, b, vit } = this
    this.placer(degage)
    const droite = new THREE.Vector3().setFromMatrixColumn(buste.matrixWorld, 0).normalize()
    const dos = new THREE.Vector3().setFromMatrixColumn(buste.matrixWorld, 2).normalize().negate()
    for (let j = 0; j < L; j++) for (let i = 0; i < C; i++) {
      // s'écarte aussitôt du cou pour contourner les bras, puis s'évase jusqu'à l'ourlet
      t.copy(this.attaches[i])
      t.x *= 1 + 1.77 * Math.pow(j / (L - 1), 0.55)
      t.z *= 1 + Math.min(1, j / 3)
      t.applyMatrix4(buste.matrixWorld)
      t.y -= (j * LONG * this.e * 0.93) / (L - 1)
      t.toArray(this.drape, (j * C + i) * 3)
    }
    if (this.neuf) {
      p.set(this.drape)
      q.set(p)
      this.neuf = false
      this.avant.setFromMatrixPosition(bassin.matrixWorld)
      vit.set(0, 0, 0)
    }
    a.setFromMatrixPosition(buste.matrixWorld)
    b.setFromMatrixPosition(bassin.matrixWorld)
    if (dt > 1e-4) vit.lerp(t.copy(b).sub(this.avant).divideScalar(dt), 1 - Math.exp(-12 * dt))
    this.avant.copy(b)
    // axe du corps prolongé jusqu'aux genoux
    const axe = b.clone().sub(a)
    b.addScaledVector(axe, 0.75)
    axe.copy(b).sub(a)
    const long2 = axe.lengthSq()
    const e0 = new THREE.Vector3(0, 0.06, 0).applyMatrix4(buste.matrixWorld) // milieu des épaules
    // pente du sol dans le dos : le tissu glisse dessus au lieu d'être soulevé tout droit
    const ech = this.e, bx = a.x + dos.x * 0.5 * ech, bz = a.z + dos.z * 0.5 * ech
    const gx = (sol(bx + 0.4, bz) - sol(bx - 0.4, bz)) / 0.8, gz = (sol(bx, bz + 0.4) - sol(bx, bz - 0.4)) / 0.8, g2 = 1 + gx * gx + gz * gz

    for (let i = 0; i < C; i++) {
      const w = THREE.MathUtils.clamp(Math.atan2(this.attaches[i].x, -this.attaches[i].z), -1.5, 1.5), s = Math.sin(w), c = Math.cos(w)
      const x = droite.x * s + dos.x * c, z = droite.z * s + dos.z * c, n = Math.hypot(x, z) || 1
      this.cotes[i * 2] = x / n; this.cotes[i * 2 + 1] = z / n
    }

    const pas = Math.min(2, Math.max(1, Math.round(dt * 90)))
    const h = Math.min(dt, 0.04) / pas
    // en garde, un coup d'épaule ne doit pas rabattre la cape sur la tête : sa vitesse par rapport au corps est bornée
    const rappel = THREE.MathUtils.lerp(1.6 * (1 - portance), 3.2, degage) * h
    // Un virage sec ou un vol plané peut laisser la cape pliée, et rien ne l'ouvrirait plus. À l'arrêt, si elle est loin de son
    // drapé, elle y revient : ses liens cessent un instant de résister à la compression, sans quoi un pli ne se défait pas.
    const drape = this.drape, tour = dt > 1e-4 ? this.epaules.distanceTo(droite) / dt : 0
    this.epaules.copy(droite)
    if (portance > 0.3) this.vol = true
    if (portance > 0.3 || Math.hypot(vit.x, vit.z) > 2.5 || tour > 3) this.calme = this.depli = 0
    else {
      const avant = this.calme, delai = this.vol ? 0.05 : 0.6 // une seule vérification par arrêt
      this.calme += dt
      if (avant < delai && this.calme >= delai && this.depli <= 0) {
        let e = 0
        for (let i = C * 3; i < p.length; i++) e += (p[i] - drape[i]) ** 2
        if (e > 0.012 * C * (L - 1)) this.depli = DEPLI // plus de 11 cm d'écart en moyenne
        this.vol = false
      }
    }
    this.depli = Math.max(0, this.depli - dt)
    const pose = Math.min(1, this.depli * 4), raide = 1 - pose, lisse = 1 - Math.exp(-4 * pose * h)
    const borne = THREE.MathUtils.lerp(40, 2.4, degage) * h, vx = vit.x * h, vy = vit.y * h, vz = vit.z * h
    for (let e = 0; e < pas; e++) {
      const amorti = Math.pow(0.16, h * 2.4)
      for (let k = C; k < C * L; k++) {
        const i = k * 3, j = Math.floor(k / C), cote = (k % C) / (C - 1) - 0.5
        const vent = Math.sin(temps * 2.1 + j * 0.7 + cote * 3) * 0.9 + Math.sin(temps * 5.3 + cote * 9 + j) * (0.4 + portance * 3)
        const ax = dos.x * vent + droite.x * cote * portance * 30
        const az = dos.z * vent + droite.z * cote * portance * 30
        const ay = -9.5 * (1 - portance * 0.75)
        const x = p[i], y = p[i + 1], z = p[i + 2]
        let mx = x - q[i], my = y - q[i + 1], mz = z - q[i + 2]
        if (degage > 0.01) {
          const rx = mx - vx, ry = my - vy, rz = mz - vz, r = Math.hypot(rx, ry, rz)
          if (r > borne) { const f = borne / r; mx = vx + rx * f; my = vy + ry * f; mz = vz + rz * f }
        }
        p[i] += mx * amorti + ax * h * h
        p[i + 1] += my * amorti + ay * h * h
        p[i + 2] += mz * amorti + az * h * h
        q[i] = x; q[i + 1] = y; q[i + 2] = z
        // après une pirouette ou un vol plané, la cape peut rester enroulée ou pliée : chaque pan est ramené de son côté du corps
        const hx = this.cotes[(k % C) * 2], hz = this.cotes[(k % C) * 2 + 1]
        if ((p[i] - a.x) * hx + (p[i + 2] - a.z) * hz < 0.12 * ech) { p[i] += hx * rappel; p[i + 2] += hz * rappel }
        for (let c = i; c < i + 3; c++) { const d = (drape[c] - p[c]) * lisse; p[c] += d; q[c] += d } // sans élan : un glissement, pas un ressort
      }
      for (let i = 0; i < C; i++) t.copy(this.attaches[i]).applyMatrix4(buste.matrixWorld).toArray(p, i * 3)
      for (let it = 0; it < 4; it++) {
        for (const [m, n, r0, r1] of this.repos) {
          const i = m * 3, j = n * 3
          const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2]
          const d = Math.hypot(dx, dy, dz) || 1e-5
          const fixeM = m < C, fixeN = n < C
          if (fixeM && fixeN) continue
          let f = (d - r0 - (r1 - r0) * degage) / d
          if (f < 0) f *= raide
          const wm = fixeM ? 0 : fixeN ? 1 : 0.5, wn = 1 - wm
          p[i] += dx * f * wm; p[i + 1] += dy * f * wm; p[i + 2] += dz * f * wm
          p[j] -= dx * f * wn; p[j + 1] -= dy * f * wn; p[j + 2] -= dz * f * wn
        }
        for (let k = C; k < C * L; k++) {
          const i = k * 3
          // capsule du corps
          const u = Math.min(1, Math.max(0, ((p[i] - a.x) * axe.x + (p[i + 1] - a.y) * axe.y + (p[i + 2] - a.z) * axe.z) / long2))
          const cx = a.x + axe.x * u, cy = a.y + axe.y * u, cz = a.z + axe.z * u
          const dx = p[i] - cx, dy = p[i + 1] - cy, dz = p[i + 2] - cz, d = Math.hypot(dx, dy, dz) || 1e-5, R = 0.37 * ech
          const sx = p[i] - e0.x, sy = p[i + 1] - e0.y, sz = p[i + 2] - e0.z, w = Math.min(0.3 * ech, Math.max(-0.3 * ech, sx * droite.x + sy * droite.y + sz * droite.z)), tour = 0.21 * ech
          const ex = sx - droite.x * w, ey = sy - droite.y * w, ez = sz - droite.z * w, f = Math.hypot(ex, ey, ez) || 1e-5
          if (f < tour) { const g = tour / f - 1; p[i] += ex * g; p[i + 1] += ey * g; p[i + 2] += ez * g }
          if (d < R) { p[i] = cx + (dx / d) * R; p[i + 1] = cy + (dy / d) * R; p[i + 2] = cz + (dz / d) * R }
        }
      }
      for (let k = C; k < C * L; k++) {
        const i = k * 3, s = sol(p[i], p[i + 2]) + 0.04
        if (p[i + 1] < s) { const f = (s - p[i + 1]) / g2; p[i] -= gx * f; p[i + 1] += f; p[i + 2] -= gz * f }
      }
    }
    const g = this.mesh.geometry
    g.getAttribute('position').needsUpdate = true
    g.computeVertexNormals()
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
