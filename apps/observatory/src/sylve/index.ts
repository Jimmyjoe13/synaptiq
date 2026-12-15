/* Point d'entrée de la Sylve, chargé à la demande pour ne pas alourdir l'Observatoire. */
import './sylve.css'
import { Jeu, type OptionsSylve } from './jeu'

export async function ouvrirSylve(o: OptionsSylve): Promise<() => void> {
  const racine = document.createElement('div')
  racine.id = 'sylve'
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label', `Monde explorable du cerveau ${o.agent}`)
  racine.append(canvas)
  document.body.append(racine)
  let jeu: Jeu | null = null
  const fermer = () => { jeu?.dispose(); jeu = null; racine.remove() }
  try {
    jeu = new Jeu(canvas, racine, o)
    if (import.meta.env.DEV) (window as unknown as { sylve: unknown }).sylve = jeu.essai
    await jeu.demarrer()
  } catch (e) {
    fermer()
    throw e
  }
  return fermer
}
