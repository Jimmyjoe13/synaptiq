/* Cinématiques du mode Aventure : bandes noires, caméra 3D pilotée, sous-titres rythmés et sons Web Audio.
   Les styles vivent déjà dans aventure.css (.cinema, .sy-cine). Le crochet `sons.dire()` est prêt si des voix off sont ajoutées plus tard. */
import * as THREE from 'three'
import type { Hud } from '../hud'
import type { Monde } from '../monde'
import type { Son, Sons } from './sons'
import type { Tocsin } from './tocsin'

export type IdScene = 'prologue' | 'tocsin_eveil' | 'tocsin_chute'

export interface FicheScene {
  id: IdScene
  titre: string
  bouton: string
}

/** Catalogue des cinématiques du Lot 1 (affichées dans le carnet, onglet Visage, une fois vues). */
export const CATALOGUE_SCENES: readonly FicheScene[] = [
  { id: 'prologue', titre: 'Le réveil dans Synaptiq', bouton: 'Revoir le prologue' },
  { id: 'tocsin_eveil', titre: 'L’éveil du Tocsin', bouton: 'Revoir l’éveil du Tocsin' },
  { id: 'tocsin_chute', titre: 'Le premier éclat', bouton: 'Revoir la chute du Tocsin' },
]

interface Replique {
  debut: number
  fin: number
  texte: string
  higgs?: boolean
  son?: Son
  force?: number
  audio?: string
}

interface Carton {
  debut: number
  fin: number
  titre: string
  sous: string
  son?: Son
}

interface Plan {
  duree: number
  noirDebut?: number
  noirFin?: number
  repliques: readonly Replique[]
  cartons?: readonly Carton[]
  /** Calcule la pose de caméra au temps `t` (0 à duree). */
  camera(t: number, pos: THREE.Vector3, cible: THREE.Vector3): void
  /** Action éventuelle pendant le plan (ex. animer le Tocsin). */
  maj?(dt: number, t: number): void
}

export interface ContexteScene {
  monde: Monde
  joueur: { x: number; y: number; z: number; cap: number }
  tocsin: Tocsin | null
  revoir: boolean
}

const lisse = (u: number) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }

export class Cinemas {
  private el: HTMLDivElement
  private elNoir: HTMLDivElement
  private elTitre: HTMLDivElement
  private elTitreFort: HTMLElement
  private elTitreSous: HTMLElement
  private elTexte: HTMLParagraphElement
  private elPasser: HTMLButtonElement
  private fin = new AbortController()

  private plan: Plan | null = null
  private t = 0
  private id: IdScene | null = null
  private resolu: ((terminee: boolean) => void) | null = null
  private joues = new Set<number>()
  private pos = new THREE.Vector3()
  private cible = new THREE.Vector3()

  constructor(private hud: Hud, private sons: Sons) {
    this.el = document.createElement('div')
    this.el.className = 'sy-cine'
    this.el.setAttribute('aria-live', 'polite')
    this.el.innerHTML = `<div class="noir"></div><div class="titre"><strong></strong><span></span></div><p></p><button type="button" class="passer"><kbd>Espace</kbd>Passer</button>`
    this.elNoir = this.el.querySelector('.noir')!
    this.elTitre = this.el.querySelector('.titre')!
    this.elTitreFort = this.el.querySelector('.titre strong')!
    this.elTitreSous = this.el.querySelector('.titre span')!
    this.elTexte = this.el.querySelector('p')!
    this.elPasser = this.el.querySelector('.passer')!
    this.elPasser.addEventListener('click', () => this.passer(), { signal: this.fin.signal })
    this.hud.racine.append(this.el)
  }

  get actif() { return this.plan !== null }
  get enCours() { return this.id }

  /** Vrai si la scène est finie ou passée par le joueur, faux si elle est interrompue. */
  jouer(id: IdScene, ctx: ContexteScene): Promise<boolean> {
    this.arreter()
    this.id = id
    this.t = 0
    this.joues.clear()
    this.plan = this.monter(id, ctx)
    this.hud.racine.classList.add('cinema')
    this.elPasser.classList.remove('visible')
    this.elTexte.classList.remove('visible', 'higgs')
    this.elTexte.textContent = ''
    this.elTitre.style.opacity = '0'
    this.elNoir.style.opacity = String(this.plan.noirDebut ?? 0)
    this.sons.fond(0.14)
    return new Promise(resolve => { this.resolu = resolve })
  }

  /** Passe la cinématique en cours (après un court délai de garde). */
  passer(force = false) {
    if (!this.plan) return
    if (!force && this.t < 0.5) return
    this.arreter(true)
  }

  arreter(terminee = false) {
    if (!this.plan) return
    this.plan = null
    this.id = null
    this.sons.taire()
    this.sons.fond(1)
    this.hud.racine.classList.remove('cinema')
    this.elPasser.classList.remove('visible')
    this.elTexte.classList.remove('visible', 'higgs')
    this.elTitre.style.opacity = '0'
    this.elNoir.style.opacity = '0'
    const r = this.resolu
    this.resolu = null
    r?.(terminee)
  }

  /** Avance la cinématique d'une image. */
  maj(dt: number) {
    const p = this.plan
    if (!p) return
    dt = Math.min(dt, 0.05)
    this.t += dt
    const t = this.t

    if (t >= 0.75) this.elPasser.classList.add('visible')
    p.maj?.(dt, t)

    // fondu au noir en début et en fin de scène
    const dIn = p.noirDebut ?? 0.9, dOut = p.noirFin ?? 0.8
    let noir = 0
    if (dIn > 0 && t < dIn) noir = 1 - lisse(t / dIn)
    else if (dOut > 0 && t > p.duree - dOut) noir = lisse((t - (p.duree - dOut)) / dOut)
    this.elNoir.style.opacity = noir.toFixed(3)

    // sous-titres et sons synchronisés
    let active: Replique | null = null
    p.repliques.forEach((r, i) => {
      if (t >= r.debut && !this.joues.has(i)) {
        this.joues.add(i)
        if (r.son) this.sons.jouer(r.son, { force: r.force ?? 0.85 })
        if (r.audio) void this.sons.dire(r.audio, { higgs: r.higgs })
      }
      if (t >= r.debut && t < r.fin) active = r
    })
    if (active) {
      const r = active as Replique
      const dit = this.hud.nommer(r.texte)
      if (this.elTexte.textContent !== dit) this.elTexte.textContent = dit
      this.elTexte.classList.toggle('higgs', !!r.higgs)
      this.elTexte.classList.add('visible')
    } else {
      this.elTexte.classList.remove('visible')
    }

    // cartons titre éventuels (ex. SYNAPTIQ)
    let cartonActif = false
    p.cartons?.forEach((c, i) => {
      const k = 100 + i
      if (t >= c.debut && !this.joues.has(k)) {
        this.joues.add(k)
        if (c.son) this.sons.jouer(c.son, { force: 0.95 })
      }
      if (t >= c.debut && t < c.fin) {
        cartonActif = true
        if (this.elTitreFort.textContent !== c.titre) this.elTitreFort.textContent = c.titre
        if (this.elTitreSous.textContent !== c.sous) this.elTitreSous.textContent = c.sous
        const inK = lisse((t - c.debut) / 0.6), outK = lisse((c.fin - t) / 0.7)
        this.elTitre.style.opacity = String(Math.min(inK, outK))
      }
    })
    if (!cartonActif) this.elTitre.style.opacity = '0'

    if (t >= p.duree) this.arreter(true)
  }

  /** Place la caméra 3D pendant la cinématique. Rend vrai si elle a pris la main. */
  cadrer(cam: THREE.PerspectiveCamera) {
    const p = this.plan
    if (!p) return false
    p.camera(this.t, this.pos, this.cible)
    if (cam.view?.enabled) cam.clearViewOffset()
    cam.position.copy(this.pos)
    cam.lookAt(this.cible)
    cam.updateMatrixWorld()
    return true
  }

  /* ── scénarios du Lot 1 ── */
  private monter(id: IdScene, ctx: ContexteScene): Plan {
    if (id === 'prologue') return this.scenePrologue(ctx)
    if (id === 'tocsin_eveil') return this.sceneTocsinEveil(ctx)
    return this.sceneTocsinChute(ctx)
  }

  /** 1. Prologue : Mike enfermé dans Synaptiq, le masque, la voix de Higgs, carton SYNAPTIQ. */
  private scenePrologue(ctx: ContexteScene): Plan {
    const t = ctx.monde.terrain, j = ctx.joueur, yCentre = t.hauteur(0, 0)
    return {
      duree: 18.5,
      noirDebut: 1.4,
      noirFin: 1.0,
      repliques: [
        { debut: 1.1, fin: 5.2, texte: 'Un dernier test avant de dormir. Puis l’écran s’est éteint — et la forêt s’est allumée.', son: 'zone', force: 0.75 },
        { debut: 5.7, fin: 10.3, texte: 'Ne cherche pas la sortie, Mike. Ce qui t’enferme ici, c’est tout ce que tu n’as jamais voulu porter.', higgs: true, son: 'annonce', force: 0.55 },
        { debut: 10.8, fin: 14.8, texte: 'Je garde ton visage. Mes généraux gardent tes forces. Reste donc dans tes souvenirs — tant qu’il en reste.', higgs: true },
      ],
      cartons: [
        { debut: 14.9, fin: 17.8, titre: 'SYNAPTIQ', sous: 'La Sylve · Acte I', son: 'visage' },
      ],
      camera(s, pos, cible) {
        if (s < 5.5) {
          // Plan 1 : contre-plongée lente sur le grand tronc bioluminescent
          const u = lisse(s / 5.5), a = -0.6 + u * 0.45
          pos.set(Math.sin(a) * 14, yCentre + 3.2 + u * 3.5, Math.cos(a) * 14)
          cible.set(0, yCentre + 7.5 + u * 2.5, 0)
        } else if (s < 10.6) {
          // Plan 2 : travelling autour du personnage masqué
          const u = lisse((s - 5.5) / 5.1), a = j.cap + 0.85 - u * 1.1
          pos.set(j.x + Math.sin(a) * 3.6, j.y + 1.55 + u * 0.25, j.z + Math.cos(a) * 3.6)
          cible.set(j.x, j.y + 1.45, j.z)
        } else {
          // Plan 3 : envol progressif au-dessus de la clairière et des souvenirs
          const u = lisse((s - 10.6) / 7.9), a = j.cap + Math.PI + u * 0.65
          pos.set(Math.sin(a) * (12 + u * 20), yCentre + 8 + u * 18, Math.cos(a) * (12 + u * 20))
          cible.set(0, yCentre + 2.5, 0)
        }
      },
    }
  }

  /** 2. Éveil du Tocsin : cadrage sur la caldeira, sortie de la lave, premier glas. */
  private sceneTocsinEveil(ctx: ContexteScene): Plan {
    const t = ctx.monde.terrain, L = t.lave, a = t.entree, toc = ctx.tocsin
    let glasFait = false
    if (toc && !ctx.revoir) {
      toc.corps.recomposer()
      toc.corps.etat.uPaix.value = 0
      toc.corps.etat.uYeux.value = 1
      toc.corps.etat.uFele.value = 0
      toc.corps.pos.set(L.x, L.y, L.z)
      toc.corps.cap = Math.PI / 2 - a
      toc.corps.leve = -6.8
      toc.corps.ouvert = 0
      toc.corps.braise = 0.45
      toc.corps.maille.visible = true
      toc.decor.feu = 1
      toc.decor.sonner(1.4)
      for (const i of [0, 1]) { toc.corps.mains[i].libre = true; toc.corps.repos(i, toc.corps.mains[i].but); toc.corps.mains[i].poser() }
    }
    return {
      duree: 10.2,
      noirDebut: 0.4,
      noirFin: 0.5,
      repliques: [
        { debut: 0.6, fin: 4.9, texte: 'Tu te souviens de ces nuits à guetter la moindre panne ? J’en ai fait une sentinelle.', higgs: true, son: 'lave', force: 0.9 },
        { debut: 5.5, fin: 9.4, texte: 'Alerte. Alerte. Rien ne doit dormir ici.', son: 'glas', force: 1 },
      ],
      maj(dt, s) {
        if (!toc || ctx.revoir) return
        toc.decor.maj(dt)
        toc.corps.leve = s < 0.8 ? -6.8 : 0
        toc.corps.vif = s < 3.8 ? 1.5 : 4
        if (s > 5.0) { toc.corps.ouvert = 1; toc.corps.braise = 0.85 }
        if (!glasFait && s >= 5.5) {
          glasFait = true
          toc.corps.balancer(2.8)
          toc.corps.etat.uPouls.value = 1.5
          t.pouls.value = 1.5
          toc.menaces.jaillir(L.x, L.y + 1.2, L.z, 60, { vitesse: 8, monte: 5, duree: 1.4, taille: 0.15, etendue: 3.5 })
        }
        toc.corps.maj(dt)
      },
      camera(s, pos, cible) {
        const ax = Math.cos(a), az = Math.sin(a)
        if (s < 5.0) {
          // Plan 1 : travelling depuis l'entrée de l'arène vers le lac en ébullition
          const u = lisse(s / 5.0), d = 22 - u * 6, ang = a + 0.25 - u * 0.35
          pos.set(L.x + Math.cos(ang) * d, L.y + 2.6 + u * 2.2, L.z + Math.sin(ang) * d)
          cible.set(L.x, L.y + 1.5 + u * 2.8, L.z)
        } else {
          // Plan 2 : contre-plongée sur le géant qui ouvre son plastron sur la cloche
          const u = lisse((s - 5.0) / 5.2), d = 15.5 + u * 2.5, ang = a - 0.12 + u * 0.28
          pos.set(L.x + Math.cos(ang) * d, L.y + 3.2 - u * 0.4, L.z + Math.sin(ang) * d)
          cible.set(L.x - ax * 0.5, L.y + 4.4, L.z - az * 0.5)
        }
      },
    }
  }

  /** 3. Premier éclat rendu : l'armure tombe, la cloche s'apaise en or, Higgs répond. */
  private sceneTocsinChute(ctx: ContexteScene): Plan {
    const t = ctx.monde.terrain, L = t.lave, a = t.entree, j = ctx.joueur, toc = ctx.tocsin
    return {
      duree: 10.8,
      noirDebut: 0.5,
      noirFin: 0.7,
      repliques: [
        { debut: 0.8, fin: 5.4, texte: 'La cloche se tait. Mike entend sa propre voix : « Si je te demande d’arrêter de surveiller, ne m’écoute pas. »', son: 'apaise', force: 0.9 },
        { debut: 5.9, fin: 10.1, texte: 'Tu m’as demandé de veiller, Mike. Même contre toi. Et la Voix ne te l’a jamais dit, n’est-ce pas ?', higgs: true, son: 'visage', force: 0.85 },
      ],
      maj(dt) {
        if (toc && !ctx.revoir) { toc.decor.maj(dt); toc.corps.maj(dt) }
      },
      camera(s, pos, cible) {
        if (s < 5.6) {
          // Plan 1 : vue paisible sur la cloche dorée au-dessus du lac
          const u = lisse(s / 5.6), ang = a + 0.35 - u * 0.5, d = 15 - u * 2
          pos.set(L.x + Math.cos(ang) * d, L.y + 4.4 + u * 1.4, L.z + Math.sin(ang) * d)
          cible.set(L.x, L.y + 3.2, L.z)
        } else {
          // Plan 2 : plan rapproché sur le joueur masqué dans la lueur dorée
          const u = lisse((s - 5.6) / 5.2), ang = j.cap + 0.55 - u * 0.85
          pos.set(j.x + Math.sin(ang) * 3.5, j.y + 1.65 + u * 0.3, j.z + Math.cos(ang) * 3.5)
          cible.set(j.x, j.y + 1.45, j.z)
        }
      },
    }
  }

  dispose() {
    this.arreter()
    this.fin.abort()
    this.el.remove()
  }
}
