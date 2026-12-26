/* Règles chiffrées du mode Aventure : tout l'équilibrage tient dans ce fichier.
   Fonctions pures, testées par `npm test`. Distances en mètres, durées en secondes. */
import type { Element, Espece, Fusion, Heraut, TypeArme } from './types.ts'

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
/** Parade : pendant `parfaite` secondes elle renvoie le coup, ensuite elle n'en garde que la part `amorti`. */
export const PARADE = { parfaite: 0.2, duree: 0.58, amorti: 0.4, pause: 0.2, etourdit: 1.7, rupture: 30, influx: 8, recul: 5 }
/** Esquive parfaite : frôler un coup ralentit le monde un instant, et le coup suivant porte plus fort. */
export const FROLE = { duree: 0.95, vitesse: 0.26, contre: 2.6, force: 1.7, influx: 10 }
/** Sève : trois soins, rendus aux portails. `effet` : instant où la gorgée agit. */
export const SEVE = { max: 3, part: 0.45, duree: 1.1, effet: 0.62 }
/** Jauge de rupture des ennemis coriaces : elle se remplit sous les coups, retombe si on les laisse souffler. Pleine, ils tombent à genoux. */
export const RUPTURE = { repit: 3.5, baisse: 8 }
/** L'Onde : frapper en l'air fait retomber sur place ; le choc grandit avec la hauteur de chute. */
export const ONDE = { vitesse: 26, portee: 4.2, degats: 24, recul: 5, etourdit: 0.6, rupture: 12, hauteurPleine: 4, pause: 0.5 }

/** Coup de grâce : sur un ennemi à genoux, la touche de parade l'achève. Rien ne peut vous toucher pendant ce temps. */
export const GRACE = { portee: 3.4, duree: 1.05, impact: 0.52, degats: 64, vie: 0.08, influx: 20, lent: 0.4 }
/** Relais : changer d'arme juste après avoir touché lance aussitôt une attaque de la nouvelle arme. */
export const RELAIS = { fenetre: 0.75, pause: 2.2, force: 1.4, rupture: 8 }
/** Élan : il monte quand on varie les coups, pare et esquive au dernier moment ; un coup reçu le fait tomber.
    Trois paliers renforcent les dégâts et l'influx. Plein, il se dépense en un Éveil. */
export const ELAN = {
  max: 100, paliers: [30, 65, 100], degats: [0, 0.08, 0.16, 0.25], influx: [1, 1.2, 1.4, 1.7],
  repos: 4, baisse: 8, // délai sans action avant qu'il retombe, puis perte par seconde
  coup: 3, varie: 5, pouvoir: 7, parade: 18, frole: 14, relais: 10, fusion: 12, mort: 6, grace: 18, perte: 30,
}
export const palier = (v: number) => ELAN.paliers.filter(p => v >= p).length
/** Éveil : quelques secondes où tout va plus vite et plus fort. `vie` : part de vie rendue par coup porté. */
export const EVEIL = { duree: 8, degats: 1.35, vitesse: 1.2, parade: 1.6, vie: 0.015, souffle: { portee: 4.5, degats: 16, recul: 7, etourdit: 0.9, rupture: 14 } }

/* ── altérations et fusions ── */
export const ALTERATIONS: Record<Element, { nom: string; duree: number }> = { brulure: { nom: 'Brûlure', duree: 4 }, givre: { nom: 'Givre', duree: 4.5 }, foudre: { nom: 'Foudre', duree: 3.2 } }
export const BRULURE = { part: 0.16, tic: 0.5 } // part du coup perdue chaque seconde, et intervalle entre deux pertes
export const GIVRE = 0.55 // vitesse d'un ennemi givré
export const FOUDRE = { portee: 5.5, part: 0.4 } // un arc touche les ennemis voisins
/** Fusion de deux altérations. `degats` : part du coup qui la déclenche ; `rayon` 0 : seule la cible est touchée. */
export const FUSIONS: Record<Fusion, { nom: string; de: [Element, Element]; degats: number; rayon: number; rupture: number; etourdit: number }> = {
  thermique: { nom: 'Choc thermique', de: ['brulure', 'givre'], degats: 1.3, rayon: 0, rupture: 22, etourdit: 0.3 },
  embrasement: { nom: 'Embrasement', de: ['brulure', 'foudre'], degats: 0.9, rayon: 4.5, rupture: 10, etourdit: 0.5 },
  fracas: { nom: 'Fracas', de: ['givre', 'foudre'], degats: 0.5, rayon: 0, rupture: 32, etourdit: 1.6 },
}
/** Chaque ennemi craint une arme. */
export const FAIBLESSE = { degats: 1.25, rupture: 1.3 }

/* ── armes : `frappes` = enchaînement du coup simple, `pouvoir` = attaque qui coûte de l'influx ── */
export interface RegleArme {
  nom: string
  frappes: { degats: number; duree: number; impact: number; portee: number; demiAngle: number; recul: number; rupture: number }[]
  pouvoir: { nom: string; degats: number; duree: number; impact: number; portee: number; demiAngle: number; recul: number; cout: number; etourdit: number; rupture: number; element: Element }
  projectile?: { vitesse: number; rayon: number; portee: number }
}
export const ARMES: Record<TypeArme, RegleArme> = {
  lame: {
    nom: 'Lame d’influx',
    frappes: [
      { degats: 12, duree: 0.42, impact: 0.18, portee: 2.7, demiAngle: 1.15, recul: 1.6, rupture: 4 },
      { degats: 13, duree: 0.42, impact: 0.18, portee: 2.7, demiAngle: 1.15, recul: 1.6, rupture: 4 },
      { degats: 21, duree: 0.58, impact: 0.27, portee: 3.0, demiAngle: 0.9, recul: 3.4, rupture: 8 },
    ],
    pouvoir: { nom: 'Tourbillon', degats: 30, duree: 0.8, impact: 0.32, portee: 3.6, demiAngle: Math.PI, recul: 5, cout: 24, etourdit: 0.5, rupture: 14, element: 'foudre' },
  },
  baton: {
    nom: 'Bâton de sève',
    frappes: [{ degats: 11, duree: 0.5, impact: 0.24, portee: 24, demiAngle: 0, recul: 1.2, rupture: 3 }],
    pouvoir: { nom: 'Floraison', degats: 26, duree: 0.95, impact: 0.45, portee: 6.5, demiAngle: Math.PI, recul: 6, cout: 30, etourdit: 1.1, rupture: 16, element: 'givre' },
    projectile: { vitesse: 24, rayon: 0.55, portee: 26 },
  },
  arbalete: {
    nom: 'Arbalète synaptique',
    frappes: [{ degats: 19, duree: 0.78, impact: 0.12, portee: 46, demiAngle: 0, recul: 2.2, rupture: 5 }],
    pouvoir: { nom: 'Trait perçant', degats: 44, duree: 1, impact: 0.36, portee: 60, demiAngle: 0, recul: 4, cout: 26, etourdit: 0.4, rupture: 15, element: 'brulure' },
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
  faible: TypeArme // arme qu'elle craint
}
export const ESPECES: Record<Espece, RegleEspece> = {
  brumelle: { nom: 'Brumelle', vie: 24, degats: 6, vitesse: 4.6, rayon: 0.45, vue: 14, portee: 1.7, annonce: 0.45, repos: 1.1, xp: 8, faible: 'baton' },
  mirage: { nom: 'Mirage', vie: 40, degats: 9, vitesse: 3.2, rayon: 0.6, vue: 22, portee: 15, annonce: 0.7, repos: 1.9, xp: 16, faible: 'arbalete' },
  ronce: { nom: 'Ronce', vie: 75, degats: 13, vitesse: 5.4, rayon: 0.8, vue: 16, portee: 6.5, annonce: 0.75, repos: 1.6, xp: 22, faible: 'lame' },
  fievre: { nom: 'Fièvre', vie: 170, degats: 22, vitesse: 2.6, rayon: 1.3, vue: 20, portee: 4.2, annonce: 1.05, repos: 2, xp: 48, faible: 'baton' },
}
/** Les créatures suivent le niveau du joueur, nettement moins vite que lui : progresser se sent. */
export const vieCreature = (e: Espece, n: number) => Math.round(ESPECES[e].vie * (1 + 0.045 * (n - 1)))
export const degatsCreature = (e: Espece, n: number) => Math.round(ESPECES[e].degats * (1 + 0.075 * (n - 1)))
/** Créatures qui ont une jauge de rupture : contenance, durée à genoux, dégâts multipliés pendant ce temps. */
export const CORIACES: Partial<Record<Espece, { jauge: number; duree: number; fort: number }>> = { fievre: { jauge: 58, duree: 3.6, fort: 1.7 } }

/* ── hérauts ── */
/** Entre la Fièvre et un général : une à deux minutes de duel. `genou` : durée à terre ; `fort` : dégâts multipliés pendant ce temps. */
export interface RegleHeraut { vie: number; degats: number; rupture: number; genou: number; fort: number; vitesse: number; taille: number; faible: TypeArme }
export const HERAUTS: Record<Heraut, RegleHeraut> = {
  bretteur: { vie: 2000, degats: 13, rupture: 150, genou: 3.4, fort: 1.7, vitesse: 4.6, taille: 1.32, faible: 'lame' },
  bourreau: { vie: 2400, degats: 20, rupture: 170, genou: 3.8, fort: 1.8, vitesse: 2.9, taille: 1.62, faible: 'baton' },
  chantre: { vie: 1550, degats: 13, rupture: 115, genou: 3.4, fort: 1.7, vitesse: 3.2, taille: 1.38, faible: 'arbalete' },
}
export const HERAUT = { niveauMin: 2, vue: 13, laisse: 32, laisseOmbre: 52, revient: 8 * 3600e3, durcit: 1.15, phase: 0.5 } // `revient` : délai réel avant qu'un héraut vaincu reprenne son poste (ms) ; `phase` : part de vie où il s'emporte
export const niveauHeraut = (joueur: number) => Math.max(HERAUT.niveauMin, joueur)
/** Un héraut vaut à peu près un cinquième de niveau. */
export const xpHeraut = (n: number) => Math.round((xpPour(Math.min(n, NIVEAU_MAX - 1)) * 0.2) / 10) * 10

/* ── généraux ── */
/** Le Tocsin. Il suit le niveau du joueur, sans descendre sous `niveauMin` : venir trop tôt se sent.
    `marche` : hauteur à franchir pour passer un anneau de choc ; `mult` : part des dégâts reçus selon l'endroit touché. */
export const TOCSIN = {
  niveauMin: 4,
  vie: 2100,
  rupture: 120, // contenance de la jauge ; elle gagne `durcit` à chaque chute
  durcit: 1.18,
  genou: { chute: 0.55, duree: 4.8, releve: 1.0, fort: 2 },
  seuils: [0.66, 0.32], // part de vie où commencent les phases 2 et 3
  degats: { anneau: 12, ecrasement: 24, balayage: 20, geyser: 17, lave: 11 },
  mult: { main: 0.8, mainPlantee: 1.25, cloche: 1.15, corps: 0.3, casque: 0.55 },
  anneau: { vitesse: [11, 12.5, 14], epais: 0.55, marche: 0.72 },
  arene: { lac: 8.5, rayon: 22, bord: 29, pente: 0.055, sol: 3.1 }, // lac, terrasse et rebord, en mètres ; la terrasse monte doucement vers le bord
  lave: [2.3, 3.32, 3.44], // niveau de la lave à chaque phase : en montant, elle mange la terrasse
}
export const niveauGeneral = (joueur: number) => Math.max(TOCSIN.niveauMin, joueur)
export const vieGeneral = (base: number, n: number) => Math.round(base * (1 + 0.065 * (n - 1)))
export const degatsGeneral = (base: number, n: number) => Math.round(base * (1 + 0.075 * (n - 1)))
/** Reprendre un général fait presque monter d'un niveau, quel que soit le moment où l'on vient. */
export const xpGeneral = (n: number) => Math.round((xpPour(Math.min(n, NIVEAU_MAX - 1)) * 0.75) / 10) * 10
