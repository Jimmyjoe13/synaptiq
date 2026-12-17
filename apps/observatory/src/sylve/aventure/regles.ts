/* Règles chiffrées du mode Aventure : tout l'équilibrage tient dans ce fichier.
   Fonctions pures, testées par `npm test`. Distances en mètres, durées en secondes. */
import type { Espece, TypeArme } from './types.ts'

export const NIVEAU_MAX = 30

/** Expérience à gagner pour passer du niveau n au suivant. */
export const xpPour = (n: number) => Math.round(8 * Math.pow(n, 1.45)) * 10

/** Niveau atteint, et avancée dans ce niveau. Au maximum, la barre reste pleine. */
export function niveauDe(xp: number) {
  let niveau = 1, reste = Math.max(0, xp)
  while (niveau < NIVEAU_MAX && reste >= xpPour(niveau)) reste -= xpPour(niveau++)
  const sur = xpPour(niveau)
  return { niveau, dans: niveau === NIVEAU_MAX ? sur : reste, sur }
}

/** Expérience des gestes d'exploration. Lire un souvenir important rapporte davantage. */
export const XP = {
  lire: (importance: number) => Math.round(6 + 14 * importance),
  eveiller: 14,
  rattacher: 24,
  glisser: 1,
  zone: 40,
  cerveau: 80,
  nid: 20, // nid vidé : le souvenir qu'il voilait redevient lisible
  sansFaute: 0.25, // part ajoutée à la récompense d'une quête menée sans erreur
}

/* ── joueur ── */
export const vieMax = (n: number) => 100 + 12 * (n - 1)
export const influxMax = (n: number) => 60 + 4 * (n - 1)
export const puissance = (n: number) => 1 + 0.07 * (n - 1) // multiplie les dégâts des armes
export const REGEN = { vie: 5, influx: 9, influxCombat: 4.5, repos: 5 } // par seconde ; `repos` = délai sans coup avant de reprendre vie
/** Visée : hauteur du corps que l'on vise (part de sa taille), et crête qu'un tir peut raser. Ce que l'on peut verrouiller, on peut le toucher. */
export const VISEE = { haut: 0.65, rase: 0.35 }
export const ESQUIVE = { duree: 0.42, intouchable: 0.3, distance: 4.6, cout: 12, pause: 0.12 }

/* ── armes : `frappes` = enchaînement du coup simple, `pouvoir` = attaque qui coûte de l'influx ── */
export interface RegleArme {
  nom: string
  frappes: { degats: number; duree: number; impact: number; portee: number; demiAngle: number; recul: number }[]
  pouvoir: { nom: string; degats: number; duree: number; impact: number; portee: number; demiAngle: number; recul: number; cout: number; etourdit: number }
  projectile?: { vitesse: number; rayon: number; portee: number }
}
export const ARMES: Record<TypeArme, RegleArme> = {
  lame: {
    nom: 'Lame d’influx',
    frappes: [
      { degats: 12, duree: 0.42, impact: 0.18, portee: 2.7, demiAngle: 1.15, recul: 1.6 },
      { degats: 13, duree: 0.42, impact: 0.18, portee: 2.7, demiAngle: 1.15, recul: 1.6 },
      { degats: 21, duree: 0.58, impact: 0.27, portee: 3.0, demiAngle: 0.9, recul: 3.4 },
    ],
    pouvoir: { nom: 'Tourbillon', degats: 30, duree: 0.8, impact: 0.32, portee: 3.6, demiAngle: Math.PI, recul: 5, cout: 24, etourdit: 0.5 },
  },
  baton: {
    nom: 'Bâton de sève',
    frappes: [{ degats: 11, duree: 0.5, impact: 0.24, portee: 24, demiAngle: 0, recul: 1.2 }],
    pouvoir: { nom: 'Floraison', degats: 26, duree: 0.95, impact: 0.45, portee: 6.5, demiAngle: Math.PI, recul: 6, cout: 30, etourdit: 1.1 },
    projectile: { vitesse: 24, rayon: 0.55, portee: 26 },
  },
  arbalete: {
    nom: 'Arbalète synaptique',
    frappes: [{ degats: 19, duree: 0.78, impact: 0.12, portee: 46, demiAngle: 0, recul: 2.2 }],
    pouvoir: { nom: 'Trait perçant', degats: 44, duree: 1, impact: 0.36, portee: 60, demiAngle: 0, recul: 4, cout: 26, etourdit: 0.4 },
    projectile: { vitesse: 52, rayon: 0.35, portee: 60 },
  },
}

/** Ordre des touches 1, 2 et 3. */
export const ORDRE_ARMES = Object.keys(ARMES) as TypeArme[]

/* ── créatures ── */
export interface RegleEspece {
  nom: string
  vie: number
  degats: number
  vitesse: number
  rayon: number // encombrement au sol
  vue: number // distance d'éveil
  portee: number // distance d'attaque
  annonce: number // préparation visible avant le coup : le temps d'esquiver
  repos: number // pause après une attaque
  xp: number
}
export const ESPECES: Record<Espece, RegleEspece> = {
  brumelle: { nom: 'Brumelle', vie: 24, degats: 6, vitesse: 4.6, rayon: 0.45, vue: 14, portee: 1.7, annonce: 0.45, repos: 1.1, xp: 8 },
  mirage: { nom: 'Mirage', vie: 40, degats: 9, vitesse: 3.2, rayon: 0.6, vue: 22, portee: 15, annonce: 0.7, repos: 1.9, xp: 16 },
  ronce: { nom: 'Ronce', vie: 75, degats: 13, vitesse: 5.4, rayon: 0.8, vue: 16, portee: 6.5, annonce: 0.75, repos: 1.6, xp: 22 },
  fievre: { nom: 'Fièvre', vie: 170, degats: 22, vitesse: 2.6, rayon: 1.3, vue: 20, portee: 4.2, annonce: 1.05, repos: 2, xp: 48 },
}
/** Les créatures suivent le niveau du joueur, un peu moins vite que lui : progresser se sent. */
export const vieCreature = (e: Espece, n: number) => Math.round(ESPECES[e].vie * (1 + 0.065 * (n - 1)))
export const degatsCreature = (e: Espece, n: number) => Math.round(ESPECES[e].degats * (1 + 0.075 * (n - 1)))
