/* Lecture prudente des sauvegardes : chaque champ est validé seul, une valeur abîmée revient à son défaut. */
export const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
export const nombre = (v: unknown, defaut: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut)
export const textes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
/** Table agent -> liste ; sans prototype pour qu'un agent nommé « __proto__ » reste une simple clé. */
export function table<T>(v: unknown, lire: (l: unknown) => T[]): Record<string, T[]> {
  const r: Record<string, T[]> = Object.create(null)
  for (const [k, l] of Object.entries(objet(v))) if (Array.isArray(l)) r[k] = lire(l)
  return r
}
