import './style.css'
import * as THREE from 'three'
import { api, REGIONS, regionColor, type Brain, type Overview } from './api'
import { Nebula, type PickResult } from './nebula'

/* ── état global ── */
let overview: Overview
let nebula: Nebula
let focused: string | null = null
let currentMemory: { agent: string; id: string } | null = null
const hiddenRegions = new Set<string>()
const centers = new Map<string, { pos: THREE.Vector3; r: number }>()
const graphCache = new Map<string, ReturnType<typeof api.brain>>()

const $ = (s: string) => document.querySelector(s) as HTMLElement
const veilStatus = $('#veil-status')
const tooltip = $('#tooltip')
const detail = $('#detail')
const detailBody = $('#detail-body')
const search = $('#search') as HTMLInputElement
const searchResults = $('#search-results')
const brainsPanel = $('#brains')
const settingsPanel = $('#settings')
const isMobile = () => matchMedia('(max-width: 900px)').matches

/* ── réglages persistés ── */
interface Settings { bloom: number; density: number; rotation: number }
const DEFAULTS: Settings = { bloom: 0.42, density: 1, rotation: 0.25 }
const SETTINGS_KEY = 'synaptiq-observatory:settings'
function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') } }
  catch { return { ...DEFAULTS } }
}
function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch { /* stockage indisponible */ }
}

/* ── utilitaires ── */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const fmt = (n: number) => n.toLocaleString('fr-FR')
const pct = (v: number) => `${Math.round(v * 100)}%`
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
function toast(msg: string) {
  const el = document.createElement('div')
  el.id = 'toast'
  el.textContent = msg
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 6000)
}

/* ── disposition des cerveaux : spirale dorée ── */
function layoutBrains(brains: Brain[]) {
  const sorted = [...brains].sort((a, b) => b.total - a.total)
  const max = Math.max(...sorted.map(b => b.total), 1)
  sorted.forEach((b, i) => {
    const r = 13 + 21 * Math.sqrt(b.total / max)
    if (i === 0) { centers.set(b.agent_id, { pos: new THREE.Vector3(0, 0, 0), r }); return }
    const ring = Math.ceil((Math.sqrt(i + 1) - 0.5))
    const perRing = ring * 6
    const idxInRing = i - (ring - 1) * ring * 3 - 1
    const ang = (idxInRing / perRing) * Math.PI * 2 + ring * 0.9
    const dist = 52 + ring * 46
    const y = Math.sin(i * 2.4) * 14
    centers.set(b.agent_id, { pos: new THREE.Vector3(Math.cos(ang) * dist, y, Math.sin(ang) * dist), r })
  })
}

/* ── fil d'Ariane ── */
function updateCrumb() {
  const crumb = $('#crumb')
  const parts: string[] = []
  parts.push(focused
    ? `<button class="crumb-link" data-nav="root">constellation</button>`
    : `<span class="crumb-cur">constellation</span>`)
  if (focused) {
    parts.push(`<span class="crumb-sep">›</span>`)
    parts.push(currentMemory
      ? `<button class="crumb-link" data-nav="brain">${esc(focused)}</button>`
      : `<span class="crumb-cur">${esc(focused)}</span>`)
  }
  if (currentMemory) {
    parts.push(`<span class="crumb-sep">›</span><span class="crumb-cur crumb-mem">souvenir ${esc(currentMemory.id.slice(0, 8))}</span>`)
  }
  crumb.innerHTML = parts.join('')
  crumb.querySelectorAll<HTMLButtonElement>('.crumb-link').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.nav === 'root') focusBrainUI(null)
      else if (btn.dataset.nav === 'brain' && focused) {
        detail.hidden = true
        currentMemory = null
        nebula.selectNode(focused, null)
        nebula.focusBrain(focused)
        updateCrumb()
      }
    })
  })
}

/* ── panneau liste des cerveaux ── */
function renderBrainList() {
  const ul = $('#brain-list')
  ul.innerHTML = ''
  const sorted = [...overview.brains].sort((a, b) => b.total - a.total)
  for (const b of sorted) {
    const li = document.createElement('li')
    li.className = 'brain-item'
    li.dataset.agent = b.agent_id
    const topComp = Object.entries(b.compartments).sort((a, c) => c[1] - a[1])[0]?.[0] ?? ''
    const color = regionColor(topComp)
    li.innerHTML = `<span class="brain-orb" style="background:${color};box-shadow:0 0 10px ${color}"></span>
      <span class="brain-name">${esc(b.agent_id)}</span>
      <span class="brain-n">${fmt(b.total)}</span>`
    li.title = `${fmt(b.total)} souvenirs · dernier écrit ${relTime(b.last_write)}`
    li.addEventListener('click', () => focusBrainUI(b.agent_id))
    ul.appendChild(li)
  }
}

function focusBrainUI(agent: string | null) {
  focused = agent
  currentMemory = null
  detail.hidden = true
  nebula.focusBrain(agent)
  document.querySelectorAll('.brain-item').forEach(el =>
    el.classList.toggle('active', (el as HTMLElement).dataset.agent === agent))
  if (isMobile()) brainsPanel.classList.remove('open')
  updateCrumb()
}

/* ── légende / filtres ── */
function renderLegend() {
  const ul = $('#legend-list')
  ul.innerHTML = ''
  for (const [key, r] of Object.entries(REGIONS)) {
    const li = document.createElement('li')
    li.className = 'legend-item'
    li.innerHTML = `<span class="legend-dot" style="background:${r.color};box-shadow:0 0 8px ${r.color}"></span>
      <span>${r.title}</span><span class="legend-region">${r.region}</span>`
    li.addEventListener('click', () => {
      if (hiddenRegions.has(key)) hiddenRegions.delete(key)
      else hiddenRegions.add(key)
      li.classList.toggle('off', hiddenRegions.has(key))
      nebula.setRegionFilter(hiddenRegions)
    })
    ul.appendChild(li)
  }
}

/* ── tooltip au survol ── */
function onHover(p: PickResult | null) {
  if (!p) { tooltip.classList.remove('show'); return }
  const r = REGIONS[p.node.c]
  tooltip.innerHTML = `<div class="tt-meta">${esc(p.agent)} · ${r?.title ?? p.node.c} · ${relTime(p.node.ts)}</div>
    <div>${esc(p.node.x || p.node.content.slice(0, 140))}</div>`
  tooltip.style.left = `${Math.min(p.screen.x, innerWidth - 340)}px`
  tooltip.style.top = `${Math.min(p.screen.y, innerHeight - 120)}px`
  tooltip.classList.add('show')
}

/* ── panneau détail d'un souvenir ── */
async function openMemory(agent: string, id: string) {
  currentMemory = { agent, id }
  detail.hidden = false
  detailBody.innerHTML = '<p class="d-loading">lecture du souvenir…</p>'
  nebula.selectNode(agent, id)
  updateCrumb()
  try {
    const m = await api.memory(id)
    const r = REGIONS[m.compartment]
    const color = regionColor(m.compartment)
    const meters = [
      ['importance', m.importance], ['confiance', m.confidence], ['récompense', m.reward],
    ] as const
    detailBody.innerHTML = `
      <div class="d-tags">
        <span class="d-tag region" style="background:${color}">${r?.title ?? esc(m.compartment)}</span>
        <span class="d-tag">${r?.region ?? ''}</span>
        <span class="d-tag">${esc(m.agent_id)}</span>
        <span class="d-tag">${esc(m.status)}</span>
      </div>
      <div class="d-content">${esc(m.content)}</div>
      <div class="d-meters">
        ${meters.map(([label, v]) => `<div class="d-meter"><b>${pct(v)}</b><span>${label}</span>
          <div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`).join('')}
      </div>
      <div class="d-facts">
        <span title="${fullDate(m.created_at)}">créé ${relTime(m.created_at)} · ${fullDate(m.created_at)}</span>
        <span>accédé ${m.access_count}× · ${relTime(m.last_accessed ?? null)}</span>
        <span>${m.links.length} lien${m.links.length > 1 ? 's' : ''} d’intrication${m.source ? ' · source ' + esc(m.source) : ''}</span>
        <span style="opacity:.6">${esc(m.id)}</span>
      </div>
      ${m.links.length ? `<div class="d-links"><h3>souvenirs liés · ${m.links.length}</h3>
        ${m.links.map(l => `<div class="d-link" data-id="${l.other_id}" data-agent="${esc(l.agent_id)}" tabindex="0" role="button">
          <em>${esc(l.agent_id)} · ${REGIONS[l.c]?.title ?? l.c} · ${esc(l.kind)}</em>${esc(l.excerpt || '…')}</div>`).join('')}
      </div>` : ''}`
    detailBody.querySelectorAll<HTMLElement>('.d-link').forEach(el => {
      const go = () => openMemory(el.dataset.agent!, el.dataset.id!)
      el.addEventListener('click', go)
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } })
    })
    // flèches haut/bas entre souvenirs liés
    detail.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const links = [...detail.querySelectorAll<HTMLElement>('.d-link')]
      if (!links.length) return
      e.preventDefault()
      const i = links.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'ArrowDown' ? Math.min(i + 1, links.length - 1) : Math.max(i - 1, 0)
      links[next].focus()
    })
  } catch (e) {
    detailBody.innerHTML = `<p class="d-loading">souvenir introuvable — ${(e as Error).message}</p>`
  }
}

function closeDetail() {
  detail.hidden = true
  currentMemory = null
  if (focused) nebula.selectNode(focused, null)
  updateCrumb()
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
function srItems(): HTMLElement[] {
  return [...searchResults.querySelectorAll<HTMLElement>('.sr-item')]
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
  srActive = -1
}

search.addEventListener('input', () => {
  clearTimeout(searchTimer)
  const q = search.value.trim()
  if (q.length < 2) { hideResults(); return }
  searchTimer = window.setTimeout(async () => {
    try {
      const hits = await api.search(q, focused ?? undefined)
      renderResults(hits, q)
    } catch (e) { toast((e as Error).message) }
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
    searchResults.innerHTML = '<div class="sr-item"><span class="sr-x" style="color:var(--dim)">aucun écho dans la mémoire…</span></div>'
    searchResults.hidden = false
    return
  }
  searchResults.innerHTML = hits.map(h => {
    const r = REGIONS[h.compartment]
    return `<div class="sr-item" data-id="${h.id}" data-agent="${esc(h.agent_id)}" role="option" aria-selected="false">
      <div class="sr-meta"><span class="sr-dot" style="background:${regionColor(h.compartment)}"></span>
        ${esc(h.agent_id)} · ${r?.title ?? h.compartment} · importance ${pct(h.score)}</div>
      <div class="sr-x">${highlight(h.excerpt, q)}</div></div>`
  }).join('')
  searchResults.hidden = false
  searchResults.querySelectorAll<HTMLElement>('.sr-item').forEach((el, i) => {
    el.addEventListener('click', () => {
      if (!el.dataset.id) return
      hideResults()
      search.value = ''
      const agent = el.dataset.agent!
      if (focused !== agent) focusBrainUI(agent)
      openMemory(agent, el.dataset.id)
    })
    el.addEventListener('mouseenter', () => setSrActive(i))
  })
}
document.addEventListener('click', e => {
  if (!(e.target as HTMLElement).closest('#searchwrap')) hideResults()
})

/* ── tiroir mobile des cerveaux ── */
$('#brains-toggle').addEventListener('click', () => brainsPanel.classList.toggle('open'))
$('#scene').addEventListener('pointerdown', () => brainsPanel.classList.remove('open'))

/* ── panneau de réglages ── */
function wireSettings() {
  const s = loadSettings()
  $('#settings-toggle').addEventListener('click', () => { settingsPanel.hidden = !settingsPanel.hidden })
  const rows: { id: string; key: keyof Settings; apply: (v: number) => void }[] = [
    { id: 'set-bloom', key: 'bloom', apply: v => nebula.setBloom(v) },
    { id: 'set-density', key: 'density', apply: v => nebula.setPointScale(v) },
    { id: 'set-rotation', key: 'rotation', apply: v => nebula.setRotation(v) },
  ]
  const sync = () => {
    for (const row of rows) {
      const input = $('#' + row.id) as HTMLInputElement
      input.value = String(s[row.key])
      const out = input.parentElement?.querySelector('output')
      if (out) out.textContent = s[row.key].toFixed(2)
      row.apply(s[row.key])
    }
  }
  for (const row of rows) {
    const input = $('#' + row.id) as HTMLInputElement
    input.addEventListener('input', () => {
      s[row.key] = Number(input.value)
      const out = input.parentElement?.querySelector('output')
      if (out) out.textContent = s[row.key].toFixed(2)
      row.apply(s[row.key])
      saveSettings(s)
    })
  }
  $('#set-reset').addEventListener('click', () => {
    Object.assign(s, DEFAULTS)
    saveSettings(s)
    sync()
  })
  sync()
}

/* ── raccourcis clavier globaux ── */
addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!searchResults.hidden) { hideResults(); return }
    if (!settingsPanel.hidden) { settingsPanel.hidden = true; return }
    if (brainsPanel.classList.contains('open')) { brainsPanel.classList.remove('open'); return }
    if (!detail.hidden) closeDetail()
    else if (focused) focusBrainUI(null)
    return
  }
  if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) {
    e.preventDefault()
    search.focus()
  }
})

/* ── démarrage ── */
async function boot() {
  try {
    veilStatus.textContent = 'cartographie de la constellation…'
    overview = await api.overview()
    layoutBrains(overview.brains)
    renderBrainList()
    renderLegend()
    updateCrumb()
    $('#stats').innerHTML = `
      <div class="stat"><b>${fmt(overview.totals.total)}</b><span>souvenirs</span></div>
      <div class="stat"><b>${fmt(overview.totals.agents)}</b><span>cerveaux</span></div>
      <div class="stat"><b>${fmt(overview.graph.edges)}</b><span>synapses</span></div>`

    nebula = new Nebula(
      document.getElementById('scene') as HTMLCanvasElement,
      onHover,
      p => { if (p) openMemory(p.agent, p.node.id); else if (!detail.hidden) closeDetail() },
      agent => focusBrainUI(agent),
    )
    wireSettings()

    // charger les cerveaux par vagues, le plus gros en dernier pour un reveal progressif
    const order = [...overview.brains].sort((a, b) => a.total - b.total)
    let done = 0
    const queue = [...order]
    async function worker() {
      while (queue.length) {
        const b = queue.shift()!
        try {
          const p = graphCache.get(b.agent_id) ?? api.brain(b.agent_id, 1600)
          graphCache.set(b.agent_id, p)
          const graph = await p
          const c = centers.get(b.agent_id)!
          nebula.addBrain(b.agent_id, graph, c.pos, c.r)
          done++
          veilStatus.textContent = `éveil des cerveaux… ${done}/${order.length}`
          if (done === 1) $('#veil').classList.add('gone')
        } catch (e) {
          console.error(b.agent_id, e)
        }
      }
    }
    await Promise.all([worker(), worker()])
    $('#veil').classList.add('gone')
    if (!done) toast('aucun cerveau chargé — vérifie l’API')
  } catch (e) {
    veilStatus.textContent = 'constellation injoignable — ' + (e as Error).message
    toast('API injoignable : ' + (e as Error).message)
  }
}

boot()
