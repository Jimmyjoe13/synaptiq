/* Musique procédurale des duels de généraux : une nappe grave et une pulsation rythmique en ré dorien,
   branchées sur `sons.pupitre` (suit le curseur Ambiance). Trois niveaux d'intensité selon la phase du boss. */
import { RACINE_HZ } from './sons'

export interface Pupitre {
  ctx: BaseAudioContext
  sortie: AudioNode
  envoi: AudioNode
  bruit: AudioBuffer
}

const hz = (demitons: number) => (RACINE_HZ / 2) * 2 ** (demitons / 12) // ré2 = 0
const BASSE: Record<1 | 2 | 3, readonly number[]> = {
  1: [0, 0, 3, 0, -2, -2, 0, 0], // ré - fa - do - ré (lent, lourd)
  2: [0, 3, 5, 3, -2, 0, 3, 2], // mouvement tendu
  3: [0, 3, 6, 5, 0, 3, 7, 5], // triton bref en phase 3 (cloche fêlée)
}
const BPM: Record<1 | 2 | 3, number> = { 1: 88, 2: 106, 3: 124 }
const NIVEAU = 0.095 // discret sous les effets de combat

export class MusiqueDuel {
  private p: Pupitre | null = null
  private maitre: GainNode | null = null
  private filtre: BiquadFilterNode | null = null
  private bourdon: OscillatorNode[] = []
  private timer = 0
  private suivant = 0
  private pas = 0
  private phase: 1 | 2 | 3 = 1
  private actif = false

  /** Démarre la nappe et la pulsation sur le pupitre audio (ignoré si le son dort). */
  demarrer(pupitre: Pupitre | null, phase: 1 | 2 | 3 = 1) {
    this.arreter(0.25)
    if (!pupitre) return
    this.p = pupitre
    this.phase = phase
    this.actif = true
    this.pas = 0
    const c = pupitre.ctx, t = c.currentTime

    const maitre = c.createGain()
    maitre.gain.setValueAtTime(0.0001, t)
    maitre.gain.linearRampToValueAtTime(NIVEAU, t + 1.1)
    maitre.connect(pupitre.sortie)

    const rev = c.createGain()
    rev.gain.value = 0.28
    maitre.connect(rev)
    rev.connect(pupitre.envoi)

    const filtre = c.createBiquadFilter()
    filtre.type = 'lowpass'
    filtre.frequency.setValueAtTime(220, t)
    filtre.Q.value = 1.4
    filtre.connect(maitre)

    // bourdon grave continu : ré1 + ré2 + quinte discrète
    const freqs = [hz(-12), hz(0), hz(7)]
    const types: OscillatorType[] = ['sine', 'triangle', 'sine']
    const gains = [0.55, 0.26, 0.12]
    this.bourdon = freqs.map((f, i) => {
      const o = c.createOscillator(), g = c.createGain()
      o.type = types[i]
      o.frequency.setValueAtTime(f, t)
      o.detune.value = (i - 1) * 4
      g.gain.value = gains[i]
      o.connect(g)
      g.connect(filtre)
      o.start(t)
      return o
    })

    this.maitre = maitre
    this.filtre = filtre
    this.suivant = t + 0.08
    this.appliquerPhase()
    this.timer = window.setInterval(() => this.planifier(), 110)
    this.planifier()
  }

  /** Adapte le tempo, la brillance et le motif à la phase du boss. */
  intensite(phase: 1 | 2 | 3) {
    this.phase = phase
    if (!this.actif) return
    this.appliquerPhase()
  }

  private appliquerPhase() {
    const p = this.p, f = this.filtre
    if (!p || !f) return
    const t = p.ctx.currentTime
    const coupure = this.phase === 1 ? 220 : this.phase === 2 ? 360 : 540
    f.frequency.cancelScheduledValues(t)
    f.frequency.setTargetAtTime(coupure, t, 0.7)
    // en phase 3, la troisième voix du bourdon glisse légèrement vers une tension mineure
    if (this.bourdon[2]) {
      this.bourdon[2].frequency.cancelScheduledValues(t)
      this.bourdon[2].frequency.setTargetAtTime(hz(this.phase === 3 ? 6 : 7), t, 0.9)
    }
  }

  private planifier() {
    const p = this.p, m = this.maitre
    if (!this.actif || !p || !m) return
    const c = p.ctx, horizon = c.currentTime + 0.32
    if (this.suivant < c.currentTime - 0.5) this.suivant = c.currentTime + 0.05
    while (this.suivant < horizon) {
      const pas = this.pas++, temps = this.suivant
      const dureeCroche = 60 / BPM[this.phase] / 2
      this.battre(c, m, p.bruit, temps, pas, dureeCroche)
      this.suivant += dureeCroche
    }
  }

  private battre(c: BaseAudioContext, sortie: AudioNode, bruit: AudioBuffer, t: number, pas: number, dur: number) {
    const ph = this.phase, tempsFort = pas % 4 === 0, contreTemps = pas % 4 === 2

    // 1. Percussion grave (cœur / tambour de forge)
    if (tempsFort || (ph >= 2 && contreTemps) || (ph === 3 && pas % 8 === 7)) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sine'
      const fort = tempsFort ? 1 : 0.62
      o.frequency.setValueAtTime(tempsFort ? 88 : 74, t)
      o.frequency.exponentialRampToValueAtTime(34, t + 0.14)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.75 * fort, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
      o.connect(g); g.connect(sortie)
      o.start(t); o.stop(t + 0.24)
    }

    // 2. Motif de basse pulsatile en ré dorien
    const motif = BASSE[ph], deg = motif[pas % motif.length]
    if (pas % 2 === 0 || ph === 3) {
      const o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(hz(deg), t)
      fl.type = 'lowpass'
      fl.frequency.setValueAtTime(ph === 1 ? 260 : ph === 2 ? 420 : 640, t)
      fl.frequency.exponentialRampToValueAtTime(140, t + dur * 1.4)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.24, t + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.5)
      o.connect(fl); fl.connect(g); g.connect(sortie)
      o.start(t); o.stop(t + dur * 1.6)
    }

    // 3. Touche métallique de bronze en phases 2 et 3 (rappel discret de la cloche)
    if ((ph === 2 && pas % 8 === 4) || (ph === 3 && (pas % 4 === 1 || pas % 8 === 6))) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'triangle'
      const f = hz(deg + 12) * (ph === 3 ? 1.5 : 1)
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.11, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
      o.connect(g); g.connect(sortie)
      o.start(t); o.stop(t + 0.36)
    }

    // 4. Souffle de braise rythmé (bruit filtré court) sur les contretemps
    if (ph >= 2 && pas % 2 === 1) {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain()
      s.buffer = bruit; s.loop = true
      fl.type = 'bandpass'; fl.frequency.value = ph === 3 ? 1600 : 1100; fl.Q.value = 2.4
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(ph === 3 ? 0.12 : 0.07, t + 0.005)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
      s.connect(fl); fl.connect(g); g.connect(sortie)
      s.start(t, Math.random() * Math.max(0.5, bruit.duration - 0.5))
      s.stop(t + 0.09)
    }
  }

  /** Coupe la musique avec fondu doux et libère tous les nœuds. */
  arreter(fondu = 1.2) {
    this.actif = false
    if (this.timer) { clearInterval(this.timer); this.timer = 0 }
    const p = this.p, m = this.maitre, b = this.bourdon
    this.p = null; this.maitre = null; this.filtre = null; this.bourdon = []
    if (!p || !m) return
    try {
      const t = p.ctx.currentTime
      m.gain.cancelScheduledValues(t)
      m.gain.setTargetAtTime(0.0001, t, Math.max(0.04, fondu * 0.25))
      for (const o of b) {
        try { o.stop(t + fondu + 0.1) } catch { /* déjà arrêté */ }
      }
      setTimeout(() => { try { m.disconnect() } catch { /* déjà détaché */ } }, Math.round((fondu + 0.25) * 1000))
    } catch { /* contexte fermé */ }
  }

  dispose() { this.arreter(0.05) }
}
