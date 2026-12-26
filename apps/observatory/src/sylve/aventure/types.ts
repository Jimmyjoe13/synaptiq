/* Contrats du mode Aventure, partagés par tous ses modules.
   Uniquement des types : ce fichier disparaît à la compilation et se lit aussi depuis les tests Node. */
import type { BrainGraph } from '../../api'
import type { Sorte } from './objets.ts'

export type Mode = 'balade' | 'aventure'

/* ── quêtes : tirées des souvenirs par des règles, sans IA ── */
export type GenreQuete =
  | 'eveil' // fil conducteur : les gestes de base, puis la suite de l'histoire
  | 'projet' // suivre un projet à la trace
  | 'graines' // réveiller les souvenirs isolés d'une zone
  | 'rattacher' // relier un souvenir isolé à celui qui lui ressemble le plus
  | 'ordre' // remettre des épisodes dans l'ordre
  | 'messager' // porter un savoir à un autre agent
  | 'fil' // rejoindre un souvenir en glissant de lien en lien
  | 'nouvelles' // souvenirs arrivés ces derniers jours
  | 'chasse' // repousser les créatures de l'Oubli
  | 'heraut' // défier un héraut de Higgs
  | 'general' // reprendre un général de Higgs
  | 'souvenir' // un souvenir arrivé depuis la dernière visite
  | 'saga' // chronique : quête longue née d'un souvenir marquant

/** Beau geste de combat qu'une épreuve peut demander. */
export type Geste = 'parade' | 'frole' | 'relais' | 'fusion'
/** Ce que Mike fait des ombres de Higgs. Chaque choix se retient. */
export type Penchant = 'detruire' | 'enfermer' | 'accepter'
/** Une réponse à un dilemme : aucune n'est fausse, chacune mène ailleurs. */
export interface Issue { texte: string; sous: string; suite: Etape[]; merci?: string; penchant?: Penchant; sorte?: Sorte }
/** Adversaire unique d'une chronique : le corps et les coups d'un héraut, plus coriace. `pres` : souvenir près duquel il se tient ; `vie` et `degats` multiplient. */
export interface Ombre { heraut: Heraut; nom: string; titre: string; defi: string; chute: string; pres: string; vie: number; degats: number }

/** Une étape se termine quand son compte est atteint. `texte` est l'objectif affiché au joueur. */
export type Etape = { texte: string } & (
  | { type: 'parler' } // parler à la Voix du cerveau
  | { type: 'zone'; comp: string } // atteindre une zone
  | { type: 'lire'; cibles: string[]; besoin: number } // lire `besoin` souvenirs parmi les cibles
  | { type: 'ordre'; cibles: string[] } // lire toutes les cibles, dans cet ordre
  | { type: 'reveiller'; comp: string | null; besoin: number } // n'importe quelle graine de la zone (null = partout)
  | { type: 'rattacher'; de: string; vers: string } // réveiller `de` si besoin, puis agir sur `vers` pour les relier
  | { type: 'glisser'; vers: string; mieux: number } // arriver sur `vers` par un filament ; `mieux` = chemin le plus court
  | { type: 'confier'; souvenir: string; agent: string; cible: string } // dans le cerveau `agent`, agir sur `cible`
  | { type: 'question'; question: string; choix: string[]; bon: number } // épreuve : une mauvaise réponse retire seulement le bonus
  | { type: 'vaincre'; espece: Espece | null; comp: string | null; besoin: number }
  | { type: 'defier'; heraut: string; ombre?: Ombre } // vaincre ce héraut (identifiant de son poste), ou l'ombre d'un souvenir
  | { type: 'geste'; geste: Geste; besoin: number }
  | { type: 'dilemme'; question: string; choix: Issue[] } // la suite de la quête dépend de la réponse
  | { type: 'reprendre'; general: General; agent: string } // dans le cerveau `agent`, vaincre ce général
)

export interface Quete {
  /** Stable d'une visite à l'autre : même cerveau, même sujet, même id. */
  id: string
  agent: string
  genre: GenreQuete
  titre: string
  recit: string // ce que dit la Voix en la confiant
  merci: string // ce qu'elle dit à la fin
  comp: string | null // zone principale, pour la couleur
  etapes: Etape[]
  xp: number
  unique?: { sorte: Sorte; nom: string } // pièce unique donnée à la fin, au nom du souvenir
}

/** Quête acceptée. Elle est gardée entière dans la sauvegarde : un cerveau qui change ne la réécrit pas. */
export interface QueteActive extends Quete {
  etape: number
  faits: string[] // déjà accompli dans l'étape en cours (identifiants, sans doublon)
  bonus: boolean // perdu après une mauvaise réponse
}

export type Evenement =
  | { type: 'parle' }
  | { type: 'zone'; comp: string }
  | { type: 'lu'; id: string }
  | { type: 'eveille'; id: string; comp: string }
  | { type: 'glisse'; de: string; vers: string }
  | { type: 'rattache'; de: string; vers: string }
  | { type: 'confie'; cible: string }
  | { type: 'reponse'; choix: number }
  | { type: 'vaincu'; espece: Espece; comp: string; cle: string }
  | { type: 'defait'; heraut: string }
  | { type: 'geste'; geste: string; cle: string }
  | { type: 'tranche'; choix: number }
  | { type: 'repris'; general: General }

export interface Avancee {
  etapeFinie: boolean
  finie: boolean
  note: string | null // message court pour le joueur (« Celui-ci vient plus tard »)
}

/** Ce qu'il faut montrer dans le monde pour l'étape en cours. La vue choisit l'élément le plus proche. */
export type Repere =
  | { type: 'voix' }
  | { type: 'souvenir'; id: string }
  | { type: 'graines'; comp: string | null }
  | { type: 'zone'; comp: string }
  | { type: 'portail'; agent: string }
  | { type: 'nids'; comp: string | null; espece: Espece | null }
  | { type: 'heraut'; id: string }
  | { type: 'arene' } // la cloche de défi, dans l'arène

/** Tout ce que le générateur a le droit de savoir. */
export interface Contexte {
  agent: string
  graphe: BrainGraph
  autres: { agent: string; graphe: BrainGraph | null }[] // null : pas encore chargé
  faites: ReadonlySet<string> // identifiants des quêtes terminées
  actives: readonly QueteActive[]
  eveilles: ReadonlySet<string>
  lus: ReadonlySet<string>
  nids: readonly Nid[] // créatures posées dans ce cerveau : une quête ne vise que celles qui existent
  herauts: readonly Poste[] // hérauts debout en ce moment dans ce cerveau
  generaux: Readonly<Partial<Record<General, string>>> // où vit chaque général
  repris: readonly General[] // ceux que l'on a déjà repris à Higgs
  niveau: number
  maintenant: number // ms
  arrivees?: readonly string[] // souvenirs arrivés depuis la dernière visite, sans quête encore
  saga?: number // dernière chronique acceptée dans ce cerveau (ms)
}

/* ── créatures ── */
export type Espece = 'brumelle' | 'mirage' | 'ronce' | 'fievre'

/** Souvenir posé dans le monde, réduit à ce qui sert à placer les nids. */
export interface SouvenirPose { id: string; x: number; z: number; comp: string; isole: boolean; confiance: number; importance: number; ts: string }

export interface Nid {
  id: string
  x: number
  z: number
  comp: string
  espece: Espece
  nombre: number
  garde: string | null // souvenir voilé tant que le nid n'est pas vidé
}

/* ── hérauts de Higgs : entre les créatures et les généraux, des guerriers qui portent un équipement légendaire ── */
export type Heraut = 'bretteur' | 'bourreau' | 'chantre'
/** Un héraut posté dans un monde. */
export interface Poste { id: string; heraut: Heraut; nom: string; x: number; z: number; comp: string; ombre?: Ombre }

/* ── généraux de Higgs : une faculté de Mike chacun, retournée contre lui ── */
export type General = 'tocsin' | 'dilemme' | 'savant' | 'prophete' | 'maitre' | 'oeil' | 'boucle' | 'fossoyeur' | 'egareur'
/** Ce qu'un général rend quand on le reprend : un geste de plus, pour toujours. */
export type Don = 'onde'
/** Tout ce qui peut frapper le joueur. */
export type Adversaire = Espece | Heraut | General

/** Un coup qui arrive sur le joueur. (x, z) : d'où il vient. */
export interface CoupRecu {
  degats: number
  x: number
  z: number
  de: Adversaire
  parable: boolean // un coup annoncé par un éclat blanc se pare ; les autres s'esquivent
  lance?: number // projette en l'air, à cette vitesse (m/s)
}
/** Ce que le joueur a fait du coup : `rien` = il était déjà hors d'atteinte (chute, répit, panneau ouvert). */
export type Reaction = 'rien' | 'esquive' | 'pare' | 'garde' | 'touche'

/** Le joueur vu par les créatures. */
export interface Proie {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly intouchable: boolean // esquive, panneau ouvert ou retour au portail
  recevoir(c: CoupRecu): Reaction
}

/** Altérations : chaque pouvoir pose la sienne. Deux altérations différentes sur le même ennemi se fondent en une fusion. */
export type Element = 'brulure' | 'givre' | 'foudre'
export type Fusion = 'thermique' | 'embrasement' | 'fracas'
/** Ce que porte un coup du joueur, quelle que soit la façon dont il arrive. */
export interface Choc {
  lectureMaitre?: { id: number; geste: 'frappe' | 'feinte' | 'contre' }
  degats: number
  recul: number
  etourdit: number
  rupture: number
  arme: TypeArme | null // null : ni lame, ni bâton, ni arbalète (onde, éclat…), donc sans faiblesse à exploiter
  element: Element | null
  grace?: boolean // coup de grâce : il ne se donne qu'une fois par chute
}
/** Coup porté en arc de cercle devant le joueur (demiAngle = π : tout autour). */
export interface Coup extends Choc { x: number; y: number; z: number; cap: number; portee: number; demiAngle: number }
export interface Touche {
  id: number
  espece: Adversaire
  x: number
  y: number
  z: number
  degats: number
  mort: boolean
  fort: boolean // point faible, ou ennemi à genoux
  faible: boolean // l'arme est celle que cet ennemi craint
  fusion: Fusion | null
}
/** Ce que le joueur vise. */
export interface Visee {
  id: number
  espece: Adversaire
  x: number
  y: number
  z: number
  haut: number
  rayon: number
  vie: number
  vieMax: number
  rupture: number // 0 à 1, -1 si elle n'a pas de sens
  achevable: boolean // à genoux, et le coup de grâce n'a pas encore été donné
  element: Element | null
  faible: TypeArme | null // arme qu'il craint
}
/** Ce que les armes du joueur peuvent atteindre : les créatures, les hérauts, et le général quand il y en a un. */
export interface Cibles {
  viser(x: number, z: number, cap: number, portee: number, demiAngle: number, oeil?: number | null): Visee | null
  suivre(id: number): Visee | null
  frapper(c: Coup): Touche[]
  percuter(x: number, y: number, z: number, rayon: number, c: Choc, dejaVus?: Set<number>): Touche[]
  /** Ennemi à genoux à portée d'un coup de grâce. */
  achever(x: number, z: number, portee: number): Visee | null
  /** Tout ce qui peut être touché à moins de `portee` mètres. Chaque objet est neuf : on peut le garder. */
  autour(x: number, z: number, portee: number): Visee[]
}

/* ── armes et pièces légendaires ── */
export type TypeArme = 'lame' | 'baton' | 'arbalete'
export type Legendaire =
  | 'contretemps' | 'derniereVersion' // lames
  | 'murmure' | 'longueNuit' // bâtons
  | 'pointFinal' | 'centReponses' // arbalètes
  | 'coeurFievre' | 'sablier' | 'pageArrachee' | 'filAriane' | 'masqueSansNom' | 'gourde' // reliques
/** Ce que le joueur porte : une pièce par arme, deux reliques. */
export interface Equipement { lame: Legendaire | null; baton: Legendaire | null; arbalete: Legendaire | null; reliques: Legendaire[] }
