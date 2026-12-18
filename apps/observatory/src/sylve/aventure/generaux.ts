/* Les neuf généraux de Higgs : qui ils sont, et dans quel cerveau chacun s'est installé.
   Module pur : la place se calcule sur les volumes par zone, sans hasard, puis se fixe dans la sauvegarde au début de la partie. */
import { TOCSIN } from './regles.ts'
import type { Don, General } from './types.ts'

export interface FicheGeneral {
  nom: string
  titre: string // la faculté de Mike, et ce que Higgs en a fait
  zone: string // compartiment où il règne
  pret: boolean // son combat existe déjà ; les autres attendent leur lot
  don: Don | null
}
export const GENERAUX: Record<General, FicheGeneral> = {
  tocsin: { nom: 'Le Tocsin', titre: 'La vigilance, devenue panique', zone: 'alertes', pret: true, don: 'onde' },
  dilemme: { nom: 'Le Dilemme', titre: 'Le jugement, devenu paralysie', zone: 'decisions', pret: false, don: null },
  savant: { nom: 'Le Savant Creux', titre: 'La connaissance, devenue bavardage', zone: 'savoirs', pret: false, don: null },
  maitre: { nom: 'Le Maître d’Armes', titre: 'Le geste, devenu mécanique', zone: 'savoir_faire', pret: false, don: null },
  oeil: { nom: 'L’Œil', titre: 'L’attention, devenue surveillance', zone: 'observations', pret: false, don: null },
  boucle: { nom: 'La Boucle', titre: 'Le souvenir, devenu rumination', zone: 'episodes', pret: false, don: null },
  fossoyeur: { nom: 'Le Fossoyeur', titre: 'Le sommeil, devenu oubli', zone: 'archives', pret: false, don: null },
  egareur: { nom: 'L’Égareur', titre: 'Le sens de l’orientation, devenu perte', zone: 'environnement', pret: false, don: null },
  prophete: { nom: 'Le Faux Prophète', titre: 'La confiance, devenue mensonge', zone: 'croyances', pret: false, don: null },
}
export const NB_GENERAUX = Object.keys(GENERAUX).length

/** Ce que chaque don change, dit au joueur. */
export const DONS: Record<Don, { nom: string; effet: string }> = {
  onde: { nom: 'L’Onde', effet: 'Frapper en plein saut vous fait retomber avec un choc qui repousse tout autour de vous' },
}

/** Un cerveau, réduit à ce que la règle regarde. */
export interface CerveauPese { agent: string; total: number; zones: Readonly<Record<string, number>> }
export type Places = Partial<Record<General, string>>

const TAILLE_MIN = 40 // en dessous, un cerveau est un hameau : aucun général ne s'y installe
const ZONE_MIN = 3 // souvenirs qu'il faut dans la zone pour qu'elle existe vraiment
// la place du Faux Prophète dépend de l'histoire, pas des volumes : il n'est pas réparti ici
const REPARTIS: General[] = (Object.keys(GENERAUX) as General[]).filter(g => g !== 'prophete')

/** Place chaque général là où sa zone pèse le plus par rapport aux autres cerveaux, en les répartissant.
    Les places déjà fixées sont gardées tant que le cerveau existe : un cerveau qui grossit ne déplace personne en cours de partie. */
export function placerGeneraux(cerveaux: readonly CerveauPese[], deja: Places = {}): Places {
  const places: Places = {}
  const present = (a: string | undefined) => a !== undefined && cerveaux.some(c => c.agent === a && c.total > 0)
  for (const g of Object.keys(GENERAUX) as General[]) if (present(deja[g])) places[g] = deja[g]
  const reste = REPARTIS.filter(g => !places[g])
  if (!reste.length) return places
  // du plus gros au plus petit, à égalité par nom : l'ordre de la liste reçue ne compte pas
  const tries = cerveaux.filter(c => c.total > 0).sort((a, b) => b.total - a.total || (a.agent < b.agent ? -1 : 1))
  const grands = tries.filter(c => c.total >= TAILLE_MIN), lieux = grands.length ? grands : tries.slice(0, 1)
  if (!lieux.length) return places

  const part = (c: CerveauPese, zone: string) => (c.zones[zone] ?? 0) / c.total
  const moyenne = new Map(reste.map(g => [g, lieux.reduce((s, c) => s + part(c, GENERAUX[g].zone), 0) / lieux.length]))
  /** Intérêt d'un cerveau pour un général : 1 = sa zone y pèse autant qu'ailleurs. */
  const interet = (c: CerveauPese, g: General) => ((c.zones[GENERAUX[g].zone] ?? 0) < ZONE_MIN ? -4 : part(c, GENERAUX[g].zone) / Math.max(1e-6, moyenne.get(g)!))
  const plafond = Math.ceil(REPARTIS.length / lieux.length)

  // meilleure répartition exacte : pour chaque cerveau on essaie tous les groupes de généraux encore libres.
  // meilleur[m] = meilleure note quand l'ensemble m est placé ; un cerveau laissé vide coûte, sans être interdit.
  const n = reste.length, plein = (1 << n) - 1
  let meilleur = new Float64Array(plein + 1).fill(-Infinity)
  meilleur[0] = 0
  const choix: Int32Array[] = []
  const bits = (m: number) => { let k = 0; for (; m; m &= m - 1) k++; return k }
  for (const c of lieux) {
    const occupe = Object.values(places).filter(a => a === c.agent).length, libre = Math.max(0, plafond - occupe)
    const notes = reste.map(g => interet(c, g)), suite = new Float64Array(plein + 1).fill(-Infinity), pris = new Int32Array(plein + 1)
    for (let m = 0; m <= plein; m++) {
      // `s` parcourt tous les sous-ensembles de m, l'ensemble vide compris
      for (let s = m; ; s = (s - 1) & m) {
        if (bits(s) <= libre && meilleur[m ^ s] > -Infinity) {
          let note = meilleur[m ^ s] - (s || occupe ? 0 : 2)
          for (let i = 0; i < n; i++) if (s & (1 << i)) note += notes[i]
          if (note > suite[m] + 1e-9) { suite[m] = note; pris[m] = s }
        }
        if (!s) break
      }
    }
    meilleur = suite
    choix.push(pris)
  }
  // remonte les choix, du dernier cerveau au premier
  let m = plein
  if (meilleur[m] === -Infinity) return places // places fixées trop serrées : mieux vaut un général absent qu'une partie bloquée
  for (let i = lieux.length - 1; i >= 0; i--) {
    const s = choix[i][m]
    reste.forEach((g, k) => { if (s & (1 << k)) places[g] = lieux[i].agent })
    m ^= s
  }
  return places
}

/** Général qui règne sur ce cerveau, prêt à combattre. */
export const generalDe = (agent: string, places: Places): General | null => (Object.keys(places) as General[]).find(g => places[g] === agent && GENERAUX[g].pret) ?? null

/** Phase du Tocsin (1, 2 ou 3) selon la part de vie restante. */
export function phaseTocsin(partVie: number): 1 | 2 | 3 {
  if (partVie <= TOCSIN.seuils[1]) return 3
  if (partVie <= TOCSIN.seuils[0]) return 2
  return 1
}

/** Multiplicateur de dégâts selon la partie du Tocsin touchée. */
export function multZoneTocsin(partie: 'corps' | 'casque' | 'cloche' | 'main', ouverte: boolean, plantee: boolean) {
  if (partie === 'main') return plantee ? TOCSIN.mult.mainPlantee : TOCSIN.mult.main
  if (partie === 'cloche') return ouverte ? TOCSIN.mult.cloche : TOCSIN.mult.corps
  return TOCSIN.mult[partie]
}
