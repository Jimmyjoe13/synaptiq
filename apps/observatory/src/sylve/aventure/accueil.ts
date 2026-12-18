/* Écran d'entrée (balade ou aventure) et réglages ajoutés à la pause : mode, sons, fichier de sauvegarde. */
import { esc, NOMS, type ExtraPause, type Hud } from '../hud'
import type { Progression } from '../progression'
import { exporter, importer, type Partie } from './partie.ts'
import { niveauDe } from './regles.ts'
import type { Mode } from './types.ts'

export interface GestesAccueil {
  choisir(m: Mode): void
  quitter(): void
  sons(): void // volumes changés
  importee(): void // une autre partie vient de remplacer celle-ci
}

export function ecranTitre(hud: Hud, partie: Partie, agent: string, total: number, g: GestesAccueil) {
  const d = partie.d, n = d.actives.length, reprise = partie.commencee
  const carte = (m: Mode, titre: string, texte: string, premier: boolean) => `<button type="button" data-mode="${m}"${premier ? ' data-premier' : ''}><strong>${titre}</strong><span>${texte}</span></button>`
  const p = hud.ouvrir('titre', 'La Sylve Synaptique', `
    <p>Le cerveau ${esc(agent)} devient un monde : ${total.toLocaleString('fr-FR')} souvenir${total > 1 ? 's' : ''} à explorer à pied.</p>
    <div class="sy-modes">
      ${carte('aventure', reprise ? 'Continuer l’aventure' : 'Aventure', reprise ? `Niveau ${partie.niveau.niveau}${n ? ` · ${n} quête${n > 1 ? 's' : ''} en cours` : ''}` : 'Quêtes tirées des souvenirs, créatures de l’Oubli, armes et niveaux', d.mode !== 'balade')}
      ${carte('balade', 'Balade', 'Explorer librement, sans combat ni objectif', d.mode === 'balade')}
    </div>
    <div class="sy-actions"><button type="button" data-quitter>Retour à l’Observatoire</button></div>`)
  p.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => b.addEventListener('click', () => g.choisir(b.dataset.mode as Mode)))
  p.querySelector('[data-quitter]')!.addEventListener('click', () => g.quitter())
  p.querySelector<HTMLElement>('.sy-corps')!.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    hud.naviguer(e.key === 'ArrowDown' ? 1 : -1)
  })
}

/** Ce que la pause gagne selon le mode. */
export function reglagesPause(partie: Partie, prog: Progression, mode: Mode, g: GestesAccueil): ExtraPause {
  const curseur = (k: 'effets' | 'ambiance', nom: string) => `<label>${nom} <input type="range" min="0" max="1" step="0.05" value="${partie.d.sons[k]}" data-son="${k}"></label>`
  return {
    aide: m => (mode === 'balade' ? [] : m
      ? [['Croix gauche', 'ouvrir le carnet'], ['RB / RT', 'attaquer / pouvoir'], ['LB', 'esquiver'], ['X en combat', 'parer, ou achever un ennemi à genoux'], ['B en combat', 'boire la sève'], ['Y en combat', 'éveil, quand l’élan est plein'], ['LT', 'verrouiller une cible'], ['Croix droite', 'changer d’arme ; juste après un coup, c’est un relais']]
      : [['J', 'ouvrir le carnet'], ['Clic gauche / droit', 'attaquer / pouvoir'], [NOMS.esquive[0], 'esquiver'], ['E en combat', 'parer, ou achever un ennemi à genoux'], ['F en combat', 'boire la sève'], ['C en combat', 'éveil, quand l’élan est plein'], ['R', 'verrouiller une cible'], ['1 2 3', 'changer d’arme ; juste après un coup, c’est un relais']]),
    html: () => `${mode === 'aventure' ? `<div class="sy-regl">${curseur('effets', 'Effets sonores')}${curseur('ambiance', 'Ambiance')}</div>` : ''}
      <div class="sy-actions"><button type="button" data-mode>${mode === 'aventure' ? 'Passer en balade' : 'Passer à l’aventure'}</button>
      ${mode === 'aventure' ? '<button type="button" data-exporter>Exporter la partie</button><button type="button" data-importer>Importer une partie</button><input type="file" accept=".json,application/json" hidden>' : ''}</div><p class="sy-vide" data-message role="status"></p>`,
    brancher: p => {
      p.querySelector('[data-mode]')!.addEventListener('click', () => g.choisir(mode === 'aventure' ? 'balade' : 'aventure'))
      p.querySelectorAll<HTMLInputElement>('[data-son]').forEach(i => i.addEventListener('input', () => { partie.d.sons[i.dataset.son as 'effets'] = +i.value; partie.sauver(); g.sons() }))
      p.querySelector('[data-exporter]')?.addEventListener('click', () => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([exporter(partie.d, prog.d)], { type: 'application/json' }))
        a.download = `sylve-synaptique-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      })
      const b = p.querySelector<HTMLButtonElement>('[data-importer]'), f = p.querySelector<HTMLInputElement>('input[type="file"]'), m = p.querySelector('[data-message]')!
      let prete: ReturnType<typeof importer> | null = null
      b?.addEventListener('click', () => {
        if (!prete) { f!.click(); return }
        // deux temps : le fichier choisi ne remplace la partie qu'après confirmation
        partie.d = { ...prete.aventure, mode: 'aventure' }
        prog.charger(prete.exploration)
        partie.ecrire()
        prog.ecrire()
        g.importee()
      })
      f?.addEventListener('change', async () => {
        const fichier = f.files?.[0]
        f.value = ''
        if (!fichier) return
        try {
          prete = importer(await fichier.text())
          const n = niveauDe(prete.aventure.xp).niveau
          m.textContent = `Ce fichier contient une partie de niveau ${n}. Elle remplacera la vôtre (niveau ${partie.niveau.niveau}).`
          b!.textContent = 'Remplacer ma partie'
        } catch (e) { prete = null; m.textContent = `Importation impossible : ${(e as Error).message}.` }
      })
    },
  }
}
