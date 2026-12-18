/** Cône de regard du général. Le cap 0 est orienté vers +z, comme celui du joueur. */
export interface PointOeil { x: number; z: number }
export interface RegardOeil extends PointOeil { cap: number; demiAngle: number; portee: number }

export function dansRegardOeil(regard: RegardOeil, point: PointOeil, aCouvert = false): boolean {
  const x = point.x - regard.x, z = point.z - regard.z
  const distance = Math.hypot(x, z)
  if (aCouvert || distance > regard.portee) return false
  if (distance === 0) return true
  const angle = Math.atan2(x, z) - regard.cap
  return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) <= regard.demiAngle
}

// Chaque case représente le passage exposé entre deux piliers ; l’exercice échantillonne
// le même cône géométrique que la future approche dans la Sylve.
const PASSAGES: readonly PointOeil[] = [{ x: 0, z: 11 }, { x: 2, z: 8 }, { x: 0, z: 5 }]
const BALAYAGE = [0, -Math.PI / 2, 0, Math.PI / 2] as const
export interface ExerciceOeil { etape: number; phase: number; retour: string }

export const debutOeil = (): ExerciceOeil => ({ etape: 0, phase: 0, retour: '' })

export function observatoireOeil(etat: ExerciceOeil): { expose: boolean } | null {
  const cible = PASSAGES[etat.etape]
  if (!cible) return null
  return { expose: dansRegardOeil({ x: 0, z: 0, cap: BALAYAGE[etat.phase % BALAYAGE.length], demiAngle: Math.PI / 6, portee: 13 }, cible) }
}

export function avancerOeil(etat: ExerciceOeil, geste: 'attendre' | 'traverser'): ExerciceOeil {
  const vue = observatoireOeil(etat)
  if (!vue) return etat
  const phase = (etat.phase + 1) % BALAYAGE.length
  if (geste === 'attendre') return { ...etat, phase, retour: 'Vous restez hors de vue pendant que le faisceau pivote.' }
  if (vue.expose) return { ...etat, phase, retour: 'Le faisceau vous repère. Vous revenez derrière le même pilier.' }
  return { etape: etat.etape + 1, phase, retour: 'Vous gagnez le pilier suivant sans vous faire repérer.' }
}
