/* Quêtes de l'Aventure : générateur et moteur, sur des cerveaux inventés (aucune donnée réelle). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placerNids } from '../src/sylve/aventure/nids.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'
import { abreger, accepter, avancer, compte, proposer, reparer, reperes, ressemblances } from '../src/sylve/aventure/quetes.ts'

const JOUR = 86400000
const MAINTENANT = Date.parse('2026-06-30T12:00:00Z')

/* ── faux cerveaux déterministes ── */
function alea(graine) { let s = graine >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) }
const SYL = ['tal', 'vor', 'bri', 'mek', 'sul', 'dar', 'nip', 'ox', 'ler', 'fan', 'quo', 'zet', 'mar', 'kel']
function mot(r) { let m = ''; for (let k = 0, n = 2 + Math.floor(r() * 2); k < n; k++) m += SYL[Math.floor(r() * SYL.length)]; return m + 'e' }
const COMPS = ['decisions', 'savoirs', 'episodes', 'alertes', 'savoir_faire', 'environnement']

/** Cerveau inventé : `n` souvenirs, `projets` projets, liens en proportion de `liaison`, dates étalées sur `jours` jours. */
function cerveau({ agent = 'test', n = 120, projets = 3, liaison = 0.6, jours = 40, graine = 1, recents = 6, prefixe = '' } = {}) {
  const r = alea(graine), nodes = [], edges = []
  const vocab = Array.from({ length: 60 }, () => mot(r))
  for (let i = 0; i < n; i++) {
    const p = projets && i % 4 !== 3 ? `projet-${i % projets}` : null
    const age = i < recents ? r() * 5 : 6 + Math.floor(r() * jours)
    const w = () => vocab[Math.floor(r() * vocab.length)]
    nodes.push({
      id: `${agent}-${i}`, c: COMPS[i % COMPS.length], t: 'semantic', i: 0.4 + r() * 0.5, f: r() < 0.2 ? 0.8 : 1, r: 0, a: 0,
      ts: new Date(MAINTENANT - age * JOUR).toISOString(), p,
      x: `${prefixe}Le module ${w()} utilise ${w()} avec ${w()} pour ${w()} les ${w()} de ${w()} ${10 + (i % 80)} fois par jour.`,
    })
  }
  for (let i = 0; i < n; i++) if (r() < liaison) edges.push({ s: nodes[i].id, t: nodes[(i + 1 + Math.floor(r() * 5)) % n].id, k: 'entangled_with', w: 0.5 + r() * 0.5 })
  return { agent_id: agent, nodes, edges }
}
/** Les vrais nids du jeu, sur des souvenirs posés en spirale. */
const NIDS = new WeakMap()
function nids(g) {
  if (!NIDS.has(g)) {
    const lies = new Set(g.edges.flatMap(e => [e.s, e.t]))
    NIDS.set(g, placerNids({
      souvenirs: g.nodes.map((n, i) => ({ id: n.id, x: Math.sin(i * 2.4) * (36 + i % 130), z: Math.cos(i * 2.4) * (36 + i % 130), comp: n.c, isole: !lies.has(n.id), confiance: n.f, importance: n.i, ts: n.ts })),
      rayonCentre: 28, limite: 175, portails: [], lave: { x: 900, z: 900, r: 1 }, graine: g.agent_id,
    }))
  }
  return NIDS.get(g)
}
const ctx = (g, o = {}) => ({ agent: g.agent_id, graphe: g, autres: [], faites: new Set(), actives: [], eveilles: new Set(), lus: new Set(), nids: nids(g), herauts: [], generaux: {}, repris: [], niveau: 3, maintenant: MAINTENANT, ...o })
const FAITES_EVEIL = g => new Set(['eveil:gestes', `eveil:feux:${encodeURIComponent(g.agent_id)}`, ...COMPS.map(z => `eveil:zone:${encodeURIComponent(g.agent_id)}:${z}`), 'eveil:zone:test:archives'])
/** Un voisin qui partage projets et mots avec `g` : de quoi faire naître des messagers. */
function jumeau(g) { return { agent_id: 'voisin', nodes: g.nodes.slice(0, 60).map((n, i) => ({ ...n, id: `v-${i}`, x: n.x.replace('Le module', 'Un autre module') })), edges: [] } }

// les choix d'une épreuve sont des extraits tels quels : entre guillemets, la grammaire du jeu ne les juge pas
const tousTextes = q => [q.titre, q.recit, q.merci, ...q.etapes.flatMap(e => [e.texte, ...(e.type === 'question' ? [e.question, ...e.choix.map(c => `« ${c} »`)] : [])])]
const MAUVAIS = /undefined|NaN|\[object|\s{2}|\bd [a-zé]|\bde [aeiouéè]\w|\bl [a-zé]/

test('abreger : première phrase utile, coupée au mot, sans préfixe daté', () => {
  assert.equal(abreger('Décision du 01/02/2026 : déployer la version deux sur le serveur principal. Suite du texte.', 60), 'Déployer la version deux sur le serveur principal')
  assert.equal(abreger('Le 28 octobre 2026, un doublon a été supprimé de la liste.', 80), 'Un doublon a été supprimé de la liste')
  const long = abreger('Le module de synchronisation des calendriers utilise une file de messages pour répartir les tâches entre les agents', 40)
  assert.ok(long.length <= 40 && long.endsWith('…'), long)
  assert.ok(!/\s…$/.test(long) && !/ (de|des|la|le|les|un|une|et|pour)…$/.test(long), long)
  assert.equal(abreger('', 40), '')
  assert.equal(abreger('**Règle** : ne jamais pousser sur la branche principale.', 80), 'Ne jamais pousser sur la branche principale')
  assert.ok(!abreger('Version 1.2 livrée. Autre chose ici.', 80).includes('Autre'))
  assert.equal(abreger('Il utilise l\'API de test', 80), 'Il utilise l’API de test')
})

test('déterminisme : mêmes données, mêmes offres', () => {
  const g = cerveau(), v = jumeau(g)
  const c = () => ctx(g, { autres: [{ agent: 'voisin', graphe: v }] })
  assert.deepEqual(proposer(c()), proposer(c()))
  assert.deepEqual(proposer(c()), proposer({ ...c(), graphe: JSON.parse(JSON.stringify(g)), autres: [{ agent: 'voisin', graphe: JSON.parse(JSON.stringify(v)) }] }))
})

test('l’éveil est proposé en premier, une seule fois, puis le fil conducteur suit', () => {
  const g = cerveau()
  let o = proposer(ctx(g, { niveau: 1 }))
  assert.equal(o[0].id, 'eveil:gestes')
  assert.deepEqual(o[0].etapes.map(e => e.type), ['parler', 'lire', 'reveiller', 'glisser', 'vaincre'])
  assert.ok(o.slice(1).every(q => q.genre !== 'eveil'))
  const faites = new Set(['eveil:gestes'])
  o = proposer(ctx(g, { niveau: 1, faites }))
  assert.equal(o[0].id, 'eveil:feux:test')
  assert.equal(o[0].etapes.filter(e => e.type === 'zone').length, 3)
  faites.add('eveil:feux:test')
  o = proposer(ctx(g, { niveau: 1, faites }))
  assert.match(o[0].id, /^eveil:zone:test:/)
  assert.match(o[0].titre, /^Rallumer /)
  assert.deepEqual(o[0].etapes.map(e => e.type), ['lire', 'reveiller', 'vaincre'])
  // active : ne revient pas, et rien d'autre du fil ne la remplace
  const active = accepter(o[0])
  const apres = proposer(ctx(g, { niveau: 1, faites, actives: [active] }))
  assert.ok(apres.every(q => q.genre !== 'eveil'))
})

test('progression : les genres s’ouvrent aux niveaux 2 et 3', () => {
  const g = cerveau(), autres = [{ agent: 'voisin', graphe: jumeau(g) }]
  const faites = FAITES_EVEIL(g)
  const genres = n => new Set(proposer(ctx(g, { niveau: n, faites, autres })).map(q => q.genre))
  for (const x of genres(1)) assert.ok(['graines', 'nouvelles', 'chasse'].includes(x), x)
  for (const x of genres(2)) assert.ok(!['messager', 'fil'].includes(x), x)
  const tout = new Set()
  for (let n = 3; n <= 3; n++) for (const q of proposer(ctx(g, { niveau: n, faites, autres }))) tout.add(q.genre)
  assert.ok(tout.size >= 4, [...tout].join())
})

test('chaque genre sait naître, avec 6 offres au plus et des textes propres', () => {
  const g = cerveau({ n: 200, jours: 60 }), v = jumeau(g), vus = new Set()
  const faites = FAITES_EVEIL(g)
  for (let tour = 0; tour < 60; tour++) {
    const o = proposer(ctx(g, { faites, autres: [{ agent: 'voisin', graphe: v }] }))
    assert.ok(o.length <= 6)
    if (!o.length) break
    for (const q of o) {
      vus.add(q.genre)
      assert.ok(q.xp >= 60 && q.xp <= 260, `${q.id} xp ${q.xp}`)
      for (const t of tousTextes(q)) assert.ok(t && !MAUVAIS.test(t.replace(/«[^»]*»/g, 'X')), `${q.id} : ${t}`)
      for (const e of q.etapes) assert.match(e.texte, /^[A-ZÉ][a-zéèêàâîôûç]+(er|ir|re) /, `objectif sans infinitif : ${e.texte}`)
    }
    for (const q of o) faites.add(q.id)
  }
  for (const genre of ['projet', 'graines', 'rattacher', 'ordre', 'messager', 'fil', 'nouvelles', 'chasse']) assert.ok(vus.has(genre), `genre absent : ${genre}`)
})

test('une quête finie ou active ne revient pas', () => {
  const g = cerveau(), faites = FAITES_EVEIL(g)
  const premiere = proposer(ctx(g, { faites }))[0]
  assert.ok(!proposer(ctx(g, { faites: new Set([...faites, premiere.id]) })).some(q => q.id === premiere.id))
  const active = accepter(premiere)
  assert.ok(!proposer(ctx(g, { faites, actives: [active] })).some(q => q.id === premiere.id))
})

test('textes : au moins 4 variantes par genre, choisies selon l’identifiant', () => {
  const recits = {}
  for (let graine = 1; graine <= 30; graine++) {
    const g = cerveau({ graine, agent: `a${graine}`, n: 150, jours: 50 }), faites = FAITES_EVEIL(g)
    for (const q of proposer(ctx(g, { faites, niveau: 3, autres: [{ agent: 'voisin', graphe: jumeau(g) }] }))) {
      const modele = q.recit.replace(/«[^»]*»/g, 'X').replace(/\d+/g, 'N').replace(/projet-\d/g, 'P').replace(/zone [\wÉ-]+/g, 'zone Z').replace(/\b(deux|trois|quatre|cinq|six)\b/g, 'N')
      ;(recits[q.genre] ??= new Set()).add(modele.slice(0, 30))
    }
  }
  for (const [genre, s] of Object.entries(recits)) assert.ok(s.size >= 4 || genre === 'eveil', `${genre} : ${s.size} variantes`)
})

test('ressemblances : proches par les mots rares, mis en cache, sans soi-même', () => {
  const g = cerveau({ n: 80 })
  g.nodes[5].x = 'Le pipeline zorblax synchronise frumbalex avec quintablor chaque nuit.'
  g.nodes[40].x = 'Le pipeline zorblax relance frumbalex après quintablor en cas de panne.'
  const r = ressemblances(g, g.nodes[5].id, 3)
  assert.equal(r[0], g.nodes[40].id)
  assert.ok(!r.includes(g.nodes[5].id) && r.length <= 3)
  assert.deepEqual(ressemblances(g, 'inconnu', 3), [])
  assert.deepEqual(ressemblances(g, g.nodes[5].id, 3), r)
})

test('avancer : chaque type d’étape', () => {
  const g = cerveau({ n: 120, jours: 60 }), faites = FAITES_EVEIL(g)
  const etape = (q, type) => q.etapes.find(e => e.type === type)
  // éveil : parler, lire, réveiller, glisser, vaincre
  const q = accepter(proposer(ctx(g))[0])
  assert.equal(avancer(q, { type: 'lu', id: 'x' }, 'test'), null)
  assert.equal(avancer(q, { type: 'parle' }, 'test').etapeFinie, true)
  assert.deepEqual(compte(q), { fait: 0, total: 1 })
  assert.equal(avancer(q, { type: 'lu', id: g.nodes[0].id }, 'test').etapeFinie, true)
  assert.equal(avancer(q, { type: 'eveille', id: 'g1', comp: 'savoirs' }, 'test').etapeFinie, true)
  assert.equal(avancer(q, { type: 'glisse', de: 'a', vers: 'b' }, 'test').etapeFinie, true)
  assert.equal(avancer(q, { type: 'vaincu', espece: 'brumelle', comp: 'x', cle: 'k1' }, 'test').etapeFinie, false)
  assert.equal(avancer(q, { type: 'vaincu', espece: 'brumelle', comp: 'x', cle: 'k1' }, 'test'), null) // même nid : pas de doublon
  assert.deepEqual(compte(q), { fait: 1, total: 2 })
  const fin = avancer(q, { type: 'vaincu', espece: 'ronce', comp: 'x', cle: 'k2' }, 'test')
  assert.equal(fin.finie, true)
  assert.equal(avancer(q, { type: 'parle' }, 'test'), null)

  // les autres genres, jusqu'au bout, par les événements qui les terminent
  const vus = new Set(), autres = [{ agent: 'voisin', graphe: jumeau(g) }]
  for (let tour = 0; tour < 60; tour++) {
    const offres = proposer(ctx(g, { faites, autres }))
    if (!offres.length) break
    for (const o of offres) {
      const a = accepter(o)
      for (let garde = 0; garde < 50 && a.etape < a.etapes.length; garde++) {
        const e = a.etapes[a.etape], av = a.etape, lieu = e.type === 'confier' ? e.agent : 'test'
        vus.add(e.type)
        const evs = e.type === 'lire' ? e.cibles.map(id => ({ type: 'lu', id }))
          : e.type === 'ordre' ? e.cibles.map(id => ({ type: 'lu', id }))
          : e.type === 'zone' ? [{ type: 'zone', comp: e.comp }]
          : e.type === 'reveiller' ? Array.from({ length: e.besoin }, (_, k) => ({ type: 'eveille', id: `s${k}`, comp: e.comp ?? 'savoirs' }))
          : e.type === 'rattacher' ? [{ type: 'rattache', de: e.de, vers: e.vers }]
          : e.type === 'glisser' ? [{ type: 'glisse', de: 'a', vers: e.vers }]
          : e.type === 'confier' ? [{ type: 'confie', cible: e.cible }]
          : e.type === 'question' ? [{ type: 'reponse', choix: e.bon }]
          : e.type === 'vaincre' ? Array.from({ length: e.besoin }, (_, k) => ({ type: 'vaincu', espece: e.espece ?? 'mirage', comp: e.comp ?? 'savoirs', cle: `n${k}` })) : []
        for (const ev of evs) if (avancer(a, ev, lieu)) if (a.etape !== av) break
        assert.notEqual(a.etape, av, `étape impossible : ${o.id} ${e.type}`)
      }
      assert.equal(a.etape, a.etapes.length, o.id)
      assert.equal(a.bonus, true)
      faites.add(o.id)
    }
  }
  for (const t of ['lire', 'ordre', 'reveiller', 'rattacher', 'glisser', 'confier', 'question', 'vaincre']) assert.ok(vus.has(t), `étape jamais jouée : ${t}`)
})

test('ordre : mauvais ordre = note courte, rien de perdu', () => {
  const g = cerveau({ n: 120, jours: 60 }), faites = FAITES_EVEIL(g)
  const o = proposer(ctx(g, { faites })).find(q => q.genre === 'ordre')
  assert.ok(o, 'pas de quête d’ordre')
  const e = o.etapes[0], jour = id => g.nodes.find(n => n.id === id).ts.slice(0, 10)
  assert.equal(new Set(e.cibles.map(jour)).size, 4)
  assert.deepEqual([...e.cibles].sort((a, b) => Date.parse(g.nodes.find(n => n.id === a).ts) - Date.parse(g.nodes.find(n => n.id === b).ts)), e.cibles)
  const q = accepter(o)
  assert.equal(avancer(q, { type: 'lu', id: e.cibles[2] }, 'test').note, 'Celui-ci vient plus tard.')
  assert.deepEqual(compte(q), { fait: 0, total: 4 })
  avancer(q, { type: 'lu', id: e.cibles[0] }, 'test')
  assert.deepEqual(compte(q), { fait: 1, total: 4 })
  assert.equal(avancer(q, { type: 'lu', id: e.cibles[0] }, 'test'), null)
})

test('question : une mauvaise réponse retire seulement le bonus', () => {
  const g = cerveau({ n: 120, jours: 60 }), faites = FAITES_EVEIL(g)
  const o = proposer(ctx(g, { faites })).find(q => q.etapes.some(e => e.type === 'question'))
  assert.ok(o)
  const q = accepter(o)
  while (q.etapes[q.etape].type !== 'question') { const e = q.etapes[q.etape]; for (const id of e.cibles) avancer(q, { type: 'lu', id }, 'test') }
  const e = q.etapes[q.etape], faux = [0, 1, 2].find(i => i !== e.bon)
  const r = avancer(q, { type: 'reponse', choix: faux }, 'test')
  assert.equal(r.etapeFinie, false)
  assert.equal(q.bonus, false)
  assert.equal(avancer(q, { type: 'reponse', choix: e.bon }, 'test').finie, true)
})

test('questions : trois choix distincts, une seule bonne réponse, présente dans ce qui a été lu', () => {
  for (let graine = 1; graine <= 25; graine++) {
    const g = cerveau({ graine, agent: `q${graine}`, n: 100, jours: 50 }), faites = FAITES_EVEIL(g)
    for (const o of proposer(ctx(g, { faites }))) for (const e of o.etapes) if (e.type === 'question') {
      assert.equal(e.choix.length, 3)
      assert.equal(new Set(e.choix.map(c => c.toLowerCase())).size, 3, e.question)
      assert.ok(e.bon >= 0 && e.bon <= 2)
      if (/manque/.test(e.question)) { // le mot manquant existe dans un souvenir, les faux ne figurent pas dans la phrase
        const phrase = e.question.replace(/^[^«]*« /, '').replace(/ ».*$/, '').replace(/^… /, '').replace(/ …$/, '')
        const [avant, apres] = phrase.split('___')
        const source = g.nodes.find(n => n.x.includes(avant.trim()) && n.x.includes(e.choix[e.bon]))
        assert.ok(source, `réponse introuvable : ${e.question} / ${e.choix[e.bon]}`)
        for (const [k, c] of e.choix.entries()) if (k !== e.bon) assert.ok(!phrase.replace('___', '').includes(c), `faux choix dans la phrase : ${c}`)
        assert.ok(apres !== undefined)
      }
      if (/zone vit/.test(e.question)) {
        const t = e.question.replace(/^[^«]*« /, '').replace(/ ».*$/, '')
        const n = g.nodes.find(n => abreger(n.x, 54) === t)
        assert.ok(n, t)
        const noms = { decisions: 'Décisions', savoirs: 'Savoirs', episodes: 'Épisodes', alertes: 'Alertes', savoir_faire: 'Savoir-faire', environnement: 'Environnement' }
        assert.equal(e.choix[e.bon], noms[n.c])
      }
    }
  }
})

test('épreuve de chronologie : aucune date visible dans les choix, et la bonne réponse est la plus ancienne', () => {
  let vues = 0
  for (const graine of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const g = cerveau({ graine, agent: `c${graine}`, n: 100, jours: 50 })
    g.nodes.forEach((n, i) => { if (i % 3 === 0) n.x = n.x.replace(' utilise', i % 2 ? ' (12/05/2026) utilise' : ' du 3 nov. utilise') }) // une date dans un extrait sur trois
    for (const o of proposer(ctx(g, { faites: FAITES_EVEIL(g) }))) for (const e of o.etapes) if (e.type === 'question' && /en premier/.test(e.question)) {
      vues++
      const sources = e.choix.map(c => g.nodes.find(n => abreger(n.x, 96) === c))
      assert.ok(sources.every(Boolean), e.choix.join(' / '))
      for (const c of e.choix) assert.ok(!/\d\d\/\d\d|nov\./.test(c), c)
      assert.equal(Math.min(...sources.map(n => Date.parse(n.ts))), Date.parse(sources[e.bon].ts))
    }
  }
  assert.ok(vues >= 2, `${vues} épreuves de ce genre seulement`)
})

test('reperes : repère propre à l’étape, portail si l’étape est ailleurs', () => {
  const g = cerveau({ n: 120 }), autres = [{ agent: 'voisin', graphe: jumeau(g) }], faites = FAITES_EVEIL(g)
  const a = accepter(proposer(ctx(g))[0])
  assert.deepEqual(reperes(a, 'test'), [{ type: 'voix' }])
  const m = proposer(ctx(g, { faites, autres })).find(q => q.genre === 'messager')
  assert.ok(m)
  const q = accepter(m)
  assert.equal(reperes(q, 'test')[0].type, 'souvenir')
  avancer(q, { type: 'lu', id: m.etapes[0].cibles[0] }, 'test')
  assert.deepEqual(reperes(q, 'test'), [{ type: 'portail', agent: 'voisin' }])
  assert.deepEqual(reperes(q, 'voisin'), [{ type: 'souvenir', id: m.etapes[1].cible }])
  assert.equal(avancer(q, { type: 'confie', cible: m.etapes[1].cible }, 'test'), null) // pas dans le bon cerveau
  assert.equal(avancer(q, { type: 'confie', cible: m.etapes[1].cible }, 'voisin').finie, true)
  assert.deepEqual(reperes(q, 'test'), [])
})

test('fil : le chemin a bien 3 à 6 filaments et `mieux` est le plus court', () => {
  const g = cerveau({ n: 150, liaison: 0.9 }), faites = FAITES_EVEIL(g)
  const o = proposer(ctx(g, { faites })).find(q => q.genre === 'fil')
  assert.ok(o)
  const [lire, glisser] = o.etapes, adj = new Map()
  for (const e of g.edges) { (adj.get(e.s) ?? adj.set(e.s, []).get(e.s)).push(e.t); (adj.get(e.t) ?? adj.set(e.t, []).get(e.t)).push(e.s) }
  const d = new Map([[lire.cibles[0], 0]]), file = [lire.cibles[0]]
  for (const u of file) for (const v of adj.get(u) ?? []) if (!d.has(v)) { d.set(v, d.get(u) + 1); file.push(v) }
  assert.equal(d.get(glisser.vers), glisser.mieux)
  assert.ok(glisser.mieux >= 3 && glisser.mieux <= 6)
  const q = accepter(o)
  avancer(q, { type: 'lu', id: lire.cibles[0] }, 'test')
  assert.equal(avancer(q, { type: 'glisse', de: 'a', vers: 'b' }, 'test').etapeFinie, false)
  q.faits = []
  assert.match(avancer(q, { type: 'glisse', de: 'a', vers: glisser.vers }, 'test').note, /plus court/)
})

test('reparer : adapte une quête dont les souvenirs ont disparu, sans jamais bloquer', () => {
  const g = cerveau({ n: 120, jours: 60 }), faites = FAITES_EVEIL(g)
  const o = proposer(ctx(g, { faites })).find(q => q.genre === 'projet')
  assert.ok(o)
  const q = accepter(o)
  assert.equal(reparer(q, g, 'test', nids(g)), null)
  // on retire du graphe les cibles de la première étape de lecture
  const cibles = new Set(q.etapes[0].cibles)
  const g2 = { ...g, nodes: g.nodes.filter(n => !cibles.has(n.id)), edges: g.edges.filter(e => !cibles.has(e.s) && !cibles.has(e.t)) }
  const msg = reparer(q, g2, 'test', nids(g2))
  assert.equal(typeof msg, 'string')
  assert.ok(msg.length < 140 && !MAUVAIS.test(msg))
  for (const e of q.etapes.slice(q.etape)) if (e.type === 'lire') for (const id of e.cibles) assert.ok(g2.nodes.some(n => n.id === id), 'cible toujours absente')
  assert.equal(reparer(q, g2, 'test', nids(g2)), null) // idempotent
  // les étapes d'un autre cerveau ne sont pas jugées sur ce graphe
  const m = accepter({ ...o, id: 'x', etapes: [{ type: 'confier', texte: 'Porter', souvenir: 's', agent: 'ailleurs', cible: 'absente' }] })
  assert.equal(reparer(m, g2, 'test', nids(g2)), null)
  // plus rien à garder : la quête se referme, sans blocage
  const vide = { agent_id: 'test', nodes: [], edges: [] }
  const n = accepter({ ...o, etapes: [{ type: 'lire', texte: 'Lire', cibles: ['a', 'b'], besoin: 2 }, { type: 'glisser', texte: 'Glisser', vers: 'b', mieux: 3 }] })
  assert.equal(typeof reparer(n, vide, 'test', []), 'string')
  assert.equal(n.etape >= n.etapes.length, true)
})

test('reparer : une chasse suit les nids quand ils se déplacent', () => {
  const g = cerveau({ n: 120 }), chasse = () => accepter({ id: 'chasse:x', genre: 'chasse', agent: 'test', titre: 'Chasse', recit: 'r', merci: 'm', comp: 'alertes', xp: 90, etapes: [{ type: 'vaincre', texte: 'Repousser trois fièvres dans les Alertes', espece: 'fievre', comp: 'alertes', besoin: 3 }] })
  const nid = (espece, comp) => ({ id: `${espece}-${comp}`, x: 50, z: 0, espece, comp, nombre: 3, garde: null })
  // le nid est toujours là : rien ne change
  let q = chasse()
  assert.equal(reparer(q, g, 'test', [nid('fievre', 'alertes')]), null)
  assert.equal(q.etapes[0].espece, 'fievre')
  // autre espèce au même endroit : on chasse ce qui s'y trouve
  q = chasse(); q.faits = ['a']
  assert.match(reparer(q, g, 'test', [nid('ronce', 'alertes')]), /Oubli/)
  assert.deepEqual([q.etapes[0].espece, q.etapes[0].comp, q.etapes[0].besoin, q.faits.length], [null, 'alertes', 3, 1])
  assert.equal(reparer(q, g, 'test', [nid('ronce', 'alertes')]), null) // idempotent
  // plus rien dans cette zone : n'importe où
  q = chasse()
  assert.equal(typeof reparer(q, g, 'test', [nid('brumelle', 'savoirs')]), 'string')
  assert.equal(q.etapes[0].comp, null)
  // plus aucun nid : la quête se referme au lieu de bloquer
  q = chasse()
  assert.equal(typeof reparer(q, g, 'test', []), 'string')
  assert.ok(q.etape >= q.etapes.length)
})

test('cas limites : cerveaux de 0, 1, 4, 5 et 9 souvenirs, sans projet ni graine', () => {
  for (const n of [0, 1, 4, 5, 9]) {
    const g = cerveau({ n, projets: 0, graine: n + 3, agent: `p${n}` }), faites = new Set()
    for (let tour = 0; tour < 25; tour++) {
      const o = proposer(ctx(g, { faites, niveau: 1 + (tour % 4) }))
      assert.ok(o.length <= 6)
      if (tour === 0) assert.equal(o[0].id, 'eveil:gestes')
      for (const q of o) {
        for (const t of tousTextes(q)) assert.ok(t && !MAUVAIS.test(t.replace(/«[^»]*»/g, 'X')), `${n} souvenirs, ${q.id} : ${t}`)
        for (const e of q.etapes) if (e.type === 'lire') for (const id of e.cibles) assert.ok(g.nodes.some(x => x.id === id))
        assert.ok(q.etapes.length > 0)
      }
      if (!o.length) break
      faites.add(o[0].id)
    }
  }
})

test('tout déjà lu, aucune graine, `autres` pas encore chargés, agents aux noms bizarres', () => {
  const g = cerveau({ n: 60, liaison: 1, agent: 'Édouard & Fils #3/é' })
  const lus = new Set(g.nodes.map(n => n.id)), eveilles = new Set(g.nodes.map(n => n.id))
  const o = proposer(ctx(g, { lus, eveilles, autres: [{ agent: 'x', graphe: null }, { agent: 'Édouard & Fils #3/é', graphe: g }], niveau: 3 }))
  assert.ok(o.length > 0)
  assert.ok(o.every(q => q.genre !== 'nouvelles' && q.genre !== 'messager' && q.genre !== 'graines'))
  assert.match(o[0].recit, /d’Édouard & Fils #3\/é|Édouard/)
  for (const q of o) for (const t of tousTextes(q)) assert.ok(!MAUVAIS.test(t.replace(/«[^»]*»/g, 'X')), t)
  const noms = ['antigravity', 'x y', '', 'élan', '😀', 'a'.repeat(80)]
  for (const agent of noms) assert.doesNotThrow(() => proposer(ctx({ ...cerveau({ n: 30 }), agent_id: agent }, { agent })))
})

test('souvenirs sans extrait : jamais une cible nommée', () => {
  const g = cerveau({ n: 60 })
  for (const n of g.nodes) n.x = ''
  for (const q of proposer(ctx(g, { faites: FAITES_EVEIL(g) }))) for (const t of tousTextes(q)) assert.ok(!t.includes('«  »') && !/« …/.test(t), t)
})

test('performance : proposer sur un grand cerveau, une fois le calcul mis en cache', () => {
  const g = cerveau({ n: 2300, projets: 12, jours: 17, graine: 9 }), c = ctx(g, { autres: [{ agent: 'voisin', graphe: jumeau(g) }] })
  proposer(c)
  const t = performance.now()
  for (let i = 0; i < 10; i++) proposer(c)
  assert.ok((performance.now() - t) / 10 < 60, `${((performance.now() - t) / 10).toFixed(1)} ms`)
})

test('un combat ne demande que des créatures qui existent, et pas plus qu’il n’y en a', () => {
  let vus = 0
  for (const n of [0, 2, 4, 9, 48, 130, 470]) for (const graine of [1, 2, 3]) {
    const g = cerveau({ n, graine, recents: 2 }), faites = new Set()
    for (let tour = 0; tour < 25; tour++) {
      const o = proposer(ctx(g, { niveau: 4, faites }))
      for (const q of o) for (const e of q.etapes) if (e.type === 'vaincre') {
        const la = nids(g).filter(x => (!e.comp || x.comp === e.comp) && (!e.espece || x.espece === e.espece)).reduce((s, x) => s + x.nombre, 0)
        assert.ok(la >= e.besoin && e.besoin > 0, `${q.id} : ${e.besoin} demandées, ${la} présentes`)
        vus++
      }
      if (!o.length) break
      faites.add(o[o.length - 1].id)
      faites.add(o[0].id)
    }
  }
  assert.ok(vus > 50, String(vus))
})

test('toute quête proposée se relit après un rechargement', () => {
  for (const n of [1, 9, 130]) {
    const g = cerveau({ n }), v = jumeau(g)
    for (const faites of [new Set(), FAITES_EVEIL(g)]) for (const q of proposer(ctx(g, { faites, autres: [{ agent: 'voisin', graphe: v }] }))) {
      const a = JSON.parse(JSON.stringify(accepter(q)))
      assert.deepEqual(lirePartie({ actives: [a] }).actives, [a], q.id)
    }
  }
})
