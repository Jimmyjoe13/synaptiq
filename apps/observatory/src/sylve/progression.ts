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

export class Progression {
  readonly d: Donnees
  private attente = 0
  constructor() {
    let lu: Partial<Donnees> = {}
    try { lu = JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Donnees> } catch { /* sauvegarde illisible : on repart de zéro */ }
    this.d = { ...structuredClone(DEFAUT), ...lu, apparence: { ...DEFAUT.apparence, ...lu.apparence }, reglages: { ...DEFAUT.reglages, ...lu.reglages } }
    // une option disparue du catalogue ne doit pas casser le personnage
    for (const k of Object.keys(CATALOGUE) as (keyof Apparence)[]) if (!CATALOGUE[k].choix.some(c => c.id === this.d.apparence[k])) this.d.apparence[k] = DEFAUT.apparence[k]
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
