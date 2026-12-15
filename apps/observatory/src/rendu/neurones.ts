/* Matière des neurones : petites sphères simulées dans un point, avec halo et décharges. */
import * as THREE from 'three'

const VERT = /* glsl */`
  attribute vec3 aCoul;
  attribute float aTaille, aPhase, aId, aAge, aVisible;
  uniform float uTemps, uSel, uSurvol, uTaille, uRecent, uHauteur, uEchelle;
  varying vec3 vCoul;
  varying float vSel, vSurvol, vRecent, vEclat;
  void main() {
    vCoul = aCoul;
    vRecent = step(aAge, 24.0);
    vSel = 1.0 - step(0.5, abs(aId - uSel));
    vSurvol = 1.0 - step(0.5, abs(aId - uSurvol));
    // décharge brève et irrégulière plutôt qu'un clignotement permanent
    float d = pow(max(0.0, sin(uTemps * 0.55 + aPhase * 6.2831) * sin(uTemps * 0.83 + aPhase * 17.0)), 9.0);
    vEclat = d + uRecent * vRecent * (0.5 + 0.5 * sin(uTemps * 3.4 + aPhase * 6.28));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float t = aTaille * uTaille * uEchelle * (1.0 + 0.25 * vEclat + vSel * 1.1 + vSurvol * 0.6);
    gl_PointSize = clamp(t * uHauteur * projectionMatrix[1][1] / -mv.z, 1.6, 90.0);
    gl_Position = projectionMatrix * mv;
    if (aVisible < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`

const FRAG = /* glsl */`
  varying vec3 vCoul;
  varying float vSel, vSurvol, vRecent, vEclat;
  uniform float uVoile, uRecent, uClair;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    // sphère simulée au centre (rayon 0.42), halo autour
    float s = d / 0.42, corps = 1.0 - smoothstep(0.86, 1.0, s);
    vec3 n = vec3(p.x / 0.42, -p.y / 0.42, clamp(sqrt(max(0.0, 1.0 - s * s)), 0.0, 1.0));
    float lum = 0.34 + 0.72 * max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.6))));
    float spec = pow(max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.85)))), 22.0);
    vec3 base = mix(vCoul, vec3(1.0, 0.62, 0.22), uRecent * vRecent * 0.45);
    float fort = max(vSel, vSurvol * 0.7);
    float att = mix(1.0, mix(0.12, 1.0, max(vRecent, vSel)), uRecent) * uVoile;
    vec3 c = base * lum * (1.0 + 1.3 * vEclat + fort) + spec * 0.28 + base * pow(1.0 - n.z, 2.0) * 0.5;
    float halo = pow(1.0 - d, 2.6) * (0.16 + 0.55 * vEclat + 0.8 * fort);
    float anneau = smoothstep(0.07, 0.0, abs(d - 0.78)) * fort;
    if (uClair > 0.5) {
      float a = clamp(corps + halo * 0.6 + anneau, 0.0, 1.0) * att;
      gl_FragColor = vec4(base * (0.25 + 0.5 * lum) * a, a);
    } else {
      gl_FragColor = vec4((c * corps + base * halo * 1.4 + (base + 0.4) * anneau) * att, corps * att * 0.92);
    }
    gl_FragColor = clamp(gl_FragColor, 0.0, 40.0); // un seul NaN suffirait à noircir l'écran via le bloom
  }`

export const matNeurones = () => new THREE.ShaderMaterial({
  vertexShader: VERT,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  depthTest: false,
  // prémultiplié : le corps occulte, le halo s'ajoute
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: {
    uTemps: { value: 0 }, uSel: { value: -1 }, uSurvol: { value: -1 }, uVoile: { value: 1 }, uTaille: { value: 1 },
    uRecent: { value: 0 }, uClair: { value: 0 }, uHauteur: { value: 800 }, uEchelle: { value: 1 },
  },
})
