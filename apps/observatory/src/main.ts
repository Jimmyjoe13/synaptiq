import './style.css'
import * as THREE from 'three'
import { api, REGIONS, regionColor, type Brain, type Overview } from './api'
import { Nebula, type PickResult } from './nebula'
import { Minimap } from './minimap'
import { chargerAnatomie } from './rendu/cortex'
import type { ModeQualite } from './rendu/qualite'
import type { Mode } from './sylve/aventure/types'
import {
  iconArrowLeft,
  iconArrowRight,
  iconBrain,
  iconBrandMark,
  iconCamera,
  iconCheck,
  iconChevronRight,
  iconClock,
  iconClose,
  iconCopy,
  iconEye,
  iconFilter,
  iconHelp,
  iconLink,
  iconMaximize,
  iconMenu,
  iconPause,
  iconPlay,
  iconPulse,
  iconRadar,
  iconRefresh,
  iconSearch,
  iconShare,
  iconSliders,
  iconSylve,
  iconTimeline,
} from './icons'

/* ── état global ── */
type TimeWindow = 'all' | '24h' | '7d' | '30d'
interface NavEntry { brain: string | null; memoryId: string | null }

let overview: Overview | null = null
let nebula: Nebula | null = null
let minimap: Minimap | null = null
let focused: string | null = null
let currentMemory: { agent: string; id: string } | null = null
let booting = false
let recentMode = false
let timeWindow: TimeWindow = 'all'
let minImportance = 0
let tlCutoffMs: number | null = null
let navigatingHistory = false
const navStack: NavEntry[] = [{ brain: null, memoryId: null }]
let navIdx = 0

const hiddenRegions = new Set<string>()
const centers = new Map<string, { pos: THREE.Vector3; r: number }>()
const graphCache = new Map<string, ReturnType<typeof api.brain>>()
/** Graphe d'un cerveau, gardé en mémoire. Un échec n'y reste pas, sinon « Réessayer » rejouerait la même erreur. */
function chargerGraphe(agent: string) {
  const deja = graphCache.get(agent)
  if (deja) return deja
  const p = api.brain(agent)
  graphCache.set(agent, p)
  p.catch(() => graphCache.delete(agent))
  return p
}

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T
const veil = $('#veil')
const veilStatus = $('#veil-status')
const veilRetry = $('#veil-retry')
const veilRetryBtn = $('#veil-retry-btn')
const tooltip = $('#tooltip')
const detail = $('#detail')
const detailBody = $('#detail-body')
const searchWrap = $('#searchwrap')
const search = $<HTMLInputElement>('#search')
const searchClear = $('#search-clear')
const searchResults = $('#search-results')
const brainsPanel = $('#brains')
const brainsToggle = $<HTMLButtonElement>('#brains-toggle')
const drawerBackdrop = $('#drawer-backdrop')
const settingsPanel = $('#settings')
const settingsToggle = $<HTMLButtonElement>('#settings-toggle')
const recentToggle = $<HTMLButtonElement>('#recent-toggle')
const recentCountEl = $('#recent-count')
const navBackBtn = $<HTMLButtonElement>('#nav-back')
const navForwardBtn = $<HTMLButtonElement>('#nav-forward')
const legendReset = $('#legend-reset')
const filtersBadge = $('#filters-badge')
const filterSummary = $('#filter-summary')
const filterImportance = $<HTMLInputElement>('#filter-importance')
const filterImportanceVal = $('#filter-importance-val')
const emptyFilterBanner = $('#empty-filter-banner')
const minimapEl = $('#minimap')
const minimapToggle = $<HTMLButtonElement>('#minimap-toggle')
const isMobile = () => matchMedia('(max-width: 900px)').matches

/* ── réglages persistés ── */
interface Settings {
  bloom: number
  density: number
  rotation: number
  cortex: number
  flux: number
  galaxyOrbit: number
  showOrbits: boolean
  qualite: ModeQualite
  theme: 'dark' | 'light'
}
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches
const DEFAULTS: Settings = {
  bloom: 0.42,
  density: 1,
  rotation: REDUCED_MOTION ? 0 : 0.25,
  cortex: 1,
  flux: REDUCED_MOTION ? 0 : 1,
  galaxyOrbit: REDUCED_MOTION ? 0 : 0.22,
  showOrbits: true,
  qualite: 'auto',
  theme: 'dark',
}
const SETTINGS_KEY = 'synaptiq-observatory:settings'
const ONBOARDING_KEY = 'synaptiq-observatory:onboarded'
function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULTS }
    return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULTS }
  }
}
function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch { /* stockage indisponible */ }
}

/* ── utilitaires ── */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const fmt = (n: number) => n.toLocaleString('fr-FR')
const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`
const clampPct = (v: number) => Math.max(0, Math.min(100, Math.round(v * 100)))
const fmtReward = (v: number) => (v >= 0 && v <= 1 ? pct(v) : `${v >= 0 ? '+' : ''}${v.toFixed(1)}`)

function relTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 90) return 'à l’instant'
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`
  if (s < 86400 * 30) return `il y a ${Math.round(s / 86400)} j`
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

function fullDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function toast(msg: string, isError = false) {
  const region = $('#toast-region')
  const el = document.createElement('div')
  el.className = isError ? 'toast error' : 'toast'
  el.textContent = msg
  region.appendChild(el)
  setTimeout(() => el.remove(), 4500)
}

/* ── injection des icônes SVG ── */
function initIcons() {
  $('.brand-mark').innerHTML = iconBrandMark(22)
  brainsToggle.innerHTML = iconMenu(18)
  settingsToggle.innerHTML = iconSliders(18)
  $('#timeline-toggle').innerHTML = iconTimeline(17)
  $('#cinema-btn').innerHTML = iconMaximize(17)
  $('#export-btn').innerHTML = iconCamera(17)
  $('#help-toggle').innerHTML = iconHelp(17)
  $('#set-open-timeline').innerHTML = `${iconTimeline(15)}<span>Frise chronologique</span>`
  $('#set-open-cinema').innerHTML = `${iconMaximize(15)}<span>Mode cinéma</span>`
  $('#set-export-png').innerHTML = `${iconCamera(15)}<span>Exporter la vue PNG</span>`
  $('#set-open-guide').innerHTML = `${iconHelp(15)}<span>Guide rapide</span>`
  $('#tl-play').innerHTML = iconPlay(16)
  $('#tl-close').innerHTML = iconClose(15)
  $('#ob-close').innerHTML = iconClose(15)
  $('.search-icon').innerHTML = iconSearch(16)
  searchClear.innerHTML = iconClose(15)
  $('#settings-close').innerHTML = iconClose(16)
  $('#detail-close').innerHTML = iconClose(16)
  $('[data-ic="brain"]').innerHTML = iconBrain(15)
  $('[data-ic="filter"]').innerHTML = iconFilter(15)
  $('[data-ic="pulse"]').innerHTML = iconPulse(15)
  $('[data-ic="sylve"]').innerHTML = iconSylve(16)
  $('[data-ic="radar"]').innerHTML = iconRadar(14)
  navBackBtn.innerHTML = iconArrowLeft(15)
  navForwardBtn.innerHTML = iconArrowRight(15)
  minimapToggle.innerHTML = iconClose(14)
}

/* ── liens profonds URL (#brain=...&mem=...) ── */
function parseUrlHash(): { brain: string | null; mem: string | null } {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash
  if (!raw) return { brain: null, mem: null }
  const params = new URLSearchParams(raw)
  return { brain: params.get('brain') ?? params.get('sylve'), mem: params.get('mem') }
}

function syncUrlHash() {
  if (document.body.classList.contains('en-sylve')) return // la Sylve tient sa propre adresse
  const params = new URLSearchParams()
  if (focused) params.set('brain', focused)
  if (currentMemory?.id) params.set('mem', currentMemory.id)
  const q = params.toString()
  const target = q ? `#${q}` : `${location.pathname}${location.search}`
  history.replaceState(null, '', target)
}

/* ── historique de navigation ── */
function syncHistoryButtons() {
  navBackBtn.disabled = navIdx <= 0
  navForwardBtn.disabled = navIdx >= navStack.length - 1
}

function pushHistory(brain: string | null, memoryId: string | null) {
  if (navigatingHistory) return
  const cur = navStack[navIdx]
  if (cur && cur.brain === brain && cur.memoryId === memoryId) return
  navStack.splice(navIdx + 1)
  navStack.push({ brain, memoryId })
  if (navStack.length > 50) navStack.shift()
  navIdx = navStack.length - 1
  syncHistoryButtons()
}

function applyHistory(entry: NavEntry) {
  navigatingHistory = true
  try {
    if (entry.memoryId && entry.brain) {
      void openMemory(entry.brain, entry.memoryId)
    } else {
      focusBrainUI(entry.brain)
    }
  } finally {
    navigatingHistory = false
    syncHistoryButtons()
  }
}

function goBack() {
  if (navIdx <= 0) return
  navIdx--
  applyHistory(navStack[navIdx])
}

function goForward() {
  if (navIdx >= navStack.length - 1) return
  navIdx++
  applyHistory(navStack[navIdx])
}

navBackBtn.addEventListener('click', goBack)
navForwardBtn.addEventListener('click', goForward)

/* ── recentrage de la 3D dans l'espace libre ── */
function majMarges() {
  if (!nebula) return
  const large = !isMobile() && !document.body.classList.contains('cinema-mode')
  const gauche = large && !brainsPanel.classList.contains('collapsed') ? brainsPanel.offsetLeft + brainsPanel.offsetWidth : 0
  const droite = large && !detail.hidden ? detail.offsetWidth + 20 : 0
  const radar = large && detail.hidden && !minimapEl.classList.contains('collapsed') ? minimapEl.offsetHeight : 0
  nebula.setMarges(gauche, droite, radar)
}
// les panneaux s'ouvrent par classe ou par attribut : un seul observateur suffit
const guetteur = new MutationObserver(majMarges)
guetteur.observe(brainsPanel, { attributes: true, attributeFilter: ['class'] })
guetteur.observe(minimapEl, { attributes: true, attributeFilter: ['class'] })
guetteur.observe(detail, { attributes: true, attributeFilter: ['hidden'] })
guetteur.observe(document.body, { attributes: true, attributeFilter: ['class'] })
addEventListener('resize', majMarges)

/* ── dock latéral & tiroir mobile ── */
function syncDockAria() {
  if (isMobile()) {
    const open = brainsPanel.classList.contains('open')
    brainsToggle.setAttribute('aria-expanded', open ? 'true' : 'false')
    drawerBackdrop.hidden = !open
  } else {
    brainsPanel.classList.remove('open')
    drawerBackdrop.hidden = true
    const expanded = !brainsPanel.classList.contains('collapsed')
    brainsToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false')
  }
}

function setDrawerOpen(open: boolean) {
  if (isMobile()) brainsPanel.classList.toggle('open', open)
  else brainsPanel.classList.toggle('collapsed', !open)
  syncDockAria()
}

function wireDock() {
  syncDockAria()
  brainsToggle.addEventListener('click', () => {
    if (isMobile()) setDrawerOpen(!brainsPanel.classList.contains('open'))
    else setDrawerOpen(brainsPanel.classList.contains('collapsed'))
  })
  drawerBackdrop.addEventListener('click', () => setDrawerOpen(false))
  $('#scene').addEventListener('pointerdown', () => {
    if (isMobile() && brainsPanel.classList.contains('open')) setDrawerOpen(false)
  })
  addEventListener('resize', syncDockAria)

  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.dock-tab')]
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab
      tabs.forEach(t => {
        const active = t === tab
        t.classList.toggle('active', active)
        t.setAttribute('aria-selected', active ? 'true' : 'false')
      })
      $('#tab-brains').hidden = target !== 'brains'
      $('#tab-filters').hidden = target !== 'filters'
    })
  })
}

/* ── disposition des cerveaux : spirale dorée ── */
function layoutBrains(brains: Brain[]) {
  centers.clear()
  const sorted = [...brains].sort((a, b) => b.total - a.total)
  const max = Math.max(...sorted.map(b => b.total), 1)
  sorted.forEach((b, i) => {
    const r = 13 + 21 * Math.sqrt(b.total / max)
    if (i === 0) { centers.set(b.agent_id, { pos: new THREE.Vector3(0, 0, 0), r }); return }
    const ring = Math.ceil((Math.sqrt(1 + (4 * i) / 3) - 1) / 2) // anneaux de 6, 12, 18…
    const debut = (ring - 1) * ring * 3 + 1
    // répartis sur tout l'anneau même s'il n'est pas plein, les gros se faisant face
    const perRing = Math.min(ring * 6, sorted.length - debut)
    const rang = i - debut
    const place = rang % 2 ? Math.ceil(perRing / 2) + (rang >> 1) : rang >> 1
    const ang = (place / perRing) * Math.PI * 2 + (ring === 1 ? Math.PI : 0.5)
    const dist = 42 + ring * 36
    const y = Math.sin(i * 2.4) * 14
    centers.set(b.agent_id, { pos: new THREE.Vector3(Math.cos(ang) * dist, y, Math.sin(ang) * dist), r })
  })
}

/* ── fil d'Ariane ── */
function updateCrumb() {
  const crumb = $('#crumb')
  const sep = `<span class="crumb-sep" aria-hidden="true">${iconChevronRight(12)}</span>`
  const parts: string[] = []
  parts.push(focused
    ? `<button type="button" class="crumb-link" data-nav="root">constellation</button>`
    : `<span class="crumb-cur">constellation</span>`)
  if (focused) {
    parts.push(sep)
    parts.push(currentMemory
      ? `<button type="button" class="crumb-link" data-nav="brain">${esc(focused)}</button>`
      : `<span class="crumb-cur">${esc(focused)}</span>`)
  }
  if (currentMemory) {
    parts.push(`${sep}<span class="crumb-cur crumb-mem">souvenir ${esc(currentMemory.id.slice(0, 8))}</span>`)
  }
  crumb.innerHTML = parts.join('')
  crumb.querySelectorAll<HTMLButtonElement>('.crumb-link').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.nav === 'root') focusBrainUI(null)
      else if (btn.dataset.nav === 'brain' && focused) {
        detail.hidden = true
        document.body.classList.remove('detail-open')
        currentMemory = null
        nebula?.selectNode(focused, null)
        nebula?.focusBrain(focused)
        updateCrumb()
        syncUrlHash()
        pushHistory(focused, null)
      }
    })
  })
}

/* ── panneau liste des cerveaux ── */
function renderBrainList() {
  if (!overview) return
  const ul = $('#brain-list')
  ul.innerHTML = ''
  const sorted = [...overview.brains].sort((a, b) => b.total - a.total)
  const maxTotal = Math.max(...sorted.map(b => b.total), 1)
  $('#brains-count').textContent = String(sorted.length)

  for (const b of sorted) {
    const li = document.createElement('li')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'brain-btn'
    btn.dataset.agent = b.agent_id
    btn.setAttribute('aria-pressed', focused === b.agent_id ? 'true' : 'false')
    btn.classList.toggle('active', focused === b.agent_id)
    const topComp = Object.entries(b.compartments).sort((a, c) => c[1] - a[1])[0]?.[0] ?? ''
    const color = regionColor(topComp)
    const barPct = Math.max(4, Math.round((b.total / maxTotal) * 100))
    btn.innerHTML = `
      <span class="brain-row">
        <span class="brain-orb" style="background:${color};box-shadow:0 0 8px ${color}"></span>
        <span class="brain-name">${esc(b.agent_id)}</span>
        <span class="brain-n">${fmt(b.total)}</span>
      </span>
      <span class="brain-sub">
        <span class="brain-bar"><i style="width:${barPct}%;background:${color}"></i></span>
        <span class="brain-age">${relTime(b.last_write)}</span>
      </span>`
    btn.title = `${fmt(b.total)} souvenirs · dernier écrit ${relTime(b.last_write)}`
    btn.addEventListener('click', () => focusBrainUI(b.agent_id))
    li.appendChild(btn)
    ul.appendChild(li)
  }
}

function focusBrainUI(agent: string | null, noter = true) {
  focused = agent
  currentMemory = null
  detail.hidden = true
  document.body.classList.remove('detail-open')
  nebula?.focusBrain(agent)
  document.querySelectorAll<HTMLButtonElement>('.brain-btn').forEach(el => {
    const isAct = el.dataset.agent === agent
    el.classList.toggle('active', isAct)
    el.setAttribute('aria-pressed', isAct ? 'true' : 'false')
  })
  if (isMobile()) setDrawerOpen(false)
  updateCrumb()
  syncUrlHash()
  renderLegend()
  applyFilters()
  if (noter) pushHistory(agent, null)
}

/* ── filtres combinés (fenêtre temporelle + importance + régions) ── */
function windowToHours(w: TimeWindow): number | null {
  if (w === '24h') return 24
  if (w === '7d') return 168
  if (w === '30d') return 720
  return null
}

function countRegionFallback(comp: string): number {
  if (!overview) return 0
  if (focused) {
    const b = overview.brains.find(x => x.agent_id === focused)
    return b?.compartments[comp] ?? 0
  }
  return overview.brains.reduce((acc, b) => acc + (b.compartments[comp] ?? 0), 0)
}

function applyFilters() {
  const maxAgeHours = windowToHours(timeWindow)
  nebula?.setFilters({ hiddenRegions, maxAgeHours, minImportance, cutoffMs: tlCutoffMs })

  const activeFilterCount = hiddenRegions.size + (timeWindow !== 'all' ? 1 : 0) + (minImportance > 0 ? 1 : 0)
  filtersBadge.textContent = activeFilterCount ? String(activeFilterCount) : ''
  filtersBadge.hidden = activeFilterCount === 0
  legendReset.hidden = activeFilterCount === 0

  const counts = nebula?.getFilterCounts(focused)
  if (counts && counts.total > 0) {
    filterSummary.textContent = `${fmt(counts.visible)} / ${fmt(counts.total)} visibles`
    emptyFilterBanner.hidden = counts.visible > 0
    document.querySelectorAll<HTMLButtonElement>('.legend-btn').forEach(btn => {
      const reg = btn.dataset.region!
      const cEl = btn.querySelector('.legend-count')
      if (cEl) cEl.textContent = fmt(counts.byRegion[reg] ?? 0)
    })
  } else {
    filterSummary.textContent = ''
    emptyFilterBanner.hidden = true
  }
}

function resetAllFilters() {
  hiddenRegions.clear()
  timeWindow = 'all'
  minImportance = 0
  filterImportance.value = '0'
  filterImportanceVal.textContent = '0%'
  document.querySelectorAll<HTMLButtonElement>('.chip-btn[data-window]').forEach(btn => {
    const act = btn.dataset.window === 'all'
    btn.classList.toggle('active', act)
    btn.setAttribute('aria-pressed', act ? 'true' : 'false')
  })
  renderLegend()
  applyFilters()
}

function wireFilters() {
  document.querySelectorAll<HTMLButtonElement>('.chip-btn[data-window]').forEach(btn => {
    btn.addEventListener('click', () => {
      timeWindow = btn.dataset.window as TimeWindow
      document.querySelectorAll<HTMLButtonElement>('.chip-btn[data-window]').forEach(b => {
        const act = b === btn
        b.classList.toggle('active', act)
        b.setAttribute('aria-pressed', act ? 'true' : 'false')
      })
      applyFilters()
    })
  })
  filterImportance.addEventListener('input', () => {
    const val = Number(filterImportance.value)
    minImportance = val / 100
    filterImportanceVal.textContent = `${val}%`
    applyFilters()
  })
  legendReset.addEventListener('click', resetAllFilters)
  $('#empty-filter-reset').addEventListener('click', resetAllFilters)
}

function renderLegend() {
  const ul = $('#legend-list')
  ul.innerHTML = ''
  const counts = nebula?.getFilterCounts(focused)
  for (const [key, r] of Object.entries(REGIONS)) {
    const li = document.createElement('li')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'legend-btn'
    btn.dataset.region = key
    const isHidden = hiddenRegions.has(key)
    btn.classList.toggle('off', isHidden)
    btn.setAttribute('aria-pressed', isHidden ? 'false' : 'true')
    const count = counts && counts.total > 0 ? (counts.byRegion[key] ?? 0) : countRegionFallback(key)
    btn.innerHTML = `
      <span class="legend-dot" style="background:${r.color};box-shadow:0 0 8px ${r.color}"></span>
      <span class="legend-labels">
        <span class="legend-title">${r.title}</span>
        <span class="legend-region">${r.region}</span>
      </span>
      <span class="legend-count">${fmt(count)}</span>`
    btn.addEventListener('click', () => {
      if (hiddenRegions.has(key)) hiddenRegions.delete(key)
      else hiddenRegions.add(key)
      const nowHidden = hiddenRegions.has(key)
      btn.classList.toggle('off', nowHidden)
      btn.setAttribute('aria-pressed', nowHidden ? 'false' : 'true')
      applyFilters()
    })
    li.appendChild(btn)
    ul.appendChild(li)
  }
}

/* ── mode activité récente (24 h) ── */
function updateRecentBadge() {
  if (!nebula) return
  const n = nebula.getRecentCount24h()
  recentCountEl.textContent = n > 0 ? fmt(n) : ''
  recentCountEl.hidden = n === 0
}

recentToggle.addEventListener('click', () => {
  recentMode = !recentMode
  recentToggle.setAttribute('aria-pressed', recentMode ? 'true' : 'false')
  nebula?.setRecentMode(recentMode)
})

/* ── minimap / radar ── */
minimapToggle.addEventListener('click', () => {
  const collapsed = minimapEl.classList.toggle('collapsed')
  minimapToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  minimapToggle.innerHTML = collapsed ? iconRadar(14) : iconClose(14)
})

/* ── tooltip au survol ── */
function onHover(p: PickResult | null) {
  if (!p) { tooltip.classList.remove('show'); tooltip.setAttribute('aria-hidden', 'true'); return }
  const r = REGIONS[p.node.c]
  tooltip.innerHTML = `<div class="tt-meta">${esc(p.agent)} · ${r?.title ?? esc(p.node.c)} · ${relTime(p.node.ts)}</div>
    <div>${esc(p.node.x || '…')}</div>`
  const tw = tooltip.offsetWidth || 320
  const th = tooltip.offsetHeight || 110
  tooltip.style.left = `${Math.max(12, Math.min(p.screen.x, innerWidth - tw - 24))}px`
  tooltip.style.top = `${Math.max(68, Math.min(p.screen.y, innerHeight - th - 24))}px`
  tooltip.classList.add('show')
  tooltip.setAttribute('aria-hidden', 'false')
}

/* ── panneau détail d'un souvenir ── */
function renderDetailSkeleton() {
  return `
    <div class="skel-wrap" aria-busy="true" aria-label="Chargement du souvenir">
      <div class="skel-pills"><span class="skel-pill"></span><span class="skel-pill"></span><span class="skel-pill"></span></div>
      <div class="skel-line"></div>
      <div class="skel-line w85"></div>
      <div class="skel-line w65"></div>
      <div class="skel-grid"><div class="skel-card"></div><div class="skel-card"></div><div class="skel-card"></div></div>
      <div class="skel-card"></div>
    </div>`
}

async function openMemory(agent: string, id: string) {
  // un souvenir lié peut vivre dans un autre cerveau ; pas d'étape d'historique entre les deux
  if (focused !== agent) focusBrainUI(agent, false)
  currentMemory = { agent, id }
  onHover(null)
  detail.hidden = false
  document.body.classList.add('detail-open')
  detailBody.innerHTML = renderDetailSkeleton()
  nebula?.selectNode(agent, id)
  updateCrumb()
  syncUrlHash()
  pushHistory(agent, id)
  try {
    const m = await api.memory(id)
    if (currentMemory?.id !== id) return
    const r = REGIONS[m.compartment]
    const color = regionColor(m.compartment)
    const meters = [
      { label: 'Importance', val: pct(m.importance), w: clampPct(m.importance) },
      { label: 'Confiance', val: pct(m.confidence), w: clampPct(m.confidence) },
      { label: 'Récompense', val: fmtReward(m.reward), w: clampPct(Math.min(1, Math.max(0, m.reward))) },
    ]
    detailBody.innerHTML = `
      <div class="d-tags">
        <span class="d-tag region" style="background:${color}">${r?.title ?? esc(m.compartment)}</span>
        ${r?.region ? `<span class="d-tag">${r.region}</span>` : ''}
        <span class="d-tag">${esc(m.agent_id)}</span>
        <span class="d-tag">${esc(m.status)}</span>
      </div>
      <div class="d-content">${esc(m.content)}</div>
      <div class="d-meters">
        ${meters.map(mt => `<div class="d-meter"><b>${mt.val}</b><span>${mt.label}</span>
          <div class="bar"><i style="width:${mt.w}%"></i></div></div>`).join('')}
      </div>
      <div class="d-facts">
        <div class="d-fact" title="${fullDate(m.created_at)}"><span class="d-fact-ic">${iconClock(13)}</span><span>Créé ${relTime(m.created_at)} · ${fullDate(m.created_at)}</span></div>
        <div class="d-fact"><span class="d-fact-ic">${iconEye(13)}</span><span>Accédé ${m.access_count}× · ${relTime(m.last_accessed ?? null)}</span></div>
        <div class="d-fact"><span class="d-fact-ic">${iconLink(13)}</span><span>${m.links.length} lien${m.links.length > 1 ? 's' : ''} d’intrication${m.source ? ' · source ' + esc(m.source) : ''}</span></div>
        <div class="d-id-row">
          <span class="d-id-val" title="${esc(m.id)}">${esc(m.id)}</span>
          <div class="d-id-actions">
            <button type="button" class="d-copy-btn" id="d-copy-id">${iconCopy(13)}<span>Copier l’ID</span></button>
            <button type="button" class="d-copy-btn" id="d-copy-link">${iconShare(13)}<span>Lien</span></button>
          </div>
        </div>
      </div>
      ${m.links.length ? `<div class="d-links"><h3>Souvenirs liés · ${m.links.length}</h3>
        ${m.links.map(l => `<button type="button" class="d-link" data-id="${l.other_id}" data-agent="${esc(l.agent_id)}">
          <em>${esc(l.agent_id)} · ${REGIONS[l.c]?.title ?? esc(l.c)} · ${esc(l.kind)}</em>
          <span class="d-link-x">${esc(l.excerpt || '…')}</span>
        </button>`).join('')}
      </div>` : `<div class="d-empty">Aucune intrication active sur ce souvenir.</div>`}`

    const copyBtn = detailBody.querySelector<HTMLButtonElement>('#d-copy-id')
    copyBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(m.id)
        copyBtn.innerHTML = `${iconCheck(13)}<span>Copié</span>`
        toast('Identifiant copié dans le presse-papiers')
        setTimeout(() => { copyBtn.innerHTML = `${iconCopy(13)}<span>Copier l’ID</span>` }, 2000)
      } catch {
        toast('Impossible de copier l’identifiant', true)
      }
    })

    const linkBtn = detailBody.querySelector<HTMLButtonElement>('#d-copy-link')
    linkBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href)
        linkBtn.innerHTML = `${iconCheck(13)}<span>Copié</span>`
        toast('Lien direct copié dans le presse-papiers')
        setTimeout(() => { linkBtn.innerHTML = `${iconShare(13)}<span>Lien</span>` }, 2000)
      } catch {
        toast('Impossible de copier le lien direct', true)
      }
    })

    detailBody.querySelectorAll<HTMLButtonElement>('.d-link').forEach(el => {
      el.addEventListener('click', () => openMemory(el.dataset.agent!, el.dataset.id!))
    })
  } catch (e) {
    detailBody.innerHTML = `
      <div class="d-error">
        <span>Impossible de lire ce souvenir — ${esc((e as Error).message)}</span>
        <button type="button" class="retry-btn" id="d-retry">${iconRefresh(14)}<span>Réessayer</span></button>
      </div>`
    detailBody.querySelector('#d-retry')?.addEventListener('click', () => openMemory(agent, id))
  }
}

detail.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const links = [...detail.querySelectorAll<HTMLElement>('.d-link')]
  if (!links.length) return
  e.preventDefault()
  const i = links.indexOf(document.activeElement as HTMLElement)
  const next = e.key === 'ArrowDown' ? Math.min(i + 1, links.length - 1) : Math.max(i - 1, 0)
  links[next].focus()
})

function closeDetail() {
  detail.hidden = true
  document.body.classList.remove('detail-open')
  currentMemory = null
  if (focused) nebula?.selectNode(focused, null)
  updateCrumb()
  syncUrlHash()
  pushHistory(focused, null)
}
$('#detail-close').addEventListener('click', closeDetail)

/* ── glisser vers le bas pour fermer le détail (tactile) ── */
let swipeY: number | null = null
detail.addEventListener('touchstart', e => {
  swipeY = detail.scrollTop <= 0 ? e.touches[0].clientY : null
}, { passive: true })
detail.addEventListener('touchmove', e => {
  if (swipeY === null) return
  const dy = e.touches[0].clientY - swipeY
  if (dy > 0 && detail.scrollTop <= 0) {
    detail.style.transition = 'none'
    detail.style.transform = `translateY(${Math.min(dy, 150)}px)`
  }
}, { passive: true })
detail.addEventListener('touchend', e => {
  if (swipeY === null) return
  const dy = (e.changedTouches[0]?.clientY ?? swipeY) - swipeY
  detail.style.transition = ''
  detail.style.transform = ''
  if (dy > 90) closeDetail()
  swipeY = null
})

/* ── recherche : surbrillance + clavier ── */
let searchTimer: number | undefined
let srActive = -1

function highlight(text: string, q: string): string {
  const safe = esc(text)
  const terms = q.trim().split(/\s+/).filter(t => t.length >= 2)
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!terms.length) return safe
  return safe.replace(new RegExp(`(${terms.join('|')})`, 'gi'), '<mark>$1</mark>')
}
function srItems(): HTMLButtonElement[] {
  return [...searchResults.querySelectorAll<HTMLButtonElement>('.sr-item[data-id]')]
}
function setSrActive(i: number) {
  const items = srItems()
  srActive = items.length ? Math.max(0, Math.min(i, items.length - 1)) : -1
  items.forEach((el, j) => {
    el.classList.toggle('active', j === srActive)
    el.setAttribute('aria-selected', j === srActive ? 'true' : 'false')
  })
  items[srActive]?.scrollIntoView({ block: 'nearest' })
}
function hideResults() {
  searchResults.hidden = true
  search.setAttribute('aria-expanded', 'false')
  srActive = -1
}
function syncSearchInputUI() {
  const hasVal = search.value.length > 0
  searchWrap.classList.toggle('has-value', hasVal)
  searchClear.hidden = !hasVal
}

searchClear.addEventListener('click', () => {
  search.value = ''
  syncSearchInputUI()
  hideResults()
  search.focus()
})

search.addEventListener('input', () => {
  syncSearchInputUI()
  clearTimeout(searchTimer)
  const q = search.value.trim()
  if (q.length < 2) { hideResults(); return }
  searchTimer = window.setTimeout(async () => {
    try {
      const hits = await api.search(q, focused ?? undefined)
      renderResults(hits, q)
    } catch (e) { toast((e as Error).message, true) }
  }, 220)
})

search.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.stopPropagation(); hideResults(); search.blur(); return }
  if (searchResults.hidden) return
  if (e.key === 'ArrowDown') { e.preventDefault(); setSrActive(srActive + 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setSrActive(srActive - 1) }
  else if (e.key === 'Enter') { e.preventDefault(); (srItems()[srActive] ?? srItems()[0])?.click() }
})

function renderResults(hits: Awaited<ReturnType<typeof api.search>>, q: string) {
  srActive = -1
  if (!hits.length) {
    searchResults.innerHTML = '<div class="sr-empty">Aucun écho dans la mémoire pour cette requête.</div>'
    searchResults.hidden = false
    search.setAttribute('aria-expanded', 'true')
    return
  }
  searchResults.innerHTML = hits.map(h => {
    const r = REGIONS[h.compartment]
    return `<button type="button" class="sr-item" data-id="${h.id}" data-agent="${esc(h.agent_id)}" role="option" aria-selected="false">
      <div class="sr-meta"><span class="sr-dot" style="background:${regionColor(h.compartment)}"></span>
        ${esc(h.agent_id)} · ${r?.title ?? esc(h.compartment)} · importance ${pct(h.score)}</div>
      <div class="sr-x">${highlight(h.excerpt, q)}</div></button>`
  }).join('')
  searchResults.hidden = false
  search.setAttribute('aria-expanded', 'true')
  searchResults.querySelectorAll<HTMLButtonElement>('.sr-item').forEach((el, i) => {
    el.addEventListener('click', () => {
      if (!el.dataset.id) return
      hideResults()
      search.value = ''
      syncSearchInputUI()
      void openMemory(el.dataset.agent!, el.dataset.id)
    })
    el.addEventListener('mouseenter', () => setSrActive(i))
  })
}

document.addEventListener('click', e => {
  const target = e.target as HTMLElement
  if (!target.closest('#searchwrap')) hideResults()
  if (!settingsPanel.hidden && !target.closest('#settings') && !target.closest('#settings-toggle')) {
    setSettingsOpen(false)
  }
})

/* ── thème clair / sombre ── */
function applyTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'light' ? '#eef2f7' : '#03060d')
  nebula?.setTheme(theme)
  minimap?.setTheme(theme)
}

/* ── export PNG de la vue 3D ── */
function exportViewPNG() {
  if (!nebula) return
  try {
    const rawUrl = nebula.capturePNG()
    const img = new Image()
    img.onload = () => {
      const cv = document.createElement('canvas')
      cv.width = img.width
      cv.height = img.height
      const ctx = cv.getContext('2d')!
      ctx.drawImage(img, 0, 0)

      const isLight = document.documentElement.dataset.theme === 'light'
      const label = `SYNAPTIQ · OBSERVATOIRE · ${focused ?? 'constellation'} · ${new Date().toLocaleDateString('fr-FR')}`
      ctx.font = '500 13px "JetBrains Mono", monospace'
      const tw = ctx.measureText(label).width
      ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.84)' : 'rgba(6, 10, 22, 0.78)'
      ctx.fillRect(16, cv.height - 42, tw + 24, 28)
      ctx.fillStyle = isLight ? '#0f172a' : '#dce7ff'
      ctx.fillText(label, 28, cv.height - 23)

      const scope = (focused ?? 'constellation').replace(/[^a-z0-9_-]+/gi, '-')
      const dateStr = new Date().toISOString().slice(0, 10)
      const a = document.createElement('a')
      a.href = cv.toDataURL('image/png')
      a.download = `synaptiq-observatoire-${scope}-${dateStr}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      toast('Capture PNG enregistrée')
    }
    img.src = rawUrl
  } catch (e) {
    toast('Impossible d’exporter la capture : ' + (e as Error).message, true)
  }
}

/* ── onboarding discret au premier lancement ── */
const ONBOARDING_STEPS = [
  {
    title: 'Naviguer la constellation',
    text: 'Glissez pour orbiter, utilisez la molette ou pincez pour plonger. Cliquez un cerveau ou le Radar pour y voler directement.',
  },
  {
    title: 'Rechercher & filtrer',
    text: 'Appuyez sur / pour interroger tous les souvenirs, filtrez par date, importance ou région, ou activez le mode 24 h.',
  },
  {
    title: 'Ambiance & outils',
    text: 'Explorer vous fait entrer à pied dans un cerveau : la Sylve. Réglages dose le cortex et les influx, change de thème et exporte en PNG.',
  },
]

const obEl = $('#onboarding')
let obStep = 0

function renderOnboardingStep() {
  const step = ONBOARDING_STEPS[obStep]
  $('#ob-step-badge').textContent = `${obStep + 1} / ${ONBOARDING_STEPS.length}`
  $('#ob-title').textContent = step.title
  $('#ob-text').textContent = step.text
  $('#ob-next').textContent = obStep === ONBOARDING_STEPS.length - 1 ? 'Commencer' : 'Suivant'
  document.querySelectorAll('.ob-dot').forEach((d, idx) => d.classList.toggle('active', idx === obStep))
}

function openOnboarding(startAt = 0) {
  if (!tlEl.hidden) closeTimeline()
  obStep = startAt
  renderOnboardingStep()
  obEl.hidden = false
}

function closeOnboarding() {
  obEl.hidden = true
  try { localStorage.setItem(ONBOARDING_KEY, '1') } catch { /* stockage indisponible */ }
}

function wireOnboarding() {
  $('#ob-next').addEventListener('click', () => {
    if (obStep < ONBOARDING_STEPS.length - 1) { obStep++; renderOnboardingStep() }
    else closeOnboarding()
  })
  $('#ob-skip').addEventListener('click', closeOnboarding)
  $('#ob-close').addEventListener('click', closeOnboarding)
  $('#help-toggle').addEventListener('click', () => openOnboarding(0))
  $('#set-open-guide').addEventListener('click', () => { setSettingsOpen(false); openOnboarding(0) })
  $('#export-btn').addEventListener('click', exportViewPNG)
  $('#set-export-png').addEventListener('click', exportViewPNG)
}

/* ── frise chronologique (rejeu temporel) ── */
const tlEl = $('#timeline')
const tlToggle = $<HTMLButtonElement>('#timeline-toggle')
const tlPlayBtn = $<HTMLButtonElement>('#tl-play')
const tlSlider = $<HTMLInputElement>('#tl-slider')
const tlDateEl = $('#tl-date')
const tlCountEl = $('#tl-count')
const tlSpeedBtn = $<HTMLButtonElement>('#tl-speed')
const TL_SPEEDS = [1, 2, 5]
let tlSpeedIdx = 0
let tlPlaying = false
let tlRaf = 0
let tlLastTs = 0
let tlProgress = 1000

function setTlPlaying(play: boolean) {
  tlPlaying = play
  tlPlayBtn.innerHTML = play ? iconPause(16) : iconPlay(16)
  if (!play) {
    if (tlRaf) cancelAnimationFrame(tlRaf)
    tlRaf = 0
    return
  }
  if (tlProgress >= 1000) {
    tlProgress = 0
    tlSlider.value = '0'
  }
  tlLastTs = performance.now()
  const step = (now: number) => {
    if (!tlPlaying) return
    const dt = Math.min(0.1, (now - tlLastTs) / 1000)
    tlLastTs = now
    tlProgress = Math.min(1000, tlProgress + (1000 / 18) * TL_SPEEDS[tlSpeedIdx] * dt)
    tlSlider.value = String(Math.round(tlProgress))
    applyTimelineProgress(tlProgress)
    if (tlProgress >= 1000) setTlPlaying(false)
    else tlRaf = requestAnimationFrame(step)
  }
  tlRaf = requestAnimationFrame(step)
}

function applyTimelineProgress(prog: number) {
  if (!nebula) return
  const { minMs, maxMs } = nebula.getTimeRange()
  const cutoff = minMs + (maxMs - minMs) * (prog / 1000)
  tlCutoffMs = prog >= 999 ? null : cutoff
  const res = nebula.setTimeCutoff(tlCutoffMs, focused)
  const d = new Date(cutoff)
  tlDateEl.textContent = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
  tlCountEl.textContent = `${fmt(res.visible)} / ${fmt(res.total)}`
}

function openTimeline() {
  if (!obEl.hidden) closeOnboarding()
  tlEl.hidden = false
  document.body.classList.add('timeline-open')
  tlToggle.setAttribute('aria-pressed', 'true')
  tlProgress = Number(tlSlider.value)
  applyTimelineProgress(tlProgress)
}

function closeTimeline() {
  setTlPlaying(false)
  tlEl.hidden = true
  document.body.classList.remove('timeline-open')
  tlToggle.setAttribute('aria-pressed', 'false')
  tlCutoffMs = null
  applyFilters()
}

function wireTimeline() {
  tlToggle.addEventListener('click', () => (tlEl.hidden ? openTimeline() : closeTimeline()))
  $('#set-open-timeline').addEventListener('click', () => { setSettingsOpen(false); openTimeline() })
  $('#tl-close').addEventListener('click', closeTimeline)
  tlPlayBtn.addEventListener('click', () => setTlPlaying(!tlPlaying))
  tlSpeedBtn.addEventListener('click', () => {
    tlSpeedIdx = (tlSpeedIdx + 1) % TL_SPEEDS.length
    tlSpeedBtn.textContent = `${TL_SPEEDS[tlSpeedIdx]}×`
  })
  tlSlider.addEventListener('input', () => {
    setTlPlaying(false)
    tlProgress = Number(tlSlider.value)
    applyTimelineProgress(tlProgress)
  })
}

/* ── mode cinéma ── */
function setCinemaMode(active: boolean) {
  document.body.classList.toggle('cinema-mode', active)
  $('#cinema-exit').hidden = !active
  if (active) setSettingsOpen(false)
}

function wireCinema() {
  $('#cinema-btn').addEventListener('click', () => setCinemaMode(true))
  $('#set-open-cinema').addEventListener('click', () => setCinemaMode(true))
  $('#cinema-exit').addEventListener('click', () => setCinemaMode(false))
}

/* ── préréglages d'ambiance & panneau de réglages ── */
const CLES_AMBIANCE = ['rotation', 'cortex', 'flux', 'galaxyOrbit'] as const
type PresetValues = Pick<Settings, (typeof CLES_AMBIANCE)[number] | 'showOrbits'>
const AMBIANCES: Record<string, PresetValues> = {
  calm:          { rotation: 0.12, cortex: 1.00, flux: 0.50, galaxyOrbit: 0.08, showOrbits: true },
  living:        { rotation: 0.25, cortex: 1.00, flux: 1.00, galaxyOrbit: 0.22, showOrbits: true },
  intense:       { rotation: 0.50, cortex: 0.70, flux: 1.90, galaxyOrbit: 0.70, showOrbits: true },
  contemplative: { rotation: 0.06, cortex: 1.25, flux: 0.20, galaxyOrbit: 0.02, showOrbits: false },
}

function setSettingsOpen(open: boolean) {
  settingsPanel.hidden = !open
  settingsToggle.setAttribute('aria-expanded', open ? 'true' : 'false')
}

function wireSettings() {
  const s = loadSettings()
  settingsToggle.addEventListener('click', () => setSettingsOpen(settingsPanel.hidden))
  $('#settings-close').addEventListener('click', () => setSettingsOpen(false))

  type NumSettingKey = 'bloom' | 'density' | (typeof CLES_AMBIANCE)[number]
  const rows: { id: string; key: NumSettingKey; apply: (v: number) => void }[] = [
    { id: 'set-bloom', key: 'bloom', apply: v => nebula?.setBloom(v) },
    { id: 'set-density', key: 'density', apply: v => nebula?.setPointScale(v) },
    { id: 'set-rotation', key: 'rotation', apply: v => nebula?.setRotation(v) },
    { id: 'set-cortex', key: 'cortex', apply: v => nebula?.setCortex(v) },
    { id: 'set-flux', key: 'flux', apply: v => nebula?.setFlux(v) },
    { id: 'set-galaxy-orbit', key: 'galaxyOrbit', apply: v => nebula?.setGalaxyOrbit(v) },
  ]
  const showOrbitsInput = $<HTMLInputElement>('#set-show-orbits')
  const lightThemeInput = $<HTMLInputElement>('#set-light-theme')
  const qualiteSelect = $<HTMLSelectElement>('#set-qualite')
  const presetBtns = [...document.querySelectorAll<HTMLButtonElement>('.preset-btn[data-preset]')]

  const syncPresetHighlight = () => {
    for (const btn of presetBtns) {
      const p = AMBIANCES[btn.dataset.preset!]
      const match = p && s.showOrbits === p.showOrbits && CLES_AMBIANCE.every(k => Math.abs(s[k] - p[k]) < 0.01)
      btn.classList.toggle('active', !!match)
    }
  }

  const sync = () => {
    for (const row of rows) {
      const input = $<HTMLInputElement>('#' + row.id)
      input.value = String(s[row.key])
      const out = input.parentElement?.querySelector('output')
      if (out) out.textContent = s[row.key].toFixed(2)
      row.apply(s[row.key])
    }
    showOrbitsInput.checked = s.showOrbits
    nebula?.setShowOrbits(s.showOrbits)
    lightThemeInput.checked = s.theme === 'light'
    applyTheme(s.theme)
    qualiteSelect.value = s.qualite
    nebula?.setQualite(s.qualite)
    syncPresetHighlight()
  }

  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const p = AMBIANCES[btn.dataset.preset!]
      if (!p) return
      Object.assign(s, p)
      saveSettings(s)
      sync()
    })
  })

  for (const row of rows) {
    const input = $<HTMLInputElement>('#' + row.id)
    input.addEventListener('input', () => {
      s[row.key] = Number(input.value)
      const out = input.parentElement?.querySelector('output')
      if (out) out.textContent = s[row.key].toFixed(2)
      row.apply(s[row.key])
      saveSettings(s)
      syncPresetHighlight()
    })
  }
  showOrbitsInput.addEventListener('change', () => {
    s.showOrbits = showOrbitsInput.checked
    nebula?.setShowOrbits(s.showOrbits)
    saveSettings(s)
    syncPresetHighlight()
  })
  lightThemeInput.addEventListener('change', () => {
    s.theme = lightThemeInput.checked ? 'light' : 'dark'
    applyTheme(s.theme)
    saveSettings(s)
  })
  qualiteSelect.addEventListener('change', () => {
    s.qualite = qualiteSelect.value as ModeQualite
    nebula?.setQualite(s.qualite)
    saveSettings(s)
  })
  $('#set-reset').addEventListener('click', () => {
    Object.assign(s, DEFAULTS)
    saveSettings(s)
    sync()
  })
  sync()
}

/* ── mode exploration : la Sylve ── */
let fermerSylve: (() => void) | null = null
async function entrerSylve(agent: string, souvenir: string | null = null, mode: Mode | null = null) {
  if (!overview || !nebula || document.body.classList.contains('en-sylve')) return
  document.body.classList.add('en-sylve')
  nebula.pause()
  history.replaceState(null, '', `#sylve=${encodeURIComponent(agent)}${mode ? `&mode=${mode}` : ''}`) // un rechargement ramène ici
  const revenir = () => {
    fermerSylve?.()
    fermerSylve = null
    document.body.classList.remove('en-sylve')
    nebula?.reprendre()
    $('#sylve-btn').blur()
  }
  try {
    // après une livraison, une page restée ouverte réclame un fichier qui n'existe plus
    const { ouvrirSylve } = await import('./sylve').catch(() => { throw new Error('rechargez la page, une nouvelle version est peut-être en ligne') })
    fermerSylve = await ouvrirSylve({
      agent,
      souvenir,
      mode, // absent : l'écran d'entrée propose balade ou aventure
      cerveaux: overview.brains.map(b => ({ agent: b.agent_id, total: b.total, zones: b.compartments })),
      couleur: a => {
        // teinte de la région la plus fournie, comme dans la constellation
        const c = Object.entries(overview!.brains.find(b => b.agent_id === a)?.compartments ?? {}).sort((x, y) => y[1] - x[1])[0]
        return regionColor(c?.[0] ?? '')
      },
      charger: chargerGraphe,
      quitter: (a, id) => { revenir(); focusBrainUI(a); if (id) void openMemory(a, id) },
    })
  } catch (e) {
    console.error('Sylve', e)
    revenir()
    syncUrlHash()
    toast(`La Sylve n’a pas pu s’ouvrir : ${(e as Error).message}`, true)
  }
}
$('#sylve-btn').addEventListener('click', () => {
  const plusGros = overview?.brains.reduce((a, b) => (b.total > a.total ? b : a)).agent_id
  const agent = focused ?? plusGros
  if (agent) void entrerSylve(agent, currentMemory?.id ?? null)
})

/* ── raccourcis clavier globaux ── */
addEventListener('keydown', e => {
  if (document.body.classList.contains('en-sylve')) return
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); goForward(); return }
  if (e.key === 'Escape') {
    if (document.body.classList.contains('cinema-mode')) { setCinemaMode(false); return }
    if (!obEl.hidden) { closeOnboarding(); return }
    if (!searchResults.hidden) { hideResults(); return }
    if (!settingsPanel.hidden) { setSettingsOpen(false); return }
    if (isMobile() && brainsPanel.classList.contains('open')) { setDrawerOpen(false); return }
    if (!detail.hidden) closeDetail()
    else if (focused) focusBrainUI(null)
    return
  }
  if ((e.key === 'c' || e.key === 'C') && !(e.target as HTMLElement).closest('input, textarea')) {
    setCinemaMode(!document.body.classList.contains('cinema-mode'))
    return
  }
  if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) {
    e.preventDefault()
    search.focus()
  }
})

/* ── démarrage ── */
async function boot() {
  if (booting) return
  booting = true
  veilRetry.hidden = true
  veil.classList.remove('gone')
  const hashInitial = location.hash.slice(1)
  const initialHash = parseUrlHash()

  try {
    veilStatus.textContent = 'cartographie de la constellation…'
    const [vue, anatomie] = await Promise.all([api.overview(), chargerAnatomie()])
    overview = vue
    layoutBrains(overview.brains)
    renderBrainList()
    renderLegend()
    updateCrumb()
    syncHistoryButtons()
    $('#stats').innerHTML = `
      <div class="stat"><b>${fmt(overview.totals.total)}</b><span>souvenirs</span></div>
      <div class="stat"><b>${fmt(overview.totals.agents)}</b><span>cerveaux</span></div>
      <div class="stat"><b>${fmt(overview.graph.edges)}</b><span>synapses</span></div>`

    if (!nebula) {
      nebula = new Nebula(
        document.getElementById('scene') as HTMLCanvasElement,
        anatomie,
        onHover,
        p => { if (p) void openMemory(p.agent, p.node.id); else if (!detail.hidden) closeDetail() },
        agent => focusBrainUI(agent),
        (_agent, comp) => toast(`${REGIONS[comp]?.title ?? comp} · ${REGIONS[comp]?.region ?? 'région inconnue'}`),
      )
      minimap = new Minimap(
        $<HTMLCanvasElement>('#minimap-canvas'),
        $('#minimap-caption'),
        () => nebula!.getRadarSnapshot(),
        agent => focusBrainUI(agent),
      )
      wireSettings()
      majMarges()
      window.setInterval(() => {
        if (!minimap || isMobile() || minimapEl.classList.contains('collapsed') || !detail.hidden) return
        minimap.render()
      }, 65)
    }

    // charger les cerveaux par vagues, le plus gros en dernier pour un reveal progressif
    const order = [...overview.brains].sort((a, b) => a.total - b.total)
    let done = 0
    const queue = [...order]
    async function worker() {
      while (queue.length) {
        const b = queue.shift()!
        try {
          const graph = await chargerGraphe(b.agent_id)
          const c = centers.get(b.agent_id)!
          nebula!.addBrain(b.agent_id, graph, c.pos, c.r)
          done++
          updateRecentBadge()
          applyFilters()
          veilStatus.textContent = `éveil des cerveaux… ${done}/${order.length}`
          if (done === 1) veil.classList.add('gone')
        } catch (e) {
          console.error(b.agent_id, e)
          toast(`${b.agent_id} n’a pas pu être chargé`, true)
        }
      }
    }
    await Promise.all([worker(), worker()])
    veil.classList.add('gone')
    minimap?.render()

    // appliquer éventuel lien profond (#brain=...&mem=... ou #sylve=...&mode=...)
    const demande = new URLSearchParams(hashInitial), versSylve = demande.get('sylve'), mode = demande.get('mode')
    let openedDeepLink = false
    if (initialHash.brain && overview.brains.some(b => b.agent_id === initialHash.brain)) {
      focusBrainUI(initialHash.brain)
      if (initialHash.mem) {
        openedDeepLink = true
        void openMemory(initialHash.brain, initialHash.mem)
      }
    }
    if (versSylve && done > 0 && versSylve === initialHash.brain && focused) void entrerSylve(versSylve, null, mode === 'balade' || mode === 'aventure' ? mode : null)
    else if (done > 0 && !openedDeepLink && localStorage.getItem(ONBOARDING_KEY) !== '1') {
      openOnboarding(0)
    }
    if (!done) {
      toast('Aucun cerveau chargé — vérifiez l’API', true)
      veilRetry.hidden = false
      veil.classList.remove('gone')
    }
  } catch (e) {
    veilStatus.textContent = 'constellation injoignable — ' + (e as Error).message
    veilRetry.hidden = false
    toast('Chargement impossible : ' + (e as Error).message, true)
  } finally {
    booting = false
  }
}

initIcons()
wireDock()
wireFilters()
wireTimeline()
wireCinema()
wireOnboarding()
veilRetryBtn.addEventListener('click', () => { void boot() })
void boot()
