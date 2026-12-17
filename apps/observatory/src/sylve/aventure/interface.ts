/* Interface de l'aventure : état du joueur, suivi de quête, paroles de la Voix, dialogues, épreuves et carnet. */
import './aventure.css'
import * as THREE from 'three'
import { REGIONS, regionColor } from '../../api'
import { esc, svg, type Hud, type ReperePose } from '../hud'
import type { Souvenir } from '../monde'
import { ARMES, ORDRE_ARMES } from './regles.ts'
import type { GenreQuete, Quete, QueteActive, TypeArme } from './types.ts'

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
}
const ARMES_IC: Record<TypeArme, string> = {
  lame: '<path d="M19.5 4.5 9 15M19.5 4.5l-1 4L10 17l-3-3 8.5-8.5ZM6 13l5 5M7.5 16.5 4 20"/>',
  baton: '<path d="M6 20 15 8"/><circle cx="17" cy="5.5" r="2.8"/><path d="M13 5c.5-2.5 3-3.8 5.5-3M20.5 8.5c-1 1.5-3 2-4.5 1.5"/>',
  arbalete: '<path d="M4.5 19.5 17 7M9 4.5c5 0 10.5 5.5 10.5 10.5M9 4.5 19.5 15M17 7l3-3M20 4l-2.8.3M20 4l-.3 2.8"/>',
}
const pictoDe = (g: GenreQuete, t = 20) => svg(GENRES[g][1], t)
const pluriel = (n: number, un: string, des = `${un}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? des : un}`
const metres = (d: number) => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`)

export interface Etat { niveau: number; dans: number; sur: number; vie: number; vieMax: number; influx: number; influxMax: number }
export interface Choix { texte: string; sous?: string; picto?: string; droite?: string; agir(): void }
export interface Carnet {
  etat: Etat
  resume: string
  actives: QueteActive[]
  suivie: string | null
  compte(q: QueteActive): { fait: number; total: number }
  suivre(id: string): void
  abandonner(id: string): void
  repondre(id: string): void
  lus: Souvenir[]
  relire(s: Souvenir): void
}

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
      <div class="sa-blesse"></div>
      <div class="sa-etat">
        <div class="sa-niveau"><strong data-niveau></strong><span data-vie></span></div>
        <div class="sa-barre vie" role="img" aria-label="Vie"><i></i><b></b></div>
        <div class="sa-barre influx" role="img" aria-label="Influx"><b></b></div>
        <div class="sa-barre xp" role="img" aria-label="Expérience"><b></b></div>
        <div class="sa-gains" aria-live="off"></div>
      </div>
      <div class="sa-suivi" hidden><div data-titre></div><p data-but></p><span data-loin></span></div>
      <div class="sa-cap" hidden aria-hidden="true"><i></i><span></span></div>
      <div class="sa-mire" hidden aria-hidden="true"></div>
      <div class="sa-ennemi" hidden><span></span><div class="sa-barre vie"><i></i><b></b></div></div>
      <div class="sa-degats" aria-hidden="true">${'<b></b>'.repeat(12)}</div>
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
    const cle = [e.niveau, e.dans, Math.ceil(e.vie), e.vieMax, Math.round(e.influx)].join()
    if (cle === this.cleEtat) return
    this.cleEtat = cle
    this.q('[data-niveau]').textContent = `Niveau ${e.niveau}`
    this.q('[data-vie]').textContent = `${Math.ceil(e.vie)} / ${e.vieMax}`
    const barre = (c: string, v: number) => this.q(`.sa-barre.${c}`).style.setProperty('--v', `${Math.max(0, Math.min(1, v)) * 100}%`)
    barre('vie', e.vie / e.vieMax)
    barre('influx', e.influx / e.influxMax)
    barre('xp', e.dans / e.sur)
    this.q('.sa-etat').classList.toggle('faible', e.vie / e.vieMax < 0.3)
  }
  gain(texte: string) {
    const z = this.q('.sa-gains'), d = document.createElement('div')
    d.textContent = texte
    z.append(d)
    while (z.children.length > 4) z.firstElementChild!.remove()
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
  /** Vie d'une créature, au-dessus d'elle : celle que l'on vise, ou la dernière touchée. */
  ennemi(v: { x: number; y: number; z: number; haut: number; vie: number; vieMax: number } | null, nom: string, verrou: boolean) {
    const e = this.q('.sa-ennemi'), p = v && this.p.set(v.x, v.y + v.haut + 0.5, v.z).project(this.cam)
    e.hidden = !p || p.z > 1
    if (!v || !p || e.hidden) return
    e.style.transform = `translate(${Math.round((p.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - p.y * 0.5) * innerHeight)}px)`
    const cle = nom + verrou + Math.ceil(v.vie)
    if (cle === this.cleEnnemi) return
    this.cleEnnemi = cle
    e.classList.toggle('verrou', verrou)
    e.querySelector('span')!.textContent = nom
    e.querySelector<HTMLElement>('.sa-barre')!.style.setProperty('--v', `${(v.vie / v.vieMax) * 100}%`)
  }
  /** Viseur des armes à distance ; il s'allume sur une créature. */
  mire(visible: boolean, sur: boolean) { const m = this.q('.sa-mire'); m.hidden = !visible; m.classList.toggle('sur', sur) }
  degats(x: number, y: number, z: number, n: number, mort: boolean) {
    const p = this.p.set(x, y, z).project(this.cam), l = this.q('.sa-degats').children
    if (p.z > 1) return
    const e = l[(this.iDegats = (this.iDegats + 1) % l.length)] as HTMLElement
    const a = (p.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 36, b = (0.5 - p.y * 0.5) * innerHeight, en = (dy: number, s: number) => `translate(${a}px, ${b - dy}px) translate(-50%, -50%) scale(${s})`
    e.textContent = String(n)
    e.className = mort ? 'mort' : ''
    e.animate([{ opacity: 0, transform: en(0, 0.6) }, { opacity: 1, transform: en(24, 1.2), offset: 0.16 }, { opacity: 1, transform: en(38, 1), offset: 0.6 }, { opacity: 0, transform: en(58, 1) }], { duration: 800, easing: 'ease-out' })
  }
  /** Arme en main, et pouvoir disponible ou non. */
  armes(type: TypeArme, pret: boolean, sortie: boolean) {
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
    z.querySelector('p')!.textContent = l.texte
  }
  get parle() { return this.minParole > 0 }
  taire() { clearTimeout(this.minParole); this.paroles = []; this.direSuite() }

  /* ── dialogue ── */
  dialogue(nom: string, texte: string, choix: Choix[], o: { details?: string; couleur?: string; panneau?: 'dialogue' | 'epreuve' } = {}) {
    const p = this.hud.ouvrir(o.panneau ?? 'dialogue', nom, `
      <p class="sa-dit">${esc(texte)}</p>${o.details ?? ''}
      <div class="sa-choix">${choix.map((c, i) => `<button type="button"${i ? '' : ' data-premier'}><kbd>${i + 1}</kbd>${c.picto ?? ''}<span>${esc(c.texte)}${c.sous ? `<small>${esc(c.sous)}</small>` : ''}</span>${c.droite ? `<em>${esc(c.droite)}</em>` : ''}</button>`).join('')}</div>`)
    if (o.couleur) p.style.setProperty('--c', o.couleur)
    p.querySelectorAll<HTMLButtonElement>('.sa-choix button').forEach((b, i) => b.addEventListener('click', () => choix[i].agir()))
    return p
  }
  /** Présentation d'une quête : récit puis objectifs. */
  detailsDe(q: Quete) { return `<ol class="sa-etapes">${q.etapes.map(e => `<li>${esc(e.texte)}</li>`).join('')}</ol><p class="sy-vide">${GENRES[q.genre][0]} · ${q.xp} points d’expérience</p>` }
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
  carnet(c: Carnet, onglet: 'quetes' | 'recueil' = 'quetes', choisie = c.suivie) {
    const p = this.hud.ouvrir('carnet', 'Carnet', `
      <div class="sa-onglets" role="tablist">${([['quetes', 'Quêtes'], ['recueil', 'Recueil']] as const).map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === onglet}" data-onglet="${k}">${n}</button>`).join('')}
        <span>${esc(c.resume)}</span></div>
      <div class="sa-pages" role="tabpanel"></div>`)
    p.querySelectorAll<HTMLButtonElement>('[data-onglet]').forEach(b => b.addEventListener('click', () => { this.carnet(c, b.dataset.onglet as 'quetes', choisie); this.hud.racine.querySelector<HTMLElement>(`[data-onglet="${b.dataset.onglet}"]`)?.focus() }))
    const z = p.querySelector<HTMLElement>('.sa-pages')!
    if (onglet === 'quetes') this.pageQuetes(z, c, choisie)
    else this.pageRecueil(z, c)
    z.querySelector<HTMLElement>('[data-premier]')?.focus({ preventScroll: true })
  }

  private pageQuetes(z: HTMLElement, c: Carnet, choisie: string | null) {
    const q = c.actives.find(a => a.id === choisie) ?? c.actives[0]
    if (!q) { z.innerHTML = '<p class="sa-rien">Aucune quête en cours. Parlez à la Voix, au pied du grand tronc de chaque cerveau.</p>'; return }
    const compte = c.compte(q), question = q.etapes[q.etape].type === 'question'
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
    this.hud.racine.classList.remove('aventure')
    this.bouton.remove()
    this.racine.remove()
  }
}
export { pluriel }
