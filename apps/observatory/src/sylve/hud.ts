/* Interface de la Sylve : boussole, invites, lecture d'un souvenir, carte, atelier, pause. */
import * as THREE from 'three'
import { REGIONS, regionColor, type MemoryDetail } from '../api'
import type { Action, Source } from './commandes'
import type { Monde, Souvenir } from './monde'
import { nommer, nomPropre } from './tenue.ts'
import { ACCORD, CATALOGUE, type Apparence, type Progression, type Reglages } from './progression'
import { NIVEAU_EAU } from './terrain'

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
export const svg = (d: string, t = 18) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const IC = {
  croix: svg('<path d="M18 6 6 18M6 6l12 12"/>', 16),
  carte: svg('<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2Z M9 4v14M15 6v14"/>'),
  masque: svg('<path d="M4 6c5-2 11-2 16 0 0 8-3 13-8 15-5-2-8-7-8-15Z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/>'),
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
  graine: svg('<path d="M12 3c5 4 6 12 0 18-6-6-5-14 0-18Z M12 9v12"/>', 15),
  livre: svg('<path d="M4 5c3-1 6 0 8 2 2-2 5-3 8-2v13c-3-1-6 0-8 2-2-2-5-3-8-2Z M12 7v13"/>', 15),
  zone: svg('<circle cx="12" cy="12" r="8"/><path d="m15 9-2 5-4 1 2-5Z"/>', 15),
}

/** Nom de la touche selon l'appareil utilisé. */
export const NOMS: Record<Action, [string, string]> = {
  saut: ['Espace', 'A'], agir: ['E', 'X'], glisser: ['F', 'B'], carte: ['M', 'Select'], appel: ['C', 'Y'], atelier: ['P', '↑'], retour: ['Échap', 'Start'],
  carnet: ['J', '←'], attaque: ['Clic gauche', 'RB'], pouvoir: ['Clic droit', 'RT'], esquive: ['A', 'LB'], viser: ['R', 'LT'], arme1: ['1', '→'], arme2: ['2', '→'], arme3: ['3', '→'], armeSuivante: ['', '→'],
}
// l'esquive se lit par position : on affiche la lettre réelle du clavier (A en AZERTY, Q en QWERTY)
void (navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then(m => { NOMS.esquive[0] = (m.get('KeyQ') ?? 'a').toUpperCase() }).catch(() => {})

export interface Invite { action: Action | null; texte: string; jauge?: number } // sans action : simple information
export interface Gestes {
  reprendre(): void
  quitter(souvenir?: string): void
  ouvrirCarte(): void
  ouvrirAtelier(): void
  ouvrirPause(): void
  voyager(comp: string): void
  glisser(s: Souvenir, vers: number): void
  apparence(a: Apparence): void
  reglages(r: Reglages): void
  bouton(a: Action, enfonce: boolean): void
}
export type Panneau = 'lecture' | 'carte' | 'atelier' | 'pause' | 'titre' | 'dialogue' | 'carnet' | 'epreuve' | null
/** Objectif montré sur la carte et la boussole. */
export interface ReperePose { x: number; y: number; z: number }
/** Ce que l'aventure ajoute au panneau de pause. */
export interface ExtraPause { aide(manette: boolean): [string, string][]; html(): string; brancher(p: HTMLElement): void }

export class Hud {
  readonly racine = document.createElement('div')
  panneau: Panneau = null
  private source: Source = 'clavier'
  private mini: CanvasRenderingContext2D
  private fond: HTMLCanvasElement | null = null // relief du monde vu du ciel
  private monde: Monde | null = null
  private cleInvites = ''
  private minuteur = 0
  private dernierFocus: HTMLElement | null = null
  reperes: readonly ReperePose[] = []
  extraPause: ExtraPause | null = null // aventure seulement
  private jetonLecture = 0 // identifie la lecture en cours : une réponse en retard ne doit pas toucher un autre panneau

  constructor(private prog: Progression, private g: Gestes) {
    const r = this.racine
    r.id = 'sylve-hud'
    r.innerHTML = `
      <div class="sy-haut">
        <div class="sy-lieu"><strong data-lieu></strong><span data-zone></span></div>
        <div class="sy-compteurs">
          <span title="Graines réveillées dans ce cerveau">${IC.graine}<b data-graines>0</b></span>
          <span title="Souvenirs lus dans ce cerveau">${IC.livre}<b data-lus>0</b></span>
          <span title="Zones découvertes dans ce cerveau">${IC.zone}<b data-zones>0</b></span>
        </div>
        <div class="sy-boutons">
          <button type="button" data-ouvre="carte" aria-label="Carte (M)" title="Carte (M)">${IC.carte}</button>
          <button type="button" data-ouvre="atelier" aria-label="Atelier du personnage (P)" title="Atelier du personnage (P)">${IC.masque}</button>
          <button type="button" data-ouvre="pause" aria-label="Pause (Échap)" title="Pause (Échap)">${IC.pause}</button>
        </div>
      </div>
      <canvas class="sy-mini" width="320" height="320" aria-hidden="true"></canvas>
      <div class="sy-annonce" aria-live="polite"></div>
      <div class="sy-bulle" hidden></div>
      <div class="sy-invites" aria-live="polite"></div>
      <div class="sy-notes" aria-live="polite"></div>
      <div class="sy-tactile" aria-hidden="true">
        <div class="sy-manche"><i></i></div>
        <div class="sy-pouce"><button type="button" data-a="appel">Guide</button><button type="button" data-a="glisser">Glisser</button><button type="button" data-a="agir">Agir</button><button type="button" data-a="saut" class="grand">Saut</button></div>
      </div>
      <section class="sy-panneau" hidden role="dialog"></section>
      <div class="sy-voile"><div><i></i><p></p></div></div>`
    this.mini = r.querySelector<HTMLCanvasElement>('.sy-mini')!.getContext('2d')!
    r.querySelectorAll<HTMLButtonElement>('[data-ouvre]').forEach(b => b.addEventListener('click', e => {
      // à la souris ou au doigt on ôte le focus ; au clavier (detail 0) il reste, pour être rendu à la fermeture
      if (e.detail) b.blur()
      ;({ carte: this.g.ouvrirCarte, atelier: this.g.ouvrirAtelier, pause: this.g.ouvrirPause })[b.dataset.ouvre as 'carte']()
    }))
    this.brancher(r)
  }
  /** Boutons tactiles : chacun appuie et relâche l'action qu'il porte. */
  brancher(r: HTMLElement) {
    r.querySelectorAll<HTMLButtonElement>('[data-a]').forEach(b => {
      const a = b.dataset.a as Action
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.g.bouton(a, true) })
      for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => this.g.bouton(a, false))
    })
  }

  get manche() { return this.racine.querySelector<HTMLElement>('.sy-manche')! }
  private q<T extends HTMLElement = HTMLElement>(s: string) { return this.racine.querySelector<T>(s)! }

  setSource(s: Source) {
    this.source = s
    this.racine.classList.toggle('tactile', s === 'tactile')
    this.cleInvites = ''
  }
  touche(a: Action) { return this.source === 'manette' ? NOMS[a][1] : NOMS[a][0] }

  /* ── état permanent ── */
  entrer(m: Monde) {
    this.monde = m
    this.fond = dessinerFond(m)
    this.q('[data-lieu]').textContent = m.agent
    this.compter()
  }
  compter() {
    const m = this.monde
    if (!m) return
    const graines = m.souvenirs.filter(s => s.isole)
    this.q('[data-graines]').textContent = `${graines.filter(s => s.eveille).length} / ${graines.length}`
    this.q('[data-lus]').textContent = `${m.souvenirs.filter(s => s.lu).length} / ${m.souvenirs.length}`
    this.q('[data-zones]').textContent = `${this.prog.ensemble('zones', m.agent).size} / 10`
  }
  zone(comp: string) {
    const z = this.q('[data-zone]'), r = REGIONS[comp]
    z.textContent = `${r.title} · ${r.region}`
    z.style.setProperty('--c', regionColor(comp))
  }
  annoncer(comp: string, n: number) {
    const r = REGIONS[comp]
    this.banniere('Zone découverte', r.title, `${r.region} · ${n ? `${n.toLocaleString('fr-FR')} souvenir${n > 1 ? 's' : ''}` : 'encore endormie'}`, regionColor(comp))
  }
  /** Grand titre qui passe au centre de l'écran. */
  banniere(sur: string, titre: string, sous: string, couleur: string) {
    const a = this.q('.sy-annonce')
    a.innerHTML = `<em>${esc(sur)}</em><strong style="--c:${couleur}">${esc(titre)}</strong><span>${esc(sous)}</span>`
    a.classList.remove('joue')
    void a.offsetWidth // relance l'animation
    a.classList.add('joue')
    a.onanimationend = () => a.classList.remove('joue') // le titre passé, l'aperçu des souvenirs revient
  }
  noter(t: string) {
    const z = this.q('.sy-notes'), n = document.createElement('div')
    for (const d of [...z.children]) if (d.textContent === t) d.remove() // la même note ne s'empile pas
    n.textContent = t
    z.append(n)
    setTimeout(() => n.remove(), 5200)
  }

  inviter(l: Invite[]) {
    const cle = this.source + l.map(i => i.action + i.texte).join('|')
    const z = this.q('.sy-invites')
    if (cle !== this.cleInvites) {
      this.cleInvites = cle
      z.innerHTML = l.map(i => `<div${i.action ? '' : ' class="info"'}>${i.action ? `<kbd>${this.touche(i.action)}</kbd>` : ''}<span>${esc(i.texte)}</span></div>`).join('')
    }
    l.forEach((i, k) => (z.children[k] as HTMLElement).style.setProperty('--j', `${(i.jauge ?? 0) * 100}%`))
  }

  /** Aperçu du souvenir le plus proche, accroché à la plante. */
  bulle(s: Souvenir | null, x = 0, y = 0) {
    const b = this.q('.sy-bulle')
    b.hidden = !s
    if (!s) return
    const cle = s.node.id + s.eveille
    if (b.dataset.cle !== cle) {
      b.dataset.cle = cle
      b.style.setProperty('--c', regionColor(s.comp))
      b.innerHTML = `<p>${s.eveille ? esc(s.node.x || 'Souvenir sans aperçu') : 'Graine endormie : ce souvenir n’est relié à aucun autre.'}</p>`
    }
    b.style.transform = `translate(-50%, -100%) translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }

  voile(texte: string | null) {
    const v = this.q('.sy-voile')
    v.classList.toggle('visible', texte !== null)
    if (texte !== null) v.querySelector('p')!.textContent = texte
  }

  /* ── panneaux ── */
  ouvrir(p: Exclude<Panneau, null>, titre: string, html: string) {
    if (!this.panneau) this.dernierFocus = document.activeElement as HTMLElement | null
    this.panneau = p
    const s = this.q('.sy-panneau')
    s.className = `sy-panneau sy-${p}`
    s.style.removeProperty('--c')
    s.setAttribute('aria-label', titre)
    s.hidden = false
    s.innerHTML = `<header><h2>${esc(titre)}</h2><button type="button" data-fermer aria-label="Fermer" title="Fermer">${IC.croix}</button></header><div class="sy-corps">${html}</div>`
    this.racine.classList.add('occupe')
    this.q('.sy-annonce').classList.remove('joue') // le titre de zone laisse la place au panneau
    s.querySelector('[data-fermer]')!.addEventListener('click', () => this.g.reprendre())
    ;(s.querySelector<HTMLElement>('[data-premier]') ?? s.querySelector<HTMLElement>('[data-fermer]'))!.focus({ preventScroll: true })
    return s
  }
  /** Déplace la sélection parmi les commandes du panneau ouvert (manette, flèches). */
  naviguer(sens: number) {
    const l = [...this.q('.sy-panneau').querySelectorAll<HTMLElement>('button:not(:disabled), input, select')].filter(e => e.offsetParent)
    const i = l.indexOf(document.activeElement as HTMLElement)
    l[(i + sens + l.length) % l.length]?.focus()
  }
  fermer() {
    clearInterval(this.minuteur)
    this.panneau = null
    this.q('.sy-panneau').hidden = true
    this.racine.classList.remove('occupe')
    if (this.dernierFocus?.isConnected) this.dernierFocus.focus({ preventScroll: true })
    else (document.activeElement as HTMLElement | null)?.blur()
  }

  lire(s: Souvenir, charge: Promise<MemoryDetail>) {
    const r = REGIONS[s.comp], m = this.monde!
    const jeton = ++this.jetonLecture
    const actuelle = () => jeton === this.jetonLecture && this.panneau === 'lecture'
    const p = this.ouvrir('lecture', r.title, `<p class="sy-meta" data-meta>${r.region}</p><div class="sy-texte" role="region" aria-label="Texte du souvenir" tabindex="0" aria-busy="true">${esc(s.node.x)}</div><div data-suite></div>`)
    p.style.setProperty('--c', regionColor(s.comp))
    charge.then(d => {
      if (!actuelle()) return
      const t = p.querySelector<HTMLElement>('.sy-texte')!
      t.removeAttribute('aria-busy')
      t.textContent = d.content
      const jour = new Date(d.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
      p.querySelector('[data-meta]')!.textContent = `${r.region} · ${jour} · importance ${Math.round(d.importance * 100)} %`
      const liens = s.liens.slice(0, 12).map(l => ({ l, v: m.souvenirs[l.vers] }))
      p.querySelector('[data-suite]')!.innerHTML = (liens.length
        ? `<h3>${s.liens.length} filament${s.liens.length > 1 ? 's' : ''}</h3><ul>${liens.map(({ l, v }) => `<li><button type="button" data-vers="${l.vers}" style="--c:${regionColor(v.comp)}"><span>${esc(v.node.x || 'Souvenir')}</span><em>Glisser</em></button></li>`).join('')}</ul>`
        : '<p class="sy-vide">Aucun filament ne part d’ici.</p>') + '<button type="button" class="sy-lien" data-obs>Voir dans l’Observatoire</button>'
      p.querySelectorAll<HTMLButtonElement>('[data-vers]').forEach(b => b.addEventListener('click', () => this.g.glisser(s, +b.dataset.vers!)))
      p.querySelector('[data-obs]')!.addEventListener('click', () => this.g.quitter(s.node.id))
    }).catch((e: Error) => {
      if (!actuelle()) return
      const t = p.querySelector('.sy-texte')
      if (t) { t.removeAttribute('aria-busy'); t.textContent = `Impossible de lire ce souvenir (${e.message}). Aperçu : ${s.node.x}` }
    })
  }

  pause(premiere: boolean) {
    const r = this.prog.d.reglages, t = this.prog.totaux()
    const n = (v: number, un: string, des: string) => `${v.toLocaleString('fr-FR')} ${v > 1 ? des : un}`
    const k = (a: string, b: string) => `<div><dt>${a}</dt><dd>${b}</dd></div>`
    const man = this.source === 'manette', tac = this.source === 'tactile'
    const p = this.ouvrir('pause', premiere ? 'La Sylve Synaptique' : 'Pause', `
      ${premiere && !this.extraPause ? '<p>Chaque plante est un souvenir. Réveillez les graines endormies, glissez le long des filaments et découvrez les dix zones de chaque cerveau.</p>' : ''}
      <dl>${tac ? k('Pouce gauche', 'marcher, courir en poussant plus loin') + k('Pouce droit', 'regarder') + k('Saut maintenu', 'planer')
        : man ? k('Stick gauche', 'se déplacer') + k('Gâchette droite', 'courir') + k('A', 'sauter, maintenir pour planer') + k('X', 'lire ou réveiller') + k('B', 'glisser sur un filament') + k('Y', 'le compagnon montre une graine')
        : k('ZQSD ou flèches', 'se déplacer') + k('Maj', 'courir') + k('Souris', 'regarder, molette pour la distance') + k('Espace', 'sauter, maintenir pour planer') + k('E', 'lire ou réveiller') + k('F', 'glisser sur un filament') + k('C', 'le compagnon montre une graine') + k('M / P', 'carte / atelier')}${this.extraPause && !tac ? this.extraPause.aide(man).map(l => k(...l)).join('') : ''}</dl>
      <div class="sy-regl">
        <label>Sensibilité <input type="range" min="0.3" max="2.2" step="0.1" value="${r.sensibilite}" data-r="sensibilite"></label>
        <label>Qualité <select data-r="qualite">${(['auto', 'basse', 'moyenne', 'haute'] as const).map(q => `<option value="${q}"${q === r.qualite ? ' selected' : ''}>${{ auto: 'Automatique', basse: 'Basse', moyenne: 'Moyenne', haute: 'Haute' }[q]}</option>`).join('')}</select></label>
        <label><input type="checkbox" data-r="inverserY"${r.inverserY ? ' checked' : ''}> Inverser l’axe vertical</label>
      </div>
      ${this.extraPause?.html() ?? ''}
      ${premiere ? '' : `<p class="sy-vide">Au total, ${n(t.graines, 'graine réveillée', 'graines réveillées')}, ${n(t.lus, 'souvenir lu', 'souvenirs lus')}, ${n(t.cerveaux, 'cerveau visité', 'cerveaux visités')} et ${n(t.glisses, 'glissade', 'glissades')}. La progression reste dans ce navigateur.</p>`}
      <div class="sy-actions"><button type="button" class="plein" data-reprendre data-premier>${premiere ? 'Entrer dans la Sylve' : 'Reprendre'}</button><button type="button" data-quitter>Retour à l’Observatoire</button></div>`)
    p.querySelector('[data-reprendre]')!.addEventListener('click', () => this.g.reprendre())
    p.querySelector('[data-quitter]')!.addEventListener('click', () => this.g.quitter())
    this.extraPause?.brancher(p)
    p.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-r]').forEach(i => i.addEventListener('input', () => {
      if (i.dataset.r === 'sensibilite') r.sensibilite = +i.value
      else if (i.dataset.r === 'qualite') r.qualite = i.value as Reglages['qualite']
      else r.inverserY = (i as HTMLInputElement).checked
      this.prog.sauver()
      this.g.reglages(r)
    }))
  }

  /** Texte de l'histoire, au nom du personnage. */
  nommer(t: string) { return nommer(t, this.prog.d.nom) }

  atelier() {
    const a = this.prog.d.apparence, t = this.prog.totaux()
    const p = this.ouvrir('atelier', 'Atelier', `<fieldset class="sy-nom"><legend><label for="sy-nom">Nom</label></legend><input id="sy-nom" type="text" maxlength="20" autocomplete="off" spellcheck="false" value="${esc(this.prog.d.nom)}">
      <label class="sy-case"><input type="checkbox" data-montrer${this.prog.d.montrer ? ' checked' : ''}><span>Montrer l’équipement porté<small>En Aventure. Décochez pour garder vos choix ci-dessous</small></span></label></fieldset>` + (Object.keys(CATALOGUE) as (keyof Apparence)[]).map(k => `
      <fieldset><legend>${CATALOGUE[k].titre}</legend><div class="sy-choix${CATALOGUE[k].choix[0].couleur ? ' couleurs' : ''}">${CATALOGUE[k].choix.map(c => {
        const ok = this.prog.ouvert(c, t), info = ok ? c.nom : `${c.nom} : ${this.prog.condition(c)}`
        return `<button type="button" data-k="${k}" data-v="${c.id}" aria-pressed="${a[k] === c.id}" aria-label="${info}" title="${info}"${ok ? '' : ' disabled'}${c.couleur ? ` style="--c:${c.couleur}"` : ''}>${c.couleur ? '' : `<span>${c.nom}</span>${ok ? '' : `<small>${this.prog.condition(c)}</small>`}`}</button>`
      }).join('')}</div>${CATALOGUE[k].choix[0].couleur && CATALOGUE[k].choix[0].id !== ACCORD ? CATALOGUE[k].choix.filter(c => !this.prog.ouvert(c, t)).map(c => `<small class="sy-cond">${c.nom} : ${this.prog.condition(c)}</small>`).join('') : ''}</fieldset>`).join(''))
    const accorder = () => p.style.setProperty('--accord', CATALOGUE.etoffe.choix.find(c => c.id === a.etoffe)?.couleur ?? '')
    accorder()
    const nom = p.querySelector<HTMLInputElement>('#sy-nom')!
    nom.addEventListener('change', () => { nom.value = this.prog.d.nom = nomPropre(nom.value); this.prog.sauver() })
    nom.addEventListener('keydown', e => { if (e.key === 'Enter') nom.blur() })
    p.querySelector<HTMLInputElement>('[data-montrer]')!.addEventListener('change', e => { this.prog.d.montrer = (e.target as HTMLInputElement).checked; this.prog.sauver(); this.g.apparence(a) })
    p.querySelectorAll<HTMLButtonElement>('[data-k]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k as keyof Apparence
      a[k] = b.dataset.v!
      if (k === 'etoffe') accorder()
      p.querySelectorAll(`[data-k="${k}"]`).forEach(o => o.setAttribute('aria-pressed', String(o === b)))
      this.prog.sauver()
      this.g.apparence(a)
    }))
  }

  carte(joueur: THREE.Vector3, cap: number) {
    const m = this.monde!, vues = this.prog.ensemble('zones', m.agent)
    const p = this.ouvrir('carte', `Carte de ${m.agent}`, `<div class="sy-plan"><canvas width="900" height="900"></canvas><div></div></div><p class="sy-vide">Choisissez une zone découverte pour vous y rendre. Les points creux sont des graines endormies.${this.reperes.length ? ' Le losange doré marque votre objectif.' : ''}</p>`)
    const c = p.querySelector('canvas')!.getContext('2d')!, R = m.terrain.rayon * 1.02, e = 450 / R
    const dessin = () => {
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, 900, 900)
      c.save()
      c.beginPath(); c.arc(450, 450, 446, 0, 7); c.clip()
      const F = m.terrain.etendue * e
      c.drawImage(this.fond!, 450 - F, 450 - F, F * 2, F * 2)
      // brouillard sur les zones inconnues
      c.filter = 'blur(14px)'
      c.fillStyle = 'rgba(3,6,14,.86)'
      for (const s of m.terrain.secteurs) if (!vues.has(s.comp)) {
        c.beginPath(); c.arc(450, 450, 470, s.debut, s.fin); c.arc(450, 450, m.terrain.rayonCentre * e, s.fin, s.debut, true); c.fill()
      }
      c.filter = 'none'
      for (const s of m.souvenirs) {
        if (!vues.has(s.comp)) continue
        c.beginPath()
        c.arc(450 + s.x * e, 450 + s.z * e, s.eveille ? 1.8 : 2.6, 0, 7)
        if (s.eveille) { c.fillStyle = regionColor(s.comp); c.globalAlpha = s.lu ? 0.95 : 0.5; c.fill() } else { c.strokeStyle = '#eef4ff'; c.globalAlpha = 0.6; c.lineWidth = 1; c.stroke() }
      }
      c.globalAlpha = 1
      for (const q of m.portails) { c.strokeStyle = q.couleur; c.lineWidth = 3; c.beginPath(); c.arc(450 + q.x * e, 450 + q.z * e, 7, 0, 7); c.stroke() }
      for (const q of this.reperes) losange(c, 450 + q.x * e, 450 + q.z * e, 12)
      c.restore()
      fleche(c, 450 + joueur.x * e, 450 + joueur.z * e, cap, 15)
    }
    dessin()
    const z = p.querySelector<HTMLElement>('.sy-plan > div')!
    const lieux = [{ comp: 'reflexes', x: 0, z: 0 }, ...m.terrain.secteurs.map(s => ({ comp: s.comp, x: s.ancre.x, z: s.ancre.z }))]
    z.innerHTML = lieux.map(l => {
      const ok = vues.has(l.comp), n = m.souvenirs.filter(s => s.comp === l.comp && !s.eveille).length
      return `<button type="button" data-comp="${l.comp}" style="left:${50 + (l.x / R) * 50}%;top:${50 + (l.z / R) * 50}%;--c:${regionColor(l.comp)}"${ok ? '' : ' disabled aria-label="Zone non découverte"'}>${ok ? `${REGIONS[l.comp].title}${n ? `<small>${n} graine${n > 1 ? 's' : ''}</small>` : ''}` : '?'}</button>`
    }).join('')
    z.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.addEventListener('click', () => this.g.voyager(b.dataset.comp!)))
  }

  /** Boussole circulaire, orientée comme la caméra. */
  majMini(joueur: THREE.Vector3, cap: number, vue: number, graine: Souvenir | null) {
    const c = this.mini, m = this.monde
    if (!m || !this.fond) return
    const T = 320, portee = 46, e = T / 2 / portee
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, T, T)
    c.save()
    c.beginPath(); c.arc(T / 2, T / 2, T / 2 - 4, 0, 7); c.clip()
    c.fillStyle = '#04070f'
    c.fillRect(0, 0, T, T)
    c.translate(T / 2, T / 2)
    c.rotate(vue - Math.PI) // l'avant de la caméra pointe vers le haut
    c.scale(e, e)
    c.translate(-joueur.x, -joueur.z)
    const F = m.terrain.etendue
    c.drawImage(this.fond, -F, -F, F * 2, F * 2)
    for (const s of m.souvenirs) {
      if (Math.abs(s.x - joueur.x) > portee || Math.abs(s.z - joueur.z) > portee) continue
      c.beginPath()
      c.arc(s.x, s.z, s.eveille ? 0.75 : 1.15, 0, 7)
      if (s.eveille) { c.fillStyle = regionColor(s.comp); c.globalAlpha = s.lu ? 1 : 0.6; c.fill() } else { c.globalAlpha = 1; c.strokeStyle = '#eef4ff'; c.lineWidth = 0.4; c.stroke() }
    }
    c.globalAlpha = 1
    for (const q of m.portails) { c.strokeStyle = q.couleur; c.lineWidth = 0.9; c.beginPath(); c.arc(q.x, q.z, 1.9, 0, 7); c.stroke() }
    if (graine) {
      // la graine visée, ramenée au bord si elle est loin
      const dx = graine.x - joueur.x, dz = graine.z - joueur.z, d = Math.hypot(dx, dz), k = Math.min(1, (portee - 4) / Math.max(d, 1))
      c.fillStyle = '#fff'
      c.beginPath(); c.arc(joueur.x + dx * k, joueur.z + dz * k, 1.5, 0, 7); c.fill()
    }
    for (const q of this.reperes) {
      // un objectif lointain reste visible au bord du cadran
      const dx = q.x - joueur.x, dz = q.z - joueur.z, k = Math.min(1, (portee - 4) / Math.max(Math.hypot(dx, dz), 1))
      losange(c, joueur.x + dx * k, joueur.z + dz * k, 2.4)
    }
    fleche(c, joueur.x, joueur.z, cap, 2.6)
    c.restore()
  }

  dispose() { clearInterval(this.minuteur); this.racine.remove() }
}

/** Objectif de quête : losange doré, la seule forme de cette couleur. */
function losange(c: CanvasRenderingContext2D, x: number, z: number, t: number) {
  c.beginPath(); c.moveTo(x, z - t); c.lineTo(x + t * 0.72, z); c.lineTo(x, z + t); c.lineTo(x - t * 0.72, z); c.closePath()
  c.fillStyle = '#ffd36a'; c.strokeStyle = '#1a1204'; c.lineWidth = t * 0.22
  c.fill(); c.stroke()
}

function fleche(c: CanvasRenderingContext2D, x: number, z: number, cap: number, t: number) {
  c.save()
  c.translate(x, z)
  c.rotate(-cap)
  c.beginPath(); c.moveTo(0, t); c.lineTo(-t * 0.62, -t * 0.7); c.lineTo(0, -t * 0.32); c.lineTo(t * 0.62, -t * 0.7); c.closePath()
  c.fillStyle = '#fff'
  c.shadowColor = 'rgba(0,0,0,.8)'
  c.shadowBlur = 6
  c.fill()
  c.restore()
}

/** Relief vu du ciel : teinte du biome ombrée par la pente. */
function dessinerFond(m: Monde) {
  const t = m.terrain, T = t.teintes.image.width, d = t.teintes.image.data as Uint8Array
  const cv = document.createElement('canvas')
  cv.width = cv.height = T
  const c = cv.getContext('2d')!, im = c.createImageData(T, T), pas = (2 * t.etendue) / T
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const x = (i + 0.5) * pas - t.etendue, z = (j + 0.5) * pas - t.etendue, k = (j * T + i) * 4
    const h = t.hauteur(x, z), o = h - t.hauteur(x + pas * 1.5, z + pas * 1.5)
    const eau = h < NIVEAU_EAU, l = eau ? 0.16 : Math.min(0.85, Math.max(0.08, 0.3 + o * 0.22 + h * 0.008))
    const lave = Math.hypot(x - t.lave.x, z - t.lave.z) < t.lave.r && h < t.lave.y
    // les teintes sont linéaires : racine carrée pour l'affichage
    im.data[k] = lave ? 255 : Math.sqrt(d[k] / 255) * 255 * l
    im.data[k + 1] = lave ? 120 : Math.sqrt(d[k + 1] / 255) * 255 * l + (eau ? 14 : 0)
    im.data[k + 2] = lave ? 60 : Math.sqrt(d[k + 2] / 255) * 255 * l + (eau ? 30 : 6)
    im.data[k + 3] = 255
  }
  c.putImageData(im, 0, 0)
  return cv
}
