/* Ciel profond calculé une seule fois dans une cubemap : coût nul ensuite. */
import * as THREE from 'three'

export const GLSL_BRUIT = /* glsl */`
  float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float bruit3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
    return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * bruit3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`

export function cuireCiel(renderer: THREE.WebGLRenderer, fragment: string, taille = 768): THREE.CubeTexture {
  const cible = new THREE.WebGLCubeRenderTarget(taille, { type: THREE.HalfFloatType, generateMipmaps: false })
  const scene = new THREE.Scene()
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; ${GLSL_BRUIT} void main() { vec3 d = normalize(vDir); vec3 c = vec3(0.0); ${fragment} gl_FragColor = vec4(c, 1.0); }`,
  })
  const geo = new THREE.SphereGeometry(10, 48, 32)
  scene.add(new THREE.Mesh(geo, mat))
  const tm = renderer.toneMapping
  renderer.toneMapping = THREE.NoToneMapping
  new THREE.CubeCamera(0.1, 100, cible).update(renderer, scene)
  renderer.toneMapping = tm
  geo.dispose(); mat.dispose()
  return cible.texture
}

/** Nébuleuse de la constellation : voiles indigo et sarcelle sur fond presque noir. */
export const CIEL_CONSTELLATION = /* glsl */`
  vec3 q = d * 2.2 + 3.7 * vec3(fbm(d * 1.7), fbm(d * 1.7 + 11.0), fbm(d * 1.7 + 23.0));
  float n = fbm(q), m = fbm(q * 1.9 + 4.0), k = d.y * 1.5 + 0.35 * (n - 0.5), bande = exp(-k * k * 3.0);
  c = vec3(0.0016, 0.0026, 0.0062);
  c += vec3(0.010, 0.020, 0.052) * smoothstep(0.42, 0.85, n) * (0.35 + bande);
  c += vec3(0.004, 0.040, 0.048) * pow(smoothstep(0.45, 0.82, m), 2.0) * bande;
  c += vec3(0.040, 0.010, 0.045) * pow(smoothstep(0.52, 0.85, fbm(q * 1.2 + 9.0)), 2.0) * bande;
  c *= 1.0 - 0.55 * smoothstep(0.5, 0.75, fbm(q * 2.6 + 17.0));`


/** Étoiles ponctuelles, toujours nettes quelle que soit la résolution. */
export function semerEtoiles(n = 3200, rayon = 1400, dessous = 1): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const pos = new Float32Array(n * 3), info = new Float32Array(n * 2), v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    v.randomDirection()
    if (v.y < 0) v.y *= dessous
    v.normalize().multiplyScalar(rayon).toArray(pos, i * 3)
    // beaucoup de faibles, quelques brillantes
    info.set([Math.pow(Math.random(), 7), Math.random()], i * 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 2))
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTemps: { value: 0 }, uPx: { value: 1 }, uForce: { value: 1 } },
    vertexShader: `attribute vec2 aInfo; uniform float uTemps, uPx; varying float vL; varying vec3 vC;
      void main() {
        vL = (0.22 + 0.95 * aInfo.x) * (0.82 + 0.18 * sin(uTemps * (0.6 + aInfo.y) + aInfo.y * 40.0));
        vC = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.86, 0.70), step(0.72, aInfo.y));
        gl_PointSize = (1.3 + 2.4 * aInfo.x) * uPx;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float uForce; varying float vL; varying vec3 vC;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * vL * uForce * max(0.0, 1.0 - d * d), 1.0); }`,
  }))
  pts.frustumCulled = false
  pts.renderOrder = -2
  return pts
}
