export interface Brain {
  agent_id: string
  total: number
  compartments: Record<string, number>
  importance: number
  last_write: string | null
}
export interface Overview {
  brains: Brain[]
  graph: { edges: number; entangled: number }
  totals: { total: number; agents: number }
}
export interface GNode {
  id: string; c: string; t: string; i: number; f: number; r: number
  a: number; ts: string; p: string | null; x: string
}
export interface GEdge { s: string; t: string; k: string; w: number }
export interface BrainGraph { agent_id: string; nodes: GNode[]; edges: GEdge[] }
export interface SearchResult { id: string; agent_id: string; compartment: string; score: number; excerpt: string }
export interface MemoryDetail {
  id: string
  content: string
  compartment: string
  agent_id: string
  status: string
  source?: string | null
  importance: number
  confidence: number
  reward: number
  created_at: string
  last_accessed?: string | null
  access_count: number
  entanglement_count: number
  links: { other_id: string; kind: string; excerpt: string; agent_id: string; c: string }[]
  [k: string]: unknown
}

async function get<T>(path: string): Promise<T> {
  // une coupure réseau donne un message anglais propre à chaque navigateur : on le remplace
  const res = await fetch(path).catch(() => { throw new Error('l’API ne répond pas') })
  if (!res.ok) throw new Error(`${res.status} sur ${path}`)
  return res.json() as Promise<T>
}

interface RawSearch { results: { id: string; agent_id: string; c: string; i: number; x: string }[] }
interface RawMemory {
  memory: Record<string, unknown>
  links: { id: string; k: string; w: number; agent_id: string; c: string; x: string }[]
}

export const api = {
  overview: () => get<Overview>('/v1/graph/overview'),
  brain: (agent: string, limit = 4000) => get<BrainGraph>(`/v1/graph/brain/${encodeURIComponent(agent)}?limit=${limit}`),
  search: async (q: string, agent?: string): Promise<SearchResult[]> => {
    const r = await get<RawSearch>(`/v1/graph/search?q=${encodeURIComponent(q)}${agent ? `&agent_id=${encodeURIComponent(agent)}` : ''}`)
    return r.results.map(h => ({ id: h.id, agent_id: h.agent_id, compartment: h.c, score: h.i, excerpt: h.x }))
  },
  memory: async (id: string): Promise<MemoryDetail> => {
    const r = await get<RawMemory>(`/v1/graph/memory/${encodeURIComponent(id)}`)
    const m = r.memory as unknown as MemoryDetail
    const prov = r.memory.provenance as string | Record<string, unknown> | null
    return {
      ...m,
      // noms réels des colonnes côté base
      last_accessed: (r.memory.last_accessed_at as string | null) ?? null,
      source: typeof prov === 'string' ? prov : (prov?.source as string | undefined) ?? null,
      entanglement_count: r.links.length,
      links: r.links.map(l => ({ other_id: l.id, kind: l.k, excerpt: l.x, agent_id: l.agent_id, c: l.c })),
    }
  },
}

export const REGIONS: Record<string, { title: string; region: string; color: string }> = {
  reflexes:      { title: 'Réflexes',      region: 'Tronc cérébral',  color: '#fb6f84' },
  decisions:     { title: 'Décisions',     region: 'Lobe frontal',    color: '#f6b656' },
  savoir_faire:  { title: 'Savoir-faire',  region: 'Cervelet',        color: '#e8d86b' },
  alertes:       { title: 'Alertes',       region: 'Amygdale',        color: '#f4845f' },
  environnement: { title: 'Environnement', region: 'Cortex pariétal', color: '#52e0a8' },
  savoirs:       { title: 'Savoirs',       region: 'Cortex temporal', color: '#38e0d0' },
  episodes:      { title: 'Épisodes',      region: 'Hippocampe',      color: '#63c5fa' },
  observations:  { title: 'Observations',  region: 'Cortex visuel',   color: '#8ea8ff' },
  croyances:     { title: 'Croyances',     region: 'Lobe limbique',   color: '#c39cf8' },
  archives:      { title: 'Archives',      region: 'Substance blanche', color: '#7d8ea6' },
}

export function regionColor(c: string): string {
  return REGIONS[c]?.color ?? '#7eb8ff'
}