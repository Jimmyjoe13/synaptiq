/* Généraux de Higgs : leur place dans les cerveaux, et la quête qui mène à eux. Cerveaux inventés. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GENERAUX, NB_GENERAUX, generalDe, placerGeneraux } from '../src/sylve/aventure/generaux.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'
import { accepter, accorderGeneral, avancer, proposer, reparer, reperes } from '../src/sylve/aventure/quetes.ts'

const c = (agent, zones) => ({ agent, zones, total: Object.values(zones).reduce((a, b) => a + b, 0) })
// six grands cerveaux et trois hameaux, chacun marqué par une ou deux zones
const MONDE = [
  c('alpha', { savoirs: 900, savoir_faire: 300, episodes: 200, decisions: 100, alertes: 60, observations: 50, archives: 40, environnement: 50 }),
  c('beta', { savoir_faire: 500, savoirs: 250, alertes: 40, episodes: 120, decisions: 60 }),
  c('gamma', { alertes: 120, environnement: 90, savoirs: 100, decisions: 40, episodes: 40 }),
  c('delta', { archives: 150, savoirs: 80, episodes: 60, decisions: 20 }),
  c('epsilon', { observations: 60, savoirs: 20, episodes: 20 }),
  c('zeta', { decisions: 25, episodes: 22, savoirs: 5 }),
  c('petit', { savoirs: 5, alertes: 4 }), c('mini', { episodes: 3 }), c('vide', {}),
]
const REPARTIS = Object.keys(GENERAUX).filter(g => g !== 'prophete')

test('chaque général a une place, dans un grand cerveau, là où sa zone pèse', () => {
  const p = placerGeneraux(MONDE)
  assert.deepEqual(Object.keys(p).sort(), [...REPARTIS].sort())
  for (const a of Object.values(p)) assert.ok(MONDE.find(x => x.agent === a).total >= 40, a)
  assert.equal(p.tocsin, 'gamma')
  assert.equal(p.fossoyeur, 'delta')
  assert.equal(p.oeil, 'epsilon')
  assert.equal(p.prophete, undefined) // sa place dépend de l'histoire
  assert.equal(NB_GENERAUX, 9)
})
test('répartis : pas plus de deux par cerveau, et aucun grand cerveau oublié', () => {
  const n = {}
  for (const a of Object.values(placerGeneraux(MONDE))) n[a] = (n[a] ?? 0) + 1
  assert.ok(Object.values(n).every(k => k <= 2), JSON.stringify(n))
  assert.equal(Object.keys(n).length, 6)
})
test('mêmes cerveaux, mêmes places, quel que soit l’ordre reçu', () => {
  assert.deepEqual(placerGeneraux([...MONDE].reverse()), placerGeneraux(MONDE))
})
test('une place fixée ne bouge plus, sauf si le cerveau disparaît', () => {
  const p = placerGeneraux(MONDE), grandi = MONDE.map(x => (x.agent === 'beta' ? c('beta', { ...x.zones, alertes: 4000 }) : x))
  assert.deepEqual(placerGeneraux(grandi, p), p)
  const sans = placerGeneraux(MONDE.filter(x => x.agent !== 'gamma'), p)
  assert.ok(sans.tocsin && sans.tocsin !== 'gamma')
  for (const g of REPARTIS) if (p[g] !== 'gamma') assert.equal(sans[g], p[g])
})
test('un seul cerveau, ou seulement des hameaux : personne n’est perdu', () => {
  assert.deepEqual([...new Set(Object.values(placerGeneraux([MONDE[0]])))], ['alpha'])
  assert.deepEqual([...new Set(Object.values(placerGeneraux(MONDE.slice(6))))], ['petit'])
  assert.deepEqual(placerGeneraux([]), {})
  assert.deepEqual(placerGeneraux([c('vide', {})]), {})
})
test('seul un général prêt occupe son arène', () => {
  const p = placerGeneraux(MONDE)
  assert.equal(generalDe('gamma', p), 'tocsin')
  for (const x of MONDE) { const g = generalDe(x.agent, p); assert.ok(g === null || GENERAUX[g].pret) }
})

/* ── la quête ── */
const graphe = { agent_id: 'alpha', nodes: [], edges: [] }
const ctx = (o = {}) => ({ agent: 'alpha', graphe, autres: [], faites: new Set(['eveil:gestes']), actives: [], eveilles: new Set(), lus: new Set(), nids: [], herauts: [], generaux: { tocsin: 'gamma' }, repris: [], niveau: 1, maintenant: 0, ...o })
const laQuete = o => proposer(ctx(o)).find(q => q.genre === 'general')

test('le Tocsin est proposé dès que les gestes sont appris, sans niveau exigé, et une seule fois', () => {
  assert.equal(laQuete({ faites: new Set() }), undefined)
  const q = laQuete()
  assert.equal(q.id, 'general:tocsin')
  assert.match(q.recit, /niveau 4/) // la Voix prévient, elle n'interdit pas
  assert.equal(laQuete({ generaux: {} }), undefined)
  assert.equal(laQuete({ repris: ['tocsin'] }), undefined)
  assert.equal(laQuete({ actives: [accepter(q)] }), undefined)
})
test('depuis un autre cerveau, le repère montre le portail ; sur place, l’arène ; ensuite, n’importe quelle Voix', () => {
  const q = accepter(laQuete())
  assert.deepEqual(reperes(q, 'alpha'), [{ type: 'portail', agent: 'gamma' }])
  assert.deepEqual(reperes(q, 'gamma'), [{ type: 'arene' }])
  assert.equal(avancer(q, { type: 'repris', general: 'tocsin' }, 'alpha'), null) // il n'est pas ici
  assert.equal(avancer(q, { type: 'repris', general: 'dilemme' }, 'gamma'), null)
  assert.equal(avancer(q, { type: 'repris', general: 'tocsin' }, 'gamma').etapeFinie, true)
  for (const a of ['alpha', 'gamma', 'delta']) assert.deepEqual(reperes(q, a), [{ type: 'voix' }])
  assert.equal(avancer(q, { type: 'parle' }, 'delta').finie, true)
})
test('la quête suit le général s’il a déménagé, et avance s’il a été repris sans elle', () => {
  const q = accepter(laQuete())
  accorderGeneral(q, { tocsin: 'beta' }, [])
  assert.deepEqual(reperes(q, 'beta'), [{ type: 'arene' }])
  accorderGeneral(q, { tocsin: 'beta' }, ['tocsin'])
  assert.deepEqual(reperes(q, 'alpha'), [{ type: 'voix' }])
  assert.equal(reparer(q, graphe, 'alpha', []), null)
})
test('textes de la quête : quatre façons de la raconter, sans faute de montage', () => {
  const recits = new Set(), mercis = new Set()
  for (let i = 0; i < 60; i++) { const q = laQuete({ agent: `agent-${i}` }); recits.add(q.recit); mercis.add(q.merci); for (const t of [q.recit, q.merci, ...q.etapes.map(e => e.texte)]) assert.ok(!/undefined|\s{2}|\bd [a-zé]/.test(t), t) }
  assert.equal(recits.size, 4)
  assert.equal(mercis.size, 4)
})
test('la sauvegarde garde les places, les éclats et les dons, et écarte ce qu’elle ne connaît pas', () => {
  const q = accepter(laQuete())
  const p = lirePartie({ generaux: { tocsin: 'gamma', lutin: 'alpha', oeil: 3 }, repris: ['tocsin', 'tocsin', 'lutin'], dons: ['onde', 'magie'], seve: 9, scenes: ['prologue', 'prologue', 4], actives: [q, { ...q, id: 'x', etapes: [{ type: 'reprendre', texte: 't', general: 'lutin', agent: 'a' }] }] })
  assert.deepEqual(p.generaux, { tocsin: 'gamma' })
  assert.deepEqual([p.repris, p.dons, p.seve, p.scenes], [['tocsin'], ['onde'], 4, ['prologue']])
  assert.deepEqual(p.actives.map(a => a.id), ['general:tocsin'])
  // une sauvegarde d'avant les généraux : tout est à sa valeur de départ
  const v = lirePartie({ xp: 10 })
  assert.deepEqual([v.generaux, v.repris, v.dons, v.seve, v.scenes], [{}, [], [], 3, []])
})
