/* Progression du joueur : uniquement dans ce navigateur, jamais écrite dans SynaptiQ (ADR-010). */

const CLE = 'synaptiq-sylve:v1'

export interface Apparence {
  silhouette: string
  etoffe: string
  eclat: string
  masque: string
  cape: string
  trainee: string
  compagnon: string
}
export interface Reglages { sensibilite: number; inverserY: boolean; qualite: 'auto' | 'basse' | 'moyenne' | 'haute' }

interface Donnees {
  eveilles: Record<string, string[]>
  lus: Record<string, string[]>
  zones: Record<string, string[]>
  glisses: number
  dernier: string | null
  guideVu: boolean
  apparence: Apparence
  reglages: Reglages
}

const DEFAUT: Donnees = {
  eveilles: {}, lus: {}, zones: {}, glisses: 0, dernier: null, guideVu: false,
  apparence: { silhouette: 'rodeur', etoffe: 'nuit', eclat: 'sarcelle', masque: 'hibou', cape: 'neurone', trainee: 'pollen', compagnon: 'luciole' },
  reglages: { sensibilite: 1, inverserY: false, qualite: 'auto' },
}

export interface Totaux { graines: number; lus: number; zones: number; cerveaux: number; glisses: number }

/** Une option d'apparence, éventuellement à mériter. */
export interface Choix { id: string; nom: string; couleur?: string; exige?: [keyof Totaux, number] }

export const CATALOGUE: Record<keyof Apparence, { titre: string; choix: Choix[] }> = {
  silhouette: { titre: 'Silhouette', choix: [
    { id: 'rodeur', nom: 'Rôdeur' }, { id: 'mage', nom: 'Mage' }, { id: 'gardien', nom: 'Gardien' }, { id: 'nomade', nom: 'Nomade' }] },
  etoffe: { titre: 'Étoffe', choix: [
    { id: 'nuit', nom: 'Nuit', couleur: '#26365c' }, { id: 'mousse', nom: 'Mousse', couleur: '#24503f' }, { id: 'ecorce', nom: 'Écorce', couleur: '#5a3c2c' },
    { id: 'prune', nom: 'Prune', couleur: '#4c2a5e' }, { id: 'cendre', nom: 'Cendre', couleur: '#59616f' }, { id: 'braise', nom: 'Braise', couleur: '#742b2b', exige: ['zones', 5] },
    { id: 'ivoire', nom: 'Ivoire', couleur: '#b9b3a2', exige: ['graines', 25] }] },
  eclat: { titre: 'Éclat', choix: [
    { id: 'sarcelle', nom: 'Sarcelle', couleur: '#38e8ff' }, { id: 'ambre', nom: 'Ambre', couleur: '#ffb84d' }, { id: 'lilas', nom: 'Lilas', couleur: '#b78bff' },
    { id: 'jade', nom: 'Jade', couleur: '#4dffa6' }, { id: 'corail', nom: 'Corail', couleur: '#ff7a6b' }, { id: 'lune', nom: 'Lune', couleur: '#dfe9ff', exige: ['lus', 20] },
    { id: 'fuchsia', nom: 'Fuchsia', couleur: '#ff5cc0', exige: ['glisses', 15] }] },
  masque: { titre: 'Masque', choix: [
    { id: 'hibou', nom: 'Hibou' }, { id: 'cerf', nom: 'Cerf' }, { id: 'lune', nom: 'Croissant' }, { id: 'renard', nom: 'Renard', exige: ['graines', 5] },
    { id: 'couronne', nom: 'Couronne', exige: ['graines', 60] }] },
  cape: { titre: 'Cape', choix: [
    { id: 'unie', nom: 'Unie' }, { id: 'neurone', nom: 'Neurone' }, { id: 'sillons', nom: 'Sillons' }, { id: 'constellation', nom: 'Constellation', exige: ['cerveaux', 3] },
    { id: 'influx', nom: 'Influx', exige: ['glisses', 30] }] },
  trainee: { titre: 'Traînée', choix: [
    { id: 'aucune', nom: 'Aucune' }, { id: 'pollen', nom: 'Pollen' }, { id: 'ruban', nom: 'Ruban' }, { id: 'comete', nom: 'Comète', exige: ['cerveaux', 5] }] },
  compagnon: { titre: 'Compagnon', choix: [
    { id: 'luciole', nom: 'Luciole' }, { id: 'meduse', nom: 'Méduse' }, { id: 'raie', nom: 'Raie', exige: ['zones', 9] }, { id: 'eclat', nom: 'Prisme', exige: ['graines', 100] }] },
}

const CONDITIONS: Record<keyof Totaux, (n: number) => string> = {
  graines: n => `${n} graines réveillées`, lus: n => `${n} souvenirs lus`, zones: n => `${n} zones découvertes`,
  cerveaux: n => `${n} cerveaux visités`, glisses: n => `${n} glissades`,
}

const QUALITES: Reglages['qualite'][] = ['auto', 'basse', 'moyenne', 'haute']
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const nombre = (v: unknown, defaut: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut)
/** Table agent -> liste de textes ; sans prototype pour qu'un agent nommé « __proto__ » reste une simple clé. */
function listes(v: unknown) {
  const r: Record<string, string[]> = Object.create(null)
  for (const [k, l] of Object.entries(objet(v))) if (Array.isArray(l)) r[k] = l.filter((x): x is string => typeof x === 'string')
  return r
}

export class Progression {
  readonly d: Donnees
  private attente = 0
  constructor() {
    let lu: Record<string, unknown> = {}
    try { lu = objet(JSON.parse(localStorage.getItem(CLE) ?? '{}')) } catch { /* sauvegarde illisible : on repart de zéro */ }
    // chaque champ est validé seul : une valeur abîmée revient à son défaut sans emporter les champs sains
    const ap = objet(lu.apparence), rg = objet(lu.reglages), apparence = { ...DEFAUT.apparence }
    for (const k of Object.keys(apparence) as (keyof Apparence)[]) {
      const v = ap[k] // une option disparue du catalogue ne doit pas casser le personnage
      if (typeof v === 'string' && CATALOGUE[k].choix.some(c => c.id === v)) apparence[k] = v
    }
    const D = DEFAUT.reglages
    this.d = {
      eveilles: listes(lu.eveilles), lus: listes(lu.lus), zones: listes(lu.zones),
      glisses: Math.floor(nombre(lu.glisses, 0, 0, 1e9)),
      dernier: typeof lu.dernier === 'string' ? lu.dernier : null,
      guideVu: lu.guideVu === true,
      apparence,
      reglages: {
        sensibilite: nombre(rg.sensibilite, D.sensibilite, 0.3, 2.2),
        inverserY: rg.inverserY === true,
        qualite: QUALITES.find(q => q === rg.qualite) ?? D.qualite,
      },
    }
  }

  sauver() {
    clearTimeout(this.attente)
    this.attente = window.setTimeout(() => this.ecrire(), 300)
  }
  ecrire() {
    clearTimeout(this.attente)
    try { localStorage.setItem(CLE, JSON.stringify(this.d)) } catch { /* stockage plein ou interdit : la partie continue */ }
  }

  ensemble(type: 'eveilles' | 'lus' | 'zones', agent: string) { return new Set(this.d[type][agent] ?? []) }
  /** Ajoute une entrée ; vrai si elle est nouvelle. */
  ajouter(type: 'eveilles' | 'lus' | 'zones', agent: string, id: string) {
    const l = (this.d[type][agent] ??= [])
    if (l.includes(id)) return false
    l.push(id)
    this.sauver()
    return true
  }

  totaux(): Totaux {
    const n = (o: Record<string, string[]>) => Object.values(o).reduce((s, l) => s + l.length, 0)
    return { graines: n(this.d.eveilles), lus: n(this.d.lus), zones: n(this.d.zones), cerveaux: Object.values(this.d.zones).filter(l => l.length).length, glisses: this.d.glisses }
  }
  ouvert(c: Choix, t = this.totaux()) { return !c.exige || t[c.exige[0]] >= c.exige[1] }
  condition(c: Choix) { return c.exige ? CONDITIONS[c.exige[0]](c.exige[1]) : '' }

  /** Options qui viennent de se débloquer entre deux états. */
  nouveautes(avant: Totaux): string[] {
    const t = this.totaux(), l: string[] = []
    for (const { titre, choix } of Object.values(CATALOGUE)) for (const c of choix) if (c.exige && !this.ouvert(c, avant) && this.ouvert(c, t)) l.push(`${titre} « ${c.nom} »`)
    return l
  }
}
