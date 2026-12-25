/* L'explorateur masqué : corps animé (KayKit, CC0) réhabillé par shader, masque lumineux, cape, traînée. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Cape } from './cape'
import { matObjet, GLSL_MONDE, NB_PAS, type UniformesMonde } from './commun'
import { ACCORD, CATALOGUE, type Apparence } from './progression'
import { CARRURES, TAILLES, type Vetement } from './tenue.ts'
import { ARMES, GRACE } from './aventure/regles'
import type { TypeArme } from './aventure/types.ts'
import type { General } from './aventure/types.ts'

/** Proportions : jambes et buste allongés, tête réduite, pour quitter l'allure « jouet ». */
const JAMBE = 1.5
const TETE = 0.64
const CARRURE = 0.84 // resserre le corps
const HANCHES = 0.41

export type Allure = 'repos' | 'marche' | 'course' | 'saut' | 'plane' | 'glisse'
const CLIPS: Record<Allure, string> = { repos: 'Idle', marche: 'Walking_A', course: 'Running_A', saut: 'Jump_Idle', plane: 'Jump_Idle', glisse: 'Jump_Idle' }

/** Gestes de combat (voir `geste`). */
export type Geste = 'lame1' | 'lame2' | 'lame3' | 'tourbillon' | 'sort' | 'floraison' | 'tir' | 'trait' | 'recharge' | 'esquiveAvant' | 'esquiveArriere' | 'esquiveGauche' | 'esquiveDroite' | 'touche' | 'boire' | 'parade' | 'plonge' | 'graceLame' | 'graceBaton' | 'graceArbalete' | 'eveil'

/** Pour chaque geste : l'animation, l'instant (dans l'animation) où elle démarre (`debut`, pour sauter l'attente), celui où le coup porte (`pic`,
    mesuré au maximum de vitesse de la pointe), celui où le mouvement utile s'achève (`fin`), et si le corps entier joue même en marchant.
    `impact` est lu dans les règles : le coup porte à l'instant que celles-ci annoncent. */
interface SpecGeste { clip: string; debut?: number; pic: number; fin: number; tout?: boolean; impact?: () => number }
const GESTES: Record<Geste, SpecGeste> = {
  lame1: { clip: '1H_Melee_Attack_Slice_Horizontal', debut: 0.12, pic: 0.27, fin: 0.5, impact: () => ARMES.lame.frappes[0].impact },
  lame2: { clip: '1H_Melee_Attack_Slice_Diagonal', debut: 0.28, pic: 0.43, fin: 0.62, impact: () => ARMES.lame.frappes[1].impact },
  lame3: { clip: '1H_Melee_Attack_Chop', debut: 0.3, pic: 0.6, fin: 0.85, impact: () => ARMES.lame.frappes[2].impact },
  tourbillon: { clip: '2H_Melee_Attack_Spinning', pic: 0.27, fin: 0.66, impact: () => ARMES.lame.pouvoir.impact },
  sort: { clip: '1H_Melee_Attack_Chop', debut: 0.26, pic: 0.56, fin: 0.85, impact: () => ARMES.baton.frappes[0].impact },
  floraison: { clip: 'Spellcast_Raise', pic: 0.3, fin: 0.9, impact: () => ARMES.baton.pouvoir.impact },
  tir: { clip: '2H_Ranged_Shoot', debut: 0.25, pic: 0.37, fin: 1, impact: () => ARMES.arbalete.frappes[0].impact },
  trait: { clip: '2H_Ranged_Shoot', pic: 0.37, fin: 1, impact: () => ARMES.arbalete.pouvoir.impact },
  recharge: { clip: '2H_Ranged_Reload', pic: 0, fin: 1.4 },
  esquiveAvant: { clip: 'Dodge_Forward', pic: 0, fin: 0.4, tout: true },
  esquiveArriere: { clip: 'Dodge_Backward', pic: 0, fin: 0.4, tout: true },
  esquiveGauche: { clip: 'Dodge_Left', pic: 0, fin: 0.4, tout: true },
  esquiveDroite: { clip: 'Dodge_Right', pic: 0, fin: 0.4, tout: true },
  touche: { clip: 'Hit_A', pic: 0, fin: 0.5 },
  boire: { clip: 'Use_Item', pic: 0, fin: 1.4 },
  parade: { clip: 'Blocking', pic: 0, fin: 0.6 },
  plonge: { clip: '2H_Melee_Attack_Chop', debut: 0.42, pic: 0.8, fin: 1.15, impact: () => 0.4 }, // l'arme reste haute, puis s'abat avec le corps
  graceLame: { clip: '1H_Melee_Attack_Stab', debut: 0.12, pic: 0.68, fin: 1.5, tout: true, impact: () => GRACE.impact },
  graceBaton: { clip: '2H_Melee_Attack_Chop', debut: 0.2, pic: 0.8, fin: 1.5, tout: true, impact: () => GRACE.impact },
  graceArbalete: { clip: '2H_Ranged_Shoot', pic: 0.37, fin: 1, tout: true, impact: () => GRACE.impact },
  eveil: { clip: 'Spellcast_Raise', debut: 0.1, pic: 0.5, fin: 1.3, impact: () => 0.2 },
}
/** Un corps qui n'est pas celui du joueur (les hérauts de Higgs) : sa taille, ses matières et son masque.
    Les matières doivent offrir les uniformes `map`, `uEtoffe` et `uEclat`. */
export interface OptionsCorps { echelle: number; corps: THREE.ShaderMaterial; masque: THREE.ShaderMaterial; visage: THREE.BufferGeometry; cacher?: RegExp } // `cacher` : pièces du modèle à ne pas montrer
/** Animation jouée sur mesure : `pic` (dans l'animation) tombe `impact` secondes après le départ. */
export interface Animation { duree: number; impact?: number; debut?: number; pic?: number; fin?: number; tout?: boolean; tenue?: boolean }

/** Os des jambes : ils gardent la marche pendant que le haut du corps frappe. */
const BAS = /^(hips|upperleg|lowerleg|foot|toes|root)/
const LOCO = ['Idle', '2H_Melee_Idle', 'Walking_A', 'Running_A', 'Jump_Idle']

/** Geste en cours : ses deux versions (corps entier, haut du corps seul) et sa chronologie. */
interface Jeu { plein: THREE.AnimationAction; haut: THREE.AnimationAction | null; e: number; duree: number; impact: number; debut: number; pic: number; fin: number; tout: boolean; tenue: boolean; supplante: number; env: number }

const chargeur = new GLTFLoader()
const BASE = `${import.meta.env.BASE_URL}sylve/`
let clips: Promise<THREE.AnimationClip[]> | null = null
let clipsCombat: Promise<THREE.AnimationClip[]> | null = null

/** Adapte les animations aux nouvelles proportions : seules les hanches gardent leur déplacement. */
const adapter = (g: { animations: THREE.AnimationClip[] }) => {
  for (const c of g.animations) {
    c.tracks = c.tracks.filter(t => !t.name.endsWith('.position') || t.name === 'hips.position')
    for (const t of c.tracks) if (t.name === 'hips.position') for (let i = 1; i < t.values.length; i += 3) t.values[i] *= JAMBE
  }
  return g.animations
}
function chargerClips() {
  return (clips ??= chargeur.loadAsync(BASE + 'animations.glb').then(adapter).catch(e => { clips = null; throw e })) // un échec ne doit pas rester en cache : l'ouverture suivante réessaie
}
/** Animations de combat : chargées à la demande, en mode Aventure seulement. */
function chargerCombat() {
  return (clipsCombat ??= chargeur.loadAsync(BASE + 'combat.glb').then(adapter).catch(e => { clipsCombat = null; throw e }))
}

const AXE_X = new THREE.Vector3(1, 0, 0)
const AXE_Y = new THREE.Vector3(0, 1, 0)
const AXE_Z = new THREE.Vector3(0, 0, 1)
const Q_TANGAGE = new THREE.Quaternion()
const Q_PARENT = new THREE.Quaternion()
const couleurDe = (k: keyof Apparence, id: string) => new THREE.Color(CATALOGUE[k].choix.find(c => c.id === id)?.couleur ?? '#ffffff')

/** Couleurs et formes choisies dans l'atelier, sans équipement. */
export function choisir(a: Apparence): Vetement {
  const c = (k: 'gants' | 'bottes' | 'teinteCape') => (a[k] === ACCORD ? CATALOGUE.etoffe.choix.find(c => c.id === a.etoffe) : CATALOGUE[k].choix.find(c => c.id === a[k]))?.couleur ?? '#26365c'
  return { cape: c('teinteCape'), gants: c('gants'), bottes: c('bottes'), masque: a.masque, motifCape: a.cape }
}
/** Repère gants, bottes, et ce qui reste sans motif (tête, cuisses) d'après les os qui tiennent chaque sommet : le modèle n'a qu'une matière. */
function decouper(m: THREE.SkinnedMesh) {
  const g = m.geometry, j = g.getAttribute('skinIndex'), w = g.getAttribute('skinWeight'), noms = m.skeleton.bones.map(b => b.name), part = new Float32Array(j.count * 3)
  const de = noms.map(n => (/^(wrist|hand)/.test(n) ? 0 : /^(foot|toes|lowerleg)/.test(n) ? 1 : /^(head|upperleg)/.test(n) ? 2 : -1))
  for (let i = 0; i < j.count; i++) for (let k = 0; k < 4; k++) { const p = de[j.getComponent(i, k)]; if (p >= 0) part[i * 3 + p] += w.getComponent(i, k) }
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 3))
}

export class Explorateur {
  readonly racine = new THREE.Group()
  readonly cape: Cape
  readonly trainee: Trainee
  readonly position = this.racine.position
  cap = 0
  private corps: THREE.Object3D | null = null
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private courante = ''
  private gesteBalade: { nom: string; fin: number } | null = null
  private mat: THREE.ShaderMaterial
  private matMasque: THREE.ShaderMaterial
  private matRigide: THREE.ShaderMaterial // jumelle de `mat` pour les pièces sans os
  private masque = new THREE.Group()
  private buste: THREE.Object3D | null = null
  private bassin: THREE.Object3D | null = null
  private carrure = CARRURE
  private silhouette = '' // silhouette réellement chargée
  private voulue = '' // dernier choix demandé : il gagne si plusieurs chargements se croisent
  private libre = false
  private formeMasque = ''
  private oeilRendu = false
  private oeilGaucheRendu = false
  private boucheRendue = false
  private mainDroiteRendue = false
  private mainGaucheRendue = false
  private oreilleGaucheRendue = false
  private oreilleDroiteRendue = false
  private mainsRendues: { d: THREE.Group | null; g: THREE.Group | null } = { d: null, g: null }
  private penche = 0
  private roulis = 0
  private dernierCap = 0
  private chemin = 0
  private pied = 1
  private iPas = 0
  private temps = 0
  // combat (voir `armer`)
  private armee = false
  private combatPret = false
  private jeux: Jeu[] = []
  private mouv = 0 // 0 à l'arrêt, 1 en mouvement : répartit un geste entre corps entier et haut du corps
  private poidsLoco = new Map<string, number>()
  private phaseLoco = new Map<string, number>()
  private rythmeLoco = new Map<string, number>()
  private vise = false
  private viseV = 0
  private tangage = 0
  private phaseVisee = 0
  private abattu = false
  private osMain: THREE.Object3D | null = null
  private osTronc: THREE.Object3D[] = []
  private osBras: THREE.Object3D | null = null
  private osPoignetGauche: THREE.Object3D | null = null
  private osPoignet: THREE.Object3D | null = null

  /** Pose d'attente en mode combat. */
  repos = CLIPS.repos
  /** Éveil du joueur : son corps s'illumine (0 à 1). */
  readonly eveil = { value: 0 }

  constructor(private u: UniformesMonde, private o: OptionsCorps | null = null) {
    this.cape = new Cape(u, o?.echelle ?? 1, !!o)
    this.trainee = new Trainee(u)
    this.racine.rotation.order = 'YXZ'
    if (o) this.racine.scale.setScalar(o.echelle)
    const uniforms = { ...u, map: { value: null as THREE.Texture | null }, uEtoffe: { value: new THREE.Color() }, uEclat: { value: new THREE.Color() }, uGants: { value: new THREE.Color() }, uBottes: { value: new THREE.Color() }, uMotif: { value: 0 }, uEveil: this.eveil }
    this.mat = o?.corps ?? new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        #include <skinning_pars_vertex>
        attribute vec3 aPart; varying vec3 vPart, vLoc; // part de gant, de botte et d'uni, d'après les os
        varying vec3 vMonde, vN; varying vec2 vUv;
        void main() {
          vPart = aPart; vLoc = position;
          vec3 objectNormal = normal, transformed = position;
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <skinning_vertex>
          vec4 m = modelMatrix * vec4(transformed, 1.0);
          vMonde = m.xyz; vN = mat3(modelMatrix) * objectNormal; vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * m;
        }`,
      fragmentShader: /* glsl */`
        ${GLSL_MONDE}
        uniform sampler2D map; uniform vec3 uEtoffe, uEclat, uGants, uBottes; uniform float uEveil, uMotif;
        varying vec3 vMonde, vN, vPart, vLoc; varying vec2 vUv;
        float fil(float x, float l) { float w = min(fwidth(x), 0.25); return smoothstep(l + w, l, abs(fract(x) - 0.5)); } // une ligne par unité
        void main() {
          vec3 t = texture2D(map, vUv).rgb, v = normalize(cameraPosition - vMonde), n = normalize(vN);
          if (dot(n, v) < 0.0) n = -n;
          float l = dot(t, vec3(0.3, 0.59, 0.11)), s = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b));
          // la texture d'origine ne sert plus qu'à distinguer étoffe, cuir et métal
          float gant = smoothstep(0.42, 0.58, vPart.x), botte = smoothstep(0.42, 0.58, vPart.y);
          vec3 etoffe = mix(mix(uEtoffe, uGants, gant), uBottes, botte);
          float teint = max(gant, botte) * step(0.01, distance(etoffe, uEtoffe)); // une pièce à sa propre couleur la montre même sur le métal
          vec3 c = mix(etoffe * (0.25 + (1.1 - 0.3 * teint) * l), vec3(0.13, 0.14, 0.17) * (0.4 + 1.4 * l), smoothstep(0.22, 0.02, s) * (0.7 - 0.6 * teint));
          c = mix(c, etoffe.gbr * (0.25 + 0.7 * l), smoothstep(0.25, 0.5, s) * 0.18);
          float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
          c = c * (eclairer(n) + appoint(n, v) + lueurBraise(vMonde, n) * 1.5) * 0.50 + uEclat * fr * 0.12 + vec3(0.5, 0.7, 1.0) * fr * max(0.0, dot(n, uLune)) * 0.5;
          #ifndef RIGIDE
          if (uMotif > 0.5) {
            float a = atan(vLoc.x, vLoc.z), m = 0.0;
            if (uMotif < 1.5) m = max(fil(vLoc.y * 2.6, 0.045), fil(vLoc.y * 2.6 - 0.14, 0.016));   // galons
            else if (uMotif < 2.5) { vec2 g = vec2(a * 1.273, vLoc.y * 2.4); m = max(fil(g.x + g.y, 0.035), fil(g.x - g.y, 0.035)); } // losanges
            else m = fil(a * 1.909 + 0.55 * bruitSol(vLoc.xy * vec2(3.0, 4.5)), 0.04);                    // nervures
            m *= (1.0 - gant) * (1.0 - botte) * smoothstep(0.5, 0.2, vPart.z);
            c = mix(c, uEclat * (0.22 + 0.30 * l), m * 0.6);
          }
          #endif
          // éveil : l'influx court sur tout le corps
          if (uEveil > 0.0) c += uEclat * uEveil * (fr * 1.5 + 0.35 * smoothstep(0.72, 1.0, bruitSol(vMonde.xz * 3.0 + vMonde.y * vec2(2.3, 5.1) - uTemps * vec2(0.6, 2.4))));
          gl_FragColor = vec4(brume(c, vMonde), 1.0);
        }`,
    })
    const { side, uniforms: communs, vertexShader, fragmentShader } = this.mat
    this.matRigide = new THREE.ShaderMaterial({ defines: { RIGIDE: '' }, side, uniforms: communs, vertexShader, fragmentShader }) // mêmes couleurs, même texture
    this.matMasque = o?.masque ?? new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...u, uEclat: uniforms.uEclat },
      vertexShader: 'attribute float aLum; varying float vLum; varying vec3 vMonde, vN, vLoc, vNl; void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz; vLoc = position; vNl = normal; vN = mat3(modelMatrix) * normal; vLum = aLum; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: `${GLSL_MONDE} uniform vec3 uEclat; varying float vLum; varying vec3 vMonde, vN, vLoc, vNl;
        void main() {
          vec3 v = normalize(cameraPosition - vMonde), n = normalize(vN), rien = vec3(0.0); if (dot(n, v) < 0.0) n = -n;
          // os patiné, gravé de fins replis
          float grave = repli(vLoc * 0.40 + 0.13, axes(normalize(vNl)), 0.0, rien).b;
          vec3 os = vec3(0.26, 0.25, 0.23) * (0.30 + 0.80 * grave) * (eclairer(n) + appoint(n, v) * 0.42 + lueurBraise(vMonde, n)) * 0.5 + uEclat * smoothstep(0.30, 0.06, grave) * 0.06 + uEclat * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0) * 0.2;
          gl_FragColor = vec4(brume(mix(os, uEclat * 1.15 + 0.06, vLum), vMonde), 1.0);
        }`,
    })
  }

  /** Objets à ajouter à chaque nouveau monde. */
  get objets() { return [this.racine, this.cape.mesh, this.trainee.ruban, this.trainee.grains] }

  /** Traits rendus à Mike, d'après les généraux repris. */
  restituer(repris: readonly General[]) {
    const a = (g: General) => repris.includes(g)
    const rendu = a('tocsin'), gauche = a('dilemme'), bouche = a('savant'), main = a('maitre'), oreille = a('oeil'), oreilleDroite = a('boucle'), mainGauche = a('fossoyeur')
    if (this.o || (this.oeilRendu === rendu && this.oeilGaucheRendu === gauche && this.boucheRendue === bouche && this.mainDroiteRendue === main && this.oreilleGaucheRendue === oreille && this.oreilleDroiteRendue === oreilleDroite && this.mainGaucheRendue === mainGauche)) return
    this.oeilRendu = rendu
    this.oeilGaucheRendu = gauche
    const visage = this.boucheRendue !== bouche || this.formeMasque
    this.boucheRendue = bouche
    this.mainDroiteRendue = main
    this.mainGaucheRendue = mainGauche
    this.oreilleGaucheRendue = oreille
    this.oreilleDroiteRendue = oreilleDroite
    if (visage && this.formeMasque) this.refaireMasque()
    this.actualiserMains()
  }

  private actualiserMains() {
    this.poserMain('d', this.mainDroiteRendue, this.osPoignet ?? this.osMain)
    this.poserMain('g', this.mainGaucheRendue, this.osPoignetGauche)
  }
  private poserMain(cote: 'd' | 'g', rendue: boolean, os: THREE.Object3D | null) {
    if (rendue && !this.mainsRendues[cote]) {
      const g = new THREE.Group(), sens = cote === 'd' ? 1 : -1 // la main gauche est le miroir de la droite
      const mat = matObjet(this.u, 0x8a5f40)
      mat.uniforms.uEclatJoueur = { value: new THREE.Color(0.7, 0.5, 0.35) } // sa propre lueur, cyan, verdirait la peau
      const piece = (w: number, l: number, r: number, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7).scale(w, l, r), mat)
        m.position.set(x * sens, y, z); g.add(m)
      }
      // le gant du modèle occupe y 0,03 → 0,26 et z -0,19 → 0,07 au-delà du poignet : la main le recouvre
      piece(0.145, 0.128, 0.142, 0.008, 0.14, -0.058)
      for (let i = 0; i < 4; i++) piece(0.034, 0.052, 0.115 - Math.abs(i - 1.5) * 0.012, -0.092 + i * 0.062, 0.235, -0.085)
      piece(0.05, 0.075, 0.062, 0.13, 0.11, -0.13)
      this.mainsRendues[cote] = g
    }
    const g = this.mainsRendues[cote]
    if (!g) return
    g.removeFromParent()
    if (rendue) os?.add(g)
  }

  private refaireMasque() {
    for (const m of this.masque.children) (m as THREE.Mesh).geometry.dispose()
    this.masque.clear()
    this.masque.add(new THREE.Mesh(this.o?.visage.clone() ?? formerMasque(this.formeMasque, this.oeilRendu, this.oeilGaucheRendu, this.boucheRendue, this.oreilleGaucheRendue, this.oreilleDroiteRendue), this.matMasque))
  }

  /** @param teintes couleurs hors catalogue (hérauts) */
  async habiller(a: Apparence, teintes?: { etoffe: THREE.Color; eclat: THREE.Color }, porte?: Vetement) {
    const etoffe = teintes?.etoffe ?? couleurDe('etoffe', a.etoffe), eclat = teintes?.eclat ?? couleurDe('eclat', a.eclat)
    this.mat.uniforms.uEtoffe.value.copy(etoffe)
    this.mat.uniforms.uEclat.value.copy(eclat)
    const v = porte ?? choisir(a), masque = v.masque
    if (!this.o) {
      this.mat.uniforms.uGants.value.set(v.gants)
      this.mat.uniforms.uBottes.value.set(v.bottes)
      this.mat.uniforms.uMotif.value = Math.max(0, CATALOGUE.motif.choix.findIndex(c => c.id === a.motif))
      const taille = TAILLES[a.taille] ?? 1
      this.racine.scale.setScalar(taille)
      this.cape.tailler(taille)
      this.carrure = CARRURE * (CARRURES[a.carrure] ?? 1)
      this.corps?.scale.set(this.carrure, 1.04, this.carrure)
    }
    this.u.uEclatJoueur.value.copy(eclat)
    this.cape.habiller(teintes ? etoffe : new THREE.Color(v.cape), eclat, v.motifCape)
    this.trainee.habiller(a.trainee, eclat)
    if (masque !== this.formeMasque) {
      this.formeMasque = masque
      this.refaireMasque()
    }
    this.voulue = a.silhouette
    if (a.silhouette === this.silhouette) return
    let gltf, anims
    try {
      ;[gltf, anims] = await Promise.all([chargeur.loadAsync(`${BASE}${a.silhouette}.glb`), chargerClips()])
    } catch (e) {
      if (this.voulue !== a.silhouette) return // un autre choix est passé devant : l'échec ne compte plus
      throw e
    }
    if (this.libre || this.voulue !== a.silhouette || this.silhouette === a.silhouette) return // un autre choix est passé devant, ou déjà posé
    this.silhouette = a.silhouette // posée seulement une fois chargée : un échec sera retenté
    this.retirerCorps()
    const corps = gltf.scene
    corps.traverse(o => {
      const m = o as THREE.SkinnedMesh
      if (!m.isMesh) return
      const src = m.material as THREE.MeshStandardMaterial
      if (src.map) this.mat.uniforms.map.value = src.map
      // chapeau et casque sont des pièces rigides posées sur la tête : même matière, mais compilée sans os
      m.material = m.isSkinnedMesh ? this.mat : this.matRigide
      if (m.isSkinnedMesh && !this.o) decouper(m)
      m.frustumCulled = false
      if (this.o?.cacher?.test(m.name)) m.visible = false
    })
    const os = (n: string) => corps.getObjectByName(n)
    for (const n of ['lowerlegl', 'lowerlegr', 'footl', 'footr']) { const o = os(n); if (o) o.position.y *= JAMBE }
    const hanches = os('hips')
    if (hanches) hanches.position.y = HANCHES * JAMBE
    os('head')?.scale.setScalar(TETE)
    os('head')?.add(this.masque)
    corps.scale.set(this.carrure, 1.04, this.carrure)
    this.buste = os('chest') ?? corps
    this.bassin = hanches ?? corps
    this.corps = corps
    this.racine.add(corps)
    this.mixer = new THREE.AnimationMixer(corps)
    this.actions.clear()
    this.clipsBalade = anims
    for (const c of anims) this.actions.set(c.name, this.mixer.clipAction(c))
    this.courante = ''
    this.gesteBalade = null
    this.osMain = os('handslotr') ?? null
    this.osBras = os('upperarmr') ?? null
    this.osPoignet = os('wristr') ?? null
    this.osPoignetGauche = os('wristl') ?? null
    this.actualiserMains()
    this.osTronc = ['spine', 'chest', 'head'].map(n => os(n)).filter((o): o is THREE.Object3D => !!o)
    this.jeux = []
    this.combatPret = false
    if (this.armee) this.preparerCombat()
    this.cape.reposer()
  }

  private retirerCorps() {
    if (!this.corps) return
    this.masque.removeFromParent()
    this.mixer?.stopAllAction()
    this.corps.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.geometry.dispose(); m.skeleton.dispose() } })
    this.racine.remove(this.corps)
    this.corps = null
    this.mainsRendues.d?.removeFromParent()
    this.mainsRendues.g?.removeFromParent()
    this.osMain = this.osBras = this.osPoignet = this.osPoignetGauche = null
    this.bruts.clear()
    this.osTronc = []
  }

  private jouer(nom: string, vitesse = 1, fondu = 0.18, boucle = true) {
    const a = this.actions.get(nom)
    if (!a) return
    a.timeScale = vitesse
    if (nom === this.courante) return
    const avant = this.actions.get(this.courante)
    a.reset()
    a.setLoop(boucle ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
    a.clampWhenFinished = !boucle
    a.fadeIn(fondu).play()
    avant?.fadeOut(fondu)
    this.courante = nom
  }

  /** Geste ponctuel (saluer, ramasser…), interrompu par tout déplacement. */
  faire(nom: string, vitesse = 1) {
    const c = this.actions.get(nom)?.getClip()
    if (!c) return
    if (this.armee && this.combatPret) { this.lancer(this.actions.get(nom)!, null, (c.duration - 0.1) / vitesse, 0, 0, 0, c.duration - 0.1, false); return }
    if (this.courante === nom) this.courante = ''
    this.jouer(nom, vitesse, 0.15, false)
    this.gesteBalade = { nom, fin: this.temps + c.duration / vitesse - 0.1 }
  }

  /* ── combat : armes en main, gestes, visée (rien de tout cela ne tourne en balade) ── */

  /** Charge les animations de combat à la demande et active les gestes ; `false` rend la balade telle quelle. */
  async armer(oui: boolean) {
    if (!oui) {
      if (!this.armee) return
      this.armee = false
      this.vise = false
      this.finCombat()
      return
    }
    this.armee = true
    const c = await chargerCombat().catch(e => { this.armee = false; throw e })
    if (!this.armee || this.libre) return
    this.combatClips = c
    if (this.mixer && !this.combatPret) this.preparerCombat()
  }
  /** Arme tirée : la cape glisse sur l'épaule gauche, le bras droit s'écarte et montre l'arme. */
  enGarde: TypeArme | null = null
  private posture: TypeArme | null = null
  private garde = 0
  private combatClips: THREE.AnimationClip[] | null = null
  private clipsBalade: THREE.AnimationClip[] = []

  /** Os `handslot.r` de la silhouette chargée : c'est là que l'arme est tenue. */
  get main() { return this.osMain }
  get enGeste() { return this.jeux.some(j => j.e < j.duree || j.tenue) }

  /** Crée les versions « haut du corps » et « jambes » des animations, pour la silhouette chargée. */
  private preparerCombat() {
    if (!this.mixer || !this.combatClips) return
    const m = this.mixer
    const garder = (c: THREE.AnimationClip, suffixe: string, test: (nom: string) => boolean) => new THREE.AnimationClip(c.name + suffixe, c.duration, c.tracks.filter(t => test(t.name)))
    for (const c of this.combatClips) {
      if (!this.actions.has(c.name)) this.actions.set(c.name, m.clipAction(c)) // 'Spellcast_Raise' existe déjà en balade
      this.actions.set(c.name + '#haut', m.clipAction(garder(c, '#haut', n => !BAS.test(n))))
    }
    for (const n of LOCO) { const c = this.actions.get(n)?.getClip(); if (c) this.actions.set(n + '#bas', m.clipAction(garder(c, '#bas', n => BAS.test(n)))) }
    // toutes les actions tournent en permanence, leur poids et leur temps sont réglés à la main chaque image
    m.stopAllAction()
    for (const a of this.actions.values()) { a.timeScale = 0; a.weight = 0; a.setLoop(THREE.LoopRepeat, Infinity); a.reset().play() }
    this.poidsLoco.clear(); this.phaseLoco.clear()
    this.courante = ''
    this.combatPret = true
  }

  /** Retour à la balade : les actions reprennent leur régime d'origine. */
  private finCombat() {
    this.defaireRetouches()
    this.jeux = []
    this.abattu = false
    this.combatPret = false
    if (!this.mixer) return
    // on repart des seules actions de la balade, comme à l'arrivée de la silhouette
    this.mixer.stopAllAction()
    for (const a of this.actions.values()) this.mixer.uncacheAction(a.getClip())
    this.actions.clear()
    for (const c of this.clipsBalade) this.actions.set(c.name, this.mixer.clipAction(c))
    this.courante = ''
  }

  private lancer(plein: THREE.AnimationAction, haut: THREE.AnimationAction | null, duree: number, impact: number, debut: number, pic: number, fin: number, tout: boolean, tenue = false) {
    for (const j of this.jeux) if (!j.supplante) j.supplante = 1e-6 // l'ancien geste s'efface pendant que le nouveau entre
    this.jeux.push({ plein, haut, e: 0, duree: Math.max(0.05, duree), impact, debut, pic, fin, tout, tenue, supplante: 0, env: 0 })
  }

  /** Joue un geste calé sur `duree` secondes : le coup porte à l'instant annoncé par les règles. */
  geste(nom: Geste, duree: number, impact?: number) {
    if (!this.combatPret || this.abattu) return
    const s = GESTES[nom], plein = this.actions.get(s.clip), haut = this.actions.get(s.clip + '#haut')
    if (!plein || !haut) return
    this.lancer(plein, s.tout ? null : haut, duree, s.impact ? Math.min(impact ?? s.impact(), duree * 0.9) : 0, s.debut ?? 0, s.pic, s.fin, !!s.tout)
  }
  /** Joue une animation sur mesure, sans passer par la table des gestes. */
  animer(clip: string, o: Animation) {
    const plein = this.actions.get(clip), haut = this.actions.get(clip + '#haut')
    if (!this.combatPret || this.abattu || !plein) return
    this.lancer(plein, o.tout ? null : haut ?? null, o.duree, o.impact ?? 0, o.debut ?? 0, o.pic ?? 0, o.fin ?? plein.getClip().duration, o.tout ?? !haut, o.tenue)
  }
  /** Arrête le geste en cours, même une pose tenue ou un corps à terre. */
  relacher() { this.abattu = false; for (const j of this.jeux) if (!j.supplante) j.supplante = 1e-6 }

  /** Haut du corps en visée ; `tangage` > 0 : le regard monte. */
  viser(oui: boolean, tangage: number) { this.vise = oui; this.tangage = tangage }

  /** Défaite : le corps tombe et reste à terre jusqu'à `relever`. */
  tomber() {
    const a = this.actions.get('Death_A'), h = this.actions.get('Death_A#haut')
    if (!this.combatPret || !a || !h) return
    this.abattu = false
    this.lancer(a, null, 0.7, 0, 0, 0, a.getClip().duration, true, true)
    this.abattu = true
  }
  /** Retour au portail : se relève. */
  relever() {
    const a = this.actions.get('Lie_StandUp')
    if (!this.combatPret || !a) return
    this.abattu = false
    this.lancer(a, null, 1.6, 0, 0, 0, 1.6, true)
  }

  /** Mélange des animations, image par image : marche et gestes sur des os différents, sans couper personne. */
  private majCombat(dt: number, allure: Allure, rythme: number) {
    const k = 1 - Math.exp(-12 * dt)
    this.mouv += ((allure === 'repos' ? 0 : 1) - this.mouv) * k
    this.viseV += ((this.vise ? 1 : 0) - this.viseV) * k

    // chronologie des gestes : temps réel -> temps d'animation, le pic de l'animation tombant sur l'impact
    let SF = 0, SH = 0
    for (const j of this.jeux) {
      j.e += dt
      const fond = j.tenue ? 1 : THREE.MathUtils.clamp((j.duree - j.e) / Math.min(0.16, j.duree * 0.35), 0, 1)
      const entree = Math.min(1, j.e / Math.min(0.07, j.duree * 0.3))
      if (j.supplante) j.supplante += dt
      j.env = Math.min(entree, fond) * (j.supplante ? Math.max(0, 1 - j.supplante / 0.09) : 1)
      const t = j.impact > 0
        ? (j.e < j.impact ? j.debut + (j.e / j.impact) * (j.pic - j.debut) : j.pic + ((j.e - j.impact) / Math.max(0.01, j.duree - j.impact)) * (j.fin - j.pic))
        : j.debut + (j.e / j.duree) * (j.fin - j.debut)
      const temps = Math.min(Math.max(t, 0), j.plein.getClip().duration - 1e-3)
      j.plein.time = temps
      if (j.haut) j.haut.time = temps
      const wf = j.env * (j.tout ? 1 : 1 - this.mouv) // sans version « haut », le geste s'efface dès qu'on marche
      const wh = j.haut && !j.tout ? j.env * this.mouv : 0
      j.plein.weight = wf
      if (j.haut) j.haut.weight = wh
      SF += wf; SH += wh
    }
    this.jeux = this.jeux.filter(j => j.env > 0 || (j.e < j.duree + 0.2 && !j.supplante) || j.tenue && !j.supplante || (j.supplante > 0 && j.supplante < 0.09))
    const env = Math.min(1, SF + SH), wa = this.viseV * (1 - env)
    const visee = this.actions.get('2H_Ranged_Aiming#haut')
    if (visee) {
      this.phaseVisee = (this.phaseVisee + dt) % Math.max(0.1, visee.getClip().duration - 0.05)
      visee.time = this.phaseVisee
      visee.weight = wa
    }

    // marche, course, saut : une version complète et une version des jambes seules
    const voulu = allure === 'repos' ? this.repos : CLIPS[allure], U = Math.min(1, SF + SH + wa)
    for (const nom of LOCO) {
      const a = this.actions.get(nom), b = this.actions.get(nom + '#bas')
      if (!a || !b) continue
      const cible = nom === voulu
      let w = this.poidsLoco.get(nom) ?? (nom === this.repos ? 1 : 0)
      if (cible) this.rythmeLoco.set(nom, rythme)
      if (cible && w < 0.003) this.phaseLoco.set(nom, 0)
      w += ((cible ? 1 : 0) - w) * (1 - Math.exp(-(allure === 'saut' ? 20 : 12) * dt))
      this.poidsLoco.set(nom, w)
      const d = a.getClip().duration, ph = ((this.phaseLoco.get(nom) ?? 0) + dt * (this.rythmeLoco.get(nom) ?? 1)) % d
      this.phaseLoco.set(nom, ph)
      a.time = b.time = ph
      a.weight = w * (1 - U)
      b.weight = w * (SH + wa)
    }
    this.defaireRetouches()
    this.mixer?.update(dt)

    // garde : vue de dos, une lame pointée droit devant serait invisible. Le bras s'écarte et l'arme se montre de profil.
    const g = this.garde * (1 - env) * (1 - this.viseV) * (1 - 0.5 * this.mouv)
    if (g > 0.01 && this.osBras && this.osPoignet) {
      if (this.posture === 'lame') { this.tournerOs(this.osBras, AXE_Y, -0.95 * g); this.tournerOs(this.osBras, AXE_Z, -0.3 * g) }
      if (this.posture === 'baton') { this.tournerOs(this.osBras, AXE_Z, -0.32 * g); this.tournerOs(this.osPoignet, AXE_X, -1.2 * g) }
    }
    // visée : le tronc suit la hauteur du regard
    if (this.viseV > 0.01 && this.osTronc.length) {
      const part = [0.3, 0.45, 0.25]
      // autour de l'axe du corps : le tireur se tient de profil, autour du sien il se plierait sur le côté
      const a = THREE.MathUtils.clamp(-this.tangage, -0.6, 0.6) * this.viseV
      this.osTronc.forEach((o, i) => this.tournerOs(o, AXE_X, a * (part[i] ?? 0.2)))
    }
  }

  /** Orientations laissées par l'animation, avant nos retouches. Le mélangeur n'écrit un os que si sa valeur change :
      sans remise à l'état d'avant, une pose immobile garderait la retouche et l'ajouterait à elle-même à chaque image. */
  private bruts = new Map<THREE.Object3D, THREE.Quaternion>()
  private defaireRetouches() { for (const [o, q] of this.bruts) o.quaternion.copy(q); this.bruts.clear() }

  /** Tourne un os autour d'un axe du corps, et non du sien. */
  private tournerOs(o: THREE.Object3D, axe: THREE.Vector3, angle: number) {
    if (!this.bruts.has(o)) this.bruts.set(o, o.quaternion.clone())
    Q_PARENT.identity()
    for (let p = o.parent; p && p !== this.racine; p = p.parent) Q_PARENT.premultiply(p.quaternion)
    o.quaternion.premultiply(Q_PARENT).premultiply(Q_TANGAGE.setFromAxisAngle(axe, angle)).premultiply(Q_PARENT.invert())
  }

  teleporter(p: THREE.Vector3, cap: number) {
    this.position.copy(p)
    this.cap = this.dernierCap = cap
    this.penche = this.roulis = 0
    this.cape.reposer()
    this.trainee.vider()
  }

  /** @param v vitesse réelle (m/s) */
  maj(dt: number, allure: Allure, v: THREE.Vector3, auSol: boolean, sol: (x: number, z: number) => number) {
    this.temps += dt
    const vh = Math.hypot(v.x, v.z)
    const pas = this.o?.echelle ?? 1, rythme = allure === 'marche' ? vh / (3.1 * pas) : allure === 'course' ? vh / (7.2 * pas) : 1
    const garde = this.garde + ((this.armee && this.enGarde && allure !== 'plane' ? 1 : 0) - this.garde) * (1 - Math.exp(-5 * dt))
    this.garde = garde < 0.002 ? 0 : garde > 0.998 ? 1 : garde
    if (this.enGarde) this.posture = this.enGarde
    if (this.armee && this.combatPret) this.majCombat(dt, allure, Math.max(0.5, rythme))
    else {
      if (this.gesteBalade && (allure !== 'repos' || this.temps > this.gesteBalade.fin)) this.gesteBalade = null
      if (!this.gesteBalade) this.jouer(CLIPS[allure], Math.max(0.5, rythme), allure === 'saut' ? 0.1 : 0.2)
      this.mixer?.update(dt)
    }

    // inclinaison : en avant en plané, sur le côté dans les virages
    const tourne = Math.atan2(Math.sin(this.cap - this.dernierCap), Math.cos(this.cap - this.dernierCap)) / Math.max(dt, 1e-3)
    this.dernierCap = this.cap
    const k = 1 - Math.exp(-7 * dt)
    const pencheVoulu = allure === 'plane' ? 1.02 : allure === 'glisse' ? 0.5 : Math.min(0.16, vh * 0.014)
    this.penche += (pencheVoulu - this.penche) * k
    this.roulis += (THREE.MathUtils.clamp(-tourne * 0.055 * Math.min(1, vh / 6), -0.45, 0.45) - this.roulis) * k
    this.racine.rotation.set(this.penche, this.cap, this.roulis)
    if (this.corps) this.corps.position.y = allure === 'plane' ? -0.5 * this.penche : 0 // pivote autour du bassin
    this.racine.updateMatrixWorld(true)

    // empreintes lumineuses
    if (auSol && vh > 0.6) {
      this.chemin += vh * dt
      const enjambee = vh > 5.5 ? 1.75 : 1.05
      if (this.chemin > enjambee) {
        this.chemin = 0
        this.pied = -this.pied
        const c = Math.cos(this.cap) * 0.16 * this.pied, s = -Math.sin(this.cap) * 0.16 * this.pied
        this.poserPas(this.position.x + c, this.position.z + s, this.position.y)
      }
    }
    if (this.buste && this.bassin) this.cape.maj(dt, this.temps, this.buste, this.bassin, sol, allure === 'plane' ? 1 : allure === 'glisse' ? 0.45 : 0, this.garde)
    this.trainee.maj(dt, this.temps, this.position, vh, allure)
  }

  poserPas(x: number, z: number, y: number) {
    this.u.uPas.value[this.iPas = (this.iPas + 1) % NB_PAS].set(x, z, y, this.u.uTemps.value)
  }

  dispose() {
    this.libre = true
    this.retirerCorps()
    for (const m of this.masque.children) (m as THREE.Mesh).geometry.dispose()
    this.mat.uniforms.map.value?.dispose()
    this.mat.dispose()
    this.matMasque.dispose(); this.matRigide.dispose()
    for (const g of [this.mainsRendues.d, this.mainsRendues.g]) {
      const meshes = (g?.children ?? []) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]
      meshes[0]?.material.dispose()
      for (const mesh of meshes) mesh.geometry.dispose()
    }
    this.mainsRendues = { d: null, g: null }
    this.cape.dispose()
    this.trainee.dispose()
  }
}

/* ── masques, dans le repère de l'os « head » (face vers +z, tête d'environ 1 unité) ── */
export function formerMasque(type: string, oeilRendu = false, oeilGauche = false, boucheRendue = false, oreilleRendue = false, oreilleDroiteRendue = false): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], lum: number[] = []
  const ajouter = (g: THREE.BufferGeometry, l: number) => {
    const s = g.index ? g.toNonIndexed() : g
    pos.push(...(s.getAttribute('position').array as Float32Array))
    nor.push(...(s.getAttribute('normal').array as Float32Array))
    lum.push(...new Array<number>(s.getAttribute('position').count).fill(l))
    g.dispose()
  }
  const tube = (pts: number[][], r: number, l: number, n = 12) =>
    ajouter(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...(p as [number, number, number])))), n, r, 5), l)
  const Y = 0.44 // hauteur des yeux
  // point de la coque du visage : bombée, orbites creusées, arête du nez
  const coque = (x: number, y: number): [number, number, number] => [x, Y + y,
    Math.sqrt(Math.max(0.03, 0.345 - x * x - y * y * 0.74)) + 0.045 * Math.exp(-((x / 0.055) ** 2)) * THREE.MathUtils.smoothstep(0.2 - y, 0, 0.3)
    - 0.05 * Math.exp(-(((Math.abs(x) - 0.2) / 0.11) ** 2 + ((y - 0.02) / 0.1) ** 2))
    + 0.1 * Math.exp(-((x / 0.11) ** 2 + ((y - 0.24) / 0.15) ** 2))] // le front passe devant la pointe du capuchon
  // contour propre à chaque animal (c, s = cosinus et sinus de l'angle)
  const CONTOURS: Record<string, (c: number, s: number) => [number, number]> = {
    hibou: (c, s) => [0.47 * c * (1 - 0.2 * Math.max(0, -s)), (s > 0 ? 0.36 : 0.47) * s - 0.11 * Math.exp(-(c * c) / 0.07) * Math.max(0, s)],
    cerf: (c, s) => [0.4 * c * (1 - 0.46 * Math.max(0, -s)), (s > 0 ? 0.38 : 0.54) * s],
    lune: (c, s) => [0.43 * c, 0.43 * s],
    renard: (c, s) => [0.48 * c * (1 - 0.66 * Math.max(0, -s)), (s > 0 ? 0.3 : 0.5) * s + 0.07 * c ** 4],
    couronne: (c, s) => { const a = Math.atan2(s, c), k = 0.44 / Math.cos(((a + Math.PI * 2.5) % (Math.PI / 3)) - Math.PI / 6); return [k * c * 0.92, k * s] },
  }
  const contour = (a: number) => (CONTOURS[type] ?? CONTOURS.lune)(Math.cos(a), Math.sin(a))
  {
    const N = 48, M = 8, v: number[] = [], ix: number[] = []
    for (let m = 0; m <= M; m++) for (let n = 0; n <= N; n++) {
      const [x, y] = contour((n / N) * Math.PI * 2), q = m / M
      v.push(...coque(x * q, y * q))
      if (m < M && n < N) { const k = m * (N + 1) + n; ix.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2) }
    }
    const plaque = new THREE.BufferGeometry()
    plaque.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    plaque.setIndex(ix)
    plaque.computeVertexNormals()
    ajouter(plaque, 0)
    tube(Array.from({ length: N + 1 }, (_, n) => coque(...contour((n / N) * Math.PI * 2))), 0.015, 0.7, 96) // liseré
  }
  const yeux = (rx: number, ry: number, ecart: number, pente = 0) => {
    for (const s of [1, -1]) {
      const x = s * ecart, z = coque(ecart, 0.02)[2]
      if (s < 0 ? oeilRendu : oeilGauche) {
        const forme = (w: number, h: number, p: number, relief: number) => new THREE.SphereGeometry(1, 14, 8)
          .scale(w, h, p).rotateY(s * ecart * 1.6).translate(x, Y + 0.02, z + relief)
        ajouter(forme(0.113, 0.063, 0.035, 0.020), 0)
        ajouter(forme(0.084, 0.044, 0.030, 0.047), 0.83)
        ajouter(forme(0.025, 0.037, 0.020, 0.072), 0)
        tube([[x + s * 0.095, Y + 0.08, z + 0.03], [x + s * 0.12, Y + 0.15, z + 0.025], [x + s * 0.145, Y + 0.19, z + 0.02]], 0.008, 0.35, 5)
      } else {
        ajouter(new THREE.SphereGeometry(1, 14, 8).scale(rx, ry, 0.03).rotateZ(s * pente).rotateY(s * ecart * 1.6).translate(x, Y + 0.02, z + 0.02), 1)
      }
    }
  }
  if (boucheRendue) {
    const bouche = (x: number, y: number, relief: number): [number, number, number] => {
      const [a, b, z] = coque(x, y)
      return [a, b, z + relief]
    }
    tube([bouche(-0.15, -0.22, 0.02), bouche(-0.055, -0.185, 0.047), bouche(0, -0.197, 0.054),
      bouche(0.055, -0.185, 0.047), bouche(0.15, -0.22, 0.02)], 0.014, 0.55)
    tube([bouche(-0.145, -0.23, 0.021), bouche(0, -0.251, 0.056), bouche(0.145, -0.23, 0.021)], 0.016, 0.3)
    tube([bouche(-0.135, -0.22, 0.038), bouche(0, -0.218, 0.064), bouche(0.135, -0.22, 0.038)], 0.012, 0)
  }
  for (const cote of [1, -1]) if (cote > 0 ? oreilleRendue : oreilleDroiteRendue) {
    // Bord externe, conque sombre et petit tragus de l’oreille gauche.
    ajouter(new THREE.SphereGeometry(1, 16, 10).scale(0.12, 0.165, 0.062).rotateZ(-0.2 * cote).translate(0.505 * cote, Y - 0.01, 0.285), 0.36)
    ajouter(new THREE.SphereGeometry(1, 12, 8).scale(0.071, 0.105, 0.024).rotateZ(-0.2 * cote).translate(0.521 * cote, Y - 0.008, 0.336), 0)
    tube([[0.467 * cote, Y - 0.094, 0.331], [0.484 * cote, Y - 0.025, 0.352], [0.476 * cote, Y + 0.04, 0.337]], 0.021, 0.39, 8)
  }
  if (type === 'hibou') {
    yeux(0.105, 0.105, 0.2)
    for (const s of [1, -1]) {
      ajouter(new THREE.TorusGeometry(0.15, 0.018, 5, 24).rotateY(s * 0.32).translate(s * 0.2, Y + 0.02, coque(0.2, 0.02)[2] + 0.035), 1)
      // aigrettes de plumes
      for (const [q, h] of [[0.34, 0.5], [0.44, 0.4], [0.5, 0.28]]) ajouter(new THREE.ConeGeometry(0.06, h, 4).scale(1, 1, 0.5).rotateX(-0.5).rotateZ(-s * (0.35 + q * 0.5)).translate(s * q, Y + 0.42 + h * 0.5, 0.14), 0)
    }
    ajouter(new THREE.ConeGeometry(0.055, 0.17, 4).rotateX(Math.PI).translate(0, Y - 0.12, 0.58), 0)
  } else if (type === 'cerf') {
    yeux(0.085, 0.045, 0.19, 0.25)
    for (const s of [1, -1]) {
      tube([[s * 0.2, Y + 0.36, 0.22], [s * 0.42, Y + 0.72, 0.04], [s * 0.5, Y + 1.08, -0.06], [s * 0.36, Y + 1.42, -0.08]], 0.034, 0)
      tube([[s * 0.42, Y + 0.72, 0.04], [s * 0.68, Y + 0.88, 0.1], [s * 0.76, Y + 1.12, 0.12]], 0.026, 0, 8)
      tube([[s * 0.5, Y + 1.05, -0.06], [s * 0.72, Y + 1.22, -0.1], [s * 0.74, Y + 1.42, -0.14]], 0.022, 0, 8)
      for (const p of [[0.36, 1.44, -0.08], [0.76, 1.14, 0.12], [0.74, 1.44, -0.14]]) ajouter(new THREE.SphereGeometry(0.052, 8, 6).translate(s * p[0], Y + p[1], p[2]), 1)
    }
  } else if (type === 'lune') {
    yeux(0.09, 0.034, 0.19, -0.18)
    // croissant couché au-dessus de la tête, visible de dos
    const pts = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1.12 + (i / 12) * 0.76); return [Math.cos(a) * 0.52, Y + 1.2 + Math.sin(a) * 0.52, -0.02] })
    tube(pts, 0.04, 1, 22)
    tube([[0, Y + 0.5, 0.06], [0, Y + 0.7, 0]], 0.03, 0, 3)
  } else if (type === 'renard') {
    yeux(0.1, 0.036, 0.19, 0.42)
    for (const s of [1, -1]) {
      ajouter(new THREE.ConeGeometry(0.15, 0.42, 4).rotateZ(-s * 0.3).translate(s * 0.34, Y + 0.64, 0.08), 0)
      ajouter(new THREE.ConeGeometry(0.075, 0.26, 4).rotateZ(-s * 0.3).translate(s * 0.34, Y + 0.6, 0.16), 1)
    }
    ajouter(new THREE.ConeGeometry(0.15, 0.36, 5).rotateX(Math.PI / 2 + 0.25).translate(0, Y - 0.14, 0.62), 0)
  } else {
    yeux(0.07, 0.07, 0.18)
    // couronne de prismes en lévitation
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      ajouter(new THREE.OctahedronGeometry(0.065).scale(1, i % 3 ? 2 : 3.2, 1).translate(Math.sin(a) * 0.5, Y + 0.82, Math.cos(a) * 0.5), 1)
    }
    ajouter(new THREE.TorusGeometry(0.5, 0.014, 4, 40).rotateX(Math.PI / 2).translate(0, Y + 0.7, 0), 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aLum', new THREE.Float32BufferAttribute(lum, 1))
  return g
}

/* ── traînée : ruban derrière les épaules et grains qui s'attardent ── */
const NR = 44
const NG = 130
class Trainee {
  readonly ruban: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly grains: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private hist: THREE.Vector3[] = []
  private force = 0
  private type = 'pollen'
  private iG = 0
  private reste = 0

  constructor(u: UniformesMonde) {
    const g = new THREE.BufferGeometry(), idx: number[] = []
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aT', new THREE.BufferAttribute(Float32Array.from({ length: NR * 4 }, (_, i) => (i % 2 ? ((i >> 1) % 2) * 2 - 1 : Math.floor(i / 4) / (NR - 1))), 2))
    for (let i = 0; i < NR - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.ruban = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color() }, uForce: { value: 0 } },
      vertexShader: 'attribute vec2 aT; varying vec2 vT; void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uForce; varying vec2 vT; void main() { float b = 1.0 - abs(vT.y); gl_FragColor = vec4(uC * b * b * pow(max(0.0, 1.0 - vT.x), 1.6) * smoothstep(0.0, 0.06, vT.x) * uForce, 1.0); }',
    }))
    this.ruban.frustumCulled = false
    const h = new THREE.BufferGeometry()
    h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NG * 3), 3).setUsage(THREE.DynamicDrawUsage))
    h.setAttribute('aNe', new THREE.BufferAttribute(new Float32Array(NG).fill(-99), 1).setUsage(THREE.DynamicDrawUsage))
    this.grains = new THREE.Points(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTemps: u.uTemps, uHauteur: u.uHauteur, uC: { value: new THREE.Color() } },
      vertexShader: 'attribute float aNe; uniform float uTemps, uHauteur; varying float vA; void main() { float a = (uTemps - aNe) / 2.6; vA = a < 1.0 ? (1.0 - a) * (1.0 - a) : 0.0; vec3 p = position + vec3(sin(aNe * 91.0 + a * 3.0), a * 1.6, cos(aNe * 57.0 + a * 3.0)) * 0.35 * a; vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = vA > 0.0 ? clamp(0.046 * uHauteur / max(0.5, -mv.z), 1.5, 0.015 * uHauteur) : 0.0; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4((uC + 0.15) * vA * pow(max(0.0, 1.0 - d), 2.0) * 0.7, 1.0); }',
    }))
    this.grains.frustumCulled = false
    this.ruban.renderOrder = this.grains.renderOrder = 7
  }

  habiller(type: string, c: THREE.Color) {
    this.type = type
    this.ruban.material.uniforms.uC.value.copy(c)
    this.grains.material.uniforms.uC.value.copy(c)
  }
  vider() { this.hist = [] }

  /** Gerbe de grains à un endroit donné (réveil d'une graine, atterrissage…). */
  eclat(p: THREE.Vector3, n: number, r = 0.6) {
    for (let i = 0; i < n; i++) this.semer(p.x + (Math.random() - 0.5) * r * 2, p.y + Math.random() * r, p.z + (Math.random() - 0.5) * r * 2)
  }
  private semer(x: number, y: number, z: number) {
    const g = this.grains.geometry, i = (this.iG = (this.iG + 1) % NG)
    g.getAttribute('position').setXYZ(i, x, y, z)
    g.getAttribute('aNe').setX(i, this.grains.material.uniforms.uTemps.value - Math.random() * 0.2)
    g.getAttribute('position').needsUpdate = g.getAttribute('aNe').needsUpdate = true
  }

  maj(dt: number, _temps: number, p: THREE.Vector3, v: number, allure: Allure) {
    const vif = allure === 'plane' || allure === 'glisse' ? 1 : THREE.MathUtils.smoothstep(v, 4.5, 8)
    const avecRuban = this.type === 'ruban' || this.type === 'comete'
    this.force += ((avecRuban ? vif : 0) - this.force) * Math.min(1, dt * 4)
    const t = new THREE.Vector3(p.x, p.y + 1.05, p.z)
    if (!this.hist.length) this.hist = Array.from({ length: NR }, () => t.clone())
    // un point tous les 25 cm environ, la tête suit en continu
    if (this.hist[1].distanceTo(t) > 0.25) { const f = this.hist.pop()!; this.hist.unshift(f.copy(t)) } else this.hist[0].copy(t)
    this.ruban.visible = this.force > 0.01
    if (this.ruban.visible) {
      this.ruban.material.uniforms.uForce.value = this.force * 0.65
      const a = this.ruban.geometry.getAttribute('position')
      for (let i = 0; i < NR; i++) { const q = this.hist[i], l = 0.11 * (1 - i / NR) + 0.02; a.setXYZ(i * 2, q.x, q.y - l, q.z); a.setXYZ(i * 2 + 1, q.x, q.y + l, q.z) }
      a.needsUpdate = true
    }
    if (this.type === 'pollen' || this.type === 'comete') {
      this.reste += dt * vif * 34
      for (; this.reste > 1; this.reste--) this.semer(p.x + (Math.random() - 0.5) * 0.5, p.y + Math.random() * 1.3, p.z + (Math.random() - 0.5) * 0.5)
    }
  }

  dispose() { for (const o of [this.ruban, this.grains]) { o.geometry.dispose(); o.material.dispose() } }
}
