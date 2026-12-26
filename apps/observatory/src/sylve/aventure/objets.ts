/* Butin ordinaire : ce que laissent les créatures, les nids et les quêtes. La zone d'où vient un objet lui donne son nom et son style.
   Les pièces légendaires des hérauts (legendaires.ts) restent à part : elles seules changent une règle du combat.
   Module pur, testé par `npm test`. Un objet ne garde que son origine : ses chiffres se recalculent, on peut donc les rééquilibrer. */
import type { Element, Equipement, TypeArme } from './types.ts'

export type Sorte = TypeArme | 'masque' | 'cape' | 'gants' | 'bottes'
export type Rarete = 'commun' | 'rare' | 'epique' | 'unique'
export type Stat = 'degats' | 'pouvoir' | 'influx' | 'regen' | 'parade' | 'esquive' | 'vie' | 'soin' | 'resistance' | 'lecture' | 'butin'
export interface Objet { u: number; sorte: Sorte; rarete: Rarete; zone: string; niveau: number; plus: number; nom?: string }
/** Objet porté à chaque emplacement, par son numéro. */
export type Tenue = Partial<Record<Sorte, number>>

export const ORDRE_SORTES: readonly Sorte[] = ['lame', 'baton', 'arbalete', 'masque', 'cape', 'gants', 'bottes']
export const estArme = (s: Sorte): s is TypeArme => s === 'lame' || s === 'baton' || s === 'arbalete'
export const SAC_MAX = 40
export const PLUS_MAX = 3

/** `force` : de quoi multiplier l'unité de chaque chiffre, au niveau 0 puis au niveau 30 ; `zone` : part que prend le style de la zone. */
export const RARETES: Record<Rarete, { nom: string; force: [number, number]; zone: number; resine: number }> = {
  commun: { nom: 'Commun', force: [2, 4], zone: 0, resine: 1 },
  rare: { nom: 'Rare', force: [3, 6], zone: 0.5, resine: 3 },
  epique: { nom: 'Épique', force: [4.5, 9], zone: 0.8, resine: 8 },
  unique: { nom: 'Unique', force: [5.5, 11], zone: 0.8, resine: 12 }, // au bout d'une chronique, au nom du souvenir
}
/** Ce que vaut une unité de force (part, sauf `influx`, en points). */
const UNITE: Record<Stat, number> = { degats: 0.011, pouvoir: 0.01, influx: 2, regen: 0.012, parade: 0.016, esquive: 0.014, vie: 0.011, soin: 0.02, resistance: 0.004, lecture: 0.025, butin: 0.025 }
const PRINCIPAL: Record<Sorte, Stat> = { lame: 'degats', baton: 'degats', arbalete: 'degats', masque: 'influx', cape: 'vie', gants: 'parade', bottes: 'esquive' }
const haut = (o: Pick<Objet, 'rarete'>) => o.rarete === 'epique' || o.rarete === 'unique'
export const NOMS: Record<Sorte, Record<Rarete, string>> = {
  lame: { commun: 'Lame ébréchée', rare: 'Lame affûtée', epique: 'Grande lame', unique: 'Lame' },
  baton: { commun: 'Bâton noueux', rare: 'Bâton cerclé', epique: 'Grand bâton', unique: 'Bâton' },
  arbalete: { commun: 'Arbalète usée', rare: 'Arbalète réglée', epique: 'Grande arbalète', unique: 'Arbalète' },
  masque: { commun: 'Masque d’écorce', rare: 'Masque verni', epique: 'Haut masque', unique: 'Masque' },
  cape: { commun: 'Cape de voyage', rare: 'Cape doublée', epique: 'Haute cape', unique: 'Cape' },
  gants: { commun: 'Gants de toile', rare: 'Gants cousus', epique: 'Hauts gants', unique: 'Gants' },
  bottes: { commun: 'Bottes de marche', rare: 'Bottes ferrées', epique: 'Hautes bottes', unique: 'Bottes' },
}
/** Style de chaque zone : son chiffre, un second pour les pièces épiques, et l'élément que portent ses armes épiques. */
export const STYLES: Record<string, { de: string; stat: Stat; second: Stat; element: Element }> = {
  reflexes: { de: 'des Réflexes', stat: 'esquive', second: 'parade', element: 'foudre' },
  decisions: { de: 'des Décisions', stat: 'parade', second: 'pouvoir', element: 'givre' },
  savoir_faire: { de: 'du Savoir-faire', stat: 'degats', second: 'regen', element: 'foudre' },
  alertes: { de: 'des Alertes', stat: 'resistance', second: 'vie', element: 'brulure' },
  environnement: { de: 'de l’Environnement', stat: 'vie', second: 'soin', element: 'givre' },
  savoirs: { de: 'des Savoirs', stat: 'pouvoir', second: 'influx', element: 'givre' },
  episodes: { de: 'des Épisodes', stat: 'lecture', second: 'butin', element: 'brulure' },
  observations: { de: 'des Observations', stat: 'influx', second: 'regen', element: 'foudre' },
  croyances: { de: 'des Croyances', stat: 'regen', second: 'pouvoir', element: 'brulure' },
  archives: { de: 'des Archives', stat: 'butin', second: 'lecture', element: 'givre' },
}
export const zoneConnue = (z: unknown) => (typeof z === 'string' && Object.hasOwn(STYLES, z) ? z : 'archives')
export const nomObjet = (o: Objet) => `${NOMS[o.sorte][o.rarete]} ${o.nom ? `de «\u00a0${o.nom}\u00a0»` : STYLES[o.zone].de}`

/* ── chute ── */
export type Source = 'creature' | 'nid' | 'quete'
export const CHUTE: Record<Source, { chance: number; rare: number; epique: number }> = {
  creature: { chance: 0.07, rare: 0.18, epique: 0.02 },
  nid: { chance: 0.3, rare: 0.33, epique: 0.07 },
  quete: { chance: 1, rare: 0.8, epique: 0.2 },
}
/** Tire ce que laisse une source ; `faveur` multiplie la chance qu'il tombe quelque chose. */
export function tirer(source: Source, zone: string | null, niveau: number, faveur = 1, alea: () => number = Math.random): Omit<Objet, 'u'> | null {
  const C = CHUTE[source]
  if (alea() >= C.chance * faveur) return null
  const r = alea(), rarete: Rarete = r < C.epique ? 'epique' : r < C.epique + C.rare ? 'rare' : 'commun'
  return { sorte: ORDRE_SORTES[Math.min(ORDRE_SORTES.length - 1, Math.floor(alea() * ORDRE_SORTES.length))], rarete, zone: zoneConnue(zone), niveau, plus: 0 }
}

/* ── chiffres ── */
const force = (o: Objet) => { const [a, b] = RARETES[o.rarete].force; return (a + (b - a) * Math.min(1, o.niveau / 30)) * (1 + 0.12 * o.plus) }
/** Valeur d'ensemble, pour trier et dire laquelle est la meilleure. */
export const valeur = (o: Objet) => force(o) * (1 + RARETES[o.rarete].zone * (haut(o) && !estArme(o.sorte) ? 1.5 : 1))
/** Tous les chiffres d'un objet, le principal d'abord. */
export function stats(o: Objet): Partial<Record<Stat, number>> {
  const f = force(o), S = STYLES[o.zone], z = RARETES[o.rarete].zone, r: Partial<Record<Stat, number>> = {}
  const ajouter = (s: Stat, part: number) => { r[s] = (r[s] ?? 0) + UNITE[s] * f * part }
  ajouter(PRINCIPAL[o.sorte], 1)
  if (z) ajouter(S.stat, z)
  if (haut(o) && !estArme(o.sorte)) ajouter(S.second, z / 2)
  return r
}
/** Une arme épique porte l'élément de sa zone, un coup sur quatre. */
export const elementDe = (o: Objet): Element | null => (haut(o) && estArme(o.sorte) ? STYLES[o.zone].element : null)
export const CADENCE_ELEMENT = 4

/** Somme de ce que l'on porte. Les dégâts d'une arme ne servent qu'à elle. */
export interface Habits { arme: Record<TypeArme, number>; element: Partial<Record<TypeArme, Element>>; stats: Record<Exclude<Stat, 'degats'>, number> }
export function habits(sac: readonly Objet[] = [], tenue: Tenue = {}): Habits {
  const h: Habits = { arme: { lame: 0, baton: 0, arbalete: 0 }, element: {}, stats: { pouvoir: 0, influx: 0, regen: 0, parade: 0, esquive: 0, vie: 0, soin: 0, resistance: 0, lecture: 0, butin: 0 } }
  for (const s of ORDRE_SORTES) {
    const o = porteA(sac, tenue, s)
    if (!o) continue
    for (const [k, v] of Object.entries(stats(o)) as [Stat, number][]) {
      if (k !== 'degats') h.stats[k] += v
      else if (estArme(s)) h.arme[s] += v
      else for (const a of ['lame', 'baton', 'arbalete'] as const) h.arme[a] += v
    }
    const e = elementDe(o)
    if (e && estArme(s)) h.element[s] = e
  }
  h.stats.influx = Math.round(h.stats.influx)
  h.stats.resistance = Math.min(0.25, h.stats.resistance)
  return h
}

/* ── sac : ces fonctions modifient la partie qu'on leur passe ── */
export interface Sac { sac: Objet[]; tenue: Tenue; resine: number; equipement: Equipement }
export const porteA = (sac: readonly Objet[], tenue: Tenue, s: Sorte) => (tenue[s] === undefined ? null : sac.find(o => o.u === tenue[s]) ?? null)
export const estPorte = (d: Pick<Sac, 'tenue'>, o: Objet) => d.tenue[o.sorte] === o.u
/** Une seule arme par sorte : une pièce légendaire équipée chasse l'arme ordinaire. */
export function accorder(d: Sac) { for (const a of ['lame', 'baton', 'arbalete'] as const) if (d.equipement[a]) delete d.tenue[a] }

export const resineDe = (o: Objet) => RARETES[o.rarete].resine + Math.floor((RARETES[o.rarete].resine * o.plus * (o.plus + 1)) / 4) // la moitié de ce que les améliorations ont coûté
export const coutPlus = (o: Objet) => RARETES[o.rarete].resine * (o.plus + 1)

/** Porte un objet, ou l'enlève s'il l'est déjà. */
export function porterObjet(d: Sac, u: number) {
  const o = d.sac.find(o => o.u === u)
  if (!o) return
  if (estPorte(d, o)) { delete d.tenue[o.sorte]; return }
  d.tenue[o.sorte] = u
  if (estArme(o.sorte)) d.equipement = { ...d.equipement, [o.sorte]: null }
}
/** Range un objet trouvé. Une place vide : il se porte aussitôt. Sac plein : le moins bon, hors ce que l'on porte, devient de la résine. */
export function ranger(d: Sac, neuf: Omit<Objet, 'u'>): { objet: Objet; porte: boolean; fondu: Objet | null } {
  const objet: Objet = { ...neuf, u: d.sac.reduce((m, o) => Math.max(m, o.u), 0) + 1 }, s = objet.sorte
  d.sac.push(objet)
  const porte = d.tenue[s] === undefined && !(estArme(s) && d.equipement[s])
  if (porte) d.tenue[s] = objet.u
  let fondu: Objet | null = null
  if (d.sac.length > SAC_MAX) {
    const libres = d.sac.filter(o => !estPorte(d, o)), ordinaires = libres.filter(o => o.rarete !== 'unique'), choix = ordinaires.length ? ordinaires : libres // une pièce unique ne se regagne pas
    fondu = choix.reduce((a, b) => (valeur(b) < valeur(a) ? b : a), choix[0])
    recycler(d, [fondu.u])
  }
  return { objet, porte, fondu }
}
/** Rend la résine obtenue. Ce que l'on porte ne se recycle pas. */
export function recycler(d: Sac, l: readonly number[]): number {
  const partis = d.sac.filter(o => l.includes(o.u) && !estPorte(d, o)), gain = partis.reduce((s, o) => s + resineDe(o), 0)
  d.sac = d.sac.filter(o => !partis.includes(o))
  d.resine += gain
  return gain
}
export function ameliorer(d: Sac, u: number): boolean {
  const o = d.sac.find(o => o.u === u)
  if (!o || o.plus >= PLUS_MAX || d.resine < coutPlus(o)) return false
  d.resine -= coutPlus(o)
  o.plus++
  return true
}
/** Pièces moins bonnes que celle que l'on porte au même endroit. Sans rien d'ordinaire à comparer, on n'y touche pas. */
export const depassees = (d: { sac: readonly Objet[]; tenue: Tenue }) => d.sac.filter(o => { if (o.rarete === 'unique') return false; const p = porteA(d.sac, d.tenue, o.sorte); return !!p && p !== o && valeur(o) <= valeur(p) })

/** Relit une sauvegarde : un objet abîmé disparaît seul. */
export function lireSac(v: unknown): Objet[] {
  const vus = new Set<number>(), ent = (n: unknown, min: number, max: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : min)
  return (Array.isArray(v) ? v : []).flatMap((x): Objet[] => {
    if (!x || typeof x !== 'object') return []
    const { u, sorte, rarete, zone, niveau, plus, nom } = x as Record<string, unknown>
    if (typeof u !== 'number' || !Number.isSafeInteger(u) || u < 1 || vus.has(u) || !ORDRE_SORTES.includes(sorte as Sorte) || typeof rarete !== 'string' || !Object.hasOwn(RARETES, rarete)) return []
    vus.add(u)
    return [{ u, sorte: sorte as Sorte, rarete: rarete as Rarete, zone: zoneConnue(zone), niveau: ent(niveau, 1, 30), plus: ent(plus, 0, PLUS_MAX), ...(typeof nom === 'string' && nom ? { nom: nom.slice(0, 60) } : {}) }]
  }).slice(0, SAC_MAX)
}
export function lireTenue(v: Record<string, unknown>, sac: readonly Objet[], e: Equipement): Tenue {
  const t: Tenue = {}
  for (const s of ORDRE_SORTES) if (sac.some(o => o.u === v[s] && o.sorte === s) && !(estArme(s) && e[s])) t[s] = v[s] as number
  return t
}

/* ── ce que l'on en dit au joueur ── */
const DIT: Record<Stat, (v: string) => string> = {
  degats: v => `+${v} de dégâts`, pouvoir: v => `+${v} aux pouvoirs`, influx: v => `+${v} d’influx`, regen: v => `influx rendu +${v}`, parade: v => `parade +${v}`, esquive: v => `esquive ${v} moins chère`,
  vie: v => `+${v} de vie`, soin: v => `sève +${v}`, resistance: v => `+${v} de résistance`, lecture: v => `lectures +${v} d’expérience`, butin: v => `butin +${v}`,
}
const PERDU: Record<Stat, string> = { degats: 'dégâts', pouvoir: 'pouvoirs', influx: 'influx', regen: 'influx rendu', parade: 'parade', esquive: 'esquive', vie: 'vie', soin: 'sève', resistance: 'résistance', lecture: 'lectures', butin: 'butin' }
/** Valeur arrondie telle qu'elle s'affiche : les écarts se calculent dessus, pour que les comptes tombent juste. */
export const affichee = (s: Stat, v: number) => Math.round(s === 'influx' ? v : v * 1000) / (s === 'influx' ? 1 : 10)
const nb = (s: Stat, n: number) => `${String(n).replace('.', ',')}${s === 'influx' ? '' : '\u00a0%'}`
/** Chaque chiffre d'un objet, et l'écart avec ce que l'on porte. Ce que l'on perdrait est dit aussi. */
export function comparer(o: Partial<Record<Stat, number>>, porte: Partial<Record<Stat, number>> | null) {
  const cles = [...new Set([...Object.keys(o), ...Object.keys(porte ?? {})])] as Stat[]
  return cles.map(s => {
    const n = affichee(s, o[s] ?? 0), ecart = porte ? Math.round((n - affichee(s, porte[s] ?? 0)) * 10) / 10 : 0
    return { stat: s, texte: o[s] ? DIT[s](nb(s, n)) : PERDU[s], perdu: !o[s], ecart, dit: ecart ? `${ecart > 0 ? '+' : '−'}${nb(s, Math.abs(ecart))}` : '' }
  })
}
