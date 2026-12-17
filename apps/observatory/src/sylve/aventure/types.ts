/* Contrats du mode Aventure, partagés par tous ses modules.
   Uniquement des types : ce fichier disparaît à la compilation et se lit aussi depuis les tests Node. */
import type { BrainGraph } from '../../api'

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
  niveau: number
  maintenant: number // ms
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

/** Le joueur vu par les créatures. */
export interface Proie {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly intouchable: boolean // esquive, panneau ouvert ou retour au portail
  blesser(degats: number, x: number, z: number, espece: Espece): void
}

/** Coup porté en arc de cercle devant le joueur (demiAngle = π : tout autour). */
export interface Coup { x: number; y: number; z: number; cap: number; portee: number; demiAngle: number; degats: number; recul: number; etourdit: number }
export interface Touche { id: number; espece: Espece; x: number; y: number; z: number; degats: number; mort: boolean }

/* ── armes ── */
export type TypeArme = 'lame' | 'baton' | 'arbalete'
