/* Sons du mode Aventure : tout est synthétisé avec Web Audio. Seule la voix off des cinématiques vient de fichiers (voir `dire`).
   Une forêt qui luit la nuit, posée sur un cerveau : timbres feutrés et cristallins, une seule gamme (ré dorien,
   pentatonique ré mi sol la si pour les sons d'exploration) pour que rien ne jure. Les créatures sont faites d'oubli :
   souffles, gonflements inversés, graves qui s'étouffent.
   Chaîne : voix → (distance, placement) → bus effets ┐
                       └→ envoi → réverbération unique ┴→ maître → compresseur → écrêtage doux → sortie.
   Aucun contexte audio n'est créé avant `reveiller()` (geste du joueur) ; avant, tout appel est ignoré en silence. */

export type Son =
  | 'coup' | 'touche' | 'blesse' | 'esquive' | 'pouvoir' | 'tir' | 'sort' | 'annonce' | 'mortCreature' | 'nid' | 'defaite' | 'retour'
  | 'lire' | 'reveil' | 'lien' | 'glisse' | 'zone' | 'portail' | 'saut' | 'atterrir'
  | 'queteProposee' | 'queteAcceptee' | 'etape' | 'queteFinie' | 'niveau' | 'bonneReponse' | 'mauvaiseReponse' | 'objet'
  | 'ouvrir' | 'fermer' | 'choix' | 'refus'
  | 'eclat' | 'parade' | 'garde' | 'frole' | 'contre' | 'boire' | 'seve' | 'onde' | 'rupture'
  | 'relais' | 'arme' | 'grace' | 'eveil' | 'fusion' | 'foudre' | 'butin' | 'trouvaille'
  | 'glas' | 'glasFele' | 'grince' | 'marteau' | 'balai' | 'geyser' | 'lave' | 'bronze' | 'brise' | 'flammes' | 'rale' | 'genou' | 'defi' | 'visage' | 'apaise'

/** force 0 à 1 (défaut 1) ; hauteur : décalage en degrés de la gamme (entier, 0 par défaut) ; cote -1 à 1 ; loin 0 à 1. */
export interface OptionsSon { force?: number; hauteur?: number; cote?: number; loin?: number }

/* ── gamme ── */
export const RACINE_HZ = 146.8324 // ré3
export const PENTATONIQUE = [0, 2, 5, 7, 9] // ré mi sol la si
export const DORIEN = [0, 2, 3, 5, 7, 9, 10] // ré mi fa sol la si do
/** Fréquence du degré `i` de la pentatonique (0 = ré3, 5 = ré4, -5 = ré2). */
const note = (i: number) => { const j = Math.round(i); return RACINE_HZ * 2 ** ((Math.floor(j / 5) * 12 + PENTATONIQUE[((j % 5) + 5) % 5]) / 12) }
/** Fréquence à `demitons` au-dessus de ré2 (nappe d'ambiance). */
const hz = (demitons: number) => 73.4162 * 2 ** (demitons / 12)
const alea = (a: number, b: number) => a + Math.random() * (b - a)
const entre = (a: number, b: number) => Math.floor(alea(a, b + 1))
const borne = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)

const MAX_VOIX = 24
const NIVEAU_MAITRE = 0.9
const NIV_AMBIANCE = 0.032 // la nappe est une toile de fond : environ -36 LUFS
const NIV_TOUCHES = 0.07 // les touches dépassent un peu la nappe

/* ═══ une voix = un son, avec tous ses nœuds, libérés d'un bloc à la fin ═══ */
class Voix {
  readonly sortie: GainNode
  noeuds: AudioNode[] = []
  sources: AudioScheduledSourceNode[] = []
  vivantes = 0 // sources pas encore terminées
  mort = false // étouffée : ne compte plus parmi les voix
  fin = 0
  prio = 0
  naissance = 0
  rappel: () => void = () => {}
  private ctx: BaseAudioContext
  private bruit: AudioBuffer
  /** Instant de départ (temps du contexte). */
  readonly t: number
  /** Brillance 0,6 à 1 selon la force, et petit écart de timbre propre à chaque appel. */
  readonly bri: number
  readonly ecart = alea(0.92, 1.08)

  constructor(ctx: BaseAudioContext, t: number, bruit: AudioBuffer, niveau: number, bri: number) {
    this.ctx = ctx; this.t = t; this.bruit = bruit; this.bri = bri
    this.sortie = this.ajoute(ctx.createGain())
    this.sortie.gain.value = niveau
  }

  ajoute<T extends AudioNode>(n: T): T { this.noeuds.push(n); return n }

  /** Enregistre et programme une source sur [t0, t1] (secondes relatives à la voix). */
  private source<T extends AudioScheduledSourceNode>(s: T, t0: number, t1: number, decalage?: number): T {
    if (decalage === undefined) s.start(this.t + t0); else (s as unknown as AudioBufferSourceNode).start(this.t + t0, decalage) // départ au milieu du bruit
    s.stop(this.t + t1)
    s.onended = () => this.rappel()
    this.sources.push(s); this.vivantes++
    this.fin = Math.max(this.fin, this.t + t1)
    return this.ajoute(s)
  }

  /** Enveloppe sans clic : zéro au début, attaque linéaire, descente exponentielle, retour exact à zéro. */
  env(g: AudioParam, t0: number, att: number, pic: number, dur: number) {
    const T = this.t + t0, a = Math.min(att, dur * 0.6), fin = T + dur, mi = Math.max(T + a + 0.002, fin - 0.012)
    g.setValueAtTime(0, T)
    g.linearRampToValueAtTime(pic, T + a)
    g.exponentialRampToValueAtTime(Math.max(pic * 0.002, 1e-5), mi)
    g.linearRampToValueAtTime(0, fin)
  }

  /** Oscillateur enveloppé. `vers` : glissando exponentiel vers cette fréquence en `tg` secondes (percussions seulement). */
  ton(type: OscillatorType, f: number, t0: number, dur: number, amp: number, att = 0.005, o: { vers?: number; tg?: number; det?: number; bout?: AudioNode } = {}) {
    const os = this.ctx.createOscillator(), g = this.ajoute(this.ctx.createGain())
    os.type = type
    os.frequency.setValueAtTime(f, this.t + t0)
    if (o.vers) os.frequency.exponentialRampToValueAtTime(o.vers, this.t + t0 + (o.tg ?? dur))
    os.detune.value = alea(-1, 1) * (o.det ?? 6) // quelques centièmes : jamais deux fois le même son
    this.env(g.gain, t0, att, amp, dur)
    os.connect(g); g.connect(o.bout ?? this.sortie)
    this.source(os, t0, t0 + dur + 0.02)
    return g
  }

  /** Bruit filtré dont la fréquence glisse de f0 à f1 : souffles, frottements, balayages. */
  air(t0: number, dur: number, f0: number, f1: number, q: number, amp: number, att = 0.01, type: BiquadFilterType = 'bandpass', bout?: AudioNode) {
    const s = this.ctx.createBufferSource(), fl = this.ajoute(this.ctx.createBiquadFilter()), g = this.ajoute(this.ctx.createGain())
    s.buffer = this.bruit; s.loop = true
    fl.type = type; fl.Q.value = q
    const k = this.ecart
    fl.frequency.setValueAtTime(Math.max(30, f0 * k), this.t + t0)
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1 * k), this.t + t0 + dur)
    this.env(g.gain, t0, att, amp * 5, dur) // le bruit filtré est bien plus faible qu'un sinus de même amplitude
    s.connect(fl); fl.connect(g); g.connect(bout ?? this.sortie)
    this.source(s, t0, t0 + dur + 0.02, Math.random() * (this.bruit.duration - 1))
    return g
  }

  /** Filtre intermédiaire (pour assourdir un ton) : se branche sur la sortie de la voix. */
  filtre(type: BiquadFilterType, f: number, q = 0.7) {
    const fl = this.ajoute(this.ctx.createBiquadFilter())
    fl.type = type; fl.frequency.value = f; fl.Q.value = q
    fl.connect(this.sortie)
    return fl
  }

  /** Cloche douce : fondamentale pure, son octave et sa double octave qui s'éteignent plus vite (pas de tierce harmonique : elle sortirait du mode). */
  cloche(f: number, t0: number, dur: number, amp: number, bri = 1, bout?: AudioNode) {
    const b = this.bri * bri
    this.ton('sine', f, t0, dur, amp, 0.004, { bout })
    this.ton('sine', f * 2, t0, dur * 0.5, amp * 0.28 * b, 0.003, { bout, det: 3 })
    this.ton('sine', f * 4, t0, dur * 0.28, amp * 0.1 * b, 0.003, { bout, det: 3 })
  }

  /** Cloche de bronze : ses partiels ne sont pas harmoniques, et sa tierce est mineure (ré, fa, la), comme sur une vraie cloche d'église.
      `fele` : une fêlure fait battre les partiels et y ajoute un grésillement. */
  airain(f: number, t0: number, dur: number, amp: number, fele = false) {
    const P: [number, number, number][] = [[0.5, 0.5, 1], [1, 0.55, 0.72], [1.2, 0.42, 0.6], [1.5, 0.24, 0.4], [2, 0.62, 0.5], [2.51, 0.2, 0.26], [3.01, 0.24, 0.24], [4.1, 0.2, 0.15], [5.43, 0.12, 0.1], [6.79, 0.08, 0.07]]
    for (const [r, a, d] of P) {
      this.ton('sine', f * r, t0, dur * d, amp * a * (r > 2 ? this.bri : 1), 0.003, { det: 4 })
      if (fele && r <= 2) this.ton('sine', f * r * 1.023, t0, dur * d * 0.6, amp * a * 0.8, 0.003)
    }
    this.air(t0, 0.09, 2600 * this.bri, 1100, 0.9, amp * 0.55, 0.002) // le choc du battant
    if (fele) this.ton('sawtooth', f * 2.03, t0, dur * 0.22, amp * 0.16, 0.002, { bout: this.filtre('bandpass', f * 7, 2.5) })
  }

  /** Métal frappé : partiels de barre, secs et brillants. */
  metal(f: number, t0: number, dur: number, amp: number) {
    for (const [r, a, d] of [[1, 0.5, 1], [2.76, 0.42, 0.7], [5.4, 0.3, 0.45], [8.93, 0.16, 0.25]]) this.ton('sine', f * r * this.ecart, t0, dur * d, amp * a, 0.002)
  }
}

interface Param { h: number; fr: number } // décalage en degrés, et le même en rapport de fréquences pour les bruits
interface Def { n: number; p: number; rev: number; ecart?: number; f: (v: Voix, p: Param) => void }

/* ═══ les sons : `n` niveau de base (réglé à la mesure), `p` importance quand les voix manquent, `rev` part de réverbération ═══ */
const SONS: Record<Son, Def> = {
  /* — combat : court, du corps, de l'attaque sans dureté — */
  coup: { n: 0.444, p: 0.5, rev: 0.1, f: (v, p) => {
    v.air(0, 0.17, 700 * p.fr, 2600 * p.fr * v.bri, 1, 0.8, 0.014)
    v.ton('sine', note(0) * 1.1, 0, 0.14, 0.7, 0.003, { vers: note(-5), tg: 0.07 })
  } },
  touche: { n: 0.573, p: 0.55, rev: 0.12, f: (v, p) => {
    v.air(0, 0.07, 2800 * p.fr * v.bri, 1300, 0.8, 0.6, 0.004)
    v.air(0, 0.2, 520, 180, 0.7, 0.7, 0.003, 'lowpass')
    v.ton('sine', note(0), 0, 0.22, 0.85, 0.002, { vers: note(-5), tg: 0.09 })
  } },
  blesse: { n: 0.499, p: 0.9, rev: 0.2, f: (v) => {
    v.ton('sine', note(-2), 0, 0.42, 0.85, 0.004, { vers: note(-5), tg: 0.3 })
    v.air(0, 0.32, 420, 160, 0.7, 0.8, 0.004, 'lowpass')
    v.ton('triangle', note(0), 0.02, 0.36, 0.2, 0.01, { vers: note(-1), tg: 0.3, bout: v.filtre('lowpass', 700) })
  } },
  esquive: { n: 0.133, p: 0.4, rev: 0.18, f: (v, p) => {
    v.air(0, 0.2, 1200 * p.fr, 4200 * p.fr * v.bri, 0.9, 0.5, 0.06)
    v.ton('sine', note(10 + p.h), 0.03, 0.2, 0.1, 0.02)
  } },
  pouvoir: { n: 0.163, p: 0.8, rev: 0.5, f: (v, p) => {
    ;[5, 7, 10].forEach((d, i) => v.ton('sine', note(d + p.h), i * 0.06, 0.85 - i * 0.05, 0.35, 0.09))
    v.cloche(note(12 + p.h), 0.22, 0.6, 0.15)
    v.air(0, 0.7, 400, 5200 * v.bri, 0.8, 0.22, 0.35)
  } },
  tir: { n: 0.586, p: 0.4, rev: 0.12, f: (v, p) => {
    v.air(0, 0.1, 3200 * p.fr * v.bri, 900, 1.4, 0.6, 0.002)
    v.ton('sine', note(8), 0, 0.15, 0.45, 0.002, { vers: note(0), tg: 0.1 })
  } },
  sort: { n: 0.175, p: 0.8, rev: 0.5, f: (v, p) => {
    v.ton('sine', note(3 + p.h), 0, 0.75, 0.32, 0.25)
    v.ton('sine', note(5 + p.h), 0.04, 0.72, 0.28, 0.25)
    ;[0.26, 0.4, 0.55].forEach(t => v.cloche(note(entre(10, 14) + p.h), t, 0.5, 0.14))
    v.air(0, 0.6, 800, 3200 * v.bri, 0.7, 0.2, 0.3)
  } },
  annonce: { n: 0.132, p: 0.85, rev: 0.55, f: (v) => {
    v.ton('sine', note(-5), 0, 1, 0.6, 0.5)
    v.ton('sine', note(-2), 0.05, 0.95, 0.45, 0.5)
    v.ton('triangle', note(0), 0.1, 0.9, 0.16, 0.5, { bout: v.filtre('lowpass', 360) })
    v.air(0, 0.95, 180, 700, 0.7, 0.35, 0.6, 'lowpass')
  } },
  mortCreature: { n: 0.135, p: 0.8, rev: 0.45, f: (v) => {
    v.air(0, 0.24, 200, 1500, 0.9, 0.3, 0.22) // souffle inversé qui se gonfle, puis se vide d'un coup
    v.air(0.24, 0.8, 1400, 180, 0.7, 0.6, 0.01)
    v.ton('sine', note(0), 0.24, 0.8, 0.5, 0.01, { vers: note(-5), tg: 0.7 })
  } },
  nid: { n: 0.212, p: 1, rev: 0.6, f: (v) => {
    v.air(0, 0.36, 150, 1800, 0.8, 0.3, 0.34)
    v.ton('sine', note(0), 0.36, 0.9, 0.9, 0.005, { vers: note(-5), tg: 0.5 })
    v.air(0.36, 0.7, 900, 120, 0.7, 0.7, 0.006, 'lowpass')
    ;[5, 3, 0].forEach((d, i) => v.cloche(note(d), 0.5 + i * 0.2, 0.9, 0.3, 0.7))
    ;[5, 7, 10].forEach((d, i) => v.ton('sine', note(d), 1 + i * 0.03, 1.1, 0.2, 0.3))
  } },
  defaite: { n: 0.235, p: 1, rev: 0.7, ecart: 0.5, f: (v) => {
    const mou = v.filtre('lowpass', 600)
    ;[7, 6, 5].forEach((d, i) => v.ton('triangle', note(d), i * 0.5, 1.1, 0.32, 0.03, { bout: mou }))
    v.ton('sine', note(0), 1, 1.4, 0.4, 0.5)
    v.ton('sine', note(3), 1.1, 1.3, 0.2, 0.5)
    v.air(0.4, 1.8, 500, 150, 0.6, 0.18, 0.8, 'lowpass')
  } },
  retour: { n: 0.235, p: 0.9, rev: 0.6, ecart: 0.5, f: (v) => {
    ;[3, 5, 7].forEach((d, i) => v.cloche(note(d), i * 0.15, 1, 0.3))
    v.ton('sine', note(0), 0.2, 1.1, 0.25, 0.35)
    v.air(0, 0.8, 500, 3500 * v.bri, 0.8, 0.14, 0.4)
  } },

  /* — exploration : doux, musical, toujours dans la pentatonique — */
  lire: { n: 0.225, p: 0.45, rev: 0.4, f: (v, p) => {
    const a = entre(5, 9) + p.h
    v.cloche(note(a), 0, 0.85, 0.4)
    v.cloche(note(a + 3), 0.09, 0.75, 0.2)
  } },
  reveil: { n: 0.191, p: 0.7, rev: 0.5, f: (v, p) => {
    ;[5, 7, 10].forEach((d, i) => v.cloche(note(d + p.h), i * 0.09, 0.9, 0.3))
    v.cloche(note(12 + p.h), 0.3, 0.8, 0.16)
    v.air(0, 0.5, 500, 3500 * v.bri, 0.8, 0.12, 0.3)
  } },
  lien: { n: 0.25, p: 0.6, rev: 0.5, f: (v, p) => {
    const a = entre(5, 8) + p.h
    v.cloche(note(a), 0, 0.8, 0.35)
    v.cloche(note(a + 2), 0.12, 0.85, 0.3)
    v.air(0.02, 0.35, note(a), note(a + 2), 8, 0.1, 0.15)
  } },
  glisse: { n: 0.156, p: 0.35, rev: 0.4, f: (v, p) => {
    const a = entre(4, 7) + p.h
    for (let i = 0; i < 4; i++) v.ton('sine', note(a + i), i * 0.07, 0.35, 0.22, 0.01)
    v.air(0, 0.6, 600, 2800 * v.bri, 1, 0.22, 0.2)
  } },
  zone: { n: 0.115, p: 0.7, rev: 0.65, ecart: 0.8, f: (v, p) => {
    ;[0, 3, 6].forEach((d, i) => v.ton('sine', note(d + p.h), i * 0.05, 1.6, 0.27, 0.5))
    v.air(0, 1.5, 300, 1800 * v.bri, 0.7, 0.2, 0.6, 'lowpass')
  } },
  portail: { n: 0.135, p: 1, rev: 0.7, ecart: 0.6, f: (v, p) => {
    ;[0, 3, 5, 8].forEach((d, i) => v.ton('sine', note(d + p.h), i * 0.08, 1.7 - i * 0.1, 0.24, 0.7))
    v.air(0, 1.7, 300, 6000 * v.bri, 0.9, 0.28, 1)
    v.cloche(note(12 + p.h), 1.1, 0.8, 0.22)
  } },
  saut: { n: 0.255, p: 0.2, rev: 0.05, f: (v) => {
    v.air(0, 0.14, 500, 1800 * v.bri, 0.8, 0.45, 0.03)
    v.ton('sine', note(-3), 0, 0.09, 0.4, 0.006)
  } },
  atterrir: { n: 0.601, p: 0.25, rev: 0.06, f: (v) => {
    v.ton('sine', note(-4) * 1.5, 0, 0.12, 0.6, 0.003, { vers: note(-4), tg: 0.05 })
    v.air(0, 0.1, 450, 200, 0.8, 0.35, 0.003, 'lowpass')
  } },

  /* — récits et récompenses : chaleureux, sans fanfare — */
  queteProposee: { n: 0.324, p: 0.8, rev: 0.55, ecart: 0.4, f: (v, p) => {
    v.cloche(note(5 + p.h), 0, 1, 0.35)
    v.cloche(note(6 + p.h), 0.22, 1.1, 0.3) // finit sur la seconde : la phrase reste ouverte
  } },
  queteAcceptee: { n: 0.277, p: 0.85, rev: 0.5, ecart: 0.4, f: (v, p) => {
    v.cloche(note(3 + p.h), 0, 0.9, 0.3)
    v.cloche(note(5 + p.h), 0.16, 1, 0.35) // retombe sur la tonique
    v.ton('triangle', note(0), 0.1, 1, 0.22, 0.2, { bout: v.filtre('lowpass', 360) })
  } },
  etape: { n: 0.273, p: 0.7, rev: 0.5, ecart: 0.2, f: (v, p) => {
    v.cloche(note(5 + p.h), 0, 0.85, 0.42)
    v.cloche(note(10 + p.h), 0.05, 0.6, 0.14)
    v.air(0, 0.4, 1500, 4000 * v.bri, 1, 0.05, 0.15)
  } },
  queteFinie: { n: 0.255, p: 1, rev: 0.65, ecart: 0.6, f: (v, p) => {
    v.ton('triangle', note(0), 0, 2.4, 0.3, 0.2, { bout: v.filtre('lowpass', 360) })
    ;[5, 7, 10].forEach((d, i) => v.ton('sine', note(d + p.h), 0.1 + i * 0.03, 2.2, 0.2, 0.25))
    ;[5, 7, 10, 12, 15].forEach((d, i) => v.cloche(note(d + p.h), i * 0.14, 1.3, 0.3 - i * 0.03))
  } },
  niveau: { n: 0.237, p: 1, rev: 0.65, ecart: 0.6, f: (v, p) => {
    ;[5, 6, 7, 8, 10].forEach((d, i) => v.cloche(note(d + p.h), i * 0.1, 1, 0.28))
    ;[10, 12, 15].forEach((d, i) => v.ton('sine', note(d + p.h), 0.5 + i * 0.04, 1.8, 0.2, 0.3))
    v.ton('triangle', note(0), 0.3, 2, 0.22, 0.4, { bout: v.filtre('lowpass', 360) })
    v.air(0.45, 1.6, 6000, 9000, 1, 0.07, 0.5, 'highpass')
  } },
  bonneReponse: { n: 0.346, p: 0.6, rev: 0.4, f: (v, p) => {
    v.cloche(note(7 + p.h), 0, 0.5, 0.35)
    v.cloche(note(10 + p.h), 0.1, 0.6, 0.35)
  } },
  mauvaiseReponse: { n: 0.468, p: 0.5, rev: 0.35, f: (v) => {
    const mou = v.filtre('lowpass', 430) // un triangle assourdi à 2,2 fois sa fondamentale : ses harmoniques impaires restent dans le mode
    v.ton('triangle', note(2), 0, 0.28, 0.35, 0.01, { bout: mou })
    v.ton('triangle', note(0), 0.14, 0.34, 0.35, 0.01, { bout: mou })
  } },
  objet: { n: 0.334, p: 0.6, rev: 0.5, f: (v, p) => {
    ;[0, 0.05, 0.11].forEach(t => v.cloche(note(entre(10, 14) + p.h), t, 0.45, 0.22, 1.3))
    v.air(0, 0.3, 3000, 7000, 1, 0.06, 0.05)
  } },

  /* — interface : presque rien — */
  ouvrir: { n: 0.442, p: 0.3, rev: 0.25, f: (v) => {
    v.air(0, 0.25, 400, 1800 * v.bri, 0.9, 0.22, 0.08)
    v.cloche(note(7), 0.04, 0.2, 0.2)
  } },
  fermer: { n: 0.564, p: 0.3, rev: 0.25, f: (v) => {
    v.air(0, 0.2, 1800 * v.bri, 400, 0.9, 0.2, 0.02)
    v.cloche(note(5), 0, 0.18, 0.2)
  } },
  choix: { n: 0.767, p: 0.2, rev: 0.15, ecart: 0.02, f: (v, p) => {
    v.cloche(note(7 + entre(0, 2) + p.h), 0, 0.12, 0.3, 0.6)
  } },
  refus: { n: 0.394, p: 0.4, rev: 0.15, f: (v) => {
    v.ton('sine', note(-4), 0, 0.17, 0.45, 0.005)
    v.ton('sine', note(-4), 0.12, 0.17, 0.45, 0.005)
  } },

  /* — gestes de duel : chacun doit se reconnaître sans regarder — */
  eclat: { n: 0.16, p: 0.95, rev: 0.3, ecart: 0.08, f: (v) => {
    v.ton('sine', note(20), 0, 0.34, 0.5, 0.002) // très haut : il perce tout le reste, c'est lui qui donne l'instant de la parade
    v.ton('sine', note(23), 0.02, 0.26, 0.26, 0.002)
    v.air(0, 0.1, 5200, 8200, 2, 0.16, 0.004)
  } },
  parade: { n: 0.3, p: 1, rev: 0.45, f: (v) => {
    v.metal(note(10), 0, 0.9, 0.7)
    v.metal(note(13), 0.012, 0.6, 0.34)
    v.air(0, 0.06, 5200, 2400, 0.8, 0.7, 0.001)
    v.ton('sine', note(0), 0, 0.26, 0.9, 0.002, { vers: note(-5), tg: 0.1 })
    v.ton('sine', note(15), 0.03, 0.9, 0.16, 0.02)
  } },
  garde: { n: 0.42, p: 0.7, rev: 0.12, f: (v) => {
    v.air(0, 0.12, 900, 320, 0.8, 0.6, 0.003)
    v.ton('triangle', note(-1), 0, 0.16, 0.5, 0.003, { vers: note(-4), tg: 0.08, bout: v.filtre('lowpass', 900) })
  } },
  frole: { n: 0.26, p: 1, rev: 0.7, ecart: 0.3, f: (v) => {
    v.air(0, 0.75, 5200, 260, 1.1, 0.5, 0.03) // tout descend : le monde ralentit
    v.ton('sine', note(10), 0, 1, 0.4, 0.01, { vers: note(0), tg: 0.7 })
    ;[10, 12, 15].forEach((d, i) => v.ton('sine', note(d), 0.1 + i * 0.05, 0.9, 0.12, 0.25))
  } },
  contre: { n: 0.5, p: 0.9, rev: 0.3, f: (v) => {
    v.ton('sine', note(2), 0, 0.3, 1, 0.002, { vers: note(-7), tg: 0.16 })
    v.air(0, 0.22, 3600 * v.bri, 500, 0.8, 0.8, 0.002)
    v.cloche(note(10), 0.01, 0.5, 0.24)
  } },
  boire: { n: 0.4, p: 0.5, rev: 0.1, f: (v) => {
    v.ton('sine', 620, 0.02, 0.07, 0.4, 0.002, { vers: 980, tg: 0.05 }) // le bouchon
    ;[0.3, 0.46, 0.61].forEach((t, i) => v.ton('sine', 190 + i * 22, t, 0.12, 0.5, 0.02, { vers: 300 + i * 30, tg: 0.1 }))
  } },
  seve: { n: 0.2, p: 0.85, rev: 0.5, f: (v) => {
    ;[0, 3, 5, 7].forEach((d, i) => v.ton('sine', note(d), i * 0.05, 1.1, 0.3, 0.18))
    v.cloche(note(10), 0.16, 0.9, 0.2)
    v.air(0, 0.7, 400, 2600 * v.bri, 0.8, 0.2, 0.3)
  } },
  onde: { n: 0.62, p: 0.95, rev: 0.4, f: (v) => {
    v.ton('sine', 104, 0, 0.85, 1, 0.002, { vers: 31, tg: 0.4 })
    v.air(0, 0.5, 1500, 130, 0.6, 0.9, 0.002, 'lowpass')
    v.air(0.03, 0.6, 700, 3800 * v.bri, 0.8, 0.2, 0.1)
    v.cloche(note(5), 0.02, 0.9, 0.16)
  } },
  rupture: { n: 0.46, p: 1, rev: 0.55, f: (v) => {
    ;[0, 0.03, 0.075].forEach(t => v.air(t, 0.07, 4200, 900, 1, 0.6, 0.001)) // ça craque
    v.airain(note(0), 0.06, 2.6, 0.42)
    v.ton('sine', note(-2), 0.05, 0.8, 0.8, 0.003, { vers: note(-9), tg: 0.5 })
  } },

  relais: { n: 0.3, p: 0.85, rev: 0.25, f: (v) => {
    v.air(0, 0.18, 800, 4600 * v.bri, 1, 0.7, 0.03) // l'arme change de main…
    v.metal(note(12), 0.05, 0.45, 0.4)
    v.ton('sine', note(0), 0.04, 0.24, 0.7, 0.002, { vers: note(5), tg: 0.12 }) // …et repart aussitôt
  } },
  arme: { n: 0.26, p: 0.8, rev: 0.4, f: (v) => {
    v.air(0, 0.5, 400, 3600 * v.bri, 0.9, 0.6, 0.42) // tout se retient avant le coup
    v.metal(note(13), 0.02, 0.6, 0.22)
    v.ton('sine', note(-5), 0, 0.52, 0.4, 0.4)
  } },
  grace: { n: 0.5, p: 1, rev: 0.6, f: (v) => {
    v.ton('sine', 132, 0, 0.8, 1, 0.002, { vers: 30, tg: 0.34 })
    v.air(0, 0.36, 4200, 260, 0.7, 1, 0.002)
    v.metal(note(8), 0.004, 1.3, 0.5)
    ;[10, 12, 15].forEach((d, i) => v.cloche(note(d), 0.06 + i * 0.05, 1.2, 0.2))
  } },
  eveil: { n: 0.34, p: 1, rev: 0.65, ecart: 0.5, f: (v) => {
    v.air(0, 0.5, 260, 6200 * v.bri, 0.8, 0.5, 0.4)
    v.ton('sine', 55, 0.36, 0.9, 1, 0.004, { vers: 34, tg: 0.5 })
    v.air(0.38, 0.7, 2800, 300, 0.7, 0.8, 0.003)
    ;[0, 5, 7, 10, 12].forEach((d, i) => v.ton('sine', note(d), 0.3 + i * 0.04, 1.9, 0.26, 0.12))
    ;[15, 17, 20].forEach((d, i) => v.cloche(note(d), 0.42 + i * 0.09, 1.2, 0.16))
  } },
  fusion: { n: 0.4, p: 0.95, rev: 0.5, f: (v, p) => {
    v.ton('sine', 96 * p.fr, 0, 0.6, 1, 0.002, { vers: 36 * p.fr, tg: 0.3 })
    for (let i = 0; i < 4; i++) v.air(i * 0.04 + Math.random() * 0.02, 0.08, alea(2600, 6000) * p.fr, alea(700, 1500), 1.2, 0.6 - i * 0.1, 0.001)
    v.air(0.04, 0.6, 1800 * p.fr, 240, 0.7, 0.6, 0.02)
    v.cloche(note(8 + p.h), 0.02, 0.8, 0.26)
  } },
  foudre: { n: 0.26, p: 0.8, rev: 0.35, f: (v) => {
    for (let i = 0; i < 5; i++) v.air(i * 0.028 + Math.random() * 0.02, 0.045, alea(3200, 7600), alea(1200, 2400), 1.4, 0.8 - i * 0.12, 0.001)
    v.ton('sawtooth', 110 * v.ecart, 0, 0.2, 0.3, 0.002, { vers: 62, tg: 0.16, bout: v.filtre('bandpass', 1500, 1.6) })
  } },

  /* — butin légendaire : ce que Higgs avait pris revient — */
  butin: { n: 0.28, p: 1, rev: 0.75, ecart: 0.5, f: (v) => {
    v.air(0, 0.9, 6400, 500, 0.9, 0.22, 0.05)
    ;[15, 12, 10, 7, 5].forEach((d, i) => v.cloche(note(d), i * 0.09, 1.3, 0.26)) // ça descend du ciel…
    v.airain(note(5), 0.46, 2.4, 0.2) // …et se pose
  } },
  trouvaille: { n: 0.27, p: 1, rev: 0.7, ecart: 0.6, f: (v) => {
    ;[0, 5, 7].forEach((d, i) => v.ton('triangle', note(d), i * 0.04, 2.6, 0.26, 0.25, { bout: v.filtre('lowpass', 900) }))
    ;[5, 7, 8, 10, 12, 15, 17].forEach((d, i) => v.cloche(note(d), 0.05 + i * 0.1, 1.6, 0.3 - i * 0.02))
    v.metal(note(15), 0.72, 1.6, 0.12)
    v.air(0.2, 1.8, 1400, 7200, 0.8, 0.12, 0.8)
  } },

  /* — le Tocsin : du bronze, de la pierre et du feu — */
  glas: { n: 0.56, p: 1, rev: 0.65, ecart: 0.1, f: (v, p) => {
    v.airain(note(0 + p.h), 0, 4.6, 0.62)
    v.ton('sine', note(-5), 0, 0.5, 0.7, 0.002, { vers: note(-9), tg: 0.3 })
  } },
  glasFele: { n: 0.52, p: 1, rev: 0.5, ecart: 0.08, f: (v, p) => {
    v.airain(note(0 + p.h), 0, 2.8, 0.6, true)
    v.ton('sine', note(-5), 0, 0.5, 0.7, 0.002, { vers: note(-9), tg: 0.3 })
  } },
  grince: { n: 0.2, p: 0.7, rev: 0.45, f: (v) => {
    const f = 150 * v.ecart
    v.ton('sawtooth', f, 0, 0.8, 0.3, 0.3, { vers: f * 1.5, tg: 0.75, bout: v.filtre('bandpass', 900, 5) })
    v.ton('sawtooth', f * 1.51, 0.04, 0.72, 0.2, 0.3, { vers: f * 2.1, tg: 0.7, bout: v.filtre('bandpass', 1500, 6) })
    v.air(0, 0.8, 200, 700, 0.8, 0.3, 0.5, 'lowpass')
  } },
  marteau: { n: 0.74, p: 1, rev: 0.35, f: (v) => {
    v.ton('sine', 128, 0, 0.7, 1, 0.002, { vers: 34, tg: 0.26 })
    v.air(0, 0.4, 2200, 140, 0.6, 1, 0.002, 'lowpass')
    v.metal(196, 0.004, 0.5, 0.4)
    ;[0.12, 0.19, 0.31, 0.4].forEach(t => v.air(t + Math.random() * 0.04, 0.05, 1900, 700, 1.4, 0.24, 0.002)) // les éclats retombent
  } },
  balai: { n: 0.5, p: 0.9, rev: 0.25, f: (v) => {
    v.air(0, 0.62, 260, 1500, 0.7, 0.9, 0.22)
    v.air(0.1, 0.5, 900, 3200 * v.bri, 0.9, 0.35, 0.2)
    v.ton('sine', 70, 0, 0.6, 0.6, 0.2, { vers: 118, tg: 0.4 })
  } },
  geyser: { n: 0.5, p: 0.85, rev: 0.35, f: (v) => {
    v.air(0, 0.9, 260, 2600, 0.6, 0.9, 0.03)
    v.ton('sine', 62, 0, 0.6, 0.9, 0.004, { vers: 130, tg: 0.3 })
    v.air(0.2, 0.9, 5200, 2400, 0.7, 0.18, 0.1)
  } },
  lave: { n: 0.5, p: 1, rev: 0.5, f: (v) => {
    v.air(0, 3.4, 90, 420, 0.6, 1, 1.4, 'lowpass')
    v.ton('sine', 44, 0, 3.4, 0.8, 1.2, { vers: 66, tg: 3 })
    for (let i = 0; i < 9; i++) v.ton('sine', alea(90, 190), 0.5 + i * 0.28 + Math.random() * 0.1, 0.12, 0.34, 0.02, { vers: alea(220, 340), tg: 0.1 }) // bulles
  } },
  bronze: { n: 0.2, p: 0.5, rev: 0.4, ecart: 0.05, f: (v, p) => {
    v.metal(note(5 + p.h), 0, 0.7, 0.7)
    v.air(0, 0.04, 4200, 2000, 1, 0.5, 0.001)
  } },
  brise: { n: 0.5, p: 1, rev: 0.55, f: (v) => {
    for (let i = 0; i < 7; i++) v.air(i * 0.035 + Math.random() * 0.02, 0.06, alea(2600, 5200), alea(700, 1400), 1.2, 0.6 - i * 0.05, 0.001)
    v.airain(note(0) * 1.06, 0.05, 2.4, 0.5, true)
    v.ton('sine', 90, 0.05, 0.9, 0.8, 0.003, { vers: 36, tg: 0.5 })
  } },
  flammes: { n: 0.44, p: 0.9, rev: 0.35, f: (v) => {
    v.air(0, 1.7, 240, 1500, 0.6, 1, 0.25)
    v.air(0.1, 1.6, 2600, 900, 0.7, 0.3, 0.4)
    v.ton('sine', 58, 0, 1.2, 0.5, 0.2)
  } },
  rale: { n: 0.4, p: 1, rev: 0.6, f: (v) => {
    const gorge = v.filtre('bandpass', 420, 1.3), f = 58 * v.ecart
    for (const [r, a] of [[1, 0.6], [1.013, 0.5], [1.498, 0.3], [2.01, 0.3]]) v.ton('sawtooth', f * r, 0, 1.9, a, 0.35, { vers: f * r * 0.72, tg: 1.8, bout: gorge })
    v.air(0, 1.8, 300, 160, 0.8, 0.7, 0.4)
    v.ton('sine', note(-5), 0.1, 1.8, 0.4, 0.3)
  } },
  genou: { n: 0.66, p: 1, rev: 0.5, f: (v) => {
    v.ton('sine', 110, 0, 1.1, 1, 0.003, { vers: 28, tg: 0.5 })
    v.air(0, 0.8, 1800, 110, 0.6, 1, 0.003, 'lowpass')
    ;[0.02, 0.16, 0.3].forEach((t, i) => v.metal(170 - i * 24, t, 0.8 - i * 0.15, 0.4 - i * 0.08))
    v.airain(note(0), 0.1, 2.6, 0.3)
  } },
  defi: { n: 0.34, p: 1, rev: 0.6, f: (v) => { v.airain(note(5), 0, 2.6, 0.6) } },
  visage: { n: 0.24, p: 1, rev: 0.75, ecart: 0.8, f: (v) => {
    ;[5, 7, 10, 12, 15, 17, 20].forEach((d, i) => v.cloche(note(d), i * 0.11, 1.9, 0.3 - i * 0.02))
    ;[0, 5, 7, 8].forEach((d, i) => v.ton('sine', note(d), 0.3 + i * 0.1, 3, 0.24, 0.9))
    v.air(0.1, 2.4, 900, 6500, 0.7, 0.12, 1)
  } },
  apaise: { n: 0.4, p: 1, rev: 0.8, ecart: 1, f: (v) => {
    v.airain(note(0), 0, 7, 0.6)
    ;[5, 7, 10].forEach((d, i) => v.ton('sine', note(d), 0.6 + i * 0.5, 4.5, 0.16, 1.4)) // la note d'alarme devient un accord
  } },
}

/* ═══ ambiance : une nappe par zone, de rares touches, une pulsation quand le danger monte ═══ */
type Touche = 'goutte' | 'tintement' | 'vent' | 'braise'
interface Zone {
  acc: number[] // trois demi-tons au-dessus de ré2, tous dans le mode dorien
  coupure: number // brillance de la nappe
  souffle: number; fsouffle: number // niveau et centre du souffle de vent
  touches: [Touche, number][]; delai: [number, number]
}
const ZONES: Record<string, Zone> = {
  reflexes: { acc: [0, 7, 12], coupure: 520, souffle: 0.5, fsouffle: 260, touches: [['goutte', 5], ['vent', 4], ['tintement', 1]], delai: [9, 18] },
  decisions: { acc: [7, 12, 19], coupure: 900, souffle: 0.5, fsouffle: 900, touches: [['tintement', 5], ['vent', 5]], delai: [8, 16] },
  alertes: { acc: [0, 3, 7], coupure: 620, souffle: 0.7, fsouffle: 520, touches: [['braise', 6], ['vent', 3], ['goutte', 1]], delai: [5, 11] },
  savoirs: { acc: [2, 9, 14], coupure: 1100, souffle: 0.35, fsouffle: 1100, touches: [['tintement', 8], ['goutte', 2]], delai: [5, 10] },
  episodes: { acc: [5, 12, 17], coupure: 700, souffle: 0.45, fsouffle: 600, touches: [['goutte', 7], ['tintement', 2], ['vent', 1]], delai: [5, 11] },
  savoir_faire: { acc: [0, 7, 14], coupure: 850, souffle: 0.4, fsouffle: 800, touches: [['tintement', 4], ['goutte', 4], ['braise', 2]], delai: [7, 14] },
  observations: { acc: [9, 14, 21], coupure: 1000, souffle: 0.55, fsouffle: 1200, touches: [['vent', 5], ['tintement', 5]], delai: [10, 20] },
  archives: { acc: [0, 5, 12], coupure: 380, souffle: 0.6, fsouffle: 180, touches: [['braise', 3], ['goutte', 3], ['vent', 4]], delai: [10, 22] },
  environnement: { acc: [3, 10, 15], coupure: 800, souffle: 0.8, fsouffle: 700, touches: [['goutte', 5], ['vent', 5]], delai: [4, 9] },
  croyances: { acc: [5, 14, 19], coupure: 1300, souffle: 0.4, fsouffle: 1000, touches: [['tintement', 6], ['goutte', 1], ['vent', 3]], delai: [9, 18] },
}

/** Touches rares : elles passent par le même chemin que les sons, avec une importance minime. */
const TOUCHES: Record<Touche, Def> = {
  goutte: { n: 0.35, p: 0.1, rev: 0.8, f: (v) => {
    const f = note(entre(5, 10))
    v.ton('sine', f * 0.94, 0, 0.5, 0.4, 0.003, { vers: f, tg: 0.04 })
  } },
  tintement: { n: 0.3, p: 0.1, rev: 0.8, f: (v) => { v.cloche(note(entre(8, 15)), 0, 2.2, 0.35, 1.2) } },
  vent: { n: 0.35, p: 0.1, rev: 0.5, f: (v) => {
    const f = alea(300, 600)
    v.air(0, 4, f, f * alea(1.5, 2.2), 0.8, 0.5, 1.6)
  } },
  braise: { n: 0.25, p: 0.1, rev: 0.3, f: (v) => {
    for (let i = 0, t = 0; i < entre(2, 4); i++, t += alea(0.05, 0.3)) v.air(t, 0.04, alea(2500, 4500), 1500, 1.5, 0.35, 0.003, 'bandpass')
  } },
}

/** Une moitié de nappe : trois sinus et leur octave (sinus aussi : un triangle ferait sonner une tierce majeure hors du mode). Deux moitiés se relaient en fondu à chaque changement d'accord. */
interface Couche { g: GainNode; sins: OscillatorNode[]; tris: OscillatorNode[]; depuis: number }
interface Ambiance {
  noeuds: AudioNode[]; sources: AudioScheduledSourceNode[]
  sortie: GainNode
  couches: Couche[]; active: number
  filtre: BiquadFilterNode; souffle: GainNode; bandeSouffle: BiquadFilterNode; pulse: GainNode
  zone: string; acc: number[]
  dernier: number; danger: number
  prochaineVar: number; prochaineTouche: number; prochainBattement: number; prochainReglage: number
}

export class Sons {
  private ctx: BaseAudioContext | null = null
  private horsLigne = false // contexte fourni de l'extérieur (mesures) : jamais « suspended »
  private volFx = 0.7
  private volAmb = 0.5
  private suspendu = false
  private zone: string | null = null
  private danger = 0
  private voix: Voix[] = []
  private dernier: Partial<Record<Son, number>> = {}
  private bruit: AudioBuffer | null = null
  private busFx!: GainNode
  private busAmb!: GainNode
  private entreeFx!: GainNode
  private entreeAmb!: GainNode
  private maitre!: GainNode
  private fixes: AudioNode[] = []
  private amb: Ambiance | null = null
  private effacee = 1 // part de la nappe que laisse un duel ou une cinématique
  private parole: { src: AudioBufferSourceNode; g: GainNode } | null = null // voix off en cours

  /** `contexte` : pour les mesures hors ligne ; en jeu, on n'en passe pas. */
  constructor(contexte?: BaseAudioContext) {
    if (contexte) { this.ctx = contexte; this.horsLigne = true; this.monter() }
  }

  regler(effets: number, ambiance: number) {
    this.volFx = borne(effets); this.volAmb = borne(ambiance)
    this.appliquerVolumes()
  }

  /** À appeler sur un geste du joueur (les navigateurs l'exigent). Idempotent. */
  reveiller() {
    try {
      if (!this.ctx) {
        const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext; navigator?: Navigator }
        const Ctx = g.AudioContext ?? g.webkitAudioContext
        if (!Ctx) return
        if (g.navigator?.userActivation && !g.navigator.userActivation.hasBeenActive) return // pas encore de geste : pas d'avertissement
        this.ctx = new Ctx({ latencyHint: 'interactive' })
        this.monter()
      }
      const c = this.ctx as AudioContext
      if (this.suspendu) c.suspend?.().catch(() => {})
      else c.resume?.().catch(() => {})
    } catch { this.ctx = null }
  }

  jouer(s: Son, o: OptionsSon = {}) {
    try {
      const c = this.ctx, def = SONS[s]
      if (!c || !def || !this.actif() || this.volFx <= 0) return
      this.lancer(def, s, o, false)
    } catch { /* un son perdu ne doit jamais casser le jeu */ }
  }

  /** Zone courante (null = hors zone) et danger 0 à 1. Peut être appelée à chaque image : le travail est borné par le temps. */
  ambiance(comp: string | null, danger: number) {
    this.zone = comp; this.danger = borne(danger)
    try {
      const c = this.ctx
      if (!c || !this.actif()) return
      if (!this.amb && this.volAmb > 0) this.montrerAmbiance() // le contexte s'est réveillé après le réglage du volume
      const A = this.amb
      if (!A) return
      const t = c.currentTime
      if (t - A.dernier < 0.12) return
      this.pas(A, t)
    } catch { /* idem */ }
  }

  /** Efface la nappe pendant un duel ou une cinématique : 1 = entière, 0 = muette. */
  fond(v: number) {
    if (v === this.effacee) return
    this.effacee = v
    if (this.amb && this.ctx) this.amb.sortie.gain.setTargetAtTime(NIV_AMBIANCE * v, this.ctx.currentTime, 0.6)
  }

  /** Pour la musique des duels : le contexte et les deux entrées de la table, ou null tant que le son dort. Suit le curseur « Ambiance ». */
  get pupitre() { return this.ctx && this.actif() && this.bruit ? { ctx: this.ctx, sortie: this.busAmb, envoi: this.entreeAmb, bruit: this.bruit } : null }

  /** Voix off d'une cinématique. Rend sa durée en secondes, 0 si le son dort ou si le fichier manque : les sous-titres suffisent alors.
      `higgs` : la même voix, plus basse et doublée. C'est celle de Mike, il ne s'en cache pas. */
  async dire(url: string, o: { higgs?: boolean; depart?: number } = {}): Promise<number> {
    const c = this.ctx
    if (!c || !this.actif() || this.volFx <= 0) return 0
    try {
      const r = await fetch(url)
      if (!r.ok || !/audio|octet/.test(r.headers.get('content-type') ?? '')) return 0
      const b = await c.decodeAudioData(await r.arrayBuffer())
      if (this.ctx !== c || !this.actif()) return 0
      this.taire()
      const g = c.createGain(), v = this.volFx
      g.gain.value = Math.min(1, v * v * 2.1)
      const e = c.createGain(); e.gain.value = o.higgs ? 0.28 : 0.1 // un peu de pièce autour de la voix
      g.connect(this.maitre); g.connect(e); e.connect(this.entreeFx)
      const src = c.createBufferSource()
      src.buffer = b
      src.connect(g)
      if (o.higgs) {
        src.playbackRate.value = 0.94
        const ret = c.createDelay(0.1), gr = c.createGain(), lp = c.createBiquadFilter()
        ret.delayTime.value = 0.034; gr.gain.value = 0.55; lp.type = 'lowpass'; lp.frequency.value = 1400
        src.connect(ret); ret.connect(lp); lp.connect(gr); gr.connect(g)
      }
      src.start(0, o.depart ?? 0)
      this.parole = { src, g }
      src.onended = () => { g.disconnect(); e.disconnect(); if (this.parole?.src === src) this.parole = null }
      return b.duration / (o.higgs ? 0.94 : 1)
    } catch { return 0 }
  }
  /** Coupe la voix off en cours. */
  taire() {
    const p = this.parole, c = this.ctx
    this.parole = null
    if (!p || !c) return
    p.g.gain.setTargetAtTime(0, c.currentTime, 0.05)
    try { p.src.stop(c.currentTime + 0.3) } catch { /* déjà finie */ }
  }

  suspendre(oui: boolean) {
    this.suspendu = oui
    const c = this.ctx as AudioContext | null
    if (!c || this.horsLigne) return
    try { (oui ? c.suspend() : c.resume()).catch(() => {}) } catch { /* contexte fermé */ }
  }

  dispose() {
    const c = this.ctx
    for (const v of this.voix) this.arreter(v, 0)
    if (this.amb) this.couperAmbiance()
    this.voix = []
    if (c && !this.horsLigne) { try { (c as AudioContext).close().catch(() => {}) } catch { /* déjà fermé */ } }
    this.ctx = null; this.bruit = null
  }

  /* ─── chaîne de sortie, construite une fois ─── */
  private actif() {
    const c = this.ctx
    return !!c && !this.suspendu && c.state !== 'closed' && (this.horsLigne || c.state === 'running')
  }

  private monter() {
    const c = this.ctx!, sr = c.sampleRate
    const fixe = <T extends AudioNode>(n: T) => { this.fixes.push(n); return n }
    // bruit blanc partagé par tous les souffles (5 s : la boucle ne s'entend pas)
    const b = c.createBuffer(1, Math.floor(sr * 5), sr), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.bruit = b
    // réverbération par impulsion générée : queue de 2,4 s qui s'assombrit, deux canaux indépendants
    const L = Math.floor(sr * 2.4), ir = c.createBuffer(2, L, sr)
    for (let ch = 0; ch < 2; ch++) {
      const x = ir.getChannelData(ch); let bas = 0
      for (let i = 0; i < L; i++) {
        const t = i / sr, a = Math.min(1, t / 0.012) * Math.exp(-3 * t)
        bas += ((Math.random() * 2 - 1) - bas) * (1 - (0.3 + 0.62 * Math.min(1, t / 1.6))) // l'aigu meurt plus vite
        x[i] = bas * a
      }
    }
    const conv = fixe(c.createConvolver()); conv.buffer = ir
    this.maitre = fixe(c.createGain()); this.maitre.gain.value = 1
    this.busFx = fixe(c.createGain()); this.busAmb = fixe(c.createGain())
    this.entreeFx = fixe(c.createGain()); this.entreeAmb = fixe(c.createGain())
    this.busFx.connect(this.maitre); this.busAmb.connect(this.maitre)
    this.entreeFx.connect(conv); this.entreeAmb.connect(conv); conv.connect(this.maitre)
    // limiteur : compresseur rapide, puis écrêtage doux dont le plafond est sous -1 dBFS (tanh ≤ 0,762 × 1,15 = 0,876)
    const comp = fixe(c.createDynamicsCompressor())
    comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.15
    const ws = fixe(c.createWaveShaper()), N = 1025, courbe = new Float32Array(N)
    for (let i = 0; i < N; i++) courbe[i] = Math.tanh((i / (N - 1)) * 2 - 1)
    ws.curve = courbe; ws.oversample = 'none' // sans suréchantillonnage : le plafond d'échantillon est garanti sous -1 dBFS
    const fin = fixe(c.createGain()); fin.gain.value = NIVEAU_MAITRE * 1.28
    this.maitre.connect(comp); comp.connect(ws); ws.connect(fin); fin.connect(c.destination)
    this.appliquerVolumes(true)
  }

  private appliquerVolumes(direct = false) {
    const c = this.ctx
    if (!c || !this.busFx) return
    const t = c.currentTime, tc = direct ? 0.001 : 0.04
    const regle = (g: GainNode, v: number) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v * v, t, tc) } // courbe carrée : le curseur suit l'oreille
    regle(this.busFx, this.volFx); regle(this.entreeFx, this.volFx)
    regle(this.busAmb, this.volAmb); regle(this.entreeAmb, this.volAmb)
    if (this.volAmb > 0 && !this.amb && this.actif()) this.montrerAmbiance()
    else if (this.volAmb <= 0 && this.amb) this.couperAmbiance()
  }

  /* ─── voix ─── */
  private lancer(def: Def, s: Son | null, o: OptionsSon, amb: boolean) {
    const c = this.ctx!, t = c.currentTime + 0.01
    if (s) { const d = this.dernier[s]; if (d !== undefined && t - d < (def.ecart ?? 0.03)) return; this.dernier[s] = t } // deux fois le même son au même instant : inutile
    const force = borne(o.force ?? 1), prio = def.p * (0.5 + 0.5 * force)
    // trop de voix : la plus faible ou la plus ancienne cède, sauf si la nouvelle est encore plus faible
    const vivantes = this.voix.filter(v => !v.mort)
    if (vivantes.length >= MAX_VOIX) {
      let pire = vivantes[0], ps = Infinity
      for (const v of vivantes) { const sc = v.prio - (t - v.naissance) * 0.05; if (sc < ps) { ps = sc; pire = v } }
      if (prio < ps) return
      this.arreter(pire, t)
    }
    const loin = borne(o.loin ?? 0), cote = borne(o.cote ?? 0, -1, 1)
    const niveau = def.n * (0.35 + 0.65 * force) * alea(0.9, 1.1) * (1 - 0.55 * loin) * (amb ? NIV_TOUCHES : 1)
    const v = new Voix(c, t, this.bruit!, niveau, 0.6 + 0.4 * force)
    v.prio = prio; v.naissance = t
    v.rappel = () => this.liberer(v)
    const h = Math.round(o.hauteur ?? 0)
    def.f(v, { h, fr: 2 ** (h * 0.2) })
    // distance : plus sourd et plus réverbéré ; placement : tableau stéréo
    let sortie: AudioNode = v.sortie
    if (loin > 0.02) {
      const lp = v.ajoute(c.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 1200 + 12800 * (1 - loin) ** 2
      sortie.connect(lp); sortie = lp
    }
    if (Math.abs(cote) > 0.02 && c.createStereoPanner) {
      const p = v.ajoute(c.createStereoPanner()); p.pan.value = cote
      sortie.connect(p); sortie = p
    }
    sortie.connect(amb ? this.busAmb : this.busFx)
    const wet = def.rev + loin * 0.35
    if (wet > 0.01) {
      const e = v.ajoute(c.createGain()); e.gain.value = wet * 0.6
      v.sortie.connect(e); e.connect(amb ? this.entreeAmb : this.entreeFx)
    }
    // ménage de sécurité : une voix dont aucune fin n'est arrivée (contexte gelé puis repris) ne reste pas éternellement
    if (!this.horsLigne && this.voix.length > MAX_VOIX) for (const w of this.voix) if (t > w.fin + 2) this.liberer(w, true)
    this.voix.push(v)
  }

  /** Étouffe une voix en quelques millisecondes. */
  private arreter(v: Voix, t: number) {
    if (v.mort) return
    v.mort = true
    const c = this.ctx
    if (!c) return
    const maintenant = t || c.currentTime
    try {
      v.sortie.gain.cancelScheduledValues(maintenant)
      v.sortie.gain.setTargetAtTime(0, maintenant, 0.006)
      for (const s of v.sources) s.stop(maintenant + 0.04)
    } catch { /* source déjà terminée */ }
  }

  private liberer(v: Voix, force = false) {
    if (!force && --v.vivantes > 0) return
    for (const n of v.noeuds) { try { n.disconnect() } catch { /* déjà détaché */ } }
    v.noeuds = []; v.sources = []
    const i = this.voix.indexOf(v)
    if (i >= 0) this.voix.splice(i, 1)
  }

  /* ─── ambiance ─── */
  private montrerAmbiance() {
    const c = this.ctx!, t = c.currentTime
    const noeuds: AudioNode[] = [], sources: AudioScheduledSourceNode[] = []
    const n = <T extends AudioNode>(x: T) => { noeuds.push(x); return x }
    const s = <T extends AudioScheduledSourceNode>(x: T) => { x.start(); sources.push(x); return n(x) }
    const sortie = n(c.createGain()); sortie.gain.value = 0
    sortie.gain.setTargetAtTime(NIV_AMBIANCE * this.effacee, t, 1.5) // entrée en fondu : pas de clic à l'ouverture
    sortie.connect(this.busAmb)
    const envoi = n(c.createGain()); envoi.gain.value = 0.3
    sortie.connect(envoi); envoi.connect(this.entreeAmb)

    // nappe : deux moitiés → filtre doux → gain
    const filtre = n(c.createBiquadFilter()); filtre.type = 'lowpass'; filtre.Q.value = 0.4; filtre.frequency.value = 600
    const gNappe = n(c.createGain()); gNappe.gain.value = 0.55
    filtre.connect(gNappe); gNappe.connect(sortie)
    const couches: Couche[] = []
    for (let k = 0; k < 2; k++) {
      const g = n(c.createGain()); g.gain.value = 0; g.connect(filtre)
      const gs = n(c.createGain()), gt = n(c.createGain()); gs.gain.value = 0.5; gt.gain.value = 0.18
      gs.connect(g); gt.connect(g)
      const sins: OscillatorNode[] = [], tris: OscillatorNode[] = []
      for (let i = 0; i < 3; i++) {
        const a = s(c.createOscillator()); a.type = 'sine'; a.detune.value = alea(-5, 5); a.connect(gs); sins.push(a)
        const b = s(c.createOscillator()); b.type = 'sine'; b.detune.value = alea(-5, 5); b.connect(gt); tris.push(b)
      }
      couches.push({ g, sins, tris, depuis: -99 })
    }
    // lentes oscillations : respiration de la brillance et du volume de la nappe
    const lfo = (f: number, prof: number, cible: AudioParam) => {
      const o = s(c.createOscillator()), g = n(c.createGain()); o.frequency.value = f; g.gain.value = prof
      o.connect(g); g.connect(cible)
    }
    lfo(0.047, 160, filtre.frequency); lfo(0.071, 0.07, gNappe.gain)

    // souffle de vent : bruit en boucle, bande étroite qui dérive
    const bruit = s(c.createBufferSource()); bruit.buffer = this.bruit; bruit.loop = true
    const bande = n(c.createBiquadFilter()); bande.type = 'bandpass'; bande.Q.value = 0.8; bande.frequency.value = 600
    const souffle = n(c.createGain()); souffle.gain.value = 0.45
    bruit.connect(bande); bande.connect(souffle); souffle.connect(sortie)
    lfo(0.031, 120, bande.frequency); lfo(0.052, 0.3, souffle.gain)

    // pulsation grave : la, avec son octave en triangle pour qu'on l'entende sur de petits haut-parleurs
    const pulse = n(c.createGain()); pulse.gain.value = 0
    const po = s(c.createOscillator()); po.type = 'sine'; po.frequency.value = 55
    const p2 = s(c.createOscillator()); p2.type = 'triangle'; p2.frequency.value = 110
    const g2 = n(c.createGain()); g2.gain.value = 0.22
    const bas = n(c.createBiquadFilter()); bas.type = 'lowpass'; bas.frequency.value = 220
    po.connect(pulse); p2.connect(g2); g2.connect(pulse); pulse.connect(bas); bas.connect(sortie)

    const A: Ambiance = {
      noeuds, sources, sortie, couches, active: 0, filtre, souffle, bandeSouffle: bande, pulse,
      zone: '', acc: [], dernier: t - 1, danger: 0,
      prochaineVar: t + alea(25, 45), prochaineTouche: t + 3, prochainBattement: t, prochainReglage: 0,
    }
    this.amb = A
    this.pas(A, t, true)
  }

  private couperAmbiance() {
    const A = this.amb, c = this.ctx
    this.amb = null
    if (!A || !c) return
    const t = c.currentTime
    try {
      A.sortie.gain.cancelScheduledValues(t); A.sortie.gain.setTargetAtTime(0, t, 0.05)
      let restant = A.sources.length
      for (const so of A.sources) {
        so.onended = () => { if (--restant === 0) for (const nn of A.noeuds) { try { nn.disconnect() } catch { /* déjà détaché */ } } }
        so.stop(t + 0.3)
      }
    } catch { /* contexte fermé */ }
  }

  /** Règle les fréquences de la moitié de nappe qui se repose, puis fait le fondu vers elle. */
  private accord(A: Ambiance, acc: number[], t: number) {
    const k = 1 - A.active, C = A.couches[k], autre = A.couches[A.active]
    const calme = t - C.depuis > 9 // la moitié est inaudible : on peut la caler d'un coup
    const tc = calme ? 0.02 : 0.7
    for (let i = 0; i < 3; i++) {
      C.sins[i].frequency.cancelScheduledValues(t); C.sins[i].frequency.setTargetAtTime(hz(acc[i]), t, tc)
      C.tris[i].frequency.cancelScheduledValues(t); C.tris[i].frequency.setTargetAtTime(hz(acc[i] + 12), t, tc)
    }
    C.g.gain.cancelScheduledValues(t); C.g.gain.setTargetAtTime(1, t, 1.6)
    autre.g.gain.cancelScheduledValues(t); autre.g.gain.setTargetAtTime(0, t, 1.6)
    autre.depuis = t
    A.active = k; A.acc = acc
  }

  /** Un pas d'ambiance : fondus, danger, pulsation, touches. Toujours borné et exécuté au plus toutes les 0,12 s. */
  private pas(A: Ambiance, t: number, premier = false) {
    const dt = Math.min(1, t - A.dernier); A.dernier = t
    const z = (this.zone && ZONES[this.zone]) ? this.zone : 'reflexes', prof = ZONES[z]
    // le danger monte en quelques secondes, retombe en une dizaine
    A.danger += (this.danger - A.danger) * (1 - Math.exp(-dt / (this.danger > A.danger ? 3 : 10)))
    const d = A.danger
    if (premier) {
      A.zone = z; A.acc = prof.acc
      const C = A.couches[0]
      for (let i = 0; i < 3; i++) { C.sins[i].frequency.value = hz(prof.acc[i]); C.tris[i].frequency.value = hz(prof.acc[i] + 12) }
      C.g.gain.value = 1
    } else if (z !== A.zone) {
      A.zone = z; this.accord(A, prof.acc, t); A.prochaineVar = t + alea(25, 45)
    } else if (t > A.prochaineVar) {
      // l'accord évolue seul : une note glisse vers sa voisine dans le mode
      const acc = A.acc.slice(), i = entre(0, 2)
      for (let essai = 0; essai < 8; essai++) {
        const x = acc[i] + [-2, 2, -5, 5, 7, -7][entre(0, 5)]
        if (x >= 0 && x <= 24 && DORIEN.includes(x % 12)) { acc[i] = x; break }
      }
      this.accord(A, acc, t); A.prochaineVar = t + alea(25, 45)
    }
    // réglages dépendant du danger : tous les demi-secondes seulement
    if (t >= A.prochainReglage) {
      A.prochainReglage = t + 0.5
      const lisse = (p: AudioParam, v: number, tc: number) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tc) }
      lisse(A.filtre.frequency, prof.coupure * (1 - 0.3 * d), 1.5)
      lisse(A.bandeSouffle.frequency, prof.fsouffle, 3)
      lisse(A.souffle.gain, 0.9 * prof.souffle * (1 + 1.2 * d), 2)
    }
    // pulsation : deux coups sourds (toum… tum) par battement, au rythme qui s'accélère avec le danger
    const amp = 1.6 * d * d * (3 - 2 * d)
    if (amp > 0.02) {
      const periode = 60 / (52 + 40 * d)
      if (A.prochainBattement < t) A.prochainBattement = t + 0.05
      while (A.prochainBattement < t + 0.8) {
        const b = A.prochainBattement, g = A.pulse.gain
        g.setValueAtTime(0, b); g.linearRampToValueAtTime(amp, b + 0.025); g.exponentialRampToValueAtTime(amp * 0.03, b + 0.3); g.linearRampToValueAtTime(0, b + 0.34)
        g.setValueAtTime(0, b + 0.36); g.linearRampToValueAtTime(amp * 0.6, b + 0.385); g.exponentialRampToValueAtTime(amp * 0.02, b + 0.56); g.linearRampToValueAtTime(0, b + 0.6)
        A.prochainBattement += periode
      }
    }
    // une touche de temps en temps
    if (!premier && t >= A.prochaineTouche) {
      A.prochaineTouche = t + alea(prof.delai[0], prof.delai[1])
      let tirage = Math.random() * prof.touches.reduce((a, x) => a + x[1], 0), type = prof.touches[0][0]
      for (const [nom, poids] of prof.touches) { tirage -= poids; if (tirage <= 0) { type = nom; break } }
      this.lancer(TOUCHES[type], null, { force: alea(0.5, 1), cote: alea(-0.8, 0.8), loin: alea(0.1, 0.6) }, true)
    }
  }
}
