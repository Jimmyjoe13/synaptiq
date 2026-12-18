/** Duel mental : les trois signes sont visibles avant de choisir une riposte. */
export const MANCHES = [
  { signe: 'Deux souvenirs paraissent identiques. Dans celui de droite, l’horloge ne bouge pas.',
    reponse: 'observer', touche: 'Le faux souvenir se fend. Derrière lui, une horloge avance enfin.' },
  { signe: 'Le Dilemme vous tend un bouton. Ses doigts tremblent : c’est lui qui veut que vous appuyiez.',
    reponse: 'resister', touche: 'Vous ne touchez à rien. Le Dilemme appuie lui-même et perd son second masque.' },
  { signe: 'Le second masque tombe. Le clic est net cette fois. Il n’y a plus rien à attendre.',
    reponse: 'trancher', touche: 'Vous reprenez la main. Le Dilemme lâche le dernier fragment du masque.' },
] as const
export const RIPOSTES = [
  { id: 'observer', label: 'Examiner la contradiction' },
  { id: 'resister', label: 'Refuser le choix imposé' },
  { id: 'trancher', label: 'Trancher et reprendre la main' },
] as const
export type Riposte = typeof RIPOSTES[number]['id']
export interface DuelDilemme { manche: number; aplomb: number; retour: string }
export const debutDilemme = (): DuelDilemme => ({ manche: 0, aplomb: 3, retour: '' })
export function riposter(d: DuelDilemme, choix: Riposte): DuelDilemme {
  if (d.aplomb < 1 || d.manche >= MANCHES.length) return d
  const m = MANCHES[d.manche]
  if (choix !== m.reponse) return { ...d, aplomb: d.aplomb - 1, retour: 'Le Dilemme retourne ce geste contre Mike. Relisez le signe avant de répondre.' }
  return { ...d, manche: d.manche + 1, retour: m.touche }
}
