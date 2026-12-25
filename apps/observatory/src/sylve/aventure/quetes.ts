/* Quêtes de l'Aventure : tirées des souvenirs réels du cerveau visité, par des règles, sans IA.
   Module pur (aucun DOM, aucun hasard) : mêmes données, mêmes offres. Les calculs coûteux sont gardés par graphe (WeakMap). */
import type { BrainGraph } from '../../api'
import { GENERAUX } from './generaux.ts'
import { FICHES } from './herauts.ts'
import { TOCSIN } from './regles.ts'
import type { Avancee, Contexte, Espece, Etape, Evenement, General, GenreQuete, Heraut, Nid, Poste, Quete, QueteActive, Repere } from './types.ts'

/* ═══════════════ outils de texte ═══════════════ */

const NB = ' ' // espace insécable : les guillemets ne se séparent jamais de leur contenu
const guil = (s: string) => `«${NB}${s}${NB}»`
const Maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const UN = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix']
const nb = (n: number, f = false) => (n === 1 && f ? 'une' : n >= 0 && n <= 10 ? UN[n] : String(n))
/** Élision de « de » : « d’antigravity », « de master » (le h et le y restent consonnes : « de youtube »). */
const de = (nom: string) => (/^[aeiouàâäéèêëîïôöùûüœæ]/i.test(nom) ? `d’${nom}` : `de ${nom}`)
const liste = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}`)
const enc = encodeURIComponent // les noms d'agents ou de projets restent sûrs dans un identifiant

/** Empreinte FNV-1a : le seul « hasard » du module. */
function hache(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/** Essaie les variantes à partir de celle que désigne la clé ; une variante peut répondre null (donnée manquante). */
function variante(vs: (() => string | null)[], cle: string) {
  const d = hache(cle) % vs.length
  for (let k = 0; k < vs.length; k++) { const t = vs[(d + k) % vs.length](); if (t) return t }
  return ''
}

const ZONES: Record<string, { nom: string; le: string; de: string; dans: string }> = {
  reflexes: { nom: 'Réflexes', le: 'les Réflexes', de: 'des Réflexes', dans: 'dans les Réflexes' },
  decisions: { nom: 'Décisions', le: 'les Décisions', de: 'des Décisions', dans: 'dans les Décisions' },
  savoir_faire: { nom: 'Savoir-faire', le: 'le Savoir-faire', de: 'du Savoir-faire', dans: 'dans le Savoir-faire' },
  alertes: { nom: 'Alertes', le: 'les Alertes', de: 'des Alertes', dans: 'dans les Alertes' },
  environnement: { nom: 'Environnement', le: 'l’Environnement', de: 'de l’Environnement', dans: 'dans l’Environnement' },
  savoirs: { nom: 'Savoirs', le: 'les Savoirs', de: 'des Savoirs', dans: 'dans les Savoirs' },
  episodes: { nom: 'Épisodes', le: 'les Épisodes', de: 'des Épisodes', dans: 'dans les Épisodes' },
  observations: { nom: 'Observations', le: 'les Observations', de: 'des Observations', dans: 'dans les Observations' },
  croyances: { nom: 'Croyances', le: 'les Croyances', de: 'des Croyances', dans: 'dans les Croyances' },
  archives: { nom: 'Archives', le: 'les Archives', de: 'des Archives', dans: 'dans les Archives' },
}
/** Même repli que le monde : un compartiment inconnu devient « archives ». */
const zoneDe = (c: string) => (Object.hasOwn(ZONES, c) ? c : 'archives')
const laZone = (c: string) => `la zone ${ZONES[c].nom}`

const PLURIEL: Record<Espece, { nom: string; f: boolean }> = {
  brumelle: { nom: 'brumelles', f: true }, mirage: { nom: 'mirages', f: false }, ronce: { nom: 'ronces', f: true }, fievre: { nom: 'fièvres', f: true },
}

/* ── titre lisible tiré d'un extrait ── */
const MOIS = 'janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre'
const DATE = `(?:\\d{1,2}(?:er)?\\s+(?:${MOIS})\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4})`
const RE_DATE_TETE = new RegExp(`^(?:le|au|dès le|des le|depuis le|en date du|à la date du)\\s+${DATE}\\s*[,:;—–\\-]?\\s+`, 'iu')
const RE_LABEL_DATE = new RegExp(`^[^:\\n]{0,50}?\\b${DATE}[^:\\n]{0,45}?:\\s+`, 'iu')
const RE_LABEL = /^(?:décision|decision|erreur|bug|règle|regle|procédure|procedure|note|fait|résumé|resume|état|etat|session|bilan|alerte|piège|piege|astuce|leçon|lecon|rappel|info)(?:\s+[\p{L}\-_]+){0,3}\s*:\s+/iu
const ABREV = new Set(['cf', 'etc', 'env', 'ex', 'vs', 'ie', 'no', 'nb', 'fig', 'min', 'max', 'approx', 'st', 'dr', 'mme', 'mr', 'mm', 'pp', 'vol', 'chap', 'art', 'ref', 'v', 'p', 'resp', 'svp'])
const FIN_MOUS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'ou', 'à', 'au', 'aux', 'en', 'pour', 'par', 'avec', 'sur', 'dans', 'que', 'qui', 'd', 'l', 'sans', 'sous', 'vers', 'ce', 'cet', 'cette', 'ces', 'son', 'sa', 'ses', 'leur', 'leurs', 'the', 'of', 'and', 'to', 'for', 'in', 'a', 'an', 'is', 'on', 'by', 'ni', 'mais', 'donc', 'car', 'puis', 'est', 'a', 'ont', 'sont', 'être', 'avoir', 'qu'])

/** Extrait débarrassé de ses habillages (en-têtes, puces, étiquettes datées), sans coupe. */
function nettoyer(brut: string) {
  let t = brut.replace(/\r/g, '').trim()
  // en-têtes entre crochets : « [mem0] », « [Obsidian · chemin › titre] »
  for (let k = 0; k < 3 && t.startsWith('['); k++) {
    const f = t.indexOf(']')
    const dedans = f < 0 ? t.slice(1) : t.slice(1, f), reste = f < 0 ? '' : t.slice(f + 1).trim()
    if ((reste.match(/\p{L}/gu) ?? []).length >= 20) t = reste
    else if (dedans.includes('›')) { // pas de contenu après l'en-tête : le dernier intertitre fait le titre
      const segs = dedans.split('›').map(s => s.trim()).filter(s => (s.match(/\p{L}/gu) ?? []).length >= 8)
      if (segs.length > 1) t = segs[segs.length - 1]
      else break
    } else if ((reste.match(/\p{L}/gu) ?? []).length >= 8) t = reste
    else break
  }
  t = t.split(/\n+/).map(l => l.replace(/^[\s>#*\-•–—+·▪◦\p{Extended_Pictographic}️‍]+/u, '').trim()).find(l => (l.match(/\p{L}/gu) ?? []).length >= 8) ?? t
  t = t.replace(/^\(\s*\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*\)\s*/, '').replace(/[*`]/g, '').replace(/^\((?:partie|part|suite)\s*\d+\s*\/\s*\d+\)\s*/i, '').replace(/\s+/g, ' ').trim()
  for (const re of [RE_DATE_TETE, RE_LABEL_DATE, RE_LABEL, RE_DATE_TETE]) { // étiquettes qui précèdent le fait lui-même
    const s = t.replace(re, '')
    if (s !== t && (s.match(/\p{L}/gu) ?? []).length >= 15) t = s
  }
  const lettres = t.match(/\p{L}/gu) ?? []
  if (lettres.length >= 8 && lettres.filter(l => l !== l.toLowerCase()).length / lettres.length > 0.7) // TOUT EN CAPITALES : on adoucit, sauf les sigles
    t = t.split(' ').map(m => (m.length <= 4 ? m : m.toLowerCase())).join(' ')
  return Maj(t.replace(/(\p{L})'(\p{L})/gu, '$1’$2'))
}

/** Première phrase, sans couper aux abréviations ni aux nombres. `fin` : une vraie ponctuation l'a terminée. */
function premierePhrase(t: string) {
  const re = /[.!?…]+(?=\s|$)/g
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const fin = m.index + m[0].length, cand = t.slice(0, fin).trim()
    if (cand.length < 14) continue
    if (m[0] === '.') {
      const mot = (cand.slice(0, -1).match(/[\p{L}\p{N}]+$/u) ?? [''])[0].toLowerCase()
      if (ABREV.has(mot) || /^\d+$/.test(mot) || mot.length === 1) continue
    }
    const suite = t.slice(fin).trimStart()
    if (suite && /^\p{Ll}/u.test(suite)) continue
    return { phrase: cand, fin: true }
  }
  return { phrase: t, fin: false }
}

/** Titre lisible tiré d'un extrait : première phrase utile, coupée au mot, sans ponctuation qui traîne. */
export function abreger(texte: string, n: number): string {
  const brut = String(texte ?? '')
  const t = nettoyer(brut)
  if (!t) return ''
  let { phrase: s, fin } = premierePhrase(t)
  let coupee = false
  if (!fin && brut.length >= 230 && s === t) { s = s.replace(/\s+\S*$/, ''); coupee = true } // extrait tronqué par l'API : le dernier mot est suspect
  if (s.length > n) {
    const lim = Math.max(1, n - 1)
    let fin2 = lim
    if (s[lim] !== ' ') {
      const re = /[,;:](?=\s)|\s[—–-](?=\s)/g
      let clause = -1
      for (let m = re.exec(s.slice(0, lim)); m; m = re.exec(s.slice(0, lim))) clause = m.index
      const espace = s.lastIndexOf(' ', lim)
      fin2 = clause >= lim * 0.66 ? clause : espace >= lim * 0.35 ? espace : lim
    }
    s = s.slice(0, fin2)
    coupee = true
  }
  // ponctuation et petits mots qui traînent, parenthèses ou guillemets restés ouverts :
  // on coupe avant s'il reste assez de texte, sinon on garde le contenu et on referme
  let ferme = ''
  const ouvert = (signe: string, reste: boolean, fin: string) => {
    if (!reste || ferme.includes(fin)) return
    const i = s.lastIndexOf(signe)
    if (i >= Math.min(n, s.length) * 0.6 || s.length - i < 12) s = s.slice(0, i)
    else ferme = fin + ferme
  }
  for (let k = 0; k < 6; k++) {
    const avant = s
    s = s.replace(/[\s.,;:!?…\-–—(«"“]+$/u, '')
    ouvert('(', (s.match(/\(/g) ?? []).length > (s.match(/\)/g) ?? []).length, ')')
    ouvert('«', (s.match(/«/g) ?? []).length > (s.match(/»/g) ?? []).length, ' »')
    ouvert('"', (s.match(/"/g) ?? []).length % 2 === 1, '"')
    const dernier = (s.match(/[\p{L}’']+$/u) ?? [''])[0].toLowerCase().replace(/[’']$/, '')
    if (coupee && FIN_MOUS.has(dernier) && s.length - dernier.length > 8) s = s.replace(/[\p{L}’']+$/u, '')
    if (s === avant) break
  }
  s = s.trim()
  return s ? Maj(s) + (coupee ? '…' : '') + ferme : ''
}

/* ═══════════════ préparation d'un graphe ═══════════════ */

const JOUR = 86400000
interface Noeud { id: string; comp: string; imp: number; conf: number; ts: number; jour: number; p: string | null; x: string; lies: number[] }
interface Sim { j: number; s: number }
interface Mots { jetons: string[][]; df: Map<string, number>; idf: (t: string) => number; norme: number[]; post: Map<string, number[]> }
interface Fil { a: number; b: number; d: number }
interface Croise { a: number; b: number; s: number }
interface Prep {
  g: BrainGraph; nN: number; nE: number
  noeuds: Noeud[]; index: Map<string, number>
  zones: Map<string, number[]>; projets: Map<string, number[]>
  titres: (string | undefined)[]
  ordreImp?: number[]
  mots?: Mots
  sim: Map<number, Sim[]>
  fils: { pos: number; liste: Fil[]; pris: Set<number> }
  croise: WeakMap<BrainGraph, Croise[]>
  quatuors: Map<string, number[] | null>
  seuilAncien: number; seuilFragile: number
}
const CACHE = new WeakMap<BrainGraph, Prep>()

function prep(g: BrainGraph): Prep {
  const vieux = CACHE.get(g)
  if (vieux && vieux.nN === g.nodes.length && vieux.nE === g.edges.length) return vieux
  const noeuds: Noeud[] = g.nodes.map(n => {
    const ts = Date.parse(n.ts)
    return { id: n.id, comp: zoneDe(n.c), imp: n.i ?? 0.5, conf: n.f ?? 1, ts: Number.isFinite(ts) ? ts : 0, jour: Number.isFinite(ts) ? Math.floor(ts / JOUR) : 0, p: n.p ? String(n.p) : null, x: typeof n.x === 'string' ? n.x : '', lies: [] }
  })
  const index = new Map(noeuds.map((n, i) => [n.id, i]))
  const vus = new Set<number>(), N = noeuds.length
  for (const e of g.edges) {
    const a = index.get(e.s), b = index.get(e.t)
    if (a === undefined || b === undefined || a === b) continue
    const k = a < b ? a * N + b : b * N + a
    if (vus.has(k)) continue
    vus.add(k); noeuds[a].lies.push(b); noeuds[b].lies.push(a)
  }
  const zones = new Map<string, number[]>(), projets = new Map<string, number[]>()
  noeuds.forEach((n, i) => {
    if (!zones.has(n.comp)) zones.set(n.comp, [])
    zones.get(n.comp)!.push(i)
    if (n.p) { if (!projets.has(n.p)) projets.set(n.p, []); projets.get(n.p)!.push(i) }
  })
  // « ancien » est relatif au cerveau : le quart le plus vieux, si le cerveau s'étend sur au moins deux semaines
  const dates = noeuds.map(n => n.ts).sort((a, b) => a - b)
  const seuilAncien = dates.length && dates[dates.length - 1] - dates[0] >= 14 * JOUR ? dates[Math.floor(dates.length * 0.25)] : -Infinity
  // « peu sûr » est relatif aussi : le quart le moins sûr, si tous ne se valent pas
  const sures = noeuds.map(n => n.conf).sort((a, b) => a - b), seuilFragile = sures.length && sures[0] < sures[sures.length - 1] ? sures[Math.floor(sures.length * 0.25)] + 1e-9 : -Infinity
  const p: Prep = { g, nN: N, nE: g.edges.length, noeuds, index, zones, projets, titres: new Array(N), sim: new Map(), fils: { pos: 0, liste: [], pris: new Set() }, croise: new WeakMap(), quatuors: new Map(), seuilAncien, seuilFragile }
  CACHE.set(g, p)
  return p
}

/** Titre d'un souvenir, ou '' s'il n'a pas d'extrait exploitable (jamais une cible nommée). */
function titre(P: Prep, i: number) {
  let t = P.titres[i]
  if (t === undefined) {
    t = abreger(P.noeuds[i].x, 54)
    const lettres = (t.match(/\p{L}/gu) ?? []).length
    if (t.length < 10 || /[|]|---/.test(t) || lettres < 6 || lettres / t.length < 0.5) t = ''
    P.titres[i] = t
  }
  return t
}
const court = (P: Prep, i: number, n = 34) => abreger(P.noeuds[i].x, n) || titre(P, i)
const degre = (P: Prep, i: number) => P.noeuds[i].lies.length
/** Du plus important au moins important : importance, puis nombre de liens, puis identifiant. */
const parImportance = (P: Prep) => P.ordreImp ??= P.noeuds.map((_, i) => i).sort((a, b) => P.noeuds[b].imp - P.noeuds[a].imp || degre(P, b) - degre(P, a) || cmp(P.noeuds[a].id, P.noeuds[b].id))
const dormeuse = (P: Prep, i: number, c: Contexte) => P.noeuds[i].lies.length === 0 && !c.eveilles.has(P.noeuds[i].id)
const memeTitre = (P: Prep, a: number, b: number) => { const f = (i: number) => titre(P, i).toLowerCase().slice(0, 18); return f(a) === f(b) }

/* ── ressemblance par les mots rares (TF-IDF) ── */
const STOP = new Set(('les des une est dans pour que qui par sur avec sont aux ces ses son sa cette ete etre avoir fait sans plus tout tous mais comme entre apres avant deux aussi donc ainsi leur leurs nous vous elle elles ils the and for with that this from are was not but you has have its can will une cela cet celui celle dont janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre session ont peut etait seront sera ete fois autre autres meme chaque').split(' '))
const retirerAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
function jetonsDe(x: string) {
  const vus = new Set<string>()
  for (const t of retirerAccents(x).split(/[^a-z0-9]+/)) if (t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t)) vus.add(t)
  return [...vus]
}
function motsDe(P: Prep): Mots {
  if (P.mots) return P.mots
  const N = P.nN, jetons = P.noeuds.map(n => jetonsDe(n.x)), df = new Map<string, number>()
  for (const js of jetons) for (const t of js) df.set(t, (df.get(t) ?? 0) + 1)
  const idf = (t: string) => Math.log((N + 1) / ((df.get(t) ?? 0) + 0.5))
  const norme = jetons.map(js => Math.sqrt(js.reduce((s, t) => s + idf(t) ** 2, 0)) || 1)
  const cap = Math.max(6, Math.floor(N * 0.1)), post = new Map<string, number[]>() // les mots trop communs n'identifient personne
  jetons.forEach((js, i) => { for (const t of js) { const d = df.get(t)!; if (d >= 2 && d <= cap) { if (!post.has(t)) post.set(t, []); post.get(t)!.push(i) } } })
  return (P.mots = { jetons, df, idf, norme, post })
}
/** Les souvenirs les plus proches de `i` : au moins deux mots rares en commun, même projet favorisé. */
function similaires(P: Prep, i: number): Sim[] {
  const memo = P.sim.get(i)
  if (memo) return memo
  const M = motsDe(P), acc = new Map<number, { s: number; k: number }>()
  for (const t of M.jetons[i]) {
    const pl = M.post.get(t)
    if (!pl) continue
    const w = M.idf(t) ** 2
    for (const j of pl) if (j !== i) { const a = acc.get(j) ?? { s: 0, k: 0 }; a.s += w; a.k++; acc.set(j, a) }
  }
  const sortie: Sim[] = []
  for (const [j, a] of acc) {
    if (a.k < 2) continue
    const meme = P.noeuds[i].p && P.noeuds[i].p === P.noeuds[j].p ? 1.3 : 1
    sortie.push({ j, s: (a.s / (M.norme[i] * M.norme[j])) * meme })
  }
  sortie.sort((u, v) => v.s - u.s || cmp(P.noeuds[u.j].id, P.noeuds[v.j].id))
  sortie.length = Math.min(sortie.length, 30)
  P.sim.set(i, sortie)
  return sortie
}
/** Souvenirs les plus proches par leurs mots rares, le plus proche d'abord. */
export function ressemblances(g: BrainGraph, id: string, n: number): string[] {
  const P = prep(g), i = P.index.get(id)
  return i === undefined ? [] : similaires(P, i).slice(0, Math.max(0, n)).map(s => P.noeuds[s.j].id)
}
const SEUIL_RESSEMBLANCE = 0.3
const SEUIL_ECHO = 0.22

/* ═══════════════ questions (épreuves) ═══════════════ */

const RE_MOT = /[\p{L}\p{N}]+(?:’[\p{L}\p{N}]+)?/gu
const SEPARATEUR = /[\s,;:.!?()«»"“”]/
const pasDate = (m: string) => !/^(19|20)\d\d$/.test(m)

function phraseDe(P: Prep, i: number) {
  const { phrase } = premierePhrase(nettoyer(P.noeuds[i].x))
  const s = phrase.length > 150 ? phrase.slice(0, phrase.lastIndexOf(' ', 150)) : phrase
  return s.split(' ').length >= 6 ? s : null
}
/** Place la bonne réponse à une position tirée de la clé ; les autres gardent leur ordre. */
function placer(bonne: string, autres: string[], cle: string) {
  const bon = hache(cle + '|bon') % (autres.length + 1), choix = [...autres]
  choix.splice(bon, 0, bonne)
  return { choix, bon }
}
const distinctsTitres = (P: Prep, ids: number[]) => ids.every((a, k) => ids.every((b, l) => k === l || !memeTitre(P, a, b)))


const RE_DATE_VUE = /\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b|\b(?:19|20)\d\d\b|\b\d{1,2}(?:er)?\s+(?:janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)/i
/** Extrait assez long pour reconnaître un souvenir que l'on vient de lire. */
const extrait = (P: Prep, i: number) => abreger(P.noeuds[i].x, 96) || titre(P, i)

/** « Lequel est arrivé en premier ? » parmi trois souvenirs de jours distincts, sans date visible. */
function qPremier(P: Prep, cibles: number[], cle: string, agent: string): Etape | null {
  const ok = cibles.filter(i => titre(P, i) && !RE_DATE_VUE.test(extrait(P, i)))
  let meilleur: { t: number[]; ecart: number; h: number } | null = null
  for (let a = 0; a < ok.length; a++) for (let b = a + 1; b < ok.length; b++) for (let c = b + 1; c < ok.length; c++) {
    const t = [ok[a], ok[b], ok[c]].sort((u, v) => P.noeuds[u].ts - P.noeuds[v].ts || cmp(P.noeuds[u].id, P.noeuds[v].id))
    const j = t.map(i => P.noeuds[i].jour), ecart = Math.min(j[1] - j[0], j[2] - j[1])
    if (ecart < 1 || !distinctsTitres(P, t)) continue
    const h = hache(cle + t.map(i => P.noeuds[i].id).join())
    if (!meilleur || ecart > meilleur.ecart || (ecart === meilleur.ecart && h < meilleur.h)) meilleur = { t, ecart, h }
  }
  if (!meilleur) return null
  const [premier, ...autres] = meilleur.t
  const { choix, bon } = placer(extrait(P, premier), autres.map(i => extrait(P, i)), cle)
  return { type: 'question', texte: 'Retrouver lequel de ces souvenirs est arrivé en premier', question: `Parmi ces souvenirs ${de(agent)}, lequel est arrivé en premier${NB}?`, choix, bon }
}

/** « Dans quelle zone vit … ? » : la zone réelle et deux autres, de préférence des zones qui existent ici. */
function qZone(P: Prep, cibles: number[], cle: string): Etape | null {
  const ok = cibles.filter(i => titre(P, i)).sort((a, b) => hache(cle + P.noeuds[a].id) - hache(cle + P.noeuds[b].id))
  if (!ok.length) return null
  const i = ok[0], z = P.noeuds[i].comp
  const presentes = [...P.zones.keys()].filter(c => c !== z), toutes = Object.keys(ZONES).filter(c => c !== z && !presentes.includes(c))
  const rang = (c: string) => hache(cle + c)
  const autres = [...presentes.sort((a, b) => rang(a) - rang(b)), ...toutes.sort((a, b) => rang(a) - rang(b))].slice(0, 2)
  const { choix, bon } = placer(ZONES[z].nom, autres.map(c => ZONES[c].nom), cle)
  return { type: 'question', texte: `Retrouver la zone de ${guil(court(P, i))}`, question: `Dans quelle zone vit ${guil(titre(P, i))}${NB}?`, choix, bon }
}

/** « Quel mot manque ? » : un mot rare ou un nombre, distracteurs de même nature pris dans le même projet. */
function qMot(P: Prep, cibles: number[], cle: string): Etape | null {
  const M = motsDe(P), rare = Math.max(2, Math.floor(P.nN * 0.02))
  const ordre = [...cibles].sort((a, b) => hache(cle + P.noeuds[a].id) - hache(cle + P.noeuds[b].id))
  const lot = (i: number) => { // mots isolés d'un texte, avec leur nature
    const t = nettoyer(P.noeuds[i].x), sortie: { mot: string; deb: number; nat: 'mot' | 'nombre' }[] = []
    for (const m of t.matchAll(RE_MOT)) {
      const deb = m.index!, fin = deb + m[0].length
      if ((deb > 0 && !SEPARATEUR.test(t[deb - 1])) || (fin < t.length && !SEPARATEUR.test(t[fin]))) continue // pas au milieu d'un identifiant
      if (/^\d{2,5}$/.test(m[0]) && pasDate(m[0])) sortie.push({ mot: m[0], deb, nat: 'nombre' })
      else if (/^\p{L}{6,}$/u.test(m[0]) && !STOP.has(retirerAccents(m[0]))) sortie.push({ mot: m[0], deb, nat: 'mot' })
    }
    return sortie
  }
  for (const i of ordre) {
    const s = phraseDe(P, i)
    if (!s) continue
    const dansS = new Set(retirerAccents(s).split(/[^a-z0-9]+/))
    const cands = lot(i).filter(m => m.deb > 0 && m.deb + m.mot.length <= s.length && s.slice(m.deb, m.deb + m.mot.length) === m.mot && (m.nat === 'nombre' || (M.df.get(retirerAccents(m.mot)) ?? 99) <= rare))
      .sort((a, b) => hache(cle + a.mot) - hache(cle + b.mot))
    for (const c of cands) {
      // distracteurs : même nature, même projet de préférence, même allure (casse, longueur, pluriel)
      const p = P.noeuds[i].p
      const pool = (p && (P.projets.get(p)?.length ?? 0) >= 6 ? P.projets.get(p)! : P.noeuds.map((_, j) => j))
        .filter(j => j !== i).sort((a, b) => hache(cle + 'd' + P.noeuds[a].id) - hache(cle + 'd' + P.noeuds[b].id)).slice(0, 90)
      const nc = retirerAccents(c.mot), vus = new Set<string>([nc]), autres: string[] = []
      for (const j of pool) {
        for (const d of lot(j)) {
          const nd = retirerAccents(d.mot)
          if (d.nat !== c.nat || vus.has(nd) || dansS.has(nd)) continue
          const pareil = c.nat === 'nombre'
            ? d.mot.length === c.mot.length
            : Math.abs(d.mot.length - c.mot.length) <= 3 && (d.mot[0] === d.mot[0].toLowerCase()) === (c.mot[0] === c.mot[0].toLowerCase()) && d.mot.endsWith('s') === c.mot.endsWith('s') && nd.slice(0, 5) !== nc.slice(0, 5) && (M.df.get(nd) ?? 99) <= rare * 3
          if (!pareil) continue
          vus.add(nd); autres.push(d.mot)
          break
        }
        if (autres.length >= 2) break
      }
      if (autres.length < 2) continue
      // fenêtre autour du mot masqué : assez de contexte pour le deviner, sans tout recopier
      let g = s.slice(0, c.deb), d = s.slice(c.deb + c.mot.length), ellG = '', ellD = ''
      if (g.length > 52) { g = g.slice(g.length - 52); g = g.slice(g.indexOf(' ') + 1); ellG = '… ' }
      if (d.length > 44) { d = d.slice(0, 44); d = d.slice(0, d.lastIndexOf(' ')); ellD = ' …' }
      const trou = `${ellG}${g}___${d.replace(/[\s,;:.]+$/, '')}${ellD}`
      const { choix, bon } = placer(c.mot, autres, cle)
      return { type: 'question', texte: c.nat === 'nombre' ? 'Retrouver le nombre manquant' : 'Retrouver le mot manquant', question: `Quel ${c.nat === 'nombre' ? 'nombre' : 'mot'} manque dans ${guil(trou)}${NB}?`, choix, bon }
    }
  }
  return null
}

/** Une épreuve sur ce que la quête vient de faire lire. Le genre de question tourne selon la clé. */
function question(P: Prep, cibles: number[], cle: string, agent: string): Etape | null {
  for (let k = 0; k < 3; k++) {
    const t = (hache(cle) + k) % 3
    const q = t === 0 ? qPremier(P, cibles, cle, agent) : t === 1 ? qZone(P, cibles, cle) : qMot(P, cibles, cle)
    if (q) return q
  }
  return null
}

/* ═══════════════ construction des quêtes ═══════════════ */

interface Offre { q: Quete; fam: string; poids: number }
const famille = (id: string) => id.split('#')[0]
const borne = (xp: number) => Math.max(60, Math.min(260, Math.round(xp)))
const cerveau = (agent: string) => `le cerveau ${de(agent)}`
// niveau 1 : les gestes simples ; les autres genres s'ouvrent ensuite
const NIVEAU_GENRE: Record<GenreQuete, number> = { eveil: 1, graines: 1, nouvelles: 1, chasse: 1, projet: 2, rattacher: 2, ordre: 2, messager: 3, fil: 3, heraut: 2, general: 1, souvenir: 1, saga: 3 }
const NIVEAU_ESPECE: Record<Espece, number> = { brumelle: 1, mirage: 2, ronce: 3, fievre: 4 }

type Brouillon = { id: string; genre: GenreQuete; titre: string; recit: string; merci: string; comp: string | null; etapes: Etape[]; xp: number }
const monter = (c: Contexte, o: Brouillon): Quete => ({ id: o.id, agent: c.agent, genre: o.genre, titre: o.titre, recit: o.recit, merci: o.merci, comp: o.comp, etapes: o.etapes, xp: borne(o.xp) })
const lire = (texte: string, cibles: number[], P: Prep, besoin = cibles.length): Etape => ({ type: 'lire', texte, cibles: cibles.map(i => P.noeuds[i].id), besoin })
/** Zone qui compte le plus de souvenirs parmi les indices donnés. */
function zonePrincipale(P: Prep, idx: number[]) {
  const n = new Map<string, number>()
  for (const i of idx) n.set(P.noeuds[i].comp, (n.get(P.noeuds[i].comp) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]?.[0] ?? null
}
/** Les plus reliés d'une zone d'abord. */
const reliesDe = (P: Prep, idx: number[]) => [...idx].sort((a, b) => degre(P, b) - degre(P, a) || P.noeuds[b].imp - P.noeuds[a].imp || cmp(P.noeuds[a].id, P.noeuds[b].id))
const zonesParTaille = (P: Prep) => [...P.zones].filter(([, v]) => v.length).sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0]))

/* ── combats : une quête ne vise que des créatures posées dans le cerveau, et pas plus qu'il n'en vit là ── */
const effectif = (c: Contexte, z: string | null) => c.nids.reduce((s, n) => s + (z === null || n.comp === z ? n.nombre : 0), 0)

/* ── éveil : le fil conducteur ── */
function eveilGestes(P: Prep, c: Contexte): Quete {
  const id = 'eveil:gestes'
  const aGraine = P.noeuds.some((_, i) => dormeuse(P, i, c)), aLien = P.noeuds.some(n => n.lies.length)
  const etapes: Etape[] = [{ type: 'parler', texte: 'Parler à la Voix' }]
  if (P.nN) etapes.push({ type: 'lire', texte: 'Lire un souvenir en vous approchant d’une plante', cibles: [], besoin: 1 })
  if (aGraine) etapes.push({ type: 'reveiller', texte: 'Réveiller une graine endormie', comp: null, besoin: 1 })
  if (aLien) etapes.push({ type: 'glisser', texte: 'Glisser sur un filament, d’un souvenir à l’autre', vers: '', mieux: 0 })
  if (effectif(c, null) >= 2) etapes.push({ type: 'vaincre', texte: 'Repousser deux créatures de l’Oubli', espece: null, comp: null, besoin: 2 }) // un cerveau minuscule n'a pas de nid
  const cv = cerveau(c.agent), cle = id + c.agent
  const recit = variante([
    () => `Bienvenue dans ${cv}. Chaque plante que vous voyez ici est un souvenir ; apprenez d’abord les gestes qui permettent de les approcher.`,
    () => `Dans ${cv}, rien ne s’oublie tant que quelqu’un le relit. Je vais vous montrer comment réveiller, lire et défendre ces souvenirs.`,
    () => 'L’Oubli gagne la forêt. Pour la tenir, il vous faut quelques gestes simples : écouter, lire, réveiller, glisser, repousser.',
    () => `Vous venez d’arriver dans ${cv}. Chaque souvenir y pousse comme une plante, chaque lien comme un filament : suivez-moi, je vous apprends à vous en servir.`,
  ], cle)
  const merci = variante([
    () => 'Voilà, vous savez l’essentiel. La forêt est à vous, jusqu’au moindre filament.',
    () => 'Bien joué. Ces gestes sont les mêmes dans chaque cerveau : vous pourrez les refaire partout.',
    () => 'C’est un bon début. L’Oubli recule déjà devant vous.',
    () => 'Les gestes sont acquis. La suite vous attend, et les souvenirs aussi.',
  ], cle + 'merci')
  return monter(c, { id, genre: 'eveil', titre: 'Les premiers gestes', recit, merci, comp: null, etapes, xp: 100 })
}

function eveilFeux(P: Prep, c: Contexte): Quete | null {
  const zs = zonesParTaille(P).slice(0, 3).map(([z]) => z)
  if (!zs.length) return null
  const id = `eveil:feux:${enc(c.agent)}`, etapes: Etape[] = []
  for (const z of zs) {
    etapes.push({ type: 'zone', texte: `Rejoindre ${laZone(z)}`, comp: z })
    const top = [...P.zones.get(z)!].sort((a, b) => P.noeuds[b].imp - P.noeuds[a].imp || degre(P, b) - degre(P, a) || cmp(P.noeuds[a].id, P.noeuds[b].id))[0]
    etapes.push(lire(`Lire le souvenir le plus important de ${laZone(z)}`, [top], P))
  }
  const lieux = liste(zs.map(z => ZONES[z].le)), cv = cerveau(c.agent)
  const recit = variante([
    () => `Sous l’Oubli, ${cv} garde quelques braises. Rejoignez ${lieux} : dans chacune, un souvenir brille plus fort que les autres.`,
    () => `Tout cerveau a ses lieux forts. Ici, ce sont ${lieux}. Allez les voir et lisez ce qui s’y souvient le mieux.`,
    () => `Pour connaître ${cv}, commencez par ses lieux les plus habités : ${lieux}. Le souvenir le plus important de chacun vous dira beaucoup.`,
    () => `Les premiers feux se rallument là où les souvenirs sont les plus nombreux : ${lieux}. Passez-y, et lisez ce qui compte le plus.`,
  ], id)
  const merci = variante([
    () => `Les premiers feux brûlent : ${cv} commence à se souvenir de vous.`,
    () => `Bien vu. Vous avez goûté à ce que contient ${cv} ; il reste à en rallumer chaque coin.`,
    () => 'Ces premiers souvenirs en éclairent d’autres. Le reste de la forêt vous attend.',
    () => 'Voilà qui chasse un peu de brume. Continuons, zone après zone.',
  ], id + 'merci')
  return monter(c, { id, genre: 'eveil', titre: `Premiers feux ${de(c.agent)}`, recit, merci, comp: zs[0], etapes, xp: 60 + 40 * zs.length })
}

/** Étapes pour rallumer une zone. Les gardiens de zone viendront s'ajouter à la fin de cette liste. */
function etapesRallumer(P: Prep, c: Contexte, z: string): Etape[] {
  const idx = P.zones.get(z)!, top = reliesDe(P, idx).slice(0, 3)
  const etapes: Etape[] = [lire(top.length === 1 ? `Lire le souvenir de ${laZone(z)}` : `Lire les ${nb(top.length)} souvenirs les plus reliés de ${laZone(z)}`, top, P)]
  const graines = idx.filter(i => dormeuse(P, i, c)).length
  if (graines) etapes.push({ type: 'reveiller', texte: `Réveiller ${nb(Math.min(3, graines), true)} ${graines === 1 ? 'graine endormie' : 'graines endormies'} dans ${laZone(z)}`, comp: z, besoin: Math.min(3, graines) })
  const ici = effectif(c, z), n = Math.min(idx.length < 4 ? 2 : 3, ici || 3)
  if (ici === 1) etapes.push({ type: 'vaincre', texte: `Repousser la créature qui rôde dans ${laZone(z)}`, espece: null, comp: z, besoin: 1 })
  else if (effectif(c, null) >= n) etapes.push({ type: 'vaincre', texte: ici ? `Repousser ${nb(n, true)} créatures dans ${laZone(z)}` : `Repousser ${nb(n, true)} créatures de l’Oubli`, espece: null, comp: ici ? z : null, besoin: n })
  return etapes
}
function eveilZone(P: Prep, c: Contexte, z: string): Quete {
  const id = `eveil:zone:${enc(c.agent)}:${enc(z)}`, Z = ZONES[z], etapes = etapesRallumer(P, c, z)
  const phare = reliesDe(P, P.zones.get(z)!).map(i => titre(P, i)).find(t => t)
  const recit = variante([
    () => `La zone ${Z.nom} s’assombrit : l’Oubli y rôde. Relisez ses souvenirs les plus reliés, réveillez ce qui dort et repoussez ce qui s’y cache.`,
    () => phare ? `Dans la zone ${Z.nom}, certains souvenirs tiennent tous les autres ensemble, comme ${guil(phare)}. Rallumez-les avant que l’Oubli n’y fasse son nid.` : null,
    () => `Le chemin passe par la zone ${Z.nom}. Ce qui s’y souvient encore, lisez-le ; ce qui dort, réveillez-le ; ce qui rôde, repoussez-le.`,
    () => `Il reste du travail dans la zone ${Z.nom} : ses souvenirs sont encore sous la brume. Redonnez-leur de la lumière.`,
  ], id)
  const merci = variante([
    () => `La zone ${Z.nom} respire de nouveau. L’Oubli a reculé d’un pas.`,
    () => `Ses souvenirs brillent de nouveau : la zone ${Z.nom} vous en remercie à sa façon.`,
    () => `Beau travail : la zone ${Z.nom} est plus lumineuse qu’avant.`,
    () => 'Un coin de moins pour l’Oubli. Merci à vous.',
  ], id + 'merci')
  return monter(c, { id, genre: 'eveil', titre: `Rallumer ${Z.le}`, recit, merci, comp: z, etapes, xp: 60 + 30 * etapes.length })
}
/** La première quête du fil conducteur qui reste à faire, ou null (elle est déjà active, ou tout est fait). */
function offreEveil(P: Prep, c: Contexte): Offre | null {
  const actif = (id: string) => c.actives.some(a => a.id === id)
  if (!c.faites.has('eveil:gestes')) return actif('eveil:gestes') ? null : { q: eveilGestes(P, c), fam: 'eveil:gestes', poids: 1e6 }
  if (!P.nN) return null
  const feux = `eveil:feux:${enc(c.agent)}`
  if (!c.faites.has(feux)) { if (actif(feux)) return null; const q = eveilFeux(P, c); return q && { q, fam: feux, poids: 1e6 } }
  for (const [z] of zonesParTaille(P)) {
    const id = `eveil:zone:${enc(c.agent)}:${enc(z)}`
    if (c.faites.has(id)) continue
    return actif(id) ? null : { q: eveilZone(P, c, z), fam: id, poids: 1e6 }
  }
  return null
}

/* ── projet ── */
function projets(P: Prep, c: Contexte): Offre[] {
  const sortie: Offre[] = []
  for (const [p, idx] of [...P.projets].filter(([, v]) => v.length >= 4).sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0]))) {
    const id = `projet:${enc(c.agent)}:${enc(p)}`
    if (c.faites.has(id)) continue
    const nommes = idx.filter(i => titre(P, i)).sort((a, b) => P.noeuds[a].ts - P.noeuds[b].ts || cmp(P.noeuds[a].id, P.noeuds[b].id))
    if (nommes.length < 3) continue
    const origine = nommes[0], recent = nommes[nommes.length - 1], avecDates = P.noeuds[recent].jour > P.noeuds[origine].jour
    const cles = idx.filter(i => i !== origine && (!avecDates || i !== recent))
      .sort((a, b) => P.noeuds[b].imp - P.noeuds[a].imp || degre(P, b) - degre(P, a) || (c.lus.has(P.noeuds[a].id) ? 1 : 0) - (c.lus.has(P.noeuds[b].id) ? 1 : 0) || cmp(P.noeuds[a].id, P.noeuds[b].id)).slice(0, 3)
    const etapes: Etape[] = []
    if (avecDates) etapes.push(lire(`Lire l’origine du projet ${p} : ${guil(titre(P, origine))}`, [origine], P))
    etapes.push(lire(cles.length === 1 ? `Lire le souvenir clé du projet ${p}` : `Lire les ${nb(cles.length)} souvenirs clés du projet ${p}`, cles, P))
    if (avecDates) etapes.push(lire(`Lire le souvenir le plus récent du projet ${p} : ${guil(titre(P, recent))}`, [recent], P))
    const q = question(P, avecDates ? [origine, ...cles, recent] : cles, id, c.agent)
    if (q) etapes.push(q)
    const cv = cerveau(c.agent), n = idx.length, orig = titre(P, origine)
    const recit = variante([
      () => avecDates ? `Le projet ${p} a laissé ${n} souvenirs dans ${cv}. Tout commence avec ${guil(orig)} ; suivez-le jusqu’à ses traces les plus récentes.` : null,
      () => avecDates ? `Quelqu’un a bâti le projet ${p}, souvenir après souvenir. Retrouvez la première pierre, ${guil(orig)}, puis les moments qui ont compté.` : null,
      () => `Dans ${cv}, ${n} souvenirs parlent du projet ${p}. Je les connais tous : apprenez-en l’histoire, et dites-moi ce que vous en retenez.`,
      () => `On n’oublie pas un projet quand on en garde la trace : celle du projet ${p} tient en ${n} souvenirs. Lisez les plus marquants.`,
    ], id)
    const merci = variante([
      () => `Voilà le projet ${p} remis en lumière. Sa mémoire est plus solide grâce à vous.`,
      () => `Vous avez suivi le projet ${p} de près. Je le raconterai mieux, désormais.`,
      () => `Merci : ce que vous avez lu du projet ${p} ne s’effacera pas de sitôt.`,
      () => `Le fil du projet ${p} est renoué. L’Oubli y aura moins de prise.`,
    ], id + 'merci')
    sortie.push({ q: monter(c, { id, genre: 'projet', titre: `Suivre le projet ${p}`, recit, merci, comp: zonePrincipale(P, idx), etapes, xp: 150 + 25 * cles.length + (q ? 20 : 0) }), fam: id, poids: 100 + Math.min(n, 40) / 2 })
    if (sortie.length >= 3) break
  }
  return sortie
}

/* ── graines ── */
function graines(P: Prep, c: Contexte): Offre[] {
  const sortie: Offre[] = []
  const par = new Map<string, number[]>()
  P.noeuds.forEach((n, i) => { if (dormeuse(P, i, c)) { if (!par.has(n.comp)) par.set(n.comp, []); par.get(n.comp)!.push(i) } })
  const groupes: [string | null, number[]][] = [...par].filter(([, v]) => v.length >= 3).sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0]))
  if (!groupes.length && par.size) groupes.push([null, [...par.values()].flat()]) // quelques graines éparpillées : on les prend partout
  for (const [z, idx] of groupes) {
    const k = idx.length, besoin = Math.min(k, Math.max(3, Math.min(6, Math.ceil(k / 2))))
    const fam = `graines:${enc(c.agent)}:${z ? enc(z) : '_'}`, id = `${fam}#${hache(idx.map(i => P.noeuds[i].id).sort().join()).toString(36)}`
    if (c.faites.has(id)) continue
    const lieu = z ? laZone(z) : cerveau(c.agent), dans = `dans ${lieu}`
    const t = [...idx].sort((a, b) => P.noeuds[a].ts - P.noeuds[b].ts || cmp(P.noeuds[a].id, P.noeuds[b].id)).map(i => titre(P, i)).find(x => x)
    const recit = variante([
      () => `${Maj(dans)}, ${nb(k)} ${k === 1 ? 'graine dort encore' : 'graines dorment encore'}, sans aucun lien. Approchez-vous : elles sortiront de leur sommeil.`,
      () => `Un souvenir sans lien est un souvenir qui risque de se perdre. Réveillez-en ${nb(besoin)} ${dans} avant que l’Oubli ne s’en empare.`,
      () => `Il y a ${dans} des graines qui n’ont jamais éclos. Elles ne demandent qu’à être touchées : réveillez-en ${nb(besoin)}.`,
      () => t ? `${Maj(dans)}, ${guil(t)} dort seul depuis longtemps. Ce souvenir n’est pas le seul à dormir : réveillez-en ${nb(besoin)}.` : null,
    ], id)
    const merci = variante([
      () => `Les graines ont éclos, et ${lieu} s’éclaire un peu.`,
      () => 'Voilà des souvenirs qui ne dormiront plus seuls.',
      () => 'Chaque graine réveillée est un souvenir sauvé. Merci.',
      () => 'Elles étaient oubliées ; ce n’est plus le cas.',
    ], id + 'merci')
    sortie.push({ q: monter(c, { id, genre: 'graines', titre: z ? `Graines oubliées ${ZONES[z].dans}` : `Graines oubliées ${de(c.agent)}`, recit, merci, comp: z, etapes: [{ type: 'reveiller', texte: `Réveiller ${nb(besoin, true)} graines endormies ${dans}`, comp: z, besoin }], xp: 50 + 14 * besoin }), fam, poids: 70 + besoin })
    if (sortie.length >= 2) break
  }
  return sortie
}

/* ── rattacher ── */
function rattacher(P: Prep, c: Contexte): Offre[] {
  const sortie: Offre[] = []
  let vus = 0
  for (const i of parImportance(P)) {
    if (!dormeuse(P, i, c)) continue
    if (++vus > 70) break // les graines les plus importantes passent d'abord ; inutile d'aller plus loin
    if (!titre(P, i)) continue
    const id = `rattacher:${enc(c.agent)}:${enc(P.noeuds[i].id)}`
    if (c.faites.has(id)) continue
    const proche = similaires(P, i).find(s => s.s >= SEUIL_RESSEMBLANCE && titre(P, s.j) && !dormeuse(P, s.j, c) && !memeTitre(P, i, s.j))
    if (!proche) continue
    const td = titre(P, i), tv = titre(P, proche.j), z = P.noeuds[i].comp
    const recit = variante([
      () => `${guil(td)} dort seul au fond de ${laZone(z)}. Il ressemble pourtant à ${guil(tv)} : réveillez-le, puis tendez un lien entre eux.`,
      () => `Deux souvenirs se parlent sans le savoir : ${guil(td)} et ${guil(tv)}. À vous de les présenter l’un à l’autre.`,
      () => `Il y a des liens que personne n’a tissés. Celui-ci unirait ${guil(td)} à ${guil(tv)} : réveillez le premier, puis rejoignez le second.`,
      () => `Les mêmes mots reviennent dans ${guil(td)} et dans ${guil(tv)}. Réveillez l’un, et reliez-le à l’autre.`,
    ], id)
    const merci = variante([
      () => 'Un filament de plus : ces deux souvenirs ne s’ignoreront plus.',
      () => 'Le lien est tissé. La forêt s’en souviendra.',
      () => `Voilà qui est mieux : ${guil(td)} n’est plus seul.`,
      () => 'Vous avez rapproché deux souvenirs qui se cherchaient.',
    ], id + 'merci')
    const etapes: Etape[] = [lire(`Lire ${guil(tv)}`, [proche.j], P), { type: 'rattacher', texte: `Réveiller ${guil(td)}, puis le relier à ${guil(tv)}`, de: P.noeuds[i].id, vers: P.noeuds[proche.j].id }]
    sortie.push({ q: monter(c, { id, genre: 'rattacher', titre: `Un lien pour ${guil(court(P, i, 30))}`, recit, merci, comp: z, etapes, xp: 130 }), fam: id, poids: 85 + 100 * proche.s })
    if (sortie.length >= 3) break
  }
  return sortie
}

/* ── ordre ── */
/** Quatre souvenirs de jours bien distincts (au moins deux jours d'écart), du plus ancien au plus récent. */
function quatuor(P: Prep, cle: string, pool: number[], v: number): number[] | null {
  const k0 = `${cle}|${v}`
  if (P.quatuors.has(k0)) return P.quatuors.get(k0)!
  const parJour = new Map<number, number[]>()
  for (const i of pool) if (titre(P, i)) { const j = P.noeuds[i].jour; if (!parJour.has(j)) parJour.set(j, []); parJour.get(j)!.push(i) }
  const jours = [...parJour.keys()].sort((a, b) => a - b), m = jours.length
  let res: number[] | null = null
  if (m >= 4) for (let t = 0; t < 30 && !res; t++) {
    const pos = new Set<number>()
    if (t === 0 && v === 0) for (let k = 0; k < 4; k++) pos.add(Math.round((k * (m - 1)) / 3))
    else for (let k = 0; pos.size < 4 && k < 40; k++) pos.add(hache(`${k0}|${t}|${k}`) % m)
    const ps = [...pos].sort((a, b) => a - b)
    if (ps.length < 4 || ps.some((p, k) => k && jours[p] - jours[ps[k - 1]] < 2)) continue
    const ids = ps.map((p, k) => { const l = parJour.get(jours[p])!.sort((a, b) => P.noeuds[b].imp - P.noeuds[a].imp || cmp(P.noeuds[a].id, P.noeuds[b].id)); return l[hache(`${k0}|${t}|j${k}`) % Math.min(2, l.length)] })
    if (distinctsTitres(P, ids)) res = ids
  }
  P.quatuors.set(k0, res)
  return res
}
function ordre(P: Prep, c: Contexte): Offre[] {
  const sortie: Offre[] = []
  const pools: { cle: string; idx: number[]; de: string; dans: string }[] = [
    ...[...P.projets].filter(([, v]) => v.length >= 4).sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0])).slice(0, 8).map(([p, v]) => ({ cle: `p:${enc(p)}`, idx: v, de: `du projet ${p}`, dans: `dans le projet ${p}` })),
    ...zonesParTaille(P).filter(([, v]) => v.length >= 4).slice(0, 5).map(([z, v]) => ({ cle: `z:${enc(z)}`, idx: v, de: `de ${laZone(z)}`, dans: `dans ${laZone(z)}` })),
  ]
  for (const pool of pools) {
    for (let v = 0; v < 3; v++) {
      const q4 = quatuor(P, pool.cle, pool.idx, v)
      if (!q4) continue
      const fam = `ordre:${enc(c.agent)}:${pool.cle}`, id = `${fam}#${hache(q4.map(i => P.noeuds[i].id).join()).toString(36)}`
      if (c.faites.has(id)) continue
      const recit = variante([
        () => `L’Oubli a mélangé quatre souvenirs ${pool.de}. Lisez-les dans l’ordre où ils sont arrivés, du plus ancien au plus récent.`,
        () => `Il y a une histoire ${pool.dans}, mais ses quatre chapitres sont dans le désordre. Lisez-les du plus ancien au plus récent.`,
        () => `Quatre souvenirs ${pool.de} savent qui est arrivé en premier. Remettez-les dans l’ordre, du plus ancien au plus récent.`,
        () => `Le temps laisse ses traces ${pool.dans} comme ailleurs. Retrouvez celles de quatre souvenirs et lisez-les dans l’ordre, du plus ancien au plus récent.`,
      ], id)
      const merci = variante([
        () => 'Chaque chose à sa place, dans l’ordre du temps. Bien lu.',
        () => 'L’histoire se tient, de son début à sa fin.',
        () => 'Le désordre recule. Vous lisez dans le temps comme dans un livre.',
        () => 'Voilà qui remet les choses en ordre. Merci à vous.',
      ], id + 'merci')
      const etapes: Etape[] = [{ type: 'ordre', texte: `Lire ces quatre souvenirs ${pool.de} du plus ancien au plus récent`, cibles: q4.map(i => P.noeuds[i].id) }]
      sortie.push({ q: monter(c, { id, genre: 'ordre', titre: `Le fil du temps ${pool.de}`, recit, merci, comp: zonePrincipale(P, q4), etapes, xp: 140 }), fam, poids: 75 })
      break
    }
    if (sortie.length >= 3) break
  }
  return sortie
}

/* ── messager ── */
/** Pour les souvenirs importants d'ici, leur meilleur écho chez B (mots rares en commun, même projet favorisé). */
function croiser(PA: Prep, PB: Prep, B: BrainGraph): Croise[] {
  const memo = PA.croise.get(B)
  if (memo) return memo
  const MA = motsDe(PA), MB = motsDe(PB), res: Croise[] = []
  let essais = 0
  for (const a of parImportance(PA)) {
    if (!titre(PA, a)) continue
    if (++essais > 60) break
    const acc = new Map<number, { s: number; k: number }>()
    for (const t of MA.jetons[a]) {
      const pl = MB.post.get(t)
      if (!pl) continue
      const w = MA.idf(t) * MB.idf(t)
      for (const b of pl) { const e = acc.get(b) ?? { s: 0, k: 0 }; e.s += w; e.k++; acc.set(b, e) }
    }
    let meilleur: Croise | null = null
    for (const [b, e] of acc) {
      if (e.k < 2 || !titre(PB, b) || titre(PB, b).toLowerCase().slice(0, 18) === titre(PA, a).toLowerCase().slice(0, 18)) continue
      const meme = PA.noeuds[a].p && PA.noeuds[a].p === PB.noeuds[b].p ? 1.3 : 1
      const s = (e.s / (MA.norme[a] * MB.norme[b])) * meme
      if (!meilleur || s > meilleur.s || (s === meilleur.s && cmp(PB.noeuds[b].id, PB.noeuds[meilleur.b].id) < 0)) meilleur = { a, b, s }
    }
    if (meilleur && meilleur.s >= SEUIL_ECHO) res.push(meilleur)
  }
  res.sort((u, v) => v.s - u.s || cmp(PA.noeuds[u.a].id, PA.noeuds[v.a].id))
  PA.croise.set(B, res)
  return res
}
function messagers(P: Prep, c: Contexte): Offre[] {
  const sortie: Offre[] = []
  for (const o of [...c.autres].sort((u, v) => cmp(u.agent, v.agent))) {
    if (!o.graphe || o.agent === c.agent || !o.graphe.nodes.length) continue
    const PB = prep(o.graphe), B = o.agent
    for (const x of croiser(P, PB, o.graphe)) {
      const id = `messager:${enc(c.agent)}:${enc(B)}:${enc(P.noeuds[x.a].id)}`
      if (c.faites.has(id)) continue
      const ta = titre(P, x.a), tb = titre(PB, x.b), cb = cerveau(B)
      const recit = variante([
        () => `Ce que raconte ${guil(ta)} concerne aussi ${cb}. Lisez-le ici, puis portez-le jusqu’à lui, près de ${guil(tb)}.`,
        () => `Un savoir ne devrait pas rester seul. ${guil(ta)} éclairerait ${cb} : apportez-le près de ${guil(tb)}.`,
        () => `Dans ${cb}, ${guil(tb)} attend un compagnon : ${guil(ta)}. Lisez le second ici, puis allez le confier là-bas.`,
        () => `Les cerveaux se parlent par leurs portails. ${Maj(cb)} ignore encore ${guil(ta)} : portez-lui ce savoir.`,
      ], id)
      const merci = variante([
        () => 'Message remis. Les deux cerveaux en savent un peu plus l’un sur l’autre.',
        () => 'Le savoir a voyagé : voilà deux cerveaux moins seuls.',
        () => 'Vous avez fait passer un savoir d’un cerveau à l’autre ; c’est ainsi que la forêt grandit.',
        () => `${guil(ta)} a trouvé son destinataire. Merci pour le voyage.`,
      ], id + 'merci')
      const etapes: Etape[] = [lire(`Lire ${guil(ta)}`, [x.a], P), { type: 'confier', texte: `Porter ce savoir dans ${cb}, près de ${guil(tb)}`, souvenir: P.noeuds[x.a].id, agent: B, cible: PB.noeuds[x.b].id }]
      sortie.push({ q: monter(c, { id, genre: 'messager', titre: `Un message pour ${B}`, recit, merci, comp: P.noeuds[x.a].comp, etapes, xp: 200 }), fam: `messager:${enc(c.agent)}:${enc(B)}`, poids: 95 + 40 * Math.min(1, x.s) })
      break
    }
    if (sortie.length >= 3) break
  }
  return sortie
}

/* ── fil ── */
/** Distances (en filaments) depuis `a`, jusqu'à 6. */
function distances(P: Prep, a: number) {
  const d = new Map<number, number>([[a, 0]]), file = [a]
  for (let k = 0; k < file.length; k++) {
    const u = file[k], du = d.get(u)!
    if (du >= 6) continue
    for (const v of P.noeuds[u].lies) if (!d.has(v)) { d.set(v, du + 1); file.push(v) }
  }
  return d
}
/** Couples de souvenirs à 3 à 6 filaments l'un de l'autre, trouvés au fil des besoins et gardés par graphe. */
function plusFils(P: Prep, besoin: number, ok: (f: Fil) => boolean) {
  const E = P.fils, ordre = parImportance(P)
  while (E.liste.filter(ok).length < besoin && E.pos < ordre.length && E.pos < 400) {
    const a = ordre[E.pos++]
    if (!degre(P, a) || E.pris.has(a) || !titre(P, a)) continue
    const cands = [...distances(P, a)].filter(([b, n]) => n >= 3 && n <= 6 && titre(P, b) && !E.pris.has(b) && !memeTitre(P, a, b))
    if (!cands.length) continue
    // longueur variée selon le point de départ ; à longueur égale, le plus important
    const voulu = 3 + (hache(P.noeuds[a].id) % 4)
    cands.sort((u, v) => Math.abs(u[1] - voulu) - Math.abs(v[1] - voulu) || P.noeuds[v[0]].imp - P.noeuds[u[0]].imp || cmp(P.noeuds[u[0]].id, P.noeuds[v[0]].id))
    const [b, d] = cands[0]
    E.liste.push({ a, b, d }); E.pris.add(a); E.pris.add(b)
  }
  return E.liste.filter(ok)
}
function fils(P: Prep, c: Contexte): Offre[] {
  const idDe = (f: Fil) => `fil:${enc(c.agent)}:${enc(P.noeuds[f.a].id)}:${enc(P.noeuds[f.b].id)}`
  return plusFils(P, 3, f => !c.faites.has(idDe(f))).slice(0, 3).map(f => {
    const id = idDe(f), ta = titre(P, f.a), tb = titre(P, f.b), cv = cerveau(c.agent)
    const recit = variante([
      () => `Entre ${guil(ta)} et ${guil(tb)}, il y a ${nb(f.d)} filaments. Lisez le premier, puis rejoignez le second en glissant de lien en lien.`,
      () => `Un chemin de lumière relie ${guil(ta)} à ${guil(tb)}. Suivez-le : glissez d’un souvenir à l’autre jusqu’à l’arrivée.`,
      () => `Dans ${cv}, les filaments se croisent. Partez de ${guil(ta)} et glissez jusqu’à ${guil(tb)}, en passant par ${nb(f.d - 1)} souvenirs intermédiaires.`,
      () => `Certains souvenirs semblent loin l’un de l’autre, et pourtant ${guil(ta)} mène à ${guil(tb)}. Trouvez le chemin le plus court si vous le pouvez.`,
    ], id)
    const merci = variante([
      () => 'Vous avez glissé d’un bout à l’autre. Les filaments se souviendront de votre passage.',
      () => 'Le chemin est ouvert : ce lien ne vous est plus étranger.',
      () => 'Bien glissé. La forêt est plus petite quand on la connaît.',
      () => 'Voilà un voyage réussi, de souvenir en souvenir.',
    ], id + 'merci')
    const etapes: Etape[] = [lire(`Lire ${guil(ta)}`, [f.a], P), { type: 'glisser', texte: `Glisser de filament en filament jusqu’à ${guil(tb)}`, vers: P.noeuds[f.b].id, mieux: f.d }]
    return { q: monter(c, { id, genre: 'fil', titre: `Un chemin de ${nb(f.d)} filaments`, recit, merci, comp: P.noeuds[f.a].comp, etapes, xp: 90 + 35 * (f.d - 3) }), fam: id, poids: 80 + f.d }
  })
}

/* ── nouvelles ── */
function nouvelles(P: Prep, c: Contexte): Offre[] {
  const frais = P.noeuds.map((_, i) => i).filter(i => { const age = c.maintenant - P.noeuds[i].ts; return age < 8 * JOUR && age > -JOUR && !c.lus.has(P.noeuds[i].id) })
    .sort((a, b) => P.noeuds[b].ts - P.noeuds[a].ts || cmp(P.noeuds[a].id, P.noeuds[b].id))
  if (!frais.length) return []
  const choisis = [...frais.filter(i => titre(P, i)), ...frais.filter(i => !titre(P, i))].slice(0, 5)
  const k = choisis.length, newest = choisis.find(i => titre(P, i)), cv = cerveau(c.agent)
  const fam = `nouvelles:${enc(c.agent)}`, id = `${fam}#${hache(choisis.map(i => P.noeuds[i].id).join()).toString(36)}`
  if (c.faites.has(id)) return []
  const t = newest === undefined ? null : titre(P, newest)
  const arrive = k === 1 ? 'Un souvenir est arrivé' : `${Maj(nb(k))} souvenirs sont arrivés`
  const recit = variante([
    () => `${arrive} ces derniers jours dans ${cv}, et personne ${k === 1 ? 'ne l’a lu' : 'ne les a lus'} encore.`,
    () => t ? `La forêt a poussé cette semaine. Allez voir ${guil(t)} : c’est parmi les derniers arrivés.` : null,
    () => t ? `Du nouveau dans ${cv} ! Les souvenirs frais se fanent vite quand personne ne les lit ; commencez par ${guil(t)}.` : null,
    () => t ? `Pendant ce temps, ${cv} a appris du nouveau, par exemple ${guil(t)}. Allez lire ce qui s’y est ajouté.` : null,
  ], id)
  const merci = variante([
    () => 'Voilà qui est lu. Le cerveau est de nouveau à jour.',
    () => 'Rien de tel que les souvenirs frais. Merci d’être passé les lire.',
    () => 'Le neuf est entré dans la mémoire, grâce à vous.',
    () => 'Ces nouveautés ne tomberont pas dans l’oubli.',
  ], id + 'merci')
  const etapes: Etape[] = [lire(k === 1 ? 'Lire le souvenir arrivé récemment' : `Lire les ${nb(k)} souvenirs arrivés récemment`, choisis, P)]
  const q = question(P, choisis, id, c.agent)
  if (q) etapes.push(q)
  return [{ q: monter(c, { id, genre: 'nouvelles', titre: `Les nouveautés ${de(c.agent)}`, recit, merci, comp: P.noeuds[choisis[0]].comp, etapes, xp: 55 + 16 * k + (q ? 15 : 0) }), fam, poids: 90 + 6 * k }]
}

/* ── chasse ── */
function chasses(P: Prep, c: Contexte): Offre[] {
  const groupes = new Map<string, { e: Espece; z: string; n: number; gardes: number[] }>()
  for (const nid of c.nids) {
    if (NIVEAU_ESPECE[nid.espece] > c.niveau) continue
    const k = `${nid.espece}|${nid.comp}`, x = groupes.get(k) ?? { e: nid.espece, z: zoneDe(nid.comp), n: 0, gardes: [] }, i = nid.garde === null ? undefined : P.index.get(nid.garde)
    x.n += nid.nombre
    if (i !== undefined) x.gardes.push(i)
    groupes.set(k, x)
  }
  const cands = [...groupes.values()].filter(x => x.n >= (x.e === 'fievre' ? 1 : 2)).sort((a, b) => b.n - a.n || cmp(a.z, b.z) || cmp(a.e, b.e))
  // la meilleure zone de chaque espèce, pour varier
  const vus = new Set<Espece>(), meilleurs: typeof cands = []
  for (const x of cands) if (!vus.has(x.e)) { vus.add(x.e); meilleurs.push(x) }
  return meilleurs.slice(0, 3).map(({ e, z, n, gardes }) => {
    const fam = `chasse:${enc(c.agent)}:${e}:${enc(z)}`
    let v = 0
    while (c.faites.has(`${fam}#${v}`)) v++ // une nouvelle battue prend la place de la précédente
    const id = `${fam}#${v}`, pl = PLURIEL[e].nom, Z = ZONES[z], fem = PLURIEL[e].f
    const besoin = Math.min(n, e === 'fievre' ? 2 : e === 'ronce' ? 3 + (v % 2) : e === 'mirage' ? 4 + (v % 2) : 5 + (v % 3))
    // le souvenir cité est celui que le nid voile ; on ne dit de lui que ce qui est vrai
    const g = reliesDe(P, gardes).find(i => titre(P, i)), t = g === undefined ? '' : guil(titre(P, g))
    const seul = g !== undefined && degre(P, g) === 0, ancien = g !== undefined && P.noeuds[g].ts <= P.seuilAncien, fragile = g !== undefined && P.noeuds[g].conf < P.seuilFragile
    const cause = {
      brumelle: t ? `des brumelles voilent ${t}${seul ? ', resté sans aucun lien' : ''}` : 'des brumelles voilent les souvenirs restés sans lien',
      mirage: t ? `des mirages brouillent ${t}${fragile ? ', l’un des moins sûrs de ce cerveau' : ''}` : 'des mirages brouillent les souvenirs les moins sûrs',
      ronce: t ? `des ronces recouvrent ${t}${ancien ? ', l’un des plus anciens souvenirs' : ''}` : 'des ronces recouvrent les plus anciens souvenirs',
      fievre: t ? `la fièvre ronge ${t}` : 'la fièvre ronge les souvenirs d’alerte',
    }[e]
    const recit = variante([
      () => `${Maj(Z.dans)}, ${cause}. Repoussez ${nb(besoin, true)} de ces créatures : l’Oubli perd du terrain à chaque coup.`,
      () => `L’Oubli s’agite : ${cause}, ${Z.dans}. Prenez les armes et repoussez-en ${nb(besoin, fem)}.`,
      () => `Vous sentez l’Oubli bouger ${Z.dans} : ${cause}. Repoussez ${nb(besoin, true)} de ces créatures et le calme reviendra.`,
      () => `Un travail de gardien vous attend ${Z.dans} : ${cause}. Chassez-en ${nb(besoin, fem)}, sans vous laisser surprendre.`,
    ], id)
    const merci = variante([
      () => `${Maj(laZone(z))} respire. Les créatures ont reculé.`,
      () => 'Bien combattu : l’Oubli recule d’un pas.',
      () => 'Voilà de quoi laisser les souvenirs en paix un moment.',
      () => `Les ${pl} ne reviendront pas de sitôt.`,
    ], id + 'merci')
    const xp = { brumelle: 60 + 6 * besoin, mirage: 70 + 9 * besoin, ronce: 90 + 12 * besoin, fievre: 150 + 40 * besoin }[e]
    const texte = besoin === 1 ? `Repousser la fièvre ${Z.dans}` : `Repousser ${nb(besoin, fem)} ${pl} ${Z.dans}`
    return { q: monter(c, { id, genre: 'chasse', titre: besoin === 1 ? `Chasse à la fièvre ${Z.dans}` : `Chasse aux ${pl} ${Z.dans}`, recit, merci, comp: z, etapes: [{ type: 'vaincre', texte, espece: e, comp: z, besoin }], xp }), fam, poids: 60 + Math.min(n, 20) / 4 }
  })
}

/* ── défi : un héraut de Higgs tient une place dans ce cerveau. Il y revient quelques heures après sa chute : la Voix peut redemander. ── */
const RECITS_HERAUT: Record<Heraut, (nom: string, ou: string) => (() => string)[]> = {
  bretteur: (nom, ou) => [
    () => `${nom} s’est planté ${ou}. C’est votre besoin d’avoir le dernier mot ; Higgs lui a donné une lame. Ses coups brillent un instant avant de porter : c’est là qu’il faut parer.`,
    () => `Vous rejouiez chaque dispute jusqu’à la gagner. Higgs en a fait ${nom}, qui vous attend ${ou}. Laissez-le parler, parez, puis répondez.`,
  ],
  bourreau: (nom, ou) => [
    () => `${nom} tranche ce qui ne sert plus, sans jamais faire de copie. On l’a vu ${ou}. Il est lent : quittez le cercle rouge, puis revenez frapper tant que son fer est planté.`,
    () => `Combien de pages avez-vous jetées trop vite ? ${nom} est né de ces soirs-là. Vous le trouverez ${ou}. Ne restez jamais sous sa hache.`,
  ],
  chantre: (nom, ou) => [
    () => `« Demain, promis. » Vous connaissez la chanson, vous l’avez écrite. ${nom} la chante ${ou}. Sautez ses refrains, et parez ses notes : elles lui reviendront.`,
    () => `Tout ce que vous avez remis à plus tard a trouvé une voix : ${nom}, ${ou}. Il disparaît dès qu’on le serre de près. Ne lui en laissez pas le temps.`,
  ],
}
function defis(c: Contexte): Offre[] {
  if (!c.faites.has('eveil:gestes')) return []
  return c.herauts.map(p => {
    const fam = `heraut:${enc(c.agent)}:${p.heraut}`
    let v = 0
    while (c.faites.has(`${fam}#${v}`)) v++ // revenu à son poste, il se défie de nouveau
    const id = `${fam}#${v}`, z = zoneDe(p.comp), ou = ZONES[z].dans
    const merci = variante([
      () => 'Un messager de moins entre vous et lui. Ce qu’il portait vous revient.',
      () => 'Higgs vient de perdre une oreille ici. Il en enverra une autre, mais pas ce soir.',
      () => `Plus un mot ${ou}. Je n’en espérais pas tant.`,
    ], id + 'merci')
    const etapes: Etape[] = [{ type: 'defier', texte: `Vaincre ${p.nom}, ${FICHES[p.heraut].nom} de Higgs, ${ou}`, heraut: p.id }]
    return { q: monter(c, { id, genre: 'heraut', titre: `Défier ${p.nom}`, recit: variante(RECITS_HERAUT[p.heraut](p.nom, ou), id), merci, comp: z, etapes, xp: 160 }), fam, poids: 96 - 12 * Math.min(v, 4) }
  })
}

/* ── général : reprendre à Higgs une faculté de Mike. Aucun niveau n'est exigé : le monde est ouvert, la Voix prévient seulement. ── */
const PRUDENCE = `Rien ne vous retient d’y aller dès maintenant ; vous en reviendrez plus sûrement à partir du niveau ${TOCSIN.niveauMin}.`
/** Ce que la Voix dit de chaque général prêt. `cv` : le cerveau où il s'est installé. */
const RECITS_GENERAL: Partial<Record<General, { objectif: string; recit: (cv: string) => (() => string)[]; merci: (() => string)[] }>> = {
  tocsin: {
    objectif: 'Faire taire le Tocsin, dans la caldeira des Alertes',
    recit: cv => [
      () => `Une cloche sonne sans s’arrêter dans ${cv}. C’était votre vigilance ; Higgs lui a appris à ne plus se taire. Reprenez-la-lui. ${PRUDENCE}`,
      () => `Vous sursautez pour un rien, ces temps-ci ? Ce n’est pas vous, c’est le Tocsin. Higgs l’a planté dans la lave, au fond des Alertes, dans ${cv}. ${PRUDENCE}`,
      () => `Vous aviez un sens du danger très sûr. Higgs en a fait une armure vide autour d’une cloche, qui crie au feu jour et nuit dans ${cv}. Faites-la taire. ${PRUDENCE}`,
      () => `Tant que le Tocsin sonne, personne ne dort dans ${cv}, et Higgs avance. Descendez dans la caldeira et reprenez ce qu’il vous a volé. ${PRUDENCE}`,
    ],
    merci: [
      () => 'Écoutez : plus rien. C’est la première nuit silencieuse depuis longtemps.',
      () => 'La cloche s’est tue, et votre prudence vous est revenue. Vous entendrez les vrais dangers, maintenant.',
      () => 'Un éclat de votre visage, déjà. Vous commencez à vous ressembler.',
      () => 'Il n’était pas votre ennemi. Il était à vous, et Higgs voudrait que vous l’oubliiez.',
    ],
  },
}
function generaux(c: Contexte): Offre[] {
  if (!c.faites.has('eveil:gestes')) return [] // d'abord les gestes : on n'envoie personne au Tocsin les mains vides
  const sortie: Offre[] = []
  for (const g of Object.keys(RECITS_GENERAL) as General[]) {
    const hote = c.generaux[g], R = RECITS_GENERAL[g]!, id = `general:${g}`
    if (!hote || c.repris.includes(g) || c.faites.has(id)) continue
    const etapes: Etape[] = [{ type: 'reprendre', texte: R.objectif, general: g, agent: hote }, { type: 'parler', texte: 'Rapporter l’éclat à une Voix' }]
    const cle = id + c.agent // chaque Voix le raconte à sa façon
    sortie.push({ q: monter(c, { id, genre: 'general', titre: GENERAUX[g].nom, recit: variante(R.recit(cerveau(hote)), cle), merci: variante(R.merci, cle + 'merci'), comp: GENERAUX[g].zone, etapes, xp: 260 }), fam: id, poids: hote === c.agent ? 2e5 : 1e5 })
  }
  return sortie
}

/* ═══════════════ interface publique ═══════════════ */

/** Les offres du moment : 6 au plus, la plus intéressante d'abord, genres variés. Déterministe. */
export function proposer(c: Contexte): Quete[] {
  const P = prep(c.graphe)
  const bloque = (o: Offre) => c.faites.has(o.q.id) || c.actives.some(a => a.id === o.q.id || famille(a.id) === o.fam)
  const eveil = offreEveil(P, c)
  const sortie: Quete[] = eveil ? [eveil.q] : []
  // le fil de Higgs vient juste après l'éveil ; celui du cerveau visité d'abord
  const general = generaux(c).filter(o => !bloque(o)).sort((a, b) => b.poids - a.poids || cmp(a.q.id, b.q.id))[0]
  if (general) sortie.push(general.q)
  const gens: [GenreQuete, () => Offre[]][] = [
    ['nouvelles', () => nouvelles(P, c)], ['projet', () => projets(P, c)], ['messager', () => messagers(P, c)], ['rattacher', () => rattacher(P, c)],
    ['fil', () => fils(P, c)], ['ordre', () => ordre(P, c)], ['graines', () => graines(P, c)], ['chasse', () => chasses(P, c)], ['heraut', () => defis(c)],
  ]
  const parGenre = gens.filter(([g]) => c.niveau >= NIVEAU_GENRE[g]).map(([, f]) => f().filter(o => !bloque(o)).sort((a, b) => b.poids - a.poids || cmp(a.q.id, b.q.id)))
  // un par genre d'abord (les plus intéressants en tête), puis les seconds choix
  const premiers = parGenre.map(l => l[0]).filter(Boolean).sort((a, b) => b.poids - a.poids || cmp(a.q.id, b.q.id))
  const reste = parGenre.flatMap(l => l.slice(1)).sort((a, b) => b.poids - a.poids || cmp(a.q.id, b.q.id))
  for (const o of [...premiers, ...reste]) { if (sortie.length >= 6) break; sortie.push(o.q) }
  return sortie
}

export function accepter(q: Quete): QueteActive {
  return { ...structuredClone(q), etape: 0, faits: [], bonus: true }
}

/** Dans quel cerveau se joue l'étape ? null : n'importe lequel (gestes, épreuves, éclat à rapporter). */
function lieu(q: Quete, e: Etape): string | null {
  if (e.type === 'confier' || e.type === 'reprendre') return e.agent
  return q.id === 'eveil:gestes' || q.genre === 'general' || e.type === 'question' || e.type === 'dilemme' ? null : q.agent
}

export function compte(q: QueteActive): { fait: number; total: number } {
  const e = q.etapes[q.etape]
  if (!e) return { fait: 0, total: 0 }
  switch (e.type) {
    case 'lire': case 'reveiller': case 'vaincre': case 'geste': return { fait: Math.min(q.faits.length, e.besoin), total: e.besoin }
    case 'ordre': return { fait: q.faits.length, total: e.cibles.length }
    case 'rattacher': return { fait: q.faits.includes(e.de) ? 1 : 0, total: 2 }
    default: return { fait: 0, total: 1 }
  }
}

/** Passe à l'étape suivante. */
function conclure(q: QueteActive, note: string | null): Avancee {
  q.etape++; q.faits = []
  return { etapeFinie: true, finie: q.etape >= q.etapes.length, note }
}
const encore: Avancee = { etapeFinie: false, finie: false, note: null }

/** Fait avancer la quête. `agent` : cerveau où se trouve le joueur. null : l'événement ne concerne pas l'étape en cours. */
export function avancer(q: QueteActive, e: Evenement, agent: string): Avancee | null {
  const et = q.etapes[q.etape]
  if (!et) return null
  const ou = lieu(q, et)
  if (ou !== null && ou !== agent) return null
  switch (et.type) {
    case 'parler': return e.type === 'parle' ? conclure(q, null) : null
    case 'zone': return e.type === 'zone' && e.comp === et.comp ? conclure(q, null) : null
    case 'lire': {
      if (e.type !== 'lu' || q.faits.includes(e.id) || (et.cibles.length > 0 && !et.cibles.includes(e.id))) return null
      q.faits.push(e.id)
      return q.faits.length >= et.besoin ? conclure(q, null) : { ...encore }
    }
    case 'ordre': {
      if (e.type !== 'lu' || q.faits.includes(e.id)) return null
      const rang = et.cibles.indexOf(e.id)
      if (rang < 0) return null
      if (rang !== q.faits.length) return { ...encore, note: 'Celui-ci vient plus tard.' } // rien n'est perdu
      q.faits.push(e.id)
      return q.faits.length >= et.cibles.length ? conclure(q, null) : { ...encore }
    }
    case 'reveiller': {
      if (e.type !== 'eveille' || (et.comp !== null && e.comp !== et.comp) || q.faits.includes(e.id)) return null
      q.faits.push(e.id)
      return q.faits.length >= et.besoin ? conclure(q, null) : { ...encore }
    }
    case 'rattacher': {
      if (e.type === 'eveille' && e.id === et.de && !q.faits.includes(et.de)) { q.faits.push(et.de); return { ...encore, note: 'La graine est éveillée : reliez-la maintenant.' } }
      if (e.type === 'rattache' && ((e.de === et.de && e.vers === et.vers) || (e.de === et.vers && e.vers === et.de))) return conclure(q, null)
      return null
    }
    case 'glisser': {
      if (e.type !== 'glisse') return null
      q.faits.push(`${q.faits.length}:${e.de}>${e.vers}`) // une entrée par glissade : le nombre de filaments empruntés
      if (et.vers !== '' && e.vers !== et.vers) return { ...encore }
      const court = et.mieux > 0 && q.faits.length <= et.mieux
      if (et.mieux > 0 && !court) q.bonus = false // le bonus récompense le plus court chemin
      return conclure(q, court ? 'Par le chemin le plus court : bien joué.' : null)
    }
    case 'confier': return e.type === 'confie' && e.cible === et.cible ? conclure(q, null) : null
    case 'question': {
      if (e.type !== 'reponse' || !(e.choix >= 0 && e.choix < et.choix.length) || q.faits.includes(String(e.choix))) return null
      if (e.choix === et.bon) return conclure(q, null)
      q.bonus = false; q.faits.push(String(e.choix)) // les mauvais choix restent notés ; seul le bonus est perdu
      return { ...encore, note: 'Pas tout à fait. Relisez, puis essayez un autre choix.' }
    }
    case 'geste': {
      if (e.type !== 'geste' || e.geste !== et.geste || q.faits.includes(e.cle)) return null
      q.faits.push(e.cle)
      return q.faits.length >= et.besoin ? conclure(q, null) : { ...encore }
    }
    case 'dilemme': {
      const i = e.type === 'tranche' ? et.choix[e.choix] : undefined
      if (!i) return null
      q.etapes.splice(q.etape + 1, 0, ...structuredClone(i.suite))
      if (i.merci) q.merci = i.merci
      if (i.sorte && q.unique) q.unique = { ...q.unique, sorte: i.sorte }
      return conclure(q, null)
    }
    case 'vaincre': {
      if (e.type !== 'vaincu' || (et.espece !== null && e.espece !== et.espece) || (et.comp !== null && e.comp !== et.comp) || q.faits.includes(e.cle)) return null
      q.faits.push(e.cle)
      return q.faits.length >= et.besoin ? conclure(q, null) : { ...encore }
    }
    case 'defier': return e.type === 'defait' && e.heraut === et.heraut ? conclure(q, null) : null
    case 'reprendre': return e.type === 'repris' && e.general === et.general ? conclure(q, null) : null
  }
}

/** Ce qu'il faut montrer maintenant dans le monde. Une étape située dans un autre cerveau montre le portail qui y mène. */
export function reperes(q: QueteActive, agent: string): Repere[] {
  const e = q.etapes[q.etape]
  if (!e) return []
  const ou = lieu(q, e)
  if (ou !== null && ou !== agent) return [{ type: 'portail', agent: ou }]
  switch (e.type) {
    case 'parler': return [{ type: 'voix' }]
    case 'zone': return [{ type: 'zone', comp: e.comp }]
    case 'lire': case 'ordre': return e.cibles.filter(id => !q.faits.includes(id)).slice(0, 12).map(id => ({ type: 'souvenir', id }))
    case 'reveiller': return [{ type: 'graines', comp: e.comp }]
    case 'rattacher': return [{ type: 'souvenir', id: e.de }, { type: 'souvenir', id: e.vers }]
    case 'glisser': return e.vers ? [{ type: 'souvenir', id: e.vers }] : []
    case 'confier': return [{ type: 'souvenir', id: e.cible }]
    case 'question': case 'dilemme': return []
    case 'geste': return [{ type: 'nids', comp: null, espece: null }]
    case 'vaincre': return [{ type: 'nids', comp: e.comp, espece: e.espece }]
    case 'defier': return [{ type: 'heraut', id: e.heraut }]
    case 'reprendre': return [{ type: 'arene' }]
  }
}

/** Remet les quêtes de général en accord avec la partie : un cerveau a pu disparaître, un général être repris sans quête. */
export function accorderGeneral(q: QueteActive, places: Contexte['generaux'], repris: readonly General[]) {
  const e = q.etapes[q.etape]
  if (e?.type !== 'reprendre') return
  const hote = places[e.general]
  if (hote) e.agent = hote
  if (repris.includes(e.general)) conclure(q, null)
}

/* ═══════════════ réparation ═══════════════ */

/** Un substitut proche des souvenirs donnés (ressemblance), à défaut le plus important du cerveau. */
function substitut(P: Prep, pris: Set<string>, ancres: string[], seulIsole = false): number | null {
  const ok = (j: number) => !pris.has(P.noeuds[j].id) && titre(P, j) !== '' && (!seulIsole || degre(P, j) === 0)
  for (const a of ancres) { const i = P.index.get(a); if (i !== undefined) { const s = similaires(P, i).find(x => ok(x.j)); if (s) return s.j } }
  return parImportance(P).find(ok) ?? null
}

/** Adapte l'étape en cours et les suivantes aux souvenirs encore présents dans `g` (le cerveau `agent`). Ne bloque jamais le joueur.
    Si plus aucune étape ne reste, `q.etape` atteint `q.etapes.length` : la quête est à conclure par l'appelant. */
export function reparer(q: QueteActive, g: BrainGraph, agent: string, nids: readonly Nid[], postes: readonly Poste[] = []): string | null {
  const P = prep(g)
  let remplace = false, retire = false, deplace = false, courantGarde = false
  const gardees: Etape[] = q.etapes.slice(0, q.etape), restantes: Etape[] = []
  const existe = (id: string) => P.index.has(id)
  q.etapes.slice(q.etape).forEach((e, k) => {
    const actuelle = k === 0, faits = actuelle ? q.faits : []
    const garder = (x: Etape) => { restantes.push(x); if (actuelle) courantGarde = true }
    if (lieu(q, e) !== agent && !(e.type === 'dilemme' && q.agent === agent)) { garder(e); return }
    switch (e.type) {
      case 'lire': {
        const manquants = e.cibles.filter(id => !existe(id))
        if (!manquants.length) { garder(e); return }
        const pris = new Set([...e.cibles, ...faits]), reste = e.cibles.filter(existe)
        for (const id of manquants) {
          if (faits.includes(id)) continue // déjà lu : il compte toujours
          const s = substitut(P, pris, reste)
          if (s === null) continue
          pris.add(P.noeuds[s].id); reste.push(P.noeuds[s].id)
        }
        const besoin = Math.min(e.besoin, new Set([...reste, ...faits]).size)
        if (besoin < 1 || (actuelle && besoin <= faits.length)) { retire = true; return }
        remplace = true
        const t = reste.length === 1 && besoin === 1 ? titre(P, P.index.get(reste[0])!) : ''
        garder({ ...e, cibles: reste, besoin, texte: t ? `Lire ${guil(t)}` : `Lire ${nb(besoin)} ${besoin === 1 ? 'souvenir désigné' : 'souvenirs désignés'} par la Voix` })
        return
      }
      case 'ordre': {
        const manquants = e.cibles.filter(id => !existe(id) && !faits.includes(id))
        if (!manquants.length) { garder(e); return }
        const pris = new Set(e.cibles), reste = e.cibles.filter(id => !faits.includes(id) && existe(id))
        const dernier = faits.length ? P.index.get(faits[faits.length - 1]) : undefined
        for (let m = 0; m < manquants.length; m++) {
          const s = parImportance(P).find(j => !pris.has(P.noeuds[j].id) && titre(P, j) !== '' && (dernier === undefined || P.noeuds[j].jour > P.noeuds[dernier].jour))
          if (s === undefined) break
          pris.add(P.noeuds[s].id); reste.push(P.noeuds[s].id)
        }
        reste.sort((a, b) => P.noeuds[P.index.get(a)!].ts - P.noeuds[P.index.get(b)!].ts || cmp(a, b))
        if (!reste.length) { retire = true; return }
        remplace = true
        garder({ ...e, cibles: [...e.cibles.filter(id => faits.includes(id)), ...reste], texte: `Lire ces ${nb(reste.length + faits.length)} souvenirs du plus ancien au plus récent` })
        return
      }
      case 'rattacher': {
        if (existe(e.de) && existe(e.vers)) { garder(e); return }
        let de = e.de, vers = e.vers
        if (!existe(de)) { const s = substitut(P, new Set([vers]), [vers], true); if (s === null) { retire = true; return } de = P.noeuds[s].id }
        if (!existe(vers)) { const s = substitut(P, new Set([de]), [de]); if (s === null) { retire = true; return } vers = P.noeuds[s].id }
        remplace = true
        garder({ ...e, de, vers, texte: `Réveiller ${guil(titre(P, P.index.get(de)!))}, puis le relier à ${guil(titre(P, P.index.get(vers)!))}` })
        return
      }
      case 'glisser': {
        if (e.vers === '' || existe(e.vers)) garder(e)
        else retire = true
        return
      }
      case 'confier': {
        if (existe(e.cible)) { garder(e); return }
        const s = substitut(P, new Set(), [])
        if (s === null) { retire = true; return }
        remplace = true
        garder({ ...e, cible: P.noeuds[s].id, texte: `Porter ce savoir dans ${cerveau(e.agent)}, près de ${guil(titre(P, s))}` })
        return
      }
      case 'vaincre': {
        // les nids suivent l'état du cerveau : si ceux de la quête ont disparu, on chasse ce qui rôde au plus près
        const vit = (espece: Espece | null, comp: string | null) => nids.some(n => (!espece || n.espece === espece) && (!comp || n.comp === comp))
        if (vit(e.espece, e.comp)) { garder(e); return }
        if (!nids.length) { retire = true; return }
        const comp = e.comp && vit(null, e.comp) ? e.comp : null
        deplace = true
        garder({ ...e, espece: null, comp, texte: `Repousser ${nb(e.besoin, true)} ${e.besoin > 1 ? 'créatures' : 'créature'} ${comp ? `dans ${laZone(comp)}` : 'de l’Oubli'}` })
        return
      }
      case 'defier': {
        // le cerveau a changé et plus personne ne tient ce poste : un autre héraut fera l'affaire
        if (e.ombre || postes.some(p => p.id === e.heraut)) { garder(e); return }
        const p = postes[0]
        if (!p) { retire = true; return }
        deplace = true
        garder({ ...e, heraut: p.id, texte: `Vaincre ${p.nom}, ${FICHES[p.heraut].nom} de Higgs, ${ZONES[zoneDe(p.comp)].dans}` })
        return
      }
      case 'geste': if (nids.length) garder(e); else retire = true; return
      case 'dilemme':
        // les suites possibles ne gardent que des souvenirs encore là
        garder({ ...e, choix: e.choix.map(i => ({ ...i, suite: i.suite.flatMap((s): Etape[] => {
          if (s.type !== 'lire') return [s]
          const cibles = s.cibles.filter(existe)
          return cibles.length ? [{ ...s, cibles, besoin: Math.min(s.besoin, cibles.length) }] : []
        }) })) })
        return
      default: garder(e)
    }
  })
  if (!remplace && !retire && !deplace) return null
  q.etapes = [...gardees, ...restantes]
  if (!courantGarde) q.faits = [] // l'étape en cours a disparu : ses actes ne valent pas pour la suivante
  if (deplace && !remplace && !retire) return 'L’Oubli s’est déplacé : la Voix a revu votre chasse.'
  return retire ? 'Un souvenir de cette quête a disparu : la Voix a raccourci votre route.' : 'Des souvenirs de cette quête ont été fusionnés ou archivés : la Voix en a désigné d’autres, tout proches.'
}

/* Briques partagées avec chroniques.ts. */
export { court, effectif, enc, guil, hache, Maj, nb, parImportance, prep, question, similaires, titre, variante, zoneDe, ZONES, type Prep }
