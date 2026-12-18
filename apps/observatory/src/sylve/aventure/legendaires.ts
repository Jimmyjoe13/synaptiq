/* Les pièces légendaires que portent les hérauts. Chacune change une règle du combat au lieu d'ajouter un simple chiffre.
   Module pur : ce fichier dit ce qu'elles sont et qui les lâche ; leurs effets sont appliqués dans combat.ts. */
import type { Equipement, Heraut, Legendaire, TypeArme } from './types.ts'

export interface FicheLegendaire {
  nom: string
  sorte: TypeArme | 'relique'
  effet: string // ce qu'elle change, dit au joueur
  memoire: string // à quoi elle tenait chez Mike
}
export const LEGENDAIRES: Record<Legendaire, FicheLegendaire> = {
  contretemps: { nom: 'Contretemps', sorte: 'lame', effet: 'Une parade parfaite déclenche trois entailles fantômes sur l’assaillant', memoire: 'La réplique qui vous venait toujours dans l’escalier, une fois la porte fermée.' },
  derniereVersion: { nom: 'La Dernière Version', sorte: 'lame', effet: 'Le troisième coup de l’enchaînement lance une onde tranchante qui traverse tout', memoire: 'finale, finale_2, finale_vraie. Celle-ci était la bonne.' },
  murmure: { nom: 'Murmure', sorte: 'baton', effet: 'Chaque orbe qui touche se divise en deux, vers d’autres ennemis', memoire: 'Les idées qui en appelaient d’autres, tard le soir, quand plus personne n’écoutait.' },
  longueNuit: { nom: 'Longue Nuit', sorte: 'baton', effet: 'Un orbe sur trois givre sa cible. Frapper un ennemi givré rend de l’influx', memoire: 'L’hiver où le chauffage est tombé en panne et où vous avez codé en manteau.' },
  pointFinal: { nom: 'Point Final', sorte: 'arbalete', effet: 'Le premier carreau tiré après une esquive frappe presque deux fois plus fort et brûle', memoire: 'Le dernier message d’une longue discussion. Vous n’avez jamais regretté de l’avoir envoyé.' },
  centReponses: { nom: 'Cent Réponses', sorte: 'arbalete', effet: 'Tire trois carreaux à la fois, en éventail', memoire: 'Une seule question, et cette machine qui ne savait pas s’arrêter de répondre.' },
  coeurFievre: { nom: 'Cœur de Fièvre', sorte: 'relique', effet: 'Sous un tiers de votre vie, tous vos coups brûlent et vous soignent', memoire: 'Cette semaine de grippe où vous avez tout de même livré.' },
  sablier: { nom: 'Sablier Fêlé', sorte: 'relique', effet: 'Le ralenti d’une esquive parfaite dure presque deux fois plus longtemps', memoire: 'Le temps ne s’arrêtait que pour les bugs les plus intéressants.' },
  pageArrachee: { nom: 'Page Arrachée', sorte: 'relique', effet: 'Le coup qui devait vous abattre vous laisse debout, une fois toutes les deux minutes', memoire: 'La seule note que vous n’avez pas réussi à jeter.' },
  filAriane: { nom: 'Fil d’Ariane', sorte: 'relique', effet: 'Les attaques de relais n’ont plus de délai et portent la foudre', memoire: 'Trente onglets ouverts, et vous saviez toujours lequel était le premier.' },
  masqueSansNom: { nom: 'Masque sans Nom', sorte: 'relique', effet: 'Vous entrez en combat avec un palier d’élan, et il retombe deux fois moins vite', memoire: 'Le pseudonyme de vos seize ans. Lui n’avait peur de rien.' },
  gourde: { nom: 'Gourde du Veilleur', sorte: 'relique', effet: 'Une gorgée de sève de plus, et boire ne vous ralentit plus', memoire: 'Elle a connu plus de nuits blanches que vous.' },
}
export const NB_LEGENDAIRES = Object.keys(LEGENDAIRES).length
export const PIECE_MAX = 5 // niveau le plus haut d'une pièce
export const NB_RELIQUES = 2

/** Ce que chaque héraut peut lâcher. */
export const BUTIN: Record<Heraut, readonly Legendaire[]> = {
  bretteur: ['contretemps', 'pointFinal', 'sablier', 'filAriane'],
  bourreau: ['derniereVersion', 'coeurFievre', 'pageArrachee', 'masqueSansNom'],
  chantre: ['murmure', 'longueNuit', 'centReponses', 'gourde'],
}

/** Niveau de chaque pièce possédée. */
export type Pieces = Partial<Record<Legendaire, number>>
export interface Butin { piece: Legendaire; niveau: number; neuve: boolean }

/** Pièce lâchée par un héraut : d'abord celles que l'on n'a pas, puis celles que l'on peut encore renforcer. null : tout est au maximum. */
export function lacher(h: Heraut, pieces: Pieces, alea: () => number = Math.random): Butin | null {
  const l = BUTIN[h], choisir = (c: readonly Legendaire[]) => c[Math.min(c.length - 1, Math.floor(alea() * c.length))]
  const neuves = l.filter(p => !pieces[p])
  if (neuves.length) return { piece: choisir(neuves), niveau: 1, neuve: true }
  const bas = Math.min(...l.map(p => pieces[p]!))
  if (bas >= PIECE_MAX) return null
  const piece = choisir(l.filter(p => pieces[p] === bas))
  return { piece, niveau: bas + 1, neuve: false }
}

export const nu = (): Equipement => ({ lame: null, baton: null, arbalete: null, reliques: [] })
export const porte = (e: Equipement, p: Legendaire) => { const s = LEGENDAIRES[p].sorte; return s === 'relique' ? e.reliques.includes(p) : e[s] === p }
/** Équipe une pièce, ou la retire si elle est déjà portée. Une troisième relique chasse la plus ancienne. */
export function equiper(e: Equipement, p: Legendaire): Equipement {
  const s = LEGENDAIRES[p].sorte, deja = porte(e, p)
  if (s !== 'relique') return { ...e, [s]: deja ? null : p }
  const r = e.reliques.filter(x => x !== p)
  return { ...e, reliques: deja ? r : [...r, p].slice(-NB_RELIQUES) }
}

/** Part de dégâts ajoutée par l'arme légendaire portée. */
export const bonusArme = (e: Equipement, a: TypeArme, pieces: Pieces) => { const p = e[a]; return p && pieces[p] ? 0.1 + 0.06 * (pieces[p]! - 1) : 0 }
/** Part de vie ajoutée par les reliques portées. */
export const bonusVie = (e: Equipement, pieces: Pieces) => e.reliques.reduce((s, p) => s + 0.03 * (pieces[p] ?? 0), 0)
/** Ce que le niveau d'une pièce apporte, dit au joueur. */
export const apport = (p: Legendaire, niveau: number) => (LEGENDAIRES[p].sorte === 'relique' ? `+${3 * niveau} % de vie` : `+${10 + 6 * (niveau - 1)} % de dégâts`)
