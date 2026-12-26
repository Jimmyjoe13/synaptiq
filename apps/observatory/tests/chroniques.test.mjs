/* Quêtes nées des nouveaux souvenirs et chroniques, sur des cerveaux inventés (aucune donnée réelle). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ARRIVEES, CHRONIQUE, annonce, marquant, proposerTout, relever, trameDe } from '../src/sylve/aventure/chroniques.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'
import { accepter, avancer, compte, prep, reparer, reperes } from '../src/sylve/aventure/quetes.ts'

const JOUR = 86400000, M = Date.parse('2026-06-30T12:00:00Z')
const ZONES = ['alertes', 'decisions', 'savoir_faire', 'episodes', 'savoirs', 'croyances', 'reflexes', 'archives']
const MOTS = ['serveur', 'calendrier', 'sauvegarde', 'passerelle', 'journal', 'tableau', 'moteur', 'courrier', 'horloge', 'registre', 'atelier', 'réseau', 'module', 'dossier', 'signal', 'relevé']
/** `n` souvenirs ; les `frais` premiers datent de moins de trois jours et sont les plus importants. */
function cerveau(n = 80, frais = 8) {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `s-${i}`, c: ZONES[i % ZONES.length], t: 'semantic', i: i < frais ? 0.7 - i * 0.01 : 0.6 - (i % 40) * 0.008, f: 1, r: 0, a: 0, p: null,
    ts: new Date(M - (i < frais ? 0.2 + i * 0.3 : 10 + i) * JOUR).toISOString(),
    x: `${MOTS[i % 16][0].toUpperCase()}${MOTS[i % 16].slice(1)} ${i} relié au ${MOTS[(i * 7 + 3) % 16]} pour le ${MOTS[(i * 5 + 1) % 16]} principal`,
  }))
  return { agent_id: 'essai', nodes, edges: nodes.slice(0, -3).map((s, i) => ({ s: s.id, t: nodes[i + 3].id, k: 'x', w: 1 })) }
}
const NIDS = ZONES.map((comp, i) => ({ id: `n${i}`, x: 0, z: 0, comp, espece: 'brumelle', nombre: 6, garde: null }))
const ctx = (g, o = {}) => ({ agent: g.agent_id, graphe: g, autres: [], faites: new Set(['eveil:gestes']), actives: [], eveilles: new Set(), lus: new Set(), nids: NIDS, herauts: [], generaux: {}, repris: [], niveau: 5, maintenant: M, arrivees: relever(undefined, g.nodes, M).etat.ids, ...o })
const deSouvenirs = l => l.filter(q => q.genre === 'souvenir' || q.genre === 'saga')
/** Joue une étape comme le ferait le joueur. */
function jouer(q, choix = 0) {
  const e = q.etapes[q.etape], a = x => avancer(q, x, q.agent)
  switch (e.type) {
    case 'lire': { let r; for (const id of e.cibles) r = a({ type: 'lu', id }) ?? r; return r }
    case 'question': return a({ type: 'reponse', choix: e.bon })
    case 'vaincre': { let r; for (let k = 0; k < e.besoin; k++) r = a({ type: 'vaincu', espece: 'brumelle', comp: e.comp ?? 'savoirs', cle: `v${q.etape}-${k}` }); return r }
    case 'geste': { let r; for (let k = 0; k < e.besoin; k++) r = a({ type: 'geste', geste: e.geste, cle: `g${q.etape}-${k}` }); return r }
    case 'dilemme': return a({ type: 'tranche', choix })
    case 'defier': return a({ type: 'defait', heraut: e.heraut })
    case 'zone': return a({ type: 'zone', comp: e.comp })
    case 'parler': return a({ type: 'parle' })
  }
}
function finir(q, choix) { for (let k = 0; k < 20; k++) { const r = jouer(q, choix); assert.ok(r?.etapeFinie, `${q.id} étape ${q.etape} ${q.etapes[q.etape]?.type}`); if (r.finie) return k + 1 } assert.fail('sans fin') }

test('seuls les souvenirs arrivés depuis la dernière visite comptent', () => {
  const g = cerveau(), a = relever(undefined, g.nodes, M)
  assert.equal(a.frais.length, 8); assert.equal(a.etat.vu, Date.parse(g.nodes[0].ts))
  const b = relever(a.etat, g.nodes, M + JOUR)
  assert.deepEqual(b.frais, []); assert.deepEqual(b.etat.ids, a.etat.ids) // ceux qui attendent leur quête restent
  g.nodes.push({ ...g.nodes[0], id: 'neuf', ts: new Date(M + JOUR).toISOString() })
  const c = relever(b.etat, g.nodes, M + 2 * JOUR)
  assert.deepEqual(c.frais, ['neuf']); assert.equal(c.etat.ids[0], 'neuf')
  assert.ok(relever(c.etat, g.nodes, M + 60 * JOUR).etat.ids.length === 0) // trop vieux pour être une nouvelle
})
test('jamais plus de douze arrivées gardées, un souvenir disparu s’oublie, une date abîmée ne casse rien', () => {
  const g = cerveau(60, 30), a = relever(undefined, g.nodes, M)
  assert.equal(a.etat.ids.length, ARRIVEES.max)
  assert.ok(!relever(a.etat, g.nodes.slice(1), M).etat.ids.includes('s-0'))
  assert.deepEqual(relever(undefined, [{ id: 'x', ts: 'hier' }], M), { etat: { vu: M - ARRIVEES.premiere, ids: [] }, frais: [] })
})
test('l’annonce dit combien, et où', () => {
  const g = cerveau()
  assert.equal(annonce([], g.nodes, false), null)
  assert.equal(annonce(['s-0'], g.nodes, false), 'Un souvenir est arrivé depuis votre dernière visite : un dans les Alertes. La Voix vous en parlera.')
  assert.equal(annonce(['s-0', 's-8'], g.nodes, true), 'Deux souvenirs sont arrivés ces derniers jours dans les Alertes. La Voix vous en parlera.')
  assert.match(annonce(['s-0', 's-8', 's-1'], g.nodes, false), /: deux dans les Alertes, un dans les Décisions\./)
  assert.match(annonce(['s-0', 's-1', 's-2', 's-3'], g.nodes, false), /^Quatre .*, le reste ailleurs\. La Voix/)
})
test('la zone du souvenir décide de sa quête', () => {
  assert.deepEqual(ZONES.map(trameDe), ['traque', 'dilemme', 'gestes', 'enquete', 'enquete', 'dilemme', 'gestes', 'enquete'])
  const g = cerveau(), types = {}
  for (let i = 0; i < 4; i++) { const q = deSouvenirs(proposerTout(ctx(g, { niveau: 2, arrivees: [`s-${i}`] })))[0]; types[ZONES[i]] = q.etapes.map(e => e.type).join() }
  assert.match(types.alertes, /^lire,vaincre/); assert.match(types.decisions, /^lire,dilemme/); assert.match(types.savoir_faire, /^lire,geste/); assert.match(types.episodes, /^lire,lire/)
})
test('chaque quête va jusqu’au bout, quel que soit le choix', () => {
  const g = cerveau()
  for (let i = 0; i < 8; i++) for (const niveau of [2, 5]) for (const choix of [0, 1, 2]) for (const nids of [NIDS, []]) {
    for (const q of deSouvenirs(proposerTout(ctx(g, { niveau, nids, arrivees: [`s-${i}`] })))) {
      if (q.genre === 'souvenir' && choix === 2) continue
      const n = finir(accepter(q), choix)
      if (q.genre === 'saga') assert.ok(n >= 5, `${n} étapes`)
    }
  }
})
test('une chronique : un choix à trois issues, une ombre, une pièce au nom du souvenir', () => {
  const g = cerveau(), q = proposerTout(ctx(g))[0]
  assert.equal(q.genre, 'saga'); assert.equal(q.xp, CHRONIQUE.xp)
  const sortes = new Set(), forces = []
  for (const c of [0, 1, 2]) {
    const a = accepter(q); while (a.etapes[a.etape].type !== 'dilemme') jouer(a)
    const p = a.etapes[a.etape].choix[c].penchant; assert.equal(p, ['detruire', 'enfermer', 'accepter'][c])
    jouer(a, c); sortes.add(a.unique.sorte)
    while (a.etapes[a.etape].type !== 'defier') jouer(a)
    const o = a.etapes[a.etape].ombre; forces.push(o.vie * o.degats)
    assert.deepEqual(reperes(a, 'essai'), [{ type: 'heraut', id: a.etapes[a.etape].heraut }])
    assert.equal(avancer(a, { type: 'defait', heraut: 'heraut-essai-bretteur' }, 'essai'), null) // un autre héraut ne compte pas
  }
  assert.equal(sortes.size, 3); assert.ok(forces[0] > forces[1] && forces[0] > forces[2]) // se préparer paie
  assert.ok(q.unique.nom.length <= 32)
})
test('une chronique par semaine et par cerveau, et seulement pour un souvenir marquant', () => {
  const g = cerveau(), saga = o => proposerTout(ctx(g, o)).some(q => q.genre === 'saga')
  assert.ok(saga()); assert.ok(!saga({ saga: M - 6 * JOUR })); assert.ok(saga({ saga: M - 8 * JOUR })); assert.ok(!saga({ niveau: 2 }))
  assert.ok(!saga({ arrivees: ['s-79'] })); assert.equal(marquant(prep(cerveau(7, 7)), ['s-0']), null)
  assert.equal(marquant(prep(g), ['s-5', 's-1', 's-3']), 1) // le mieux classé d'abord
})
test('les offres restent à six, sans doublon, et rien avant les premiers gestes', () => {
  const g = cerveau(), l = proposerTout(ctx(g))
  assert.ok(l.length <= 6); assert.equal(new Set(l.map(q => q.id)).size, l.length)
  assert.equal(l.filter(q => q.genre === 'souvenir').length, ARRIVEES.offres); assert.ok(!l.some(q => q.genre === 'nouvelles'))
  assert.deepEqual(deSouvenirs(proposerTout(ctx(g, { faites: new Set() }))), [])
  const faite = l.find(q => q.genre === 'souvenir').id
  assert.ok(!proposerTout(ctx(g, { faites: new Set(['eveil:gestes', faite]) })).some(q => q.id === faite))
  assert.deepEqual(l, proposerTout(ctx(JSON.parse(JSON.stringify(g))))) // mêmes données, mêmes quêtes
})
test('des textes propres, sans trou ni phrase cassée', () => {
  const g = cerveau(), MAUVAIS = /undefined|NaN|\[object|\s{2}|«\s*»|\bde les\b|\bde le\b/
  for (let i = 0; i < 8; i++) for (const q of deSouvenirs(proposerTout(ctx(g, { arrivees: [`s-${i}`] })))) {
    const etapes = l => l.flatMap(e => [e.texte, ...(e.question ? [e.question] : []), ...(e.type === 'dilemme' ? e.choix.flatMap(c => [c.texte, c.sous, c.merci, ...etapes(c.suite)]) : []), ...(e.ombre ? [e.ombre.nom, e.ombre.titre, e.ombre.defi, e.ombre.chute] : [])])
    for (const t of [q.titre, q.recit, q.merci, ...etapes(q.etapes)]) { assert.ok(t, q.id); assert.ok(!MAUVAIS.test(t), t) }
  }
})
test('une quête en cours survit à la sauvegarde, une abîmée est écartée', () => {
  const g = cerveau(), q = accepter(proposerTout(ctx(g))[0]), relue = x => lirePartie(JSON.parse(JSON.stringify({ actives: [x] }))).actives[0]
  assert.deepEqual(relue(q), q)
  while (q.etapes[q.etape].type !== 'dilemme') jouer(q)
  jouer(q, 1); assert.deepEqual(relue(q), q)
  const casse = f => { const x = structuredClone(q); f(x); return relue(x) }
  assert.equal(casse(x => { x.etapes.find(e => e.ombre).ombre.heraut = 'dragon' }), undefined)
  assert.equal(casse(x => { x.unique = { sorte: 'constructor', nom: 'x' } }), undefined)
  assert.equal(casse(x => { x.etapes.find(e => e.type === 'dilemme').choix[0].suite = [{ type: 'danser', texte: 'x' }] }), undefined)
  const d = lirePartie({ arrivees: { essai: { vu: 5, ids: ['a', 3] }, b: 'x' }, sagas: { essai: 12, futur: 9e15 }, penchants: { detruire: 2, enfermer: -1 } })
  assert.deepEqual([d.arrivees, d.sagas, d.penchants], [{ essai: { vu: 5, ids: ['a'] } }, { essai: 12 }, { detruire: 2, enfermer: 0, accepter: 0 }])
})
test('un cerveau qui change ne bloque pas une chronique', () => {
  const g = cerveau(), q = accepter(proposerTout(ctx(g))[0]), garde = new Set([...Array(12).keys()].map(k => `s-${40 + k}`)), h = { ...g, nodes: g.nodes.filter(n => garde.has(n.id)), edges: [] }
  reparer(q, h, 'essai', [], [])
  for (const e of q.etapes) for (const s of e.type === 'dilemme' ? e.choix.flatMap(c => c.suite) : [e]) if (s.cibles) assert.ok(s.cibles.every(id => garde.has(id)), s.texte)
  assert.ok(compte(q).total > 0)
  while (q.etapes[q.etape].type !== 'dilemme') jouer(q)
  finir(q, 2)
})
