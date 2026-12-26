/* Personnalisation : nom, proportions, et ce que l'équipement porté change à l'apparence. Module pur, testé par `npm test`.
   Le visage n'en fait pas partie : il se retrouve chapitre après chapitre. */

/* ── nom ── */
export const NOM = 'Mike'
/** Nom saisi, rendu sûr : sans caractère invisible, vingt signes au plus. Vide, on revient à Mike. */
export const nomPropre = (v: unknown): string => (typeof v === 'string' ? [...v.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 20).join('').trim() : '') || NOM
/** Met le nom du joueur à la place de Mike dans un texte de l'histoire, élision comprise : « de Mike » devient « d’Alice ». */
export function nommer(texte: string, nom: string): string {
  if (nom === NOM) return texte
  const voyelle = /^[aeiouàâäéèêëîïôöùûüœæ]/i.test(nom)
  return texte.replace(/\b(de |que )?Mike\b/gi, (tout, avant: string | undefined) => {
    if (!tout.endsWith(NOM)) return tout
    return avant ? (voyelle ? `${avant.slice(0, -2)}’` : avant) + nom : nom
  })
}

/* ── proportions : à l'œil seulement, les coups portent pareil ── */
export const TAILLES: Record<string, number> = { petite: 0.92, moyenne: 1, grande: 1.08 }
export const CARRURES: Record<string, number> = { fine: 0.9, normale: 1, large: 1.13 }

/* ── équipement visible ── */
export interface Porte { zone: string; rarete: 'commun' | 'rare' | 'epique' | 'unique' }
export type Visible = 'masque' | 'cape' | 'gants' | 'bottes'
export interface Vetement { cape: string; gants: string; bottes: string; masque: string; motifCape: string }

/** Forme du masque, selon la zone d'où il vient. */
export const FORMES: Record<string, string> = {
  reflexes: 'renard', decisions: 'couronne', savoir_faire: 'hibou', alertes: 'cerf', environnement: 'cerf',
  savoirs: 'hibou', episodes: 'lune', observations: 'renard', croyances: 'lune', archives: 'couronne',
}
/** Plus une pièce est rare, plus sa teinte est vive. */
const VIF: Record<Porte['rarete'], [gris: number, force: number]> = { commun: [0.6, 0.34], rare: [0.3, 0.44], epique: [0.1, 0.52], unique: [0, 0.62] }
/** Teinte d'une pièce : la couleur de sa zone, assombrie comme une étoffe. */
export function teindre(couleur: string, rarete: Porte['rarete']): string {
  const n = parseInt(couleur.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], [gris, force] = VIF[rarete], l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
  return '#' + c.map(v => Math.round((v + (l - v) * gris) * force).toString(16).padStart(2, '0')).join('')
}
/** Ce que le personnage montre : ses choix, ou les pièces portées quand il y en a. `region` : couleur d'une zone. */
export function vetir(choix: Vetement, porte: Partial<Record<Visible, Porte>> | null, region: (zone: string) => string): Vetement {
  if (!porte) return { ...choix }
  const t = (k: 'cape' | 'gants' | 'bottes') => { const o = porte[k]; return o ? teindre(region(o.zone), o.rarete) : choix[k] }
  return {
    cape: t('cape'), gants: t('gants'), bottes: t('bottes'), masque: porte.masque ? FORMES[porte.masque.zone] ?? choix.masque : choix.masque,
    motifCape: porte.cape?.rarete === 'unique' ? 'constellation' : porte.cape?.rarete === 'epique' ? 'influx' : choix.motifCape,
  }
}
