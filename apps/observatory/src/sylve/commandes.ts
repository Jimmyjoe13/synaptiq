/* Clavier, souris, manette et tactile ramenés à un même état.
   Le déplacement est lu par position physique (e.code) : ZQSD et WASD fonctionnent sans réglage.
   La touche M est lue par la lettre affichée (e.key) : sur AZERTY, M n'est pas à la place du M QWERTY. */

export type Action = 'saut' | 'agir' | 'glisser' | 'carte' | 'appel' | 'atelier' | 'retour' | ActionAventure
/** Gestes qui n'existent qu'en mode Aventure. */
export type ActionAventure = 'carnet' | 'attaque' | 'pouvoir' | 'esquive' | 'viser' | 'arme1' | 'arme2' | 'arme3' | 'armeSuivante'
export type Source = 'clavier' | 'manette' | 'tactile'

const TOUCHES: Record<string, Action> = { Space: 'saut', KeyE: 'agir', KeyF: 'glisser', KeyC: 'appel', KeyP: 'atelier', Escape: 'retour' }
// manette standard : A saut, X agir, B glisser, Y appel, Select carte, Start retour, croix haut atelier
const BOUTONS: Record<number, Action> = { 0: 'saut', 2: 'agir', 1: 'glisser', 3: 'appel', 8: 'carte', 9: 'retour', 12: 'atelier' }
// Aventure : esquive à gauche de Z (A sur AZERTY), chiffres pour les armes, souris pour frapper
const TOUCHES_AVENTURE: Record<string, Action> = { KeyJ: 'carnet', KeyQ: 'esquive', KeyR: 'viser', Digit1: 'arme1', Digit2: 'arme2', Digit3: 'arme3' }
const SOURIS: Action[] = ['attaque', 'viser', 'pouvoir'] // boutons gauche, milieu, droit
// à la manette, les gâchettes servent au combat : on court en enfonçant le stick gauche
const BOUTONS_AVENTURE: Record<number, Action> = { ...BOUTONS, 4: 'esquive', 5: 'attaque', 6: 'viser', 7: 'pouvoir', 14: 'carnet', 15: 'armeSuivante' }
/** Gestes encore permis quand un panneau est ouvert. */
const PANNEAU = new Set<Action>(['retour', 'carte', 'atelier', 'agir', 'carnet'])

export class Commandes {
  /** Déplacement voulu : x vers la droite, y vers l'avant, norme ≤ 1. */
  x = 0
  y = 0
  course = false
  /** Rotation de caméra accumulée depuis la dernière lecture (radians). */
  regardX = 0
  regardY = 0
  zoom = 0
  source: Source = 'clavier'
  bloque = false // un panneau est ouvert : on ne bouge plus
  aventure = false // active les gestes de combat et le carnet
  menus = false // la manette parcourt les panneaux : croix ou stick pour choisir, A pour valider
  onNaviguer: (sens: number) => void = () => {}
  onValider: () => void = () => {}
  private enfonce = new Set<string>()
  private tenues = new Map<string, Action>() // action déclenchée par chaque touche : le relâchement reste apparié même si Maj change la lettre
  private maintenu = new Set<Action>()
  private presse = new Set<Action>()
  private boutons = new Map<number, boolean>()
  private stick = { x: 0, y: 0, course: false }
  private doigts = new Map<number, { x: number; y: number; role: 'stick' | 'vue'; ox: number; oy: number }>()
  private fin = new AbortController()
  private glisse = false
  private avaitSouris = false
  private sansVerrou = false // le navigateur refuse de capturer la souris : un clic frappe quand même
  private courir = false // course enclenchée au stick (aventure)
  private l3 = false
  private repriseMenu = 0
  private manche: HTMLElement | null = null
  onSource: (s: Source) => void = () => {}
  onVerrou: (actif: boolean) => void = () => {}

  constructor(private zone: HTMLElement) {
    const o = { signal: this.fin.signal }
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea') && e.code !== 'Escape') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const a = this.action(e)
      // dans un panneau, Espace et Entrée restent aux boutons
      if (this.bloque && a === 'saut') return
      // panneau ouvert : les flèches servent à faire défiler
      if (a || (!this.bloque && /^(Arrow|Key[WASDQZ]$)/.test(e.code))) e.preventDefault()
      this.versSource('clavier')
      // touche déjà connue et qui se répète : rien à faire ; sinon (touche tenue pendant que tout était vidé) on la reprend
      if (e.repeat && this.enfonce.has(e.code)) return
      this.enfonce.add(e.code)
      if (a) { this.tenues.set(e.code, a); this.appuyer(a, !e.repeat) } // une reprise sur répétition ne redéclenche pas l'action
    }, o)
    addEventListener('keyup', e => {
      this.enfonce.delete(e.code)
      const a = this.tenues.get(e.code)
      this.tenues.delete(e.code)
      if (a) { this.relacher(a); e.preventDefault() } // évite aussi qu'un bouton resté au focus se déclenche au relâchement d'Espace
    }, o)
    addEventListener('blur', () => this.vider(), o)

    zone.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') { this.poser(e); return }
      if (this.bloque) return
      this.versSource('clavier')
      this.glisse = true
      // la souris est capturée si le navigateur l'accepte, sinon on tourne en glissant
      const prise = document.pointerLockElement === zone
      if (!prise) void Promise.resolve(zone.requestPointerLock?.()).catch(() => { this.sansVerrou = true })
      // le clic qui capture la souris ne frappe pas
      if (this.aventure && (prise || this.sansVerrou) && SOURIS[e.button]) this.appuyer(SOURIS[e.button])
    }, o)
    addEventListener('pointerup', e => {
      this.glisse = false
      if (this.aventure && e.pointerType !== 'touch' && SOURIS[e.button]) this.relacher(SOURIS[e.button])
      this.lever(e)
    }, o)
    addEventListener('pointercancel', e => this.lever(e), o)
    addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') { this.deplacer(e); return }
      if (document.pointerLockElement === zone || this.glisse) {
        // certains pilotes envoient un saut énorme à la capture : on l'ignore
        if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return
        this.regardX += e.movementX * 0.0024
        this.regardY += e.movementY * 0.0024
      }
    }, o)
    zone.addEventListener('wheel', e => { e.preventDefault(); this.zoom += Math.sign(e.deltaY) }, { ...o, passive: false })
    zone.addEventListener('contextmenu', e => e.preventDefault(), o)
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.glisse = false; this.onVerrou(document.pointerLockElement === zone) }, o)
  }

  /** Action d'une touche : M par sa lettre, le reste par sa position. */
  private action(e: KeyboardEvent): Action | undefined {
    if ((e.key ?? '').toLowerCase() === 'm') return 'carte'
    return TOUCHES[e.code] ?? (this.aventure ? TOUCHES_AVENTURE[e.code] : undefined)
  }
  private versSource(s: Source) { if (s !== this.source) { this.source = s; this.onSource(s) } }
  appuyer(a: Action, ponctuel = true) {
    // panneau ouvert : seuls les gestes de panneau passent, rien ne doit agir derrière
    if (this.bloque && !PANNEAU.has(a)) return
    if (ponctuel) this.presse.add(a)
    this.maintenu.add(a)
  }
  relacher(a: Action) { this.maintenu.delete(a) }
  tient(a: Action) { return this.maintenu.has(a) }
  /** Vrai une seule fois par appui. */
  vient(a: Action) { return this.presse.delete(a) }
  vider() { this.enfonce.clear(); this.tenues.clear(); this.maintenu.clear(); this.presse.clear(); this.doigts.clear(); this.stick.x = this.stick.y = 0; this.glisse = false; this.dessinerManche() }
  finImage() { this.presse.clear(); this.regardX = this.regardY = this.zoom = 0 }
  /** Rend la souris le temps d'un panneau, puis la reprend à la fermeture. */
  liberer() { this.avaitSouris = document.pointerLockElement === this.zone; if (this.avaitSouris) document.exitPointerLock() }
  reprendreSouris() { if (this.avaitSouris) void Promise.resolve(this.zone.requestPointerLock?.()).catch(() => {}); this.avaitSouris = false }

  /* ── tactile : pouce gauche pour marcher, pouce droit pour regarder ── */
  brancherManche(el: HTMLElement) { this.manche = el }
  private poser(e: PointerEvent) {
    this.versSource('tactile')
    const gauche = e.clientX < innerWidth * 0.45
    if (gauche && [...this.doigts.values()].some(d => d.role === 'stick')) return
    this.doigts.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, role: gauche ? 'stick' : 'vue' })
    this.dessinerManche()
  }
  private deplacer(e: PointerEvent) {
    const d = this.doigts.get(e.pointerId)
    if (!d) return
    if (d.role === 'vue') {
      this.regardX += (e.clientX - d.x) * 0.0062
      this.regardY += (e.clientY - d.y) * 0.0062
    } else {
      const dx = (e.clientX - d.ox) / 52, dy = (e.clientY - d.oy) / 52, n = Math.hypot(dx, dy)
      this.stick.x = n > 1 ? dx / n : dx
      this.stick.y = n > 1 ? -dy / n : -dy
      this.stick.course = n > 1.15
    }
    d.x = e.clientX
    d.y = e.clientY
    this.dessinerManche()
  }
  private lever(e: PointerEvent) {
    const d = this.doigts.get(e.pointerId)
    if (!d) return
    if (d.role === 'stick') { this.stick.x = this.stick.y = 0; this.stick.course = false }
    this.doigts.delete(e.pointerId)
    this.dessinerManche()
  }
  private dessinerManche() {
    if (!this.manche) return
    const d = [...this.doigts.values()].find(q => q.role === 'stick')
    this.manche.classList.toggle('actif', !!d)
    if (d) { this.manche.style.left = `${d.ox}px`; this.manche.style.top = `${d.oy}px` } else { this.manche.style.left = this.manche.style.top = '' }
    this.manche.style.setProperty('--mx', `${this.stick.x * 34}px`)
    this.manche.style.setProperty('--my', `${-this.stick.y * 34}px`)
  }

  /** À appeler au début de chaque image. */
  lire(dt: number) {
    const t = (...c: string[]) => (c.some(k => this.enfonce.has(k)) ? 1 : 0)
    let x = t('KeyD', 'ArrowRight') - t('KeyA', 'ArrowLeft') + this.stick.x
    let y = t('KeyW', 'ArrowUp') - t('KeyS', 'ArrowDown') + this.stick.y
    this.course = !!t('ShiftLeft', 'ShiftRight') || this.stick.course
    let trouvee = false
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g?.connected || g.mapping !== 'standard') continue
      trouvee = true
      const zone = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84)
      const [a, b, c, d] = g.axes.map(zone)
      if (a || b || c || d || g.buttons.some(q => q.pressed)) this.versSource('manette')
      x += a
      y -= b
      this.regardX += c * Math.abs(c) * 3.1 * dt
      this.regardY += d * Math.abs(d) * 2.2 * dt
      const l3 = !!g.buttons[10]?.pressed
      if (this.aventure) {
        if (l3 && !this.l3) this.courir = !this.courir
        if (Math.hypot(a, b) < 0.3) this.courir = false
        this.l3 = l3
        if (this.courir) this.course = true
      } else if (l3 || (g.buttons[7]?.value ?? 0) > 0.4 || g.buttons[5]?.pressed) this.course = true
      if (g.buttons[13]?.pressed) this.zoom += dt * 4
      const menu = this.bloque && this.menus
      if (menu) this.parcourir(dt, (g.buttons[13]?.pressed ? 1 : 0) - (g.buttons[12]?.pressed ? 1 : 0) || Math.sign(Math.abs(b) > 0.5 ? b : 0))
      for (const [i, action] of Object.entries(this.aventure ? BOUTONS_AVENTURE : BOUTONS)) {
        const p = !!g.buttons[+i]?.pressed
        if (p && !this.boutons.get(+i)) { if (!menu || (+i !== 0 && +i !== 12)) this.appuyer(action); else if (+i === 0) this.onValider() }
        if (!p && this.boutons.get(+i)) this.relacher(action)
        this.boutons.set(+i, p)
      }
      break
    }
    // manette débranchée : on relâche ce qu'elle tenait, sinon l'action resterait collée
    if (!trouvee && this.boutons.size) {
      for (const [i, p] of this.boutons) if (p) this.relacher(BOUTONS_AVENTURE[i])
      this.boutons.clear()
    }
    const n = Math.hypot(x, y)
    this.x = n > 1 ? x / n : x
    this.y = n > 1 ? y / n : y
    if (this.bloque) { this.x = this.y = 0; this.course = false; this.regardX = this.regardY = this.zoom = 0 }
  }

  /** Sélection à la manette : un cran à l'appui, répété tant qu'on tient. */
  private parcourir(dt: number, sens: number) {
    if (!sens) { this.repriseMenu = 0; return }
    this.repriseMenu -= dt
    if (this.repriseMenu <= 0) { this.onNaviguer(sens); this.repriseMenu = 0.26 }
  }

  dispose() { this.fin.abort(); this.liberer() }
}
