/* Cerveau anatomique : lecture de cerveau.bin (voir scripts/bake-cerveau.mjs) et matière du cortex. */
import * as THREE from 'three'

interface Bloc { o: number; n: number }
interface Meta { echelle: number; niveaux: { pos: Bloc; nor: Bloc; teinte: Bloc; idx: Bloc; large: boolean }[]; regions: Record<string, Bloc> }

export interface Anatomie {
  /** [fin, léger] */
  geometries: THREE.BufferGeometry[]
  /** points intérieurs par région, x/y/z à la suite, les premiers étant toujours bien répartis */
  regions: Map<string, Float32Array>
}

export async function chargerAnatomie(url = `${import.meta.env.BASE_URL}cerveau.bin`): Promise<Anatomie> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} sur ${url}`)
  const buf = await res.arrayBuffer()
  const taille = new DataView(buf).getUint32(0, true)
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, taille))) as Meta
  const base = 4 + taille
  const geometries = meta.niveaux.map(n => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(buf, base + n.pos.o, n.pos.n), 4, true))
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + n.nor.o, n.nor.n), 4, true))
    g.setAttribute('aTeinte', new THREE.BufferAttribute(new Uint8Array(buf, base + n.teinte.o, n.teinte.n), 4, true))
    g.setIndex(new THREE.BufferAttribute(n.large ? new Uint32Array(buf, base + n.idx.o, n.idx.n) : new Uint16Array(buf, base + n.idx.o, n.idx.n), 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1)
    return g
  })
  const regions = new Map<string, Float32Array>()
  for (const [nom, b] of Object.entries(meta.regions)) {
    regions.set(nom, Float32Array.from(new Int16Array(buf, base + b.o, b.n), v => (v / 32767) * meta.echelle))
  }
  return { geometries, regions }
}

const ECHELLE = '1.1' // même valeur que dans le script de fabrication
const VERT = /* glsl */`
  attribute vec4 aTeinte;
  varying vec3 vN, vV, vP; varying vec4 vTeinte;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position.xyz * ${ECHELLE}, 1.0);
    vN = normalMatrix * normal.xyz; vV = mv.xyz; vP = position.xyz; vTeinte = aTeinte;
    gl_Position = projectionMatrix * mv;
  }`

/** Passe de profondeur seule : évite de voir les plis arrière à travers les plis avant. */
export const matProfondeur = () => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false })

export function matCortex(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uOpacite, uTemps, uClair, uVoile, uEchelle, uEveil;
      varying vec3 vN, vV, vP; varying vec4 vTeinte;
      void main() {
        vec3 n = vN / max(length(vN), 1e-4), v = normalize(-vV);
        float face = min(1.0, abs(dot(n, v))), fr = pow(1.0 - face, 2.4), g = clamp(vTeinte.a, 0.0, 1.0);
        vec3 teinte = pow(max(vTeinte.rgb, 0.0), vec3(2.2));                 // sRGB → linéaire
        float cle = max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.5)))), contre = max(0.0, dot(n, normalize(vec3(0.8, -0.1, -0.55))));
        float spec = pow(max(0.0, dot(reflect(-normalize(vec3(-0.45, 0.75, 0.5)), n), v)), 26.0);
        // onde lente d'activité qui parcourt le cortex d'avant en arrière
        float o1 = fract(vP.z * 0.42 - uTemps * 0.045 + vP.y * 0.12) - 0.5, onde = exp(-o1 * o1 * 130.0);
        vec3 chair = mix(vec3(0.022, 0.044, 0.095), teinte * 0.26, 0.60);
        vec3 c = chair * (0.20 + 1.05 * cle + 0.45 * contre) * (1.0 - 0.72 * g);
        c += teinte * fr * (0.75 + 0.5 * onde) * (1.0 - 0.55 * g);
        c += teinte * onde * g * 0.55 * uEveil;                    // les sillons s'allument au passage
        c += vec3(0.55, 0.75, 1.0) * spec * 0.14 * (1.0 - g);
        float a = clamp(0.22 + 0.66 * fr + 0.22 * g, 0.0, 1.0);
        // en plongée, la paroi proche de la caméra s'efface
        float pres = smoothstep(0.25, 1.25, -vV.z / uEchelle);
        float o = uOpacite * uVoile * pres;
        if (uClair > 0.5) {
          vec3 cc = mix(vec3(0.82, 0.86, 0.92), max(vTeinte.rgb, 0.0), 0.42) * (0.62 + 0.42 * cle) * (1.0 - 0.34 * g);
          gl_FragColor = vec4(pow(cc, vec3(2.2)) * a * o, a * o * 0.9);
        } else gl_FragColor = vec4(c * o, a * o * 0.82);
        gl_FragColor = clamp(gl_FragColor, 0.0, 40.0); // un seul NaN suffirait à noircir l'écran via le bloom
      }`,
    uniforms: { uOpacite: { value: 1 }, uTemps: { value: 0 }, uClair: { value: 0 }, uVoile: { value: 1 }, uEchelle: { value: 1 }, uEveil: { value: 1 } },
    transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}
