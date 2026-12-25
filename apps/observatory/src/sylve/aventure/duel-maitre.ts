import * as THREE from 'three'
import { matObjet, type UniformesMonde } from '../commun'
import type { Monde } from '../monde'
import { NIVEAU_EAU } from '../terrain'
import type { Ennemi } from './combat'
import { ID_GENERAL } from './foule.ts'
import type { EtatDuel } from './interface'
import { lireGesteMaitre, type GesteMaitre } from './maitre.ts'
import { degatsGeneral, vieGeneral } from './regles.ts'
import type { Choc, Coup, Proie, Touche, Visee } from './types.ts'

const RAYON = 0.72
const HAUT = 2.45
const NOM = 'Le Maître d’Armes'
const ecart = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))

/** Général autonome : aucun état du Tocsin n’est partagé. */
export class DuelMaitre implements Ennemi {
  readonly general = 'maitre' as const
  readonly depuis = ID_GENERAL
  readonly groupe = new THREE.Group()
  actif = true
  readonly vieMax: number
  vie: number
  private dernier: GesteMaitre | null = null
  private serie = 0
  private attaques = new Set<number>()
  private tempo = 0.7
  private charge = 0
  private recul = 0
  private teinte: THREE.ShaderMaterial
  private insigne: THREE.ShaderMaterial
  private bras = new THREE.Group()
  private p = new THREE.Vector3()
  onParole: (texte: string) => void = () => {}
  onVictoire: () => void = () => {}
  onAbandon: () => void = () => {}

  static placer(m: Monde, joueur: THREE.Vector3, cap: number) {
    const t = m.terrain
    for (const a of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
      const x = joueur.x + Math.sin(cap + a) * 5, z = joueur.z + Math.cos(cap + a) * 5
      const y = t.hauteur(x, z)
      if (y < NIVEAU_EAU + 0.15 || Math.abs(y - joueur.y) > 2.5 || Math.hypot(x - t.lave.x, z - t.lave.z) < t.rive + 2) continue
      const p = new THREE.Vector3(x, y, z)
      m.contenir(p, RAYON)
      if (Math.hypot(x - p.x, z - p.z) < 0.8) return p
    }
    return null
  }

  constructor(u: UniformesMonde, private monde: Monde, private origine: THREE.Vector3, depart: THREE.Vector3, private niveau: number) {
    this.vie = this.vieMax = vieGeneral(350, niveau)
    this.teinte = matObjet(u, 0x425260, { reflet: 0.5 })
    this.insigne = matObjet(u, 0xd8ad68, { reflet: 0.6 })
    this.groupe.position.copy(depart)
    const piece = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent = this.groupe) => {
      const o = new THREE.Mesh(g, mat)
      o.position.set(x, y, z); parent.add(o); return o
    }
    piece(new THREE.CylinderGeometry(0.39, 0.59, 1.35, 7), this.teinte, 0, 0.91, 0)
    piece(new THREE.IcosahedronGeometry(0.67, 1), this.teinte, 0, 1.58, 0).scale.set(1, 0.75, 0.61)
    piece(new THREE.IcosahedronGeometry(0.35, 1), this.teinte, 0, 2.06, 0).scale.set(0.86, 1.16, 0.86)
    piece(new THREE.BoxGeometry(0.37, 0.056, 0.07), this.insigne, 0, 2.12, 0.29)
    piece(new THREE.TorusGeometry(0.34, 0.04, 6, 24), this.insigne, 0, 1.52, 0.40)
    this.bras.position.set(0.58, 1.55, 0.12)
    this.groupe.add(this.bras)
    piece(new THREE.BoxGeometry(0.22, 0.54, 0.23), this.teinte, 0, -0.21, 0.08, this.bras)
    piece(new THREE.BoxGeometry(0.10, 0.90, 0.12), this.insigne, 0, -0.4, 0.22, this.bras)
    piece(new THREE.BoxGeometry(0.34, 0.08, 0.15), this.teinte, 0, -0.2, 0.22, this.bras)
  }

  maj(dt: number, joueur: Proie) {
    if (!this.actif) return
    if (Math.hypot(joueur.x - this.origine.x, joueur.z - this.origine.z) > 23) { this.onAbandon(); return }
    const p = this.groupe.position, dx = joueur.x - p.x, dz = joueur.z - p.z, d = Math.hypot(dx, dz)
    const rapide = this.vie / this.vieMax < 0.45
    this.groupe.rotation.y = Math.atan2(dx, dz)
    this.recul = Math.max(0, this.recul - dt)
    if (this.charge > 0) {
      this.charge = Math.max(0, this.charge - dt)
      this.bras.rotation.x = -1.7 + this.charge * 0.55
      if (this.charge === 0) {
        this.bras.rotation.x = 0.85
        this.tempo = rapide ? 0.85 : 1.12
        if (d < 3.2 && Math.abs(joueur.y - p.y) < 2.3 && !joueur.intouchable) {
          const reaction = joueur.recevoir({ de: 'maitre', x: p.x, z: p.z, parable: true, degats: degatsGeneral(rapide ? 16 : 12, this.niveau) })
          if (reaction === 'pare') { this.tempo = 1.5; this.recul = 0.48 }
        }
      }
    } else {
      this.bras.rotation.x *= Math.max(0, 1 - dt * 7)
      this.tempo -= dt
      if (d > 2.35 && this.recul === 0) {
        const pas = Math.min(d - 2.3, dt * (rapide ? 3.4 : 2.65))
        this.p.copy(p).addScaledVector(this.pas(dx, dz, d), pas)
        this.monde.contenir(this.p, RAYON)
        const t = this.monde.terrain, y = t.hauteur(this.p.x, this.p.z)
        if (y > NIVEAU_EAU && Math.abs(y - p.y) < 1.25 && Math.hypot(this.p.x - t.lave.x, this.p.z - t.lave.z) > t.rive + 1.3) p.set(this.p.x, y, this.p.z)
      }
      if (d < 2.75 && this.tempo <= 0) this.charge = rapide ? 0.63 : 0.83
    }
    this.insigne.uniforms.uLueur.value.setHex(this.charge > 0 ? 0xffffff : this.serie >= 2 ? 0xc36a31 : 0x9b6236).multiplyScalar(this.charge > 0 ? 0.85 : this.serie >= 2 ? 0.5 : 0.13)
  }

  private direction = new THREE.Vector3()
  private pas(x: number, z: number, d: number) { return this.direction.set(x / d, 0, z / d) }
  etatBarre(): EtatDuel {
    const ann = this.charge > 0 ? 'Attaque annoncée · parez ou esquivez'
      : this.serie >= 2 ? 'Garde adaptée · changez de geste'
        : 'Il observe vos gestes'
    return { nom: NOM, titre: ann, vie: this.vie / this.vieMax, seuils: [0.45], rupture: 0, genou: false }
  }
  suivre(id: number): Visee | null {
    if (id !== ID_GENERAL || !this.actif) return null
    const { x, y, z } = this.groupe.position
    return { id, espece: 'maitre', x, y, z, haut: HAUT, rayon: RAYON, vie: this.vie, vieMax: this.vieMax, rupture: -1, achevable: false, element: null, faible: null }
  }
  viser(x: number, z: number, cap: number, portee: number, angle: number) {
    const v = this.suivre(ID_GENERAL)
    return v && Math.hypot(v.x - x, v.z - z) <= portee + RAYON && ecart(Math.atan2(v.x - x, v.z - z) - cap) <= angle ? v : null
  }
  autour(x: number, z: number, portee: number) {
    const v = this.suivre(ID_GENERAL)
    return v && Math.hypot(v.x - x, v.z - z) <= portee + RAYON ? [v] : []
  }
  achever() { return null }
  frapper(c: Coup): Touche[] {
    const v = this.viser(c.x, c.z, c.cap, c.portee, c.demiAngle)
    return v && Math.abs(c.y - v.y) < 2.55 ? this.toucher(c) : []
  }
  percuter(x: number, y: number, z: number, rayon: number, c: Choc, vus?: Set<number>): Touche[] {
    const v = this.suivre(ID_GENERAL)
    if (!v || vus?.has(ID_GENERAL) || Math.hypot(x - v.x, z - v.z) > rayon + RAYON || y < v.y - rayon || y > v.y + HAUT + rayon) return []
    vus?.add(ID_GENERAL)
    return this.toucher(c)
  }
  private toucher(c: Choc): Touche[] {
    if (!this.actif || c.degats <= 0) return []
    const lecture = c.lectureMaitre
    let varie = false
    if (lecture) {
      if (this.attaques.has(lecture.id)) return []
      this.attaques.add(lecture.id)
      varie = this.dernier !== null && this.dernier !== lecture.geste
      const { serie, avertit, bloque } = lireGesteMaitre(this.dernier, this.serie, lecture.geste)
      this.dernier = lecture.geste
      this.serie = serie
      if (avertit) this.onParole('Je connais ce mouvement. Répète-le et je le bloque.')
      if (bloque) { this.onParole('Paré. Change ton geste.'); return [] }
    }
    const degats = Math.min(this.vie, Math.max(1, Math.round(c.degats * (varie ? 1.15 : lecture ? 1 : 0.45))))
    this.vie -= degats
    this.recul = 0.13
    const { x, y, z } = this.groupe.position
    const mort = this.vie <= 0
    if (mort) { this.actif = false; this.onVictoire() }
    return [{ id: ID_GENERAL, espece: 'maitre', x, y: y + 1.45, z, degats, mort, fort: varie, faible: false, fusion: null }]
  }
  dispose() {
    this.actif = false
    this.groupe.removeFromParent()
    this.groupe.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    this.teinte.dispose()
    this.insigne.dispose()
  }
}
