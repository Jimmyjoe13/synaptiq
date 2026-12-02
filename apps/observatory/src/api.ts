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
  a: number; ts: string; p: string | null; x: string; content: string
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
  const res = await fetch(path)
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
  brain: (agent: string, limit = 1200) => get<BrainGraph>(`/v1/graph/brain/${encodeURIComponent(agent)}?limit=${limit}`),
  search: async (q: string, agent?: string): Promise<SearchResult[]> => {
    const r = await get<RawSearch>(`/v1/graph/search?q=${encodeURIComponent(q)}${agent ? `&agent_id=${encodeURIComponent(agent)}` : ''}`)
    return r.results.map(h => ({ id: h.id, agent_id: h.agent_id, compartment: h.c, score: h.i, excerpt: h.x }))
  },
  memory: async (id: string): Promise<MemoryDetail> => {
    const r = await get<RawMemory>(`/v1/graph/memory/${id}`)
    const m = r.memory as unknown as MemoryDetail
    return {
      ...m,
      entanglement_count: r.links.length,
      links: r.links.map(l => ({ other_id: l.id, kind: l.k, excerpt: l.x, agent_id: l.agent_id, c: l.c })),
    }
  },
}

export const REGIONS: Record<string, { title: string; region: string; color: string }> = {
  reflexes:      { title: 'Réflexes',      region: 'Tronc cérébral',  color: '#ff5d73' },
  decisions:     { title: 'Décisions',     region: 'Lobe frontal',    color: '#ffb454' },
  savoir_faire:  { title: 'Savoir-faire',  region: 'Cervelet',        color: '#ffe66d' },
  alertes:       { title: 'Alertes',       region: 'Amygdale',        color: '#ff7b54' },
  environnement: { title: 'Environnement', region: 'Cortex pariétal', color: '#6ee7b7' },
  savoirs:       { title: 'Savoirs',       region: 'Cortex temporal', color: '#5eead4' },
  episodes:      { title: 'Épisodes',      region: 'Hippocampe',      color: '#7dd3fc' },
  observations:  { title: 'Observations',  region: 'Cortex visuel',   color: '#a5b4fc' },
  croyances:     { title: 'Croyances',     region: 'Lobe limbique',   color: '#d8b4fe' },
  archives:      { title: 'Archives',      region: 'Sédiments',       color: '#64748b' },
}

export function regionColor(c: string): string {
  return REGIONS[c]?.color ?? '#8fb7ff'
}