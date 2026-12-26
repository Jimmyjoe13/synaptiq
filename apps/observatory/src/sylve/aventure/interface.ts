/* Interface de l'aventure : état du joueur, suivi de quête, paroles de la Voix, dialogues, épreuves et carnet. */
import './aventure.css'
import * as THREE from 'three'
import { REGIONS, regionColor } from '../../api'
import { esc, svg, type Hud, type ReperePose } from '../hud'
import type { Souvenir } from '../monde'
import { DONS, GENERAUX, NB_GENERAUX } from './generaux.ts'
import { FICHES, ORDRE_HERAUTS } from './herauts.ts'
import { apport, bonusArme, BUTIN, LEGENDAIRES, NB_LEGENDAIRES, NB_RELIQUES, PIECE_MAX, porte, type Pieces } from './legendaires.ts'
import { ARMES, ORDRE_ARMES } from './regles.ts'
import type { Element, Equipement, Fusion, General, GenreQuete, Legendaire, Quete, QueteActive, TypeArme, Visee } from './types.ts'
import { numeroChapitre } from './histoire.ts'
import { comparer, coutPlus, depassees, elementDe, estArme, estPorte, nomObjet, ORDRE_SORTES, PLUS_MAX, porteA, RARETES, resineDe, SAC_MAX, stats, valeur, type Objet, type Rarete, type Sorte, type Tenue } from './objets.ts'
import { CLASSES, ORDRE_CLASSES, SEVE_BLANCHE, type Classe } from './classes.ts'
import { apportAttribut, ATTRIBUTS, ATTRIBUT_MAX, ORDRE_ATTRIBUTS, PALIERS, paliersLibres, pointsLibres, TALENTS, totaux, type Attribut, type Attributs, type Choisis, type Palier } from './talents.ts'

const OR = '#ffd36a'
const GENRES: Record<GenreQuete, [string, string]> = {
  eveil: ['Fil conducteur', '<path d="M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2.5-5 0 2 .8 3 2 3.4C11.5 9 10 7 12 3Z"/>'],
  projet: ['Sur la trace d’un projet', '<path d="M5 19c5 0 2.5-7 7-7s2-7 7-7"/><circle cx="5" cy="19" r="1.6"/><circle cx="19" cy="5" r="1.6"/>'],
  graines: ['Graines endormies', '<path d="M12 3c5 4 6 12 0 18-6-6-5-14 0-18Z M12 9v12"/>'],
  rattacher: ['Lien à tisser', '<path d="M9 15l6-6M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2"/>'],
  ordre: ['Mémoire en désordre', '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 6 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 6-8 8.5s8 3.5 8 8.5"/>'],
  messager: ['Message à porter', '<path d="M4 7h16v11H4Z M4 7l8 6.5L20 7"/>'],
  fil: ['Au fil des filaments', '<path d="M3.5 17c2-10 6.5-10 8.5 0M12 17c2-10 6.5-10 8.5 0"/>'],
  nouvelles: ['Souvenirs récents', '<path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5M6.5 6.5l2.5 2.5M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5"/>'],
  chasse: ['Chasse à l’Oubli', '<path d="M5 4.5 16.5 16M19 4.5 7.5 16M5.5 13.5l5 5M13.5 18.5l5-5M5 19.5l2.3-2.3M19 19.5l-2.3-2.3"/>'],
  heraut: ['Défi d’un héraut', '<path d="M7 4.5c3.3 1.2 6.7 1.2 10 0v6.5c0 4-2 6.8-5 8.5-3-1.7-5-4.5-5-8.5Z M8.8 10.2l2 .8M15.2 10.2l-2 .8M12 5.3v13"/>'],
  souvenir: ['Souvenir arrivé', '<path d="M12 21V11M12 11c0-4 3-6.5 7-6.5 0 4.5-2.5 6.5-7 6.5ZM12 14c0-3-2.5-5-6-5 0 3.5 2 5 6 5Z"/>'],
  saga: ['Chronique, quête difficile', '<path d="M5 5.5c3-1.5 5-1.5 7 0 2-1.5 4-1.5 7 0v13c-3-1.5-5-1.5-7 0-2-1.5-4-1.5-7 0ZM12 5.5v13"/>'],
  general: ['Général de Higgs', '<path d="M6 4.5c4 1.5 8 1.5 12 0v8c0 4-2.5 6.5-6 8-3.5-1.5-6-4-6-8Z M8.5 10.5c1-1 2-1 3 0M12.5 10.5c1-1 2-1 3 0M12 4v6l-1.5 3 2.5 2-1.5 5"/>'],
}
const GOUTTE = '<path d="M12 3.5c4 5 6 7.8 6 11a6 6 0 0 1-12 0c0-3.2 2-6 6-11Z"/>'
const ARMES_IC: Record<TypeArme, string> = {
  lame: '<path d="M19.5 4.5 9 15M19.5 4.5l-1 4L10 17l-3-3 8.5-8.5ZM6 13l5 5M7.5 16.5 4 20"/>',
  baton: '<path d="M6 20 15 8"/><circle cx="17" cy="5.5" r="2.8"/><path d="M13 5c.5-2.5 3-3.8 5.5-3M20.5 8.5c-1 1.5-3 2-4.5 1.5"/>',
  arbalete: '<path d="M4.5 19.5 17 7M9 4.5c5 0 10.5 5.5 10.5 10.5M9 4.5 19.5 15M17 7l3-3M20 4l-2.8.3M20 4l-.3 2.8"/>',
}
/** Les neuf éclats du visage, dans l'ordre des généraux : ils s'emboîtent en un masque de 200 sur 260. */
const ECLATS = [
  'M100 12 L58 22 L40 62 L70 84 L98 70Z', 'M104 12 L102 70 L130 84 L160 60 L142 22Z', 'M38 66 L28 112 L52 128 L88 118 L68 88Z',
  'M162 64 L172 112 L148 128 L112 118 L132 88Z', 'M100 75 L73 88 L92 120 L86 168 L100 176 L114 168 L108 120 L127 88Z', 'M28 117 L34 168 L62 190 L82 168 L88 122 L52 133Z',
  'M172 117 L166 168 L138 190 L118 168 L112 122 L148 133Z', 'M36 174 L58 222 L96 248 L97 181 L84 173 L63 195Z', 'M164 174 L142 222 L104 248 L103 181 L116 173 L137 195Z',
]
/** Relique : un éclat serti. */
type Lieu = Sorte | 'relique'
const HABITS_IC: Record<Exclude<Sorte, TypeArme>, string> = {
  masque: '<path d="M5 5.5c4.5-1.6 9.5-1.6 14 0v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9Z"/><path d="M8 11c1-.9 2.2-.9 3.2 0M12.8 11c1-.9 2.2-.9 3.2 0"/>',
  cape: '<path d="M9 4h6l4.5 15.5c-2.5-1.3-5 1.3-7.5 0s-5 1.3-7.5 0Z"/><path d="M9 4c.6 1.8 5.4 1.8 6 0M12 9v7"/>',
  gants: '<path d="M8 20h8.5v-4.5l2-5.2c.4-1.3-1.2-2-1.9-.8L15 12V5.5a1.3 1.3 0 0 0-2.6 0V4.3a1.3 1.3 0 0 0-2.6 0v1.5a1.3 1.3 0 0 0-2.5 0V15Z"/>',
  bottes: '<path d="M8 4h6v9l5 3.2c1 .7 1 2 1 3.3H8Z"/><path d="M8 8h6M8 17h7"/>',
}
const LIEUX: Record<Lieu, string> = { lame: 'Lame', baton: 'Bâton', arbalete: 'Arbalète', masque: 'Masque', cape: 'Cape', gants: 'Gants', bottes: 'Bottes', relique: 'Reliques' }
const ELEMENTS: Record<Element, string> = { brulure: 'brûle', givre: 'givre', foudre: 'foudroie' }
const RELIQUE = '<path d="M12 3.5 17.5 9 12 20.5 6.5 9Z M6.5 9h11M12 3.5 9.7 9 12 20.5 14.3 9Z"/>'
const pictoDe = (g: GenreQuete, t = 20) => svg(GENRES[g][1], t)
const pluriel = (n: number, un: string, des = `${un}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? des : un}`
const metres = (d: number) => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`)

export interface Etat { niveau: number; dans: number; sur: number; vie: number; vieMax: number; influx: number; influxMax: number; aChoisir: number }
export interface Choix { texte: string; sous?: string; picto?: string; droite?: string; ferme?: boolean; agir(): void } // `ferme` : montré, mais hors de portée
export interface Carnet {
  etat: Etat
  resume: string
  histoire: { titre: string; piste: string; recit: string; envers: string; souvenir: { titre: string; lire(): void } | null }
  actives: QueteActive[]
  suivie: string | null
  compte(q: QueteActive): { fait: number; total: number }
  suivre(id: string): void
  abandonner(id: string): void
  repondre(id: string): void
  lus: Souvenir[]
  relire(s: Souvenir): void
  repris: readonly General[]
  scenes: { texte: string; revoir(): void }[] // cinématiques déjà vues
  pieces: Pieces
  equipement: Equipement
  equiper(p: Legendaire): void
  sac: readonly Objet[]
  tenue: Tenue
  resine: number
  porterObjet(u: number): void
  recycler(l: number[]): void
  ameliorer(u: number): void
  attributs: Attributs
  talents: Choisis
  niveau: number
  classe: Classe | null
  seves: number
  prendreClasse(k: Classe): void
  placer(k: Attribut): void
  apprendre(p: Palier, k: Attribut): void
}
export type Onglet = 'histoire' | 'quetes' | 'talents' | 'equipement' | 'visage' | 'recueil'
/** Ce que montre la grande barre d'un duel : un général, ou un héraut. */
export interface EtatDuel { nom: string; titre: string; vie: number; seuils: readonly number[]; rupture: number; genou: boolean; heraut?: boolean; faible?: TypeArme | null; element?: Element | null }
/** Couleur d'un nombre de dégâts : ordinaire, point faible, arme crainte, brûlure, fusion. */
export type GenreDegats = '' | 'fort' | 'faible' | 'feu' | 'fusion'

export class InterfaceAventure {
  private racine = document.createElement('div')
  private bouton = document.createElement('button')
  private file: (() => void | false)[] = [] // grands titres en attente
  private patience = 0
  calme = () => true // faux pendant un combat : les grands titres attendent
  private minTitre = 0
  private minParole = 0
  private paroles: { nom: string; texte: string }[] = []
  private cleSuivi = ''
  private cleEtat = ''
  private cleArmes = ''
  private cleEnnemi = ''
  private iDegats = 0
  private fin = new AbortController()
  private p = new THREE.Vector3()

  constructor(private hud: Hud, private cam: THREE.PerspectiveCamera, ouvrirCarnet: () => void) {
    const r = this.racine
    r.className = 'sa'
    r.innerHTML = `
      <div class="sa-frole"></div>
      <div class="sa-blesse"></div>
      <div class="sa-etat">
        <div class="sa-niveau"><strong data-niveau></strong><span data-vie></span></div>
        <div class="sa-barre vie" role="img" aria-label="Vie"><i></i><b></b></div>
        <div class="sa-barre influx" role="img" aria-label="Influx"><b></b></div>
        <div class="sa-barre elan" role="img" aria-label="Élan"><b></b></div>
        <div class="sa-barre xp" role="img" aria-label="Expérience"><b></b></div>
        <div class="sa-seve" role="img"><kbd></kbd><span></span></div>
        <div class="sa-gains" aria-live="off"></div>
      </div>
      <div class="sa-suivi" hidden><div data-titre></div><p data-but></p><span data-loin></span></div>
      <div class="sa-cap" hidden aria-hidden="true"><i></i><span></span></div>
      <div class="sa-mire" hidden aria-hidden="true"></div>
      <div class="sa-ennemi" hidden><span></span><i class="sa-craint"></i><div class="sa-barre vie"><i></i><b></b></div><div class="sa-barre rupture" hidden><b></b></div></div>
      <div class="sa-general" hidden><p><strong></strong><span></span></p><div class="sa-barre vie"><i></i><b></b></div><div class="sa-barre rupture"><b></b></div><i class="sa-craint"></i></div>
      <div class="sa-degats" aria-hidden="true">${'<b></b>'.repeat(22)}</div>
      <div class="sa-marque" aria-hidden="true"></div>
      <div class="sa-armes"><p><kbd></kbd><span></span></p>${ORDRE_ARMES.map((a, i) => `<div data-arme="${a}" title="${ARMES[a].nom}"><kbd>${i + 1}</kbd>${svg(ARMES_IC[a], 28)}</div>`).join('')}</div>
      <div class="sa-gestes" aria-hidden="true"><button type="button" data-a="armeSuivante">Arme</button><button type="button" data-a="pouvoir">Pouvoir</button><button type="button" data-a="esquive">Esquive</button><button type="button" data-a="attaque" class="grand">Frapper</button></div>
      <div class="sa-parole" aria-live="polite"><strong></strong><p></p></div>`
    hud.brancher(r)
    hud.racine.classList.add('aventure')
    hud.racine.insertBefore(r, hud.racine.querySelector('.sy-panneau'))
    const b = this.bouton
    b.type = 'button'
    b.title = 'Carnet (J)'
    b.setAttribute('aria-label', 'Carnet (J)')
    b.innerHTML = svg('<path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15.5H7.5A2 2 0 0 1 5.5 18.5V4Z M5.5 18.5a2 2 0 0 1 2-2h11M9.5 7.5h5M9.5 11h5"/>')
    b.addEventListener('click', e => { if (e.detail) b.blur(); ouvrirCarnet() })
    hud.racine.querySelector('.sy-boutons')!.prepend(b)
    // dans un panneau de l'aventure, les chiffres choisissent et les flèches déplacent la sélection
    addEventListener('keydown', e => {
      const p = this.hud.panneau
      if (p !== 'dialogue' && p !== 'epreuve' && p !== 'carnet') return
      const l = [...hud.racine.querySelectorAll<HTMLButtonElement>('.sy-panneau .sa-choix button')], n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
      if (n) l[+n[1] - 1]?.click()
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { hud.naviguer(e.key === 'ArrowDown' ? 1 : -1); e.preventDefault() }
    }, { signal: this.fin.signal })
  }
  private q<T extends HTMLElement = HTMLElement>(s: string) { return this.racine.querySelector<T>(s)! }

  /* ── état permanent ── */
  etat(e: Etat) {
    const cle = [e.niveau, e.dans, Math.ceil(e.vie), e.vieMax, Math.round(e.influx), e.influxMax, e.aChoisir].join()
    if (cle === this.cleEtat) return
    this.cleEtat = cle
    this.q('[data-niveau]').textContent = `Niveau ${e.niveau}`
    this.q('[data-vie]').textContent = `${Math.ceil(e.vie)} / ${e.vieMax}`
    const barre = (c: string, v: number) => this.q(`.sa-barre.${c}`).style.setProperty('--v', `${Math.max(0, Math.min(1, v)) * 100}%`)
    barre('vie', e.vie / e.vieMax)
    barre('influx', e.influx / e.influxMax)
    barre('xp', e.dans / e.sur)
    const dit = e.aChoisir ? `Carnet (J), ${pluriel(e.aChoisir, 'choix à faire', 'choix à faire')}` : 'Carnet (J)'
    this.bouton.classList.toggle('sa-attend', e.aChoisir > 0)
    this.bouton.title = dit
    this.bouton.setAttribute('aria-label', dit)
    this.q('.sa-etat').classList.toggle('faible', e.vie / e.vieMax < 0.3)
  }
  gain(texte: string, rarete?: Rarete) {
    const z = this.q('.sa-gains'), d = document.createElement('div')
    d.textContent = texte
    if (rarete) d.dataset.rarete = rarete
    z.append(d)
    while (z.children.length > 4) (z.querySelector(':scope > :not([data-rarete])') ?? z.firstElementChild!).remove() // un objet trouvé reste lisible plus longtemps qu'un gain d'expérience
    setTimeout(() => d.remove(), 2600)
  }
  /** Voile rouge au bord de l'écran quand un coup porte. */
  blesse(force: number) {
    const b = this.q('.sa-blesse')
    b.style.setProperty('--f', String(Math.min(1, 0.35 + force)))
    b.classList.remove('joue')
    void b.offsetWidth
    b.classList.add('joue')
  }

  suivre(q: QueteActive | null, c: { fait: number; total: number } | null, autres: number) {
    const z = this.q('.sa-suivi'), cle = q ? [q.id, q.etape, c?.fait, c?.total, autres].join() : ''
    if (cle === this.cleSuivi) return
    this.cleSuivi = cle
    z.hidden = !q
    if (!q) return
    this.q('[data-titre]').innerHTML = `${pictoDe(q.genre, 18)}<strong>${esc(q.titre)}</strong>`
    this.q('[data-but]').innerHTML = `${esc(q.etapes[q.etape].texte)}${c && c.total > 1 ? ` <b>${c.fait} / ${c.total}</b>` : ''}`
    z.classList.remove('joue')
    void z.offsetWidth
    z.classList.add('joue')
  }
  /** Losange à l'écran vers l'objectif le plus proche, ramené au bord quand il sort du champ. */
  viser(c: ReperePose | null, distance: number) {
    const e = this.q('.sa-cap')
    this.q('[data-loin]').textContent = c ? `à ${metres(distance)}` : ''
    e.hidden = !c || distance < 5
    if (!c || e.hidden) return
    const p = this.p.set(c.x, c.y + 1.5 + distance * 0.03, c.z).applyMatrix4(this.cam.matrixWorldInverse), derriere = p.z > -0.2
    p.applyMatrix4(this.cam.projectionMatrix)
    let x = p.x, y = p.y
    if (derriere) { x = -x; y = -1 } // dans le dos : en bas, du bon côté
    const bx = 1 - 70 / innerWidth, by = 1 - 190 / innerHeight, dehors = derriere || Math.abs(x) > bx || Math.abs(y) > by
    if (dehors) { const k = Math.max(Math.abs(x) / bx, Math.abs(y) / by, 1e-3); if (k > 1 || derriere) { x /= k; y /= k } }
    e.classList.toggle('dehors', dehors)
    e.style.transform = `translate(${Math.round((x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - y * 0.5) * innerHeight)}px)`
    e.querySelector('span')!.textContent = metres(distance)
  }

  /* ── combat ── */
  private enMain: TypeArme = 'lame'
  /** L'arme que cet ennemi craint ; elle brille quand on la tient. */
  private craint(e: HTMLElement, a: TypeArme | null | undefined) {
    const i = e.querySelector<HTMLElement>('.sa-craint')!
    if (i.dataset.arme !== (a ?? '')) { i.dataset.arme = a ?? ''; i.innerHTML = a ? svg(ARMES_IC[a], 17) : '' }
    i.classList.toggle('bonne', a === this.enMain)
  }
  /** Vie d'un ennemi, au-dessus de lui : celui que l'on vise, ou le dernier touché. Un adversaire en duel a déjà sa grande barre : il ne garde ici que sa marque. */
  ennemi(v: Visee | null, nom: string, verrou: boolean, rang: '' | 'heraut' | 'general') {
    const e = this.q('.sa-ennemi'), p = v && this.p.set(v.x, v.y + v.haut + 0.5, v.z).project(this.cam)
    e.hidden = !p || p.z > 1
    if (!v || !p || e.hidden) return
    e.style.transform = `translate(${Math.round((p.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - p.y * 0.5) * innerHeight)}px)`
    const cle = [nom, verrou, rang, Math.ceil(v.vie), v.rupture.toFixed(2), v.element, v.faible, this.enMain].join()
    if (cle === this.cleEnnemi) return
    this.cleEnnemi = cle
    e.className = `sa-ennemi ${rang}${verrou ? ' verrou' : ''}`
    e.dataset.el = v.element ?? ''
    this.craint(e, v.faible)
    e.querySelector('span')!.textContent = nom
    e.querySelector<HTMLElement>('.sa-barre')!.style.setProperty('--v', `${(v.vie / v.vieMax) * 100}%`)
    const r = e.querySelector<HTMLElement>('.rupture')!
    r.hidden = v.rupture < 0
    r.style.setProperty('--v', `${Math.max(0, v.rupture) * 100}%`)
  }
  private cleGeneral = ''
  /** Grande barre d'un duel, en haut de l'écran : vie, seuils de phase et jauge de rupture. null : pas de duel. */
  duel(g: EtatDuel | null) {
    const e = this.q('.sa-general')
    this.hud.racine.classList.toggle('duel', !!g)
    e.hidden = !g
    if (!g) { this.cleGeneral = ''; return }
    const cle = [g.nom, g.vie.toFixed(3), g.rupture.toFixed(2), g.genou, g.element, this.enMain].join()
    if (cle === this.cleGeneral) return
    this.cleGeneral = cle
    e.querySelector('strong')!.textContent = g.nom
    e.querySelector('span')!.textContent = g.titre
    const vie = e.querySelector<HTMLElement>('.vie')!, rupture = e.querySelector<HTMLElement>('.rupture')!
    vie.style.setProperty('--v', `${g.vie * 100}%`)
    vie.style.setProperty('--s1', `${g.seuils[0] * 100}%`)
    vie.style.setProperty('--s2', `${(g.seuils[1] ?? -1) * 100}%`)
    rupture.style.setProperty('--v', `${g.rupture * 100}%`)
    e.classList.toggle('genou', g.genou)
    e.classList.toggle('heraut', !!g.heraut)
    e.dataset.el = g.element ?? ''
    this.craint(e, g.faible)
  }
  private cleSeve = ''
  /** Soins restants. */
  seve(n: number, max: number) {
    const touche = this.hud.touche('glisser'), cle = `${n}/${max}${touche}`
    if (cle === this.cleSeve) return
    this.cleSeve = cle
    const z = this.q('.sa-seve')
    z.setAttribute('aria-label', `Sève : ${n} sur ${max}`)
    z.querySelector('kbd')!.textContent = touche
    const l = z.querySelector('span')!
    if (l.children.length !== max) l.innerHTML = svg(GOUTTE, 22).repeat(max)
    l.querySelectorAll('svg').forEach((s, i) => s.classList.toggle('pleine', i < n))
  }
  private cleElan = ''
  /** Jauge d'élan : trois paliers, puis l'Éveil. */
  elan(part: number, palier: number, eveil: boolean, visible: boolean) {
    const cle = [Math.round(part * 100), palier, eveil, visible].join()
    if (cle === this.cleElan) return
    this.cleElan = cle
    const b = this.q('.sa-barre.elan')
    b.style.setProperty('--v', `${part * 100}%`)
    b.dataset.palier = String(palier)
    b.classList.toggle('eveil', eveil)
    b.classList.toggle('visible', visible)
    this.racine.classList.toggle('eveil', eveil)
  }
  sansElan() { this.q('.sa-barre.elan').animate([{ boxShadow: '0 0 0 2px #ffe2a0, 0 0 18px #ffb84d' }, { boxShadow: '0 0 0 1px rgba(160, 200, 240, .22)' }], { duration: 480 }) }
  /** Mot bref au-dessus de l'action : relais, coup de grâce, Éveil. */
  marquer(texte: string) {
    const m = this.q('.sa-marque')
    m.textContent = texte
    m.animate([{ opacity: 0, transform: 'scale(1.5)' }, { opacity: 1, transform: 'none', offset: 0.14 }, { opacity: 1, transform: 'none', offset: 0.62 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 1150, easing: 'ease-out' })
  }
  private enCombat = false
  /** En combat, les boutons tactiles disent ce qu'ils font vraiment. */
  combat(oui: boolean) {
    if (oui === this.enCombat) return
    this.enCombat = oui
    this.hud.racine.classList.toggle('en-combat', oui)
    for (const [a, calme, duel] of [['agir', 'Agir', 'Parer'], ['glisser', 'Glisser', 'Sève'], ['appel', 'Guide', 'Éveil']]) { const b = this.hud.racine.querySelector(`.sy-pouce [data-a="${a}"]`); if (b) b.textContent = oui ? duel : calme }
  }
  sansSeve() { this.q('.sa-seve').animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 320 }); this.hud.noter('Plus de sève : un portail ou le grand tronc vous en rendra') }
  soin() { this.q('.sa-barre.vie').animate([{ boxShadow: '0 0 0 2px #a6ffce, 0 0 22px #4ee39a' }, { boxShadow: '0 0 0 1px rgba(160, 200, 240, .22)' }], { duration: 900 }) }
  private frole0 = 0
  /** Voile froid pendant le ralenti d'une esquive parfaite ; `pret` : le prochain coup portera plus fort. */
  frole(v: number, pret: boolean) {
    const k = Math.round(v * 20) / 20 + (pret ? 2 : 0)
    if (k === this.frole0) return
    this.frole0 = k
    this.q('.sa-frole').style.opacity = String(Math.min(1, v * 1.35))
    this.racine.classList.toggle('contre', pret)
  }
  /** Viseur des armes à distance ; il s'allume sur une créature. */
  mire(visible: boolean, sur: boolean) { const m = this.q('.sa-mire'); m.hidden = !visible; m.classList.toggle('sur', sur) }
  degats(x: number, y: number, z: number, n: number, genre: GenreDegats = '') { this.flotter(String(n), genre, x, y, z, 58, genre === 'feu' ? 620 : 800, 36) }
  /** Nom d'une fusion, au-dessus de l'ennemi qui la subit. */
  fusion(x: number, y: number, z: number, nom: string, f: Fusion) { this.flotter(nom, `nom ${f}`, x, y, z, 84, 1300, 0) }
  /** Texte qui monte et s'efface au-dessus d'un point du monde. */
  private flotter(texte: string, genre: string, x: number, y: number, z: number, monte: number, duree: number, hasard: number) {
    const p = this.p.set(x, y, z).project(this.cam), l = this.q('.sa-degats').children
    if (p.z > 1) return
    const e = l[(this.iDegats = (this.iDegats + 1) % l.length)] as HTMLElement
    const a = (p.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * hasard, b = (0.5 - p.y * 0.5) * innerHeight, en = (k: number, s: number) => `translate(${a}px, ${b - k * monte}px) translate(-50%, -50%) scale(${s})`
    e.textContent = texte
    e.className = genre
    e.animate([{ opacity: 0, transform: en(0, 0.6) }, { opacity: 1, transform: en(0.41, 1.2), offset: 0.16 }, { opacity: 1, transform: en(0.65, 1), offset: 0.6 }, { opacity: 0, transform: en(1, 1) }], { duration: duree, easing: 'ease-out' })
  }
  /** Arme en main, et pouvoir disponible ou non. */
  armes(type: TypeArme, pret: boolean, sortie: boolean) {
    this.enMain = type
    const touche = this.hud.touche('pouvoir'), cle = [type, pret, sortie, touche].join()
    if (cle === this.cleArmes) return
    this.cleArmes = cle
    const z = this.q('.sa-armes')
    z.classList.toggle('pret', pret)
    z.classList.toggle('sortie', sortie)
    z.querySelectorAll<HTMLElement>('[data-arme]').forEach(e => e.classList.toggle('active', e.dataset.arme === type))
    z.querySelector('p kbd')!.textContent = touche
    z.querySelector('p span')!.textContent = ARMES[type].pouvoir.nom
  }
  /** Pas assez d'influx : la jauge le dit. */
  sansInflux() { this.q('.sa-barre.influx').animate([{ boxShadow: '0 0 0 2px #ff8b98, 0 0 18px #ff5a6e' }, { boxShadow: '0 0 0 1px rgba(160, 200, 240, .22)' }], { duration: 480 }) }

  /* ── annonces ── */
  /** Grand titre au centre ; plusieurs annonces à la suite attendent leur tour. `joue` part avec l'affichage. */
  titre(sur: string, titre: string, sous: string, couleur = OR, joue?: () => void) {
    this.annoncer(() => { this.hud.banniere(sur, titre, sous, couleur); joue?.() })
  }
  /** Met un grand titre en file : l'un après l'autre, jamais devant une créature qui attaque. `montre` renvoie faux s'il n'est plus d'actualité. */
  annoncer(montre: () => void | false) {
    this.file.push(montre)
    if (!this.minTitre) this.suivant()
  }
  private suivant() {
    // en plein combat on patiente, une minute au plus
    if (this.file.length && !this.calme() && this.patience++ < 150) { this.minTitre = window.setTimeout(() => this.suivant(), 400); return }
    this.patience = 0
    let montre = this.file.shift()
    while (montre && montre() === false) montre = this.file.shift()
    this.minTitre = montre ? window.setTimeout(() => this.suivant(), 3600) : 0
  }
  /** La Voix parle à distance : sous-titre, une phrase à la fois. */
  parole(nom: string, texte: string) {
    this.paroles.push({ nom, texte })
    if (!this.minParole) this.direSuite()
  }
  private direSuite() {
    const l = this.paroles.shift(), z = this.q('.sa-parole')
    z.classList.toggle('visible', !!l)
    this.minParole = l ? window.setTimeout(() => this.direSuite(), 2600 + l.texte.length * 52) : 0
    if (!l) return
    z.querySelector('strong')!.textContent = l.nom
    z.querySelector('p')!.textContent = this.hud.nommer(l.texte)
  }
  get parle() { return this.minParole > 0 }
  taire() { clearTimeout(this.minParole); this.paroles = []; this.direSuite() }

  /* ── dialogue ── */
  dialogue(nom: string, texte: string, choix: Choix[], o: { details?: string; couleur?: string; panneau?: 'dialogue' | 'epreuve' } = {}) {
    const dire = (t: string) => (o.details || o.panneau === 'epreuve' ? t : this.hud.nommer(t)) // les vrais souvenirs restent tels quels
    const p = this.hud.ouvrir(o.panneau ?? 'dialogue', nom, `
      <p class="sa-dit">${esc(dire(texte))}</p>${o.details ?? ''}
      <div class="sa-choix">${choix.map((c, i) => `<button type="button"${i ? '' : ' data-premier'}${c.ferme ? ' disabled data-ferme' : ''}><kbd>${i + 1}</kbd>${c.picto ?? ''}<span>${esc(dire(c.texte))}${c.sous ? `<small>${esc(c.sous)}</small>` : ''}</span>${c.droite ? `<em>${esc(c.droite)}</em>` : ''}</button>`).join('')}</div>`)
    if (o.couleur) p.style.setProperty('--c', o.couleur)
    p.querySelectorAll<HTMLButtonElement>('.sa-choix button').forEach((b, i) => b.addEventListener('click', () => choix[i].agir()))
    return p
  }
  /** Présentation d'une quête : récit puis objectifs. */
  detailsDe(q: Quete) { return `<ol class="sa-etapes">${q.etapes.map(e => `<li>${esc(e.texte)}</li>`).join('')}</ol><p class="sy-vide">${GENRES[q.genre][0]} · ${q.xp} points d’expérience${q.unique ? ' · une pièce unique, au nom de ce souvenir. Une défaite ne coûte rien' : ''}</p>` }
  choixDe(q: Quete, agir: () => void): Choix { return { texte: q.titre, sous: GENRES[q.genre][0], picto: pictoDe(q.genre), droite: `${q.xp} xp`, agir } }

  /** Après une réponse : la bonne s'allume, l'autre s'éteint. */
  corriger(bon: number, choisi: number, suite: string, continuer: () => void) {
    const p = this.hud.racine.querySelector('.sy-panneau')!
    const l = [...p.querySelectorAll<HTMLButtonElement>('.sa-choix button')]
    l.forEach((b, i) => { b.disabled = true; b.classList.toggle('bon', i === bon); b.classList.toggle('faux', i === choisi && i !== bon) })
    const z = document.createElement('div')
    z.className = 'sy-actions'
    z.innerHTML = `<p class="sa-suite">${esc(suite)}</p><button type="button" class="plein">Continuer</button>`
    p.querySelector('.sy-corps')!.append(z)
    const b = z.querySelector('button')!
    b.addEventListener('click', continuer)
    b.focus({ preventScroll: true })
  }

  /* ── carnet ── */
  carnet(c: Carnet, onglet: Onglet = 'histoire', choisie = c.suivie) {
    const p = this.hud.ouvrir('carnet', 'Carnet', `
      <div class="sa-onglets" role="tablist">${([['histoire', 'Histoire'], ['quetes', 'Quêtes'], ['talents', 'Talents'], ['equipement', 'Équipement'], ['visage', 'Visage'], ['recueil', 'Recueil']] as const).map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === onglet}" data-onglet="${k}"${k === 'talents' && this.reste(c) ? ' class="sa-attend"' : ''}>${n}</button>`).join('')}
        <span>${esc(`${this.hud.nommer('Mike')} · ${c.resume}`)}</span></div>
      <div class="sa-pages" role="tabpanel"></div>`)
    p.querySelectorAll<HTMLButtonElement>('[data-onglet]').forEach(b => b.addEventListener('click', () => { this.carnet(c, b.dataset.onglet as Onglet, choisie); this.hud.racine.querySelector<HTMLElement>(`[data-onglet="${b.dataset.onglet}"]`)?.focus() }))
    const z = p.querySelector<HTMLElement>('.sa-pages')!
    if (onglet === 'histoire') this.pageHistoire(z, c)
    else if (onglet === 'quetes') this.pageQuetes(z, c, choisie)
    else if (onglet === 'talents') this.pageTalents(z, c)
    else if (onglet === 'equipement') this.pageEquipement(z, c)
    else if (onglet === 'visage') this.pageVisage(z, c)
    else this.pageRecueil(z, c)
    z.querySelector<HTMLElement>('[data-premier]')?.focus({ preventScroll: true })
  }

  private pageHistoire(z: HTMLElement, c: Carnet) {
    const h = c.histoire
    z.innerHTML = `<article style="--c:var(--sy-or, #ffd36a)"><p class="sy-meta">Chapitre ${numeroChapitre(h.titre)}</p><h3>${esc(h.titre)}</h3>
      <p class="sa-recit">${esc(this.hud.nommer(h.recit))}</p><p><strong>Piste : </strong>${esc(this.hud.nommer(h.piste))}</p><p><strong>Envers Higgs : </strong>${esc(h.envers)}</p>
      ${h.souvenir ? `<div class="sy-actions"><button type="button" data-souvenir-veille>${esc(h.souvenir.titre)}</button></div>` : ''}</article>`
    z.querySelector('[data-souvenir-veille]')?.addEventListener('click', () => h.souvenir?.lire())
  }

  private pageQuetes(z: HTMLElement, c: Carnet, choisie: string | null) {
    const q = c.actives.find(a => a.id === choisie) ?? c.actives[0]
    if (!q) { z.innerHTML = '<p class="sa-rien">Aucune quête en cours. Parlez à la Voix, au pied du grand tronc de chaque cerveau.</p>'; return }
    const compte = c.compte(q), question = q.etapes[q.etape].type === 'question' || q.etapes[q.etape].type === 'dilemme'
    z.innerHTML = `<ul class="sa-liste">${c.actives.map(a => `<li><button type="button" data-id="${esc(a.id)}" aria-current="${a === q}"${a === q ? ' data-premier' : ''}>${pictoDe(a.genre)}<span>${esc(a.titre)}<small>${esc(a.agent)}${a.id === c.suivie ? ' · suivie' : ''}</small></span></button></li>`).join('')}</ul>
      <article style="--c:${q.comp ? regionColor(q.comp) : OR}"><h3>${esc(q.titre)}</h3><p class="sy-meta">${GENRES[q.genre][0]} · ${esc(q.agent)} · ${q.xp} points d’expérience</p><p class="sa-recit">${esc(q.recit)}</p>
        <ol class="sa-etapes">${q.etapes.map((e, i) => `<li class="${i < q.etape ? 'fait' : i === q.etape ? 'encours' : ''}">${esc(e.texte)}${i === q.etape && compte.total > 1 ? ` <b>${compte.fait} / ${compte.total}</b>` : ''}</li>`).join('')}</ol>
        <div class="sy-actions">${question ? '<button type="button" class="plein" data-repondre>Répondre à la Voix</button>' : ''}${q.id === c.suivie ? '' : `<button type="button"${question ? '' : ' class="plein"'} data-suivre>Suivre cette quête</button>`}<button type="button" data-abandon>Abandonner</button></div></article>`
    z.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(b => b.addEventListener('click', () => { this.carnet(c, 'quetes', b.dataset.id!); this.hud.racine.querySelector<HTMLElement>('.sa-liste [aria-current="true"]')?.focus() }))
    z.querySelector('[data-repondre]')?.addEventListener('click', () => c.repondre(q.id))
    z.querySelector('[data-suivre]')?.addEventListener('click', () => c.suivre(q.id))
    const ab = z.querySelector<HTMLButtonElement>('[data-abandon]')!
    // deux appuis : un clic de trop n'efface pas une quête avancée
    ab.addEventListener('click', () => { if (ab.dataset.sur) c.abandonner(q.id); else { ab.dataset.sur = '1'; ab.textContent = 'Confirmer l’abandon' } })
  }

  private reste(c: Carnet) { return pointsLibres(c.attributs, c.niveau) + paliersLibres(c.talents, c.niveau).length + (c.classe ? 0 : 1) }
  /** Un choix qui engage se confirme par un second appui sur le même bouton. */
  private confirmer(z: HTMLElement, choix: string, dit: string, agir: (b: HTMLButtonElement) => void) {
    z.querySelectorAll<HTMLButtonElement>(choix).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.sur) { agir(b); return }
      z.querySelectorAll<HTMLButtonElement>('[data-sur]').forEach(x => { x.querySelector('small')!.textContent = x.dataset.sur!; delete x.dataset.sur })
      const s = b.querySelector('small')!
      b.dataset.sur = s.textContent!
      s.textContent = dit
    }))
  }
  /** Les quatre classes : premier choix, ou changement en buvant une Sève blanche. */
  private pageClasses(z: HTMLElement, c: Carnet) {
    const innes = (k: Classe) => ORDRE_ATTRIBUTS.filter(a => CLASSES[k].innes[a]).map(a => `${ATTRIBUTS[a].nom} +${CLASSES[k].innes[a]}`).join(', ')
    z.innerHTML = `<div class="sa-pieces sa-talents sa-classes"><p>${c.classe
      ? `<strong>Boire une ${SEVE_BLANCHE.nom}</strong> Vous changez de classe. Tous vos points et tous vos talents vous sont rendus, à replacer.`
      : '<strong>Choisissez votre classe</strong> Ce choix vaut pour toute la partie. Seule une Sève blanche, très rare, permet d’en changer.'}</p>
      <ul>${ORDRE_CLASSES.map(k => { const C = CLASSES[k]; return `<li><button type="button" data-k="${C.principal}" data-classe="${k}" aria-pressed="${c.classe === k}"${c.classe === k ? ' disabled' : ''}><small>${c.classe === k ? 'Votre classe' : C.affinite}</small><strong>${C.nom}</strong><span>${C.dit}.</span><span><b>${innes(k)}</b></span><span><b>${C.trait}</b> : ${C.effet}</span></button></li>` }).join('')}</ul>
      ${c.classe ? '<div class="sy-actions"><button type="button" data-retour>Garder ma classe</button></div>' : ''}</div>`
    const fini = () => {
      this.pageTalents(z, c)
      z.scrollTop = 0
      z.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
      this.hud.racine.querySelector('[data-onglet="talents"]')?.classList.toggle('sa-attend', this.reste(c) > 0)
    }
    this.confirmer(z, '[data-classe]', c.classe ? 'Appuyez encore pour boire la sève' : 'Appuyez encore pour choisir', b => { c.prendreClasse(b.dataset.classe as Classe); fini() })
    z.querySelector('[data-retour]')?.addEventListener('click', fini)
  }
  /** Points à gauche, talents à droite. Les points et talents se défont auprès d'une Voix, la classe seulement avec une Sève blanche. */
  private pageTalents(z: HTMLElement, c: Carnet) {
    if (!c.classe) { this.pageClasses(z, c); return }
    const libres = pointsLibres(c.attributs, c.niveau), C = CLASSES[c.classe], tout = totaux(c.attributs, c.classe)
    z.innerHTML = `<div class="sa-facultes"><div class="sa-classe" data-k="${C.principal}"><strong>${C.nom}</strong><small>${C.affinite}. ${C.trait} : ${C.effet}</small>
        ${c.seves ? `<button type="button" data-changer>Changer de classe<small>${SEVE_BLANCHE.nom} × ${c.seves}</small></button>` : ''}</div>
      <p class="sa-reste">${libres ? `<strong>${pluriel(libres, 'point')} à placer</strong>` : 'Un point à placer à chaque niveau.'}</p>
      <ul>${ORDRE_ATTRIBUTS.map(k => { const n = c.attributs[k], i = C.innes[k], A = ATTRIBUTS[k]; return `<li data-k="${k}"><div><strong>${A.nom}<b>${n}${i ? ` +${i}` : ''}</b></strong><small>${A.dit}</small><i class="sa-jauge" role="img" aria-label="${n} sur ${ATTRIBUT_MAX}${i ? `, et ${i} de votre classe` : ''}" style="--v:${(n / ATTRIBUT_MAX) * 100}%"></i><em>${tout[k] ? apportAttribut(k, tout[k]) : `Un point : ${apportAttribut(k, 1)}`}</em></div>
        <button type="button" data-point="${k}" aria-label="Placer un point en ${A.nom}"${libres && n < ATTRIBUT_MAX ? '' : ' disabled'}>+</button></li>` }).join('')}</ul>
      <p>Une Voix peut redistribuer points et talents, gratuitement.</p></div>
      <div class="sa-pieces sa-talents">${PALIERS.map(p => { const pris = c.talents[p], ouvert = p <= c.niveau; return `<section class="${ouvert ? '' : 'ferme'}"><h3>Niveau ${p}${ouvert && !pris ? ' : choisissez un talent' : ''}</h3><ul>${ORDRE_ATTRIBUTS.map(k => { const T = TALENTS[p][k]; return `<li><button type="button" data-k="${k}" data-talent="${p}" aria-pressed="${pris === k}"${ouvert && !pris ? '' : ' disabled'}><small>${ATTRIBUTS[k].nom}</small><strong>${esc(T.nom)}</strong><span>${esc(T.effet)}</span></button></li>` }).join('')}</ul></section>` }).join('')}</div>`
    // la page se redessine sur place : même défilement, et le clavier reste où il était
    const refaire = (cible: string) => {
      const haut = z.querySelector('.sa-talents')!.scrollTop, page = z.scrollTop // au téléphone, toute la page défile
      this.pageTalents(z, c)
      z.querySelector('.sa-talents')!.scrollTop = haut
      z.scrollTop = page
      const b = z.querySelector<HTMLButtonElement>(cible)
      ;(b && !b.disabled ? b : z.querySelector<HTMLButtonElement>('[data-point]:not(:disabled), [data-talent]:not(:disabled)') ?? this.hud.racine.querySelector<HTMLElement>('[data-onglet="talents"]'))?.focus({ preventScroll: true })
      this.hud.racine.querySelector('[data-onglet="talents"]')?.classList.toggle('sa-attend', this.reste(c) > 0)
    }
    z.querySelector('[data-changer]')?.addEventListener('click', () => { this.pageClasses(z, c); z.querySelector<HTMLElement>('[data-retour]')?.focus({ preventScroll: true }) })
    z.querySelectorAll<HTMLButtonElement>('[data-point]').forEach(b => b.addEventListener('click', () => { c.placer(b.dataset.point as Attribut); refaire(`[data-point="${b.dataset.point}"]`) }))
    this.confirmer(z, '[data-talent]', 'Appuyez encore pour choisir', b => { c.apprendre(+b.dataset.talent! as Palier, b.dataset.k as Attribut); refaire(`[data-talent="${b.dataset.talent}"][data-k="${b.dataset.k}"]`) })
  }

  private lieu: Lieu = 'lame'
  /** Ce que l'on porte à gauche ; à droite, tout ce que l'on possède pour l'emplacement choisi, comparé à ce que l'on porte. */
  private pageEquipement(z: HTMLElement, c: Carnet) {
    const e = c.equipement, L = this.lieu, picto = (l: Lieu) => (l === 'relique' ? RELIQUE : estArme(l) ? ARMES_IC[l] : HABITS_IC[l])
    const plus = (k: number, max: number, dit: string) => `<i role="img" aria-label="${dit} ${k} sur ${max}">${Array.from({ length: max }, (_, i) => `<b${i < k ? ' class="acquis"' : ''}></b>`).join('')}</i>`
    const place = (l: Lieu) => {
      const leg = l === 'relique' ? e.reliques : estArme(l) && e[l] ? [e[l]!] : [], o = l === 'relique' ? null : porteA(c.sac, c.tenue, l)
      const mieux = l !== 'relique' && !leg.length && c.sac.some(x => x.sorte === l && (!o || valeur(x) > valeur(o)))
      return `<li><button type="button" data-lieu="${l}" aria-pressed="${l === L}"${leg.length ? ' data-rarete="legendaire"' : o ? ` data-rarete="${o.rarete}"` : ''}>${svg(picto(l), 26)}<span><small>${LIEUX[l]}${mieux ? '<u>mieux dans le sac</u>' : ''}</small><strong>${leg.length ? leg.map(p => esc(LEGENDAIRES[p].nom)).join(', ') : o ? esc(nomObjet(o)) : '<s>Rien</s>'}</strong></span></button></li>`
    }
    const portee = L === 'relique' ? null : porteA(c.sac, c.tenue, L), legPortee = L !== 'relique' && estArme(L) ? e[L] : null
    const reference = legPortee && L !== 'relique' && estArme(L) ? { degats: bonusArme(e, L, c.pieces) } : portee ? stats(portee) : null
    const objet = (o: Objet) => {
      const sur = estPorte(c, o), el = elementDe(o), cout = coutPlus(o)
      return `<li class="sa-objet${sur ? ' porte' : ''}" data-rarete="${o.rarete}"><small>${RARETES[o.rarete].nom} · niveau ${o.niveau}${sur ? ' · porté' : ''}</small><strong>${esc(nomObjet(o))}${plus(o.plus, PLUS_MAX, 'amélioration')}</strong>
        <ul>${comparer(stats(o), sur ? null : reference).map(l => `<li${l.perdu ? ' class="perdu"' : ''}>${l.texte}${l.dit ? `<b class="${l.ecart > 0 ? 'mieux' : 'moins'}">${l.dit}</b>` : ''}</li>`).join('')}${el ? `<li>un coup sur quatre ${ELEMENTS[el]}</li>` : ''}</ul>
        <div><button type="button" data-porter="${o.u}">${sur ? 'Enlever' : 'Porter'}</button>${o.plus < PLUS_MAX ? `<button type="button" data-plus="${o.u}"${c.resine < cout ? ' disabled' : ''}>Améliorer<small>${cout} de résine</small></button>` : ''}${sur ? '' : `<button type="button" data-fondre="${o.u}">Recycler<small>rend ${resineDe(o)}</small></button>`}</div></li>`
    }
    const fiche = (p: Legendaire) => {
      const F = LEGENDAIRES[p], k = c.pieces[p]
      if (!k) return `<li class="absente"><strong>Pièce inconnue</strong><span>Un ${FICHES[ORDRE_HERAUTS.find(h => BUTIN[h].includes(p))!].nom} de Higgs la porte</span></li>`
      return `<li><button type="button" data-piece="${p}" aria-pressed="${porte(e, p)}"><strong>${esc(F.nom)}${plus(k, PIECE_MAX, 'niveau')}</strong><span>${esc(F.effet)}</span><em>${esc(F.memoire)} ${apport(p, k)}</em></button></li>`
    }
    const leg = (Object.keys(LEGENDAIRES) as Legendaire[]).filter(p => LEGENDAIRES[p].sorte === L), n = Object.keys(c.pieces).length
    const l = c.sac.filter(o => o.sorte === L).sort((a, b) => +estPorte(c, b) - +estPorte(c, a) || valeur(b) - valeur(a)), vieux = depassees(c)
    z.innerHTML = `<div class="sa-porte"><ul>${([...ORDRE_SORTES, 'relique'] as Lieu[]).map(place).join('')}</ul></div>
      <div class="sa-pieces"><p class="sa-sac">Sac ${c.sac.length} / ${SAC_MAX} · Résine ${c.resine}${vieux.length ? `<button type="button" data-lot>Recycler les moins bons<small>${pluriel(vieux.length, 'objet')}, rend ${vieux.reduce((s, o) => s + resineDe(o), 0)}</small></button>` : ''}</p>
      ${leg.length ? `<section><h3>${L === 'relique' ? `Reliques, ${NB_RELIQUES} à la fois` : 'Légendaires'} · ${pluriel(n, 'pièce retrouvée', 'pièces retrouvées')} sur ${NB_LEGENDAIRES}</h3><ul>${leg.map(fiche).join('')}</ul></section>` : ''}
      ${L === 'relique' ? '' : `<section><h3>${LIEUX[L]} : dans le sac</h3>${l.length ? `<ul class="sa-objets">${l.map(objet).join('')}</ul>` : '<p>Rien pour cet emplacement. Créatures, nids et quêtes laissent des objets, au style de leur zone.</p>'}</section>`}</div>`
    // la page se redessine sur place : même défilement, et le clavier reste où il était
    const refaire = (cible: string, haut = z.querySelector('.sa-pieces')!.scrollTop, page = z.scrollTop) => {
      this.pageEquipement(z, c)
      z.querySelector('.sa-pieces')!.scrollTop = haut
      z.scrollTop = page
      ;(z.querySelector<HTMLButtonElement>(`${cible}:not(:disabled)`) ?? z.querySelector<HTMLElement>(`[data-lieu="${this.lieu}"]`))?.focus({ preventScroll: true })
    }
    const sur = (attribut: string, agir: (v: string) => void) => z.querySelectorAll<HTMLButtonElement>(`[data-${attribut}]`).forEach(b => b.addEventListener('click', () => { const v = b.dataset[attribut]!; agir(v); refaire(`[data-${attribut}="${v}"]`) }))
    z.querySelectorAll<HTMLButtonElement>('[data-lieu]').forEach(b => b.addEventListener('click', () => {
      this.lieu = b.dataset.lieu as Lieu
      refaire(`[data-lieu="${this.lieu}"]`, 0)
      // au téléphone la liste est sous les emplacements : on y descend
      if (z.scrollHeight > z.clientHeight + 40) z.scrollTop = z.querySelector<HTMLElement>('.sa-pieces')!.offsetTop - z.offsetTop
    }))
    sur('piece', v => c.equiper(v as Legendaire))
    sur('porter', v => c.porterObjet(+v))
    sur('plus', v => c.ameliorer(+v))
    this.confirmer(z, '[data-fondre]', 'Appuyez encore', b => { c.recycler([+b.dataset.fondre!]); refaire('[data-porter]') })
    this.confirmer(z, '[data-lot]', 'Appuyez encore', () => { c.recycler(depassees(c).map(o => o.u)); refaire('[data-porter]') })
  }

  /** Le visage perdu : neuf éclats de masque, un par général. Ceux que l'on ne connaît pas encore restent dans l'ombre. */
  private pageVisage(z: HTMLElement, c: Carnet) {
    const l = Object.keys(GENERAUX) as General[], n = c.repris.length
    z.innerHTML = `<div class="sa-visage"><svg viewBox="0 0 200 260" role="img" aria-label="${pluriel(n, 'éclat retrouvé', 'éclats retrouvés')} sur ${NB_GENERAUX}">${ECLATS.map((d, i) => `<path d="${d}" class="${c.repris.includes(l[i]) ? 'rendu' : ''}"/>`).join('')}</svg><p>${n ? `${pluriel(n, 'éclat')} sur ${NB_GENERAUX}. ${n < NB_GENERAUX ? 'Le reste est encore entre les mains de Higgs.' : 'Votre visage est entier.'}` : 'Higgs porte votre visage. Chacun de ses généraux en garde un éclat.'}</p></div>
      <div class="sa-generaux"><ul>${l.map(g => { const G = GENERAUX[g], r = c.repris.includes(g); return `<li class="${r ? 'rendu' : ''}"><strong>${esc(r || G.pret ? G.nom : 'Inconnu')}</strong><span>${esc(r || G.pret ? G.titre : 'Personne n’en parle encore')}</span>${r && G.don ? `<em><b>${esc(DONS[G.don].nom)}</b> ${esc(DONS[G.don].effet)}.</em>` : ''}${r && g === 'tocsin' ? '<em>Trait rendu : l’œil droit de Mike.</em>' : r && g === 'dilemme' ? '<em>Trait rendu : l’œil gauche de Mike.</em>' : r && g === 'savant' ? '<em>Trait rendu : la bouche de Mike.</em>' : r && g === 'maitre' ? '<em>Trait rendu : la main droite de Mike.</em>' : r && g === 'oeil' ? '<em>Trait rendu : l’oreille gauche de Mike.</em>' : r && g === 'boucle' ? '<em>Trait rendu : l’oreille droite de Mike.</em>' : ''}</li>` }).join('')}</ul>
      ${c.scenes.length ? `<div class="sy-actions">${c.scenes.map((s, i) => `<button type="button" data-scene="${i}">${esc(s.texte)}</button>`).join('')}</div>` : ''}</div>`
    z.querySelectorAll<HTMLButtonElement>('[data-scene]').forEach(b => b.addEventListener('click', () => c.scenes[+b.dataset.scene!].revoir()))
  }

  private pageRecueil(z: HTMLElement, c: Carnet) {
    if (!c.lus.length) { z.innerHTML = '<p class="sa-rien">Les souvenirs que vous lisez dans ce cerveau se rangent ici, zone par zone.</p>'; return }
    z.innerHTML = `<div class="sa-recueil"><input type="search" placeholder="Chercher dans vos lectures" aria-label="Chercher dans vos lectures"><div></div></div>`
    const champ = z.querySelector('input')!, liste = z.querySelector<HTMLElement>('.sa-recueil > div')!
    const simple = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const montrer = () => {
      const mots = simple(champ.value).split(/\s+/).filter(Boolean)
      const l = c.lus.filter(s => { const t = simple(`${s.node.x} ${s.node.p ?? ''}`); return mots.every(m => t.includes(m)) })
      const zones = [...new Set(l.map(s => s.comp))].sort((a, b) => REGIONS[a].title.localeCompare(REGIONS[b].title, 'fr'))
      liste.innerHTML = zones.map(k => {
        const d = l.filter(s => s.comp === k)
        return `<section style="--c:${regionColor(k)}"><h3>${REGIONS[k].title} <small>${d.length}</small></h3><ul>${d.map(s => `<li><button type="button" data-i="${s.i}">${esc(s.node.x || 'Souvenir sans aperçu')}</button></li>`).join('')}</ul></section>`
      }).join('') || '<p class="sa-rien">Aucune lecture ne contient ces mots.</p>'
      liste.querySelectorAll<HTMLButtonElement>('[data-i]').forEach(b => b.addEventListener('click', () => c.relire(c.lus.find(s => s.i === +b.dataset.i!)!)))
    }
    champ.addEventListener('input', montrer)
    montrer()
  }

  dispose() {
    this.fin.abort()
    clearTimeout(this.minTitre)
    clearTimeout(this.minParole)
    this.combat(false)
    this.hud.racine.classList.remove('aventure', 'duel')
    this.bouton.remove()
    this.racine.remove()
  }
}
export { pluriel }
