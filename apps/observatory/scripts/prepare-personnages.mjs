// Fabrique les modèles 3D de la Sylve à partir du pack « KayKit Adventurers » (CC0).
//
// Sorties, dans public/sylve/ :
//   rodeur.glb, mage.glb, gardien.glb, nomade.glb  corps seuls (sans armes, capes ni chapeaux), poids allégés
//   animations.glb                                 les animations de la balade (marche, course, saut…)
//   combat.glb                                     les animations de combat, chargées seulement en mode Aventure
//   armes.glb                                      les armes, dessinées ici (le pack n'en fournit que des jouets) :
//                                                  position, normale, _MATIERE (0 métal, 1 bois) et _LUM (0 à 1 :
//                                                  ce qui brille de la couleur d'éclat du joueur), sans texture
//
// Installation, une fois, hors du dépôt (aucune dépendance n'est ajoutée au projet) :
//   mkdir outils && cd outils && npm init -y && npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
// Lancement, depuis apps/observatory (le dossier du pack contient Barbarian.glb, Knight.glb, Mage.glb, Rogue_Hooded.glb) :
//   OUTILS=<chemin du dossier outils> node scripts/prepare-personnages.mjs <dossier du pack> [dossier de sortie]
// Un fichier n'est réécrit que si son contenu change : relancer le script ne fait rien de plus si tout est à jour.
import { createRequire } from 'node:module'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import * as THREE from 'three' // seulement ses constructeurs de formes : aucun écran n'est nécessaire

const [,, entree, sortie = 'public/sylve'] = process.argv
if (!entree || !process.env.OUTILS) { console.error('usage : OUTILS=<dossier outils> node scripts/prepare-personnages.mjs <dossier du pack> [sortie]'); process.exit(1) }
const req = createRequire(join(resolve(process.env.OUTILS), 'x.js'))
const { NodeIO, Document } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { prune, dedup, resample, quantize } = req('@gltf-transform/functions')
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
mkdirSync(sortie, { recursive: true })

/** Écrit le fichier seulement s'il diffère de l'existant. */
async function ecrire(doc, nom) {
  const bin = Buffer.from(await io.writeBinary(doc)), chemin = join(sortie, nom)
  const pareil = existsSync(chemin) && readFileSync(chemin).equals(bin)
  if (!pareil) writeFileSync(chemin, bin)
  console.log(`${nom.padEnd(16)} ${(bin.length / 1024).toFixed(0).padStart(5)} Ko  ${pareil ? 'inchangé' : 'écrit'}`)
}
const jette = a => { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose() }

/* ── 1. corps : on garde la peau, on retire armes, capes et chapeaux (la Sylve les redessine) ── */
const GARDE = /_(Arm(Left|Right)|Body|Head|Head_Hooded|Leg(Left|Right)|Hat|Helmet)$/
for (const [src, dst] of [['Rogue_Hooded', 'rodeur'], ['Mage', 'mage'], ['Knight', 'gardien'], ['Barbarian', 'nomade']]) {
  const doc = await io.read(`${entree}/${src}.glb`)
  for (const n of doc.getRoot().listNodes()) if (n.getMesh() && !GARDE.test(n.getName())) n.setMesh(null)
  for (const a of doc.getRoot().listAnimations()) jette(a)
  await doc.transform(prune({ keepLeaves: true }), dedup(), quantize({ quantizeWeight: 8 }))
  await ecrire(doc, `${dst}.glb`)
}

/* ── 2. animations : le squelette est le même pour les quatre personnages, on lit celui du rôdeur ── */
const BALADE = ['Idle', 'Walking_A', 'Running_A', 'Running_B', 'Jump_Start', 'Jump_Idle', 'Jump_Land', 'Interact', 'Cheer', 'Sit_Floor_Down', 'Sit_Floor_Idle', 'Spellcast_Raise', 'PickUp']
const COMBAT = [
  '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', // attaques à une main
  '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spinning', '2H_Melee_Attack_Spin', '2H_Melee_Idle', // deux mains, tourbillon
  '2H_Ranged_Aiming', '2H_Ranged_Shoot', '2H_Ranged_Shooting', '2H_Ranged_Reload', // arbalète
  'Spellcast_Shoot', 'Spellcast_Long', 'Spellcast_Raise', 'Spellcasting', // sorts
  'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', // esquives
  'Hit_A', 'Hit_B', 'Death_A', 'Death_A_Pose', 'Lie_StandUp', // coup reçu, chute, relevé
  'Blocking', 'Use_Item', // garde, objet utilisé
]
/** Animations d'un fichier : seules celles de `liste` restent, sans échelle (le moteur règle les proportions) ni cibles d'IK (inutiles : la pose est déjà cuite sur les os). */
async function animations(liste, nom, sansIK) {
  const doc = await io.read(`${entree}/Rogue_Hooded.glb`)
  for (const n of doc.getRoot().listNodes()) { n.setMesh(null); n.setSkin(null) }
  for (const a of doc.getRoot().listAnimations()) {
    if (!liste.includes(a.getName())) { jette(a); continue }
    for (const c of a.listChannels()) if (c.getTargetPath() === 'scale' || (sansIK && /IK|control-/.test(c.getTargetNode().getName()))) c.dispose()
  }
  await doc.transform(prune({ keepLeaves: true }), resample(), dedup())
  await ecrire(doc, nom)
}
await animations(BALADE, 'animations.glb', false)
await animations(COMBAT, 'combat.glb', true)

/* ── 3. armes : formes dessinées ici, dans le repère de l'os de la main (la prise est à l'origine) ── */
// Chaque arme est d'abord dessinée dans le repère de la pièce d'origine du pack (lame le long de +y, arbalète vers +z),
// puis placée comme le pack la plaçait dans la main : on retrouve ainsi la bonne orientation sans rien deviner.
const pos = [], nor = [], mat = [], lum = []
let pieces = null
const debut = () => { pos.length = nor.length = mat.length = lum.length = 0 }
/** Ajoute une forme : matière (0 métal, 1 bois), éclat (0 à 1, un nombre ou une valeur par sommet), facettes ou lissé. */
function forme(g, m, l = 0, facettes = true, place = null) {
  g = g.index ? g.toNonIndexed() : g
  if (place) g.applyMatrix4(place)
  if (facettes) g.computeVertexNormals()
  const n = g.getAttribute('position').count
  pos.push(...g.getAttribute('position').array); nor.push(...g.getAttribute('normal').array)
  for (let i = 0; i < n; i++) { mat.push(m); lum.push(l === 'el' ? g.getAttribute('el').getX(i) : typeof l === 'function' ? l(g.getAttribute('position'), i) : l) }
  g.dispose()
}
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const tube = (pts, r, n = 16, seg = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), n, r, seg)
/** Lame effilée : sections à huit sommets, un chanfrein brillant de chaque côté du fil (1 sur le tranchant, 0 sur la face) ;
    chaque station est [y, demi-largeur, demi-épaisseur, éclat du tranchant]. */
function lame(stations) {
  const v = [], el = [], idx = [], N = 8
  for (const [y, hw, ht, e] of stations) {
    for (const [x, z, l] of [[-1, 0, 1], [-0.62, 0.9, 0], [0, 1, 0], [0.62, 0.9, 0], [1, 0, 1], [0.62, -0.9, 0], [0, -1, 0], [-0.62, -0.9, 0]]) { v.push(x * hw, y, z * ht); el.push(l * e) }
  }
  for (let s = 0; s < stations.length - 1; s++) for (let k = 0; k < N; k++) { const a = s * N + k, b = s * N + (k + 1) % N; idx.push(a, a + N, b, b, a + N, b + N) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx)
  g.setAttribute('el', new THREE.Float32BufferAttribute(el, 1))
  return g
}
const piecesArme = {}
function arme(nom, dessiner, place, pointe, tranchant) {
  debut(); dessiner()
  const m = place
  // pose dans la main : positions et normales
  for (let i = 0; i < pos.length; i += 3) { const p = V(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(m); pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z }
  const r = new THREE.Matrix3().setFromMatrix4(m)
  for (let i = 0; i < nor.length; i += 3) { const p = V(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(r).normalize(); nor[i] = p.x; nor[i + 1] = p.y; nor[i + 2] = p.z }
  piecesArme[nom] = { pos: [...pos], nor: [...nor], mat: [...mat], lum: [...lum], pointe: V(...pointe).applyMatrix4(m).toArray(), tranchant: tranchant?.map(t => V(...t).applyMatrix4(m).toArray()) }
}
const poseDe = (t, rotY) => new THREE.Matrix4().makeTranslation(...t).multiply(new THREE.Matrix4().makeRotationY(rotY))

// Lame : longue, fine, à double tranchant lumineux ; garde en croissant ; poignée enroulée ; gemme au pommeau
arme('lame', () => {
  const st = [[0.26, 0.05, 0.013, 1], [0.34, 0.056, 0.015, 1], [1.2, 0.043, 0.012, 1], [1.5, 0.03, 0.009, 1], [1.72, 0, 0, 1]]
  const g = lame(st)
  forme(g, 0, 'el')
  forme(tube([[-0.2, 0.2, 0], [-0.1, 0.25, 0], [0, 0.265, 0], [0.1, 0.25, 0], [0.2, 0.2, 0]], 0.017, 14), 0, 0, false)
  forme(new THREE.OctahedronGeometry(0.03).scale(1, 1.6, 1).translate(0, 0.27, 0), 0, 0.9)
  forme(new THREE.CylinderGeometry(0.02, 0.024, 0.46, 7).translate(0, 0, 0), 1, 0, false)
  for (const y of [-0.12, 0, 0.12]) forme(new THREE.TorusGeometry(0.024, 0.006, 4, 7).rotateX(Math.PI / 2).translate(0, y, 0), 0, 0, false)
  forme(new THREE.OctahedronGeometry(0.045).translate(0, -0.27, 0), 0, 0.95)
}, poseDe([0, 0.033, 0], Math.PI), [0, 1.72, 0], [[0, 0.34, 0], [0, 1.72, 0]])

// Bâton : bois noueux, cime en trois griffes qui retiennent un cristal
arme('baton', () => {
  forme(tube([[0, -0.9, 0], [0.025, -0.4, 0.02], [-0.02, 0.3, -0.02], [0.015, 0.95, 0]], 0.03, 28), 1, 0, false)
  forme(new THREE.ConeGeometry(0.03, 0.14, 6).rotateX(Math.PI).translate(0, -0.97, 0), 0, 0.7)
  for (const y of [-0.5, 0.05, 0.62]) forme(new THREE.TorusGeometry(0.036, 0.009, 4, 8).rotateX(Math.PI / 2).translate(0, y, 0), 0, 0, false)
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + 0.5, c = Math.cos(a), s = Math.sin(a)
    forme(tube([[0.01, 0.92, 0], [c * 0.11, 1.04, s * 0.11], [c * 0.13, 1.2, s * 0.13], [c * 0.06, 1.32, s * 0.06]], 0.018, 12), 1, 0, false)
  }
  forme(new THREE.OctahedronGeometry(0.1).scale(0.75, 1.5, 0.75).translate(0.01, 1.14, 0), 0, 1)
}, poseDe([0, 0, 0], Math.PI), [0, 1.3, 0], [[0, 1.0, 0], [0, 1.3, 0]])

// Arbalète : crosse sombre, arc recourbé, corde et trait lumineux ; dessinée vers +z comme celle du pack
arme('arbalete', () => {
  forme(new THREE.BoxGeometry(0.075, 0.09, 1.0).translate(0, 0.07, 0.28), 1)
  forme(new THREE.BoxGeometry(0.05, 0.12, 0.2).rotateX(0.3).translate(0, -0.05, -0.04), 1) // poignée
  forme(new THREE.BoxGeometry(0.09, 0.06, 0.3).translate(0, 0.08, -0.38), 1) // crosse
  forme(new THREE.BoxGeometry(0.1, 0.055, 0.14).translate(0, 0.14, 0.18), 0, 0)
  forme(tube([[-0.62, 0.14, 0.5], [-0.34, 0.14, 0.68], [0, 0.14, 0.72], [0.34, 0.14, 0.68], [0.62, 0.14, 0.5]], 0.026, 24), 0, 0, false)
  forme(tube([[-0.62, 0.14, 0.5], [-0.3, 0.14, 0.28], [0, 0.14, 0.2], [0.3, 0.14, 0.28], [0.62, 0.14, 0.5]], 0.006, 24, 3), 0, 0.8, false)
  forme(new THREE.TorusGeometry(0.07, 0.012, 4, 10).rotateY(Math.PI / 2).translate(0, 0.14, 0.76), 0, 0)
  const g = lame([[0.2, 0.012, 0.012, 0], [0.9, 0.012, 0.012, 0.4], [1.02, 0, 0, 1]])
  g.rotateX(Math.PI / 2).translate(0, 0.14, 0) // le trait, du bois jusqu'à la pointe
  forme(g, 0, (p, i) => THREE.MathUtils.smoothstep(p.getZ(i), 0.5, 0.95))
}, poseDe([-0.105, -0.01, 0], Math.PI / 2), [0, 0.14, 1.02])

/* ── assemblage ── */
const doc = new Document(), tampon = doc.createBuffer(), scene = doc.createScene('armes')
const acc = (type, tab, norm = false) => doc.createAccessor().setType(type).setArray(tab).setBuffer(tampon).setNormalized(norm)
for (const [nom, p] of Object.entries(piecesArme)) {
  const n = p.mat.length, prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(p.pos)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(p.nor)))
    .setAttribute('_MATIERE', acc('SCALAR', Uint8Array.from(p.mat, v => Math.round(v * 255)), true))
    .setAttribute('_LUM', acc('SCALAR', Uint8Array.from(p.lum, v => Math.round(v * 255)), true))
  const nd = doc.createNode(nom).setMesh(doc.createMesh(nom).addPrimitive(prim)).setExtras({ pointe: p.pointe, tranchant: p.tranchant ?? null })
  scene.addChild(nd)
  void n
}
await doc.transform(dedup(), quantize({ pattern: /^(NORMAL|_MATIERE|_LUM)$/, quantizeNormal: 10, quantizeGeneric: 8 }), prune())
await ecrire(doc, 'armes.glb')
