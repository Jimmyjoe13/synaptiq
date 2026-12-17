/* Sauvegarde de l'aventure : uniquement dans ce navigateur, jamais écrite dans SynaptiQ (ADR-010).
   Module pur : le stockage lui est passé, ce qui permet de le tester et d'importer une partie. */
import { nombre, objet, table, textes } from '../valider.ts'
import { ARMES, niveauDe } from './regles.ts'
import type { Etape, Mode, QueteActive, TypeArme } from './types.ts'

const CLE = 'synaptiq-sylve-aventure:v1'
const SIGNATURE = 'synaptiq-sylve'
export interface Stockage { getItem(c: string): string | null; setItem(c: string, v: string): void }

export interface DonneesPartie {
  mode: Mode | null // dernier mode choisi
  guideVu: boolean
  xp: number
  actives: QueteActive[]
  suivie: string | null // quête affichée à l'écran
  faites: string[]
  liens: Record<string, [string, string][]> // souvenirs rattachés par le joueur, par cerveau
  cerveaux: string[] // déjà visités en aventure
  rencontres: string[] // Voix à qui l'on a déjà parlé
  arme: TypeArme
  vaincues: number
  chutes: number
  sons: { effets: number; ambiance: number }
}

const entier = (v: unknown, defaut = 0) => Math.floor(nombre(v, defaut, 0, 1e9))
const texte = (v: unknown): v is string => typeof v === 'string'

/** Ce que chaque type d'étape doit contenir pour être jouable. */
const ETAPES: Record<Etape['type'], (e: Record<string, unknown>) => boolean> = {
  parler: () => true,
  zone: e => texte(e.comp),
  lire: e => Array.isArray(e.cibles) && entier(e.besoin) > 0, // sans cible : n'importe quel souvenir
  ordre: e => textes(e.cibles).length > 0,
  reveiller: e => (e.comp === null || texte(e.comp)) && entier(e.besoin) > 0,
  rattacher: e => texte(e.de) && texte(e.vers),
  glisser: e => texte(e.vers),
  confier: e => texte(e.souvenir) && texte(e.agent) && texte(e.cible),
  question: e => texte(e.question) && textes(e.choix).length > 1 && entier(e.bon, 99) < textes(e.choix).length,
  vaincre: e => entier(e.besoin) > 0,
}

/** Une quête abîmée est écartée en entier : elle n'est pas dans `faites`, la Voix pourra la redonner. */
function quete(v: unknown): QueteActive | null {
  const q = objet(v), etapes = Array.isArray(q.etapes) ? q.etapes.map(objet) : []
  if (![q.id, q.agent, q.genre, q.titre, q.recit, q.merci].every(texte) || !etapes.length) return null
  if (!etapes.every(e => texte(e.texte) && Object.hasOwn(ETAPES, String(e.type)) && ETAPES[e.type as Etape['type']](e))) return null
  const etape = entier(q.etape)
  if (etape >= etapes.length) return null
  return { ...(q as unknown as QueteActive), comp: texte(q.comp) ? q.comp : null, xp: entier(q.xp), etape, faits: textes(q.faits), bonus: q.bonus !== false }
}

export function lirePartie(brut: unknown): DonneesPartie {
  const d = objet(brut), s = objet(d.sons), vues = new Set<string>()
  const actives = (Array.isArray(d.actives) ? d.actives : []).map(quete).filter((q): q is QueteActive => !!q && !vues.has(q.id) && !!vues.add(q.id))
  return {
    mode: d.mode === 'balade' || d.mode === 'aventure' ? d.mode : null,
    guideVu: d.guideVu === true,
    xp: entier(d.xp),
    actives,
    suivie: actives.find(q => q.id === d.suivie)?.id ?? actives[0]?.id ?? null,
    faites: [...new Set(textes(d.faites))],
    liens: table(d.liens, l => (l as unknown[]).filter((p): p is [string, string] => Array.isArray(p) && p.length === 2 && p.every(texte))),
    cerveaux: [...new Set(textes(d.cerveaux))],
    rencontres: [...new Set(textes(d.rencontres))],
    arme: Object.hasOwn(ARMES, String(d.arme)) ? (d.arme as TypeArme) : 'lame',
    vaincues: entier(d.vaincues),
    chutes: entier(d.chutes),
    sons: { effets: nombre(s.effets, 0.6, 0, 1), ambiance: nombre(s.ambiance, 0.45, 0, 1) },
  }
}

/** Fichier de sauvegarde complet : l'aventure et l'exploration commune aux deux modes. */
export const exporter = (aventure: DonneesPartie, exploration: unknown) => JSON.stringify({ jeu: SIGNATURE, version: 1, date: new Date().toISOString(), aventure, exploration })

export function importer(contenu: string): { aventure: DonneesPartie; exploration: unknown } {
  let f: Record<string, unknown> = {}
  try { f = objet(JSON.parse(contenu)) } catch { /* pas du JSON : traité juste après */ }
  if (f.jeu !== SIGNATURE) throw new Error('ce fichier n’est pas une sauvegarde de la Sylve')
  if (f.version !== 1) throw new Error('cette sauvegarde vient d’une version plus récente du jeu')
  return { aventure: lirePartie(f.aventure), exploration: f.exploration }
}

export class Partie {
  d: DonneesPartie
  private stock: Stockage
  private attente: ReturnType<typeof setTimeout> | undefined
  constructor(stock: Stockage) {
    this.stock = stock
    let lu: unknown = {}
    try { lu = JSON.parse(stock.getItem(CLE) ?? '{}') } catch { /* sauvegarde illisible : nouvelle partie */ }
    this.d = lirePartie(lu)
  }

  get niveau() { return niveauDe(this.d.xp) }
  get commencee() { return this.d.xp > 0 || this.d.actives.length > 0 }

  sauver() { clearTimeout(this.attente); this.attente = setTimeout(() => this.ecrire(), 300) }
  ecrire() {
    clearTimeout(this.attente)
    try { this.stock.setItem(CLE, JSON.stringify(this.d)) } catch { /* stockage plein ou interdit : la partie continue */ }
  }
}
