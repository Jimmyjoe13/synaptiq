/* Sauvegarde de l'aventure : uniquement dans ce navigateur, jamais écrite dans SynaptiQ (ADR-010).
   Module pur : le stockage lui est passé, ce qui permet de le tester et d'importer une partie. */
import { nombre, objet, table, textes } from '../valider.ts'
import type { Arrivees } from './chroniques.ts'
import { CLASSES, type Classe } from './classes.ts'
import { DONS, GENERAUX, type Places } from './generaux.ts'
import { LEGENDAIRES, NB_RELIQUES, PIECE_MAX, type Pieces } from './legendaires.ts'
import { ENTRETIENS, estOrigine, type Origine } from './role.ts'
import { lireSac, lireTenue, ORDRE_SORTES, type Objet, type Sorte, type Tenue } from './objets.ts'
import { ARMES, HERAUT, SEVE, niveauDe } from './regles.ts'
import { lireAttributs, lireTalents, type Attributs, type Choisis } from './talents.ts'
import type { Don, Equipement, Etape, General, Legendaire, Mode, Penchant, QueteActive, TypeArme } from './types.ts'

const CLE = 'synaptiq-sylve-aventure:v1'
const SIGNATURE = 'synaptiq-sylve'
export interface Stockage { getItem(c: string): string | null; setItem(c: string, v: string): void }

/** Pièce légendaire tombée et pas encore ramassée : elle attend le joueur à l'endroit du duel. */
export interface ButinPose { piece: Legendaire; niveau: number; agent: string; x: number; z: number }

export interface DonneesPartie {
  mode: Mode | null // dernier mode choisi
  guideVu: boolean
  souvenirVeilleLu: boolean
  archiveSavantCherchee: boolean
  archiveSavantTrouvee: boolean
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
  seve: number // soins restants
  generaux: Places // où vit chaque général, fixé au début de la partie
  repris: General[] // généraux repris à Higgs, dans l'ordre ; chacun a rendu un éclat du visage
  dons: Don[] // gestes rendus par les généraux
  pieces: Pieces // pièces légendaires possédées, et leur niveau
  equipement: Equipement // celles que l'on porte
  sac: Objet[] // objets ordinaires trouvés
  tenue: Tenue // ceux que l'on porte ; une arme légendaire équipée prend la place de l'arme ordinaire
  resine: number // rendue par le recyclage, dépensée pour améliorer
  butins: ButinPose[] // celles qui attendent encore au sol
  herauts: Record<string, number> // hérauts vaincus il y a peu, et quand (ms) : ils reprennent leur poste plus tard
  duels: number // hérauts vaincus en tout
  attributs: Attributs // points placés dans chaque faculté
  talents: Choisis // talent choisi à chaque palier
  classe: Classe | null // choisie une fois ; seule une Sève blanche permet d'en changer
  mues: number // Sèves blanches déjà bues
  arrivees: Record<string, Arrivees> // par cerveau : ce que l'on connaissait à la dernière visite, et les arrivées sans quête
  sagas: Record<string, number> // par cerveau : quand la dernière chronique a été acceptée (ms)
  penchants: Record<Penchant, number> // ce que Mike a fait des ombres, et dit de Higgs
  origine: Origine | null // ne change que des répliques
  sondes: string[] // entretiens où une faculté a ouvert une réponse (récompense unique)
  entretiens: string[] // conversations déjà menées avec la Voix
  scenes: string[] // cinématiques déjà vues : elles ne se relancent pas seules
  sons: { effets: number; ambiance: number }
}

const entier = (v: unknown, defaut = 0) => Math.floor(nombre(v, defaut, 0, 1e9))
const texte = (v: unknown): v is string => typeof v === 'string'
const connu = <K extends string>(t: Record<K, unknown>, v: unknown): v is K => texte(v) && Object.hasOwn(t, v)
/** Liste sans doublon, réduite aux clés connues de la table. */
const connus = <K extends string>(t: Record<K, unknown>, v: unknown) => [...new Set(textes(v).filter((x): x is K => connu(t, x)))]

const ombre = (v: unknown) => { const o = objet(v); return ['bretteur', 'bourreau', 'chantre'].includes(String(o.heraut)) && [o.nom, o.titre, o.defi, o.chute, o.pres].every(texte) && nombre(o.vie, 0, 0, 5) > 0 && nombre(o.degats, 0, 0, 5) > 0 }
const jouable = (e: Record<string, unknown>): boolean => texte(e.texte) && Object.hasOwn(ETAPES, String(e.type)) && ETAPES[e.type as Etape['type']](e)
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
  defier: e => texte(e.heraut) && (e.ombre === undefined || ombre(e.ombre)),
  geste: e => ['parade', 'frole', 'relais', 'fusion'].includes(String(e.geste)) && entier(e.besoin) > 0,
  dilemme: e => texte(e.question) && Array.isArray(e.choix) && e.choix.length > 1 && e.choix.map(objet).every(i => texte(i.texte) && texte(i.sous) && Array.isArray(i.suite) && i.suite.map(objet).every(s => s.type !== 'dilemme' && jouable(s))),
  reprendre: e => connu(GENERAUX, e.general) && texte(e.agent),
}

/** Une quête abîmée est écartée en entier : elle n'est pas dans `faites`, la Voix pourra la redonner. */
function quete(v: unknown): QueteActive | null {
  const q = objet(v), etapes = Array.isArray(q.etapes) ? q.etapes.map(objet) : []
  if (![q.id, q.agent, q.genre, q.titre, q.recit, q.merci].every(texte) || !etapes.length) return null
  if (!etapes.every(jouable)) return null
  const u = objet(q.unique)
  if (q.unique !== undefined && !(ORDRE_SORTES.includes(u.sorte as Sorte) && texte(u.nom))) return null
  const etape = entier(q.etape)
  if (etape >= etapes.length) return null
  return { ...(q as unknown as QueteActive), comp: texte(q.comp) ? q.comp : null, xp: entier(q.xp), etape, faits: textes(q.faits), bonus: q.bonus !== false }
}

function lirePieces(v: unknown): Pieces {
  return Object.fromEntries(Object.entries(objet(v)).filter(([p]) => connu(LEGENDAIRES, p)).map(([p, n]) => [p, Math.floor(nombre(n, 1, 1, PIECE_MAX))]))
}
/** On ne porte que ce que l'on possède, et chaque pièce à sa place. */
function lireEquipement(v: unknown, pieces: Pieces): Equipement {
  const e = objet(v)
  const arme = (a: TypeArme): Legendaire | null => { const p = e[a]; return connu(LEGENDAIRES, p) && LEGENDAIRES[p].sorte === a && pieces[p] ? p : null }
  return { lame: arme('lame'), baton: arme('baton'), arbalete: arme('arbalete'), reliques: connus(LEGENDAIRES, e.reliques).filter(p => LEGENDAIRES[p].sorte === 'relique' && pieces[p]).slice(0, NB_RELIQUES) }
}
function lireButins(v: unknown): ButinPose[] {
  return (Array.isArray(v) ? v : []).map(objet).flatMap(b => (connu(LEGENDAIRES, b.piece) && texte(b.agent) && Number.isFinite(b.x) && Number.isFinite(b.z) ? [{ piece: b.piece, niveau: Math.floor(nombre(b.niveau, 1, 1, PIECE_MAX)), agent: b.agent, x: b.x as number, z: b.z as number }] : []))
}

export function lirePartie(brut: unknown): DonneesPartie {
  const d = objet(brut), s = objet(d.sons), vues = new Set<string>(), pieces = lirePieces(d.pieces), equipement = lireEquipement(d.equipement, pieces), sac = lireSac(d.sac), maintenant = Date.now(), niveau = niveauDe(entier(d.xp)).niveau
  const actives = (Array.isArray(d.actives) ? d.actives : []).map(quete).filter((q): q is QueteActive => !!q && !vues.has(q.id) && !!vues.add(q.id))
  return {
    mode: d.mode === 'balade' || d.mode === 'aventure' ? d.mode : null,
    guideVu: d.guideVu === true,
    souvenirVeilleLu: d.souvenirVeilleLu === true,
    archiveSavantCherchee: d.archiveSavantCherchee === true || d.archiveSavantTrouvee === true,
    archiveSavantTrouvee: d.archiveSavantTrouvee === true,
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
    seve: Math.floor(nombre(d.seve, SEVE.max, 0, SEVE.max + 1)), // la Gourde du Veilleur en ajoute une
    generaux: Object.fromEntries(Object.entries(objet(d.generaux)).filter(([g, a]) => connu(GENERAUX, g) && texte(a))) as Places,
    repris: connus(GENERAUX, d.repris),
    dons: connus(DONS, d.dons),
    pieces,
    equipement,
    sac,
    tenue: lireTenue(objet(d.tenue), sac, equipement),
    resine: entier(d.resine),
    butins: lireButins(d.butins),
    // un instant futur (horloge déréglée) ou trop ancien ne retient plus personne
    herauts: Object.fromEntries(Object.entries(objet(d.herauts)).filter(([, t]) => typeof t === 'number' && t <= maintenant && maintenant - t < HERAUT.revient)) as Record<string, number>,
    duels: entier(d.duels),
    attributs: lireAttributs(objet(d.attributs), niveau),
    talents: lireTalents(objet(d.talents), niveau),
    classe: connu(CLASSES, d.classe) ? d.classe : null,
    mues: entier(d.mues),
    arrivees: Object.fromEntries(Object.entries(objet(d.arrivees)).map(([a, v]) => [a, objet(v)] as const).filter(([, v]) => typeof v.vu === 'number' && Number.isFinite(v.vu)).map(([a, v]) => [a, { vu: v.vu as number, ids: [...new Set(textes(v.ids))] }])),
    sagas: Object.fromEntries(Object.entries(objet(d.sagas)).filter(([, t]) => typeof t === 'number' && t <= maintenant)) as Record<string, number>,
    penchants: { detruire: entier(objet(d.penchants).detruire), enfermer: entier(objet(d.penchants).enfermer), accepter: entier(objet(d.penchants).accepter) },
    origine: estOrigine(d.origine) ? d.origine : null,
    sondes: [...new Set(textes(d.sondes))].filter(id => ENTRETIENS.some(e => e.id === id)),
    entretiens: [...new Set(textes(d.entretiens))].filter(id => ENTRETIENS.some(e => e.id === id)),
    scenes: [...new Set(textes(d.scenes))],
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
