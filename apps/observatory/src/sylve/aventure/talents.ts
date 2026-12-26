/* Ce que le joueur choisit en montant de niveau : des points à placer dans trois facultés, et un talent tous les cinq niveaux.
   Module pur, testé par `npm test`. Les effets chiffrés passent par `profil`, les effets de règle sont appliqués dans combat.ts. */
import { AFFINITE, CLASSES, type Classe } from './classes.ts'
import { habits, type Habits } from './objets.ts'
import { NIVEAU_MAX } from './regles.ts'
import type { TypeArme } from './types.ts'

export type Attribut = 'raison' | 'instinct' | 'memoire'
export type Palier = 5 | 10 | 15 | 20 | 25 | 30
export type Talent = `${Attribut}${Palier}`
export type Attributs = Record<Attribut, number>
/** Pour chaque palier franchi, la faculté choisie. */
export type Choisis = Partial<Record<Palier, Attribut>>

export const ORDRE_ATTRIBUTS: readonly Attribut[] = ['raison', 'instinct', 'memoire']
export const PALIERS: readonly Palier[] = [5, 10, 15, 20, 25, 30]
/** Avec 29 points au plus, on ne peut pas tout remplir : il faut préférer. */
export const ATTRIBUT_MAX = 15

/** Ce que rapporte un point (part ajoutée, sauf `influx`, en unités). */
export const PAR_POINT = { pouvoir: 0.02, arme: 0.02, influx: 2, regen: 0.015, parade: 0.02, esquive: 0.015, vie: 0.015, soin: 0.02, lecture: 0.03, butin: 0.02 }

export const ATTRIBUTS: Record<Attribut, { nom: string; dit: string }> = {
  raison: { nom: 'Raison', dit: 'Pouvoirs, bâton et influx' },
  instinct: { nom: 'Instinct', dit: 'Lame, arbalète, parade et esquive' },
  memoire: { nom: 'Mémoire', dit: 'Vie, sève, lectures et butin' },
}

export const TALENTS: Record<Palier, Record<Attribut, { nom: string; effet: string }>> = {
  5: {
    raison: { nom: 'Idée fixe', effet: 'La frappe qui suit un pouvoir porte le même élément' },
    instinct: { nom: 'Pas double', effet: 'Une esquive qui en suit une autre n’attend plus et coûte moitié moins' },
    memoire: { nom: 'Gorgée sûre', effet: 'Un coup reçu ne vous empêche plus de finir votre sève' },
  },
  10: {
    raison: { nom: 'Court-circuit', effet: 'Chaque fusion d’éléments rend 15 d’influx' },
    instinct: { nom: 'Riposte', effet: 'Après une parade parfaite, votre prochain coup porte bien plus fort' },
    memoire: { nom: 'Second souffle', effet: 'Même en duel, votre vie remonte doucement jusqu’au tiers' },
  },
  15: {
    raison: { nom: 'Pensée fluide', effet: 'Dès le deuxième palier d’élan, vos pouvoirs coûtent moitié moins' },
    instinct: { nom: 'Prédateur', effet: 'Chaque ennemi vaincu vous fait courir plus vite pendant 4 secondes' },
    memoire: { nom: 'Compagnon éveillé', effet: 'En combat, votre compagnon tire sur l’ennemi le plus proche' },
  },
  20: {
    raison: { nom: 'Écho', effet: 'Vos pouvoirs frappent une seconde fois, à moitié force' },
    instinct: { nom: 'Onde de grâce', effet: 'Un coup de grâce blesse aussi les ennemis autour' },
    memoire: { nom: 'Souvenir gardien', effet: 'Toutes les 30 secondes, le premier coup reçu ne vous fait rien' },
  },
  25: {
    raison: { nom: 'Réaction en chaîne', effet: 'Toutes vos fusions touchent aussi les ennemis voisins' },
    instinct: { nom: 'Passe d’armes', effet: 'Un relais vous rend intouchable un court instant' },
    memoire: { nom: 'Sève vive', effet: 'Boire repousse et étourdit les ennemis proches' },
  },
  30: {
    raison: { nom: 'Éveil lucide', effet: 'Pendant l’Éveil, vos pouvoirs ne coûtent rien' },
    instinct: { nom: 'Éveil vorace', effet: 'Chaque ennemi vaincu prolonge l’Éveil' },
    memoire: { nom: 'Éveil des souvenirs', effet: 'L’Éveil vous rend un tiers de votre vie' },
  },
}

export const vierge = (): Attributs => ({ raison: 0, instinct: 0, memoire: 0 })
const somme = (a: Attributs) => ORDRE_ATTRIBUTS.reduce((s, k) => s + a[k], 0)
/** Un point par niveau gagné : le premier niveau n'en donne pas. */
export const pointsGagnes = (niveau: number) => Math.min(niveau, NIVEAU_MAX) - 1
export const pointsLibres = (a: Attributs, niveau: number) => Math.max(0, pointsGagnes(niveau) - somme(a))
export const paliersLibres = (t: Choisis, niveau: number) => PALIERS.filter(p => p <= niveau && !t[p])

/** Place un point ; rend le même objet si c'est impossible. */
export const placer = (a: Attributs, k: Attribut, niveau: number): Attributs => (a[k] < ATTRIBUT_MAX && pointsLibres(a, niveau) > 0 ? { ...a, [k]: a[k] + 1 } : a)
/** Choisit un talent ; un palier déjà choisi ne change qu'en redistribuant tout. */
export const apprendre = (t: Choisis, p: Palier, k: Attribut, niveau: number): Choisis => (p <= niveau && !t[p] ? { ...t, [p]: k } : t)

/** Relit une sauvegarde. Des points en trop rendent tout à placer : on ne devine pas lesquels étaient justes. */
export function lireAttributs(v: Record<string, unknown>, niveau: number): Attributs {
  const a = vierge()
  for (const k of ORDRE_ATTRIBUTS) { const n = v[k]; if (typeof n === 'number' && Number.isFinite(n)) a[k] = Math.max(0, Math.min(ATTRIBUT_MAX, Math.floor(n))) }
  return somme(a) > pointsGagnes(niveau) ? vierge() : a
}
export function lireTalents(v: Record<string, unknown>, niveau: number): Choisis {
  const t: Choisis = {}
  for (const p of PALIERS) { const k = v[p]; if (p <= niveau && ORDRE_ATTRIBUTS.includes(k as Attribut)) t[p] = k as Attribut }
  return t
}

/** Tout ce que les choix du joueur changent aux chiffres du combat. Les facteurs multiplient, `influx` s'ajoute. */
export interface Profil {
  arme: Record<TypeArme, number>
  pouvoir: number
  influx: number
  regen: number
  parade: number // durée de la parade parfaite
  esquive: number // coût d'une esquive
  vie: number
  soin: number
  lecture: number
  butin: number // chance qu'une créature ou un nid laisse un objet
  resistance: number // part retirée aux coups reçus
  talents: ReadonlySet<Talent>
  classe: Classe | null
}
/** Points placés et points innés de la classe. */
export function totaux(a: Attributs, classe: Classe | null): Attributs {
  const i = classe ? CLASSES[classe].innes : vierge()
  return { raison: a.raison + i.raison, instinct: a.instinct + i.instinct, memoire: a.memoire + i.memoire }
}
export function profil(places: Attributs, t: Choisis, classe: Classe | null = null, porte: Habits = habits()): Profil {
  const P = PAR_POINT, h = porte.stats, a = totaux(places, classe), vif = 1 + P.arme * a.instinct, mieux = (w: TypeArme) => (classe && CLASSES[classe].arme === w ? AFFINITE : 1)
  return {
    arme: { lame: vif * mieux('lame'), arbalete: vif * mieux('arbalete'), baton: (1 + P.arme * a.raison) * mieux('baton') },
    pouvoir: (1 + P.pouvoir * a.raison) * (1 + h.pouvoir),
    influx: P.influx * a.raison + h.influx,
    regen: (1 + P.regen * a.raison) * (1 + h.regen),
    parade: (1 + P.parade * a.instinct) * (1 + h.parade),
    esquive: (1 - P.esquive * a.instinct) * (1 - h.esquive),
    vie: (1 + P.vie * a.memoire) * (1 + h.vie) * (classe && !CLASSES[classe].arme ? AFFINITE : 1),
    soin: (1 + P.soin * a.memoire) * (1 + h.soin),
    lecture: (1 + P.lecture * a.memoire) * (1 + h.lecture),
    butin: (1 + P.butin * a.memoire) * (1 + h.butin),
    resistance: h.resistance,
    talents: new Set(PALIERS.flatMap(p => (t[p] ? [`${t[p]}${p}` as Talent] : []))),
    classe,
  }
}
const pc = (v: number) => `${Math.round(v * 100)}\u00a0%`
/** Ce que `n` points apportent, dit au joueur. */
export function apportAttribut(k: Attribut, n: number) {
  const P = PAR_POINT
  if (k === 'raison') return `+${pc(P.pouvoir * n)} aux pouvoirs et au bâton, +${P.influx * n}\u00a0d’influx`
  if (k === 'instinct') return `+${pc(P.arme * n)} à la lame et à l’arbalète, parade +${pc(P.parade * n)}, esquive −${pc(P.esquive * n)} d’influx`
  return `+${pc(P.vie * n)} de vie, sève +${pc(P.soin * n)}, lectures +${pc(P.lecture * n)} d’expérience, butin +${pc(P.butin * n)}`
}
