/* Placement des nids de l'Oubli. Module pur : l'état réel du cerveau décide où l'Oubli s'installe.
   Brumelles autour des souvenirs isolés, mirages près des moins sûrs, ronces près des plus anciens,
   fièvres dans la zone des alertes près des plus importants. Déterministe : même cerveau, mêmes nids. */
import type { Espece, Nid, SouvenirPose } from './types.ts'

export interface OptionsNids {
  souvenirs: SouvenirPose[]
  rayonCentre: number
  limite: number
  portails: { x: number; z: number }[]
  lave: { x: number; z: number; r: number }
  graine: string
  libre?(x: number, z: number): boolean
}

const DIST_CENTRE = 16
const DIST_PORTAIL = 14
const DIST_NIDS = 24
const ZONE_ALERTES = 'alertes'

/** Hasard reproductible, indépendant du reste du jeu. */
function hasard(texte: string) {
  let h = 2166136261
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619)
  let s = h >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const empreinte = (texte: string) => {
  let h = 2166136261
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** Nombre de nids : croît lentement avec la taille du cerveau (48 souvenirs : 4, 2 302 : 27). */
export function totalNids(n: number) {
  if (n < 3) return 0
  if (n < 5) return 1
  return Math.round(0.7 * Math.pow(n, 0.47))
}

/** Répartition par espèce : les brumelles font le gros du nombre, les fièvres restent rares. */
function repartir(total: number): Record<Espece, number> {
  if (total <= 3) return { brumelle: Math.min(total, 2), mirage: total >= 2 ? 1 : 0, ronce: 0, fievre: 0 }
  const fievre = total >= 6 ? Math.max(1, Math.round(total / 9)) : 0
  const mirage = Math.max(1, Math.round(total * 0.2))
  const ronce = Math.max(1, Math.round(total * 0.2))
  return { brumelle: total - fievre - mirage - ronce, mirage, ronce, fievre }
}

/** Rang normalisé de chaque valeur : 1 pour la plus basse, 0 pour la plus haute (ex æquo départagés au hasard). */
function rangs(valeurs: number[], alea: () => number) {
  const ordre = valeurs.map((v, i) => ({ v: Number.isFinite(v) ? v : NaN, i, h: alea() }))
  const connues = ordre.filter(o => !Number.isNaN(o.v)).sort((a, b) => a.v - b.v || a.h - b.h)
  const r = new Array<number>(valeurs.length).fill(0.5)
  connues.forEach((o, k) => { r[o.i] = connues.length > 1 ? 1 - k / (connues.length - 1) : 0.5 })
  return r
}

export function placerNids(o: OptionsNids): Nid[] {
  const { souvenirs, graine } = o
  const total = totalNids(souvenirs.length)
  if (!total) return []
  const alea = hasard(`nids|${graine}`)
  const quota = repartir(total)

  // « le moins sûr » et « le plus ancien » se jugent par rapport au reste du cerveau
  const sure = rangs(souvenirs.map(s => s.confiance), alea) // 1 = le moins sûr
  const vieux = rangs(souvenirs.map(s => Date.parse(s.ts)), alea) // 1 = le plus ancien
  const important = rangs(souvenirs.map(s => -s.importance), alea) // 1 = le plus important
  const faible = rangs(souvenirs.map(s => s.importance), alea)
  const bruit = souvenirs.map(() => alea() * 0.12)

  // intérêt d'un souvenir comme voisin d'une espèce, entre 0 et 1
  const interet: Record<Espece, (i: number) => number> = {
    brumelle: i => (souvenirs[i].isole ? 1 : 0.15 * faible[i]),
    mirage: i => sure[i],
    ronce: i => vieux[i],
    fievre: i => (souvenirs[i].comp === ZONE_ALERTES ? 0.5 + 0.5 * important[i] : 0.2 * important[i]),
  }

  const nids: Nid[] = []
  const gardes = new Set<string>()
  const parZone = new Map<string, number>()
  const zonesRiches = new Set(souvenirs.map(s => s.comp))
  const bordure = o.limite - 4

  /** Un point valide près du souvenir i, ou null. Les tirages ne dépendent que du souvenir : stable d'une visite à l'autre. */
  const placeAutour = (i: number) => {
    const s = souvenirs[i], a = hasard(`${graine}|place|${s.id}`)
    for (let essai = 0; essai < 14; essai++) {
      const ang = a() * Math.PI * 2, d = 6 + a() * 6 + essai * 0.5
      const x = s.x + Math.sin(ang) * d, z = s.z + Math.cos(ang) * d
      if (Math.hypot(x, z) < Math.max(DIST_CENTRE, o.rayonCentre + 4) || Math.hypot(x, z) > bordure) continue
      if (o.portails.some(p => Math.hypot(p.x - x, p.z - z) < DIST_PORTAIL)) continue
      if (Math.hypot(o.lave.x - x, o.lave.z - z) < o.lave.r + 6) continue
      if (nids.some(n => Math.hypot(n.x - x, n.z - z) < DIST_NIDS)) continue
      if (o.libre && !o.libre(x, z)) continue
      return { x, z }
    }
    return null
  }

  // les plus rares d'abord : ils ont le moins de bons emplacements
  for (const espece of ['fievre', 'ronce', 'mirage', 'brumelle'] as Espece[]) {
    for (let k = 0; k < quota[espece]; k++) {
      // meilleur souvenir libre, avec un malus pour les zones déjà occupées : on répartit sur tout le cerveau
      const candidats = souvenirs
        .map((s, i) => ({ i, note: interet[espece](i) + bruit[i] - 0.45 * (parZone.get(s.comp) ?? 0) + (zonesRiches.size > 1 && !parZone.has(s.comp) ? 0.1 : 0) }))
        .filter(c => !gardes.has(souvenirs[c.i].id))
        .sort((a, b) => b.note - a.note)
      let pose: { c: number; x: number; z: number } | null = null
      for (const c of candidats.slice(0, 80)) {
        const p = placeAutour(c.i)
        if (p) { pose = { c: c.i, ...p }; break }
      }
      if (!pose) continue
      const s = souvenirs[pose.c], a = hasard(`${graine}|nb|${s.id}`)
      gardes.add(s.id)
      parZone.set(s.comp, (parZone.get(s.comp) ?? 0) + 1)
      nids.push({
        id: `nid-${espece}-${empreinte(s.id)}`,
        x: pose.x, z: pose.z, comp: s.comp, espece,
        nombre: espece === 'brumelle' ? 3 + Math.floor(a() * 3) : espece === 'fievre' ? 1 : 1 + Math.floor(a() * 2),
        garde: s.id,
      })
    }
  }
  return nids
}
