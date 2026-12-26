import { api, regionColor, type BrainGraph } from './api'
import './mobile.css'

const accueil = document.querySelector<HTMLElement>('#mobile-accueil')!
const jouer = document.querySelector<HTMLButtonElement>('#mobile-jouer')!
const etat = document.querySelector<HTMLElement>('#mobile-etat')!
const graphes = new Map<string, Promise<BrainGraph>>()
let fermer: (() => void) | null = null

function charger(agent: string) {
  const present = graphes.get(agent)
  if (present) return present
  const p = api.brain(agent)
  graphes.set(agent, p)
  void p.catch(() => graphes.delete(agent))
  return p
}

jouer.addEventListener('click', async () => {
  if (jouer.disabled) return
  jouer.disabled = true
  etat.textContent = 'Chargement de la Sylve…'
  try {
    const [vue, { ouvrirSylve }] = await Promise.all([api.overview(), import('./sylve')])
    const cerveaux = vue.brains.map(b => ({ agent: b.agent_id, total: b.total, zones: b.compartments }))
    const principal = cerveaux.reduce<(typeof cerveaux)[number] | undefined>((a, b) => !a || b.total > a.total ? b : a, undefined)
    if (!principal) throw new Error('Aucun cerveau disponible.')
    fermer = await ouvrirSylve({
      agent: principal.agent, cerveaux, charger,
      couleur: agent => regionColor(Object.entries(cerveaux.find(c => c.agent === agent)?.zones ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''),
      quitter: () => {
        fermer?.()
        fermer = null
        accueil.hidden = false
        jouer.disabled = false
        jouer.focus()
      },
    })
    accueil.hidden = true
    etat.textContent = ''
  } catch {
    etat.textContent = 'La Sylve ne répond pas. Vérifie Tailscale et que le navigateur prend en charge WebGL, puis réessaie.'
    jouer.disabled = false
  }
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/mobile/sw.js', { scope: '/mobile/' }).catch(() => {})
}