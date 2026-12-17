/* Chaîne de rendu commune : scène anticrénelée, halo lumineux, puis conversion ACES en une seule passe.

   EffectComposer refond le halo dans la cible de la scène, ce qui oblige à résoudre l'anticrénelage
   deux fois par image (5 ms sur 23 en 1080p sur un GPU intégré). Ici la scène n'est résolue qu'une
   fois, le halo reste dans sa propre texture, et la dernière passe additionne les deux. */
import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

/** Le halo de Three.js, arrêté avant son mélange final avec la scène. */
class Halo extends UnrealBloomPass {
  constructor(taille: THREE.Vector2, force: number, rayon: number, seuil: number) {
    super(taille, force, rayon, seuil)
    // garde-fou : le flou étalerait un seul pixel invalide (NaN) en grand rectangle noir
    const m = this.materialHighPassFilter
    m.fragmentShader = m.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'clamp( texture2D( tDiffuse, vUv ), 0.0, 40.0 )')
  }
  calculer(r: THREE.WebGLRenderer, source: THREE.Texture): THREE.Texture {
    const passe = (m: THREE.ShaderMaterial, vers: THREE.WebGLRenderTarget) => {
      this.fsQuad.material = m
      r.setRenderTarget(vers)
      this.fsQuad.render(r)
      return vers.texture
    }
    // 1. les zones assez lumineuses
    const seuil = this.materialHighPassFilter.uniforms
    seuil.tDiffuse.value = source
    seuil.luminosityThreshold.value = this.threshold
    let entree = passe(this.materialHighPassFilter, this.renderTargetBright)
    // 2. flou gaussien, de plus en plus large
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms
      u.colorTexture.value = entree
      u.direction.value = HORIZONTAL
      u.colorTexture.value = passe(m, this.renderTargetsHorizontal[i])
      u.direction.value = VERTICAL
      entree = passe(m, this.renderTargetsVertical[i])
    }
    // 3. somme des cinq niveaux
    const c = this.compositeMaterial.uniforms
    c.bloomStrength.value = this.strength
    c.bloomRadius.value = this.radius
    c.bloomTintColors.value = this.bloomTintColors
    return passe(this.compositeMaterial, this.renderTargetsHorizontal[0])
  }
}

const HORIZONTAL = new THREE.Vector2(1, 0), VERTICAL = new THREE.Vector2(0, 1)

export class Chaine {
  readonly halo: Halo
  private cible: THREE.WebGLRenderTarget
  private sortie: FullScreenQuad
  private mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null }, tHalo: { value: null }, uHalo: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tScene, tHalo; uniform float uHalo; varying vec2 vUv;
      void main() {
        vec4 h = texture2D(tHalo, vUv);
        gl_FragColor = vec4(texture2D(tScene, vUv).rgb + h.rgb * h.a * uHalo, 1.0); // même somme que le mélange additif d'origine
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  })

  /** `echantillons` : anticrénelage matériel (0 pour s'en passer). */
  constructor(private r: THREE.WebGLRenderer, echantillons: number, force = 0.42, rayon = 0.6, seuil = 0.5) {
    this.cible = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: echantillons })
    this.halo = new Halo(new THREE.Vector2(4, 4), force, rayon, seuil)
    this.sortie = new FullScreenQuad(this.mat)
  }

  /** À appeler quand la fenêtre ou la résolution interne change. */
  taille() {
    const t = this.r.getDrawingBufferSize(new THREE.Vector2())
    this.cible.setSize(t.x, t.y)
    this.halo.setSize(t.x, t.y)
  }

  rendre(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.r, u = this.mat.uniforms
    r.setRenderTarget(this.cible)
    r.render(scene, camera)
    u.tScene.value = this.cible.texture
    u.uHalo.value = this.halo.enabled ? 1 : 0
    if (this.halo.enabled) u.tHalo.value = this.halo.calculer(r, this.cible.texture)
    r.setRenderTarget(null)
    this.sortie.render(r)
  }

  dispose() {
    this.cible.dispose()
    this.halo.dispose()
    this.mat.dispose()
  }
}
