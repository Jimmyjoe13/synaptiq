/* Hérauts de Higgs : leurs postes, la quête qui mène à eux et ce que la sauvegarde retient. Cerveaux inventés. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FICHES, nombreHerauts, nomHeraut, posterHerauts } from '../src/sylve/aventure/herauts.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'
import { accepter, avancer, proposer, reparer, reperes } from '../src/sylve/aventure/quetes.ts'
import { HERAUT } from '../src/sylve/aventure/regles.ts'

const COMPS = ['savoirs', 'decisions', 'alertes', 'episodes', 'archives', 'savoir_faire']
const secteurs = COMPS.map((comp, i) => ({ comp, debut: (i * Math.PI) / 3, fin: ((i + 1) * Math.PI) / 3 }))
const poster = (o = {}) => posterHerauts({ agent: 'alpha', total: 700, rayonCentre: 28, limite: 140, secteurs, exclue: null, eviter: [], defaut: () => 0, ...o })

test('un hameau n’attire personne, un grand cerveau attire trois hérauts différents', () => {
  assert.deepEqual([0, 19, 20, 99, 100, 599, 600, 5000].map(nombreHerauts), [0, 0, 1, 1, 2, 2, 3, 3])
  assert.deepEqual(poster({ total: 9 }), [])
  for (let i = 0; i < 30; i++) {
    const l = poster({ agent: `agent-${i}` })
    assert.equal(l.length, 3)
    assert.equal(new Set(l.map(p => p.heraut)).size, 3)
    assert.equal(new Set(l.map(p => p.comp)).size, 3)
    for (const p of l) assert.ok(FICHES[p.heraut].noms.includes(p.nom) && nomHeraut(p).endsWith('de Higgs'))
  }
})
test('mêmes données, mêmes postes ; un autre cerveau, d’autres postes', () => {
  assert.deepEqual(poster(), poster())
  assert.notDeepEqual(poster().map(p => [p.x, p.z]), poster({ agent: 'beta' }).map(p => [p.x, p.z]))
})
test('jamais dans une arène, sur un obstacle, trop près l’un de l’autre ni hors du monde', () => {
  for (let i = 0; i < 40; i++) {
    const eviter = [{ x: 60, z: 10, d: 26 }, { x: -50, z: 40, d: 30 }], l = poster({ agent: `a${i}`, exclue: 'alertes', eviter, defaut: (x, z) => (x > 0 && z > 0 ? Infinity : Math.abs(Math.sin(x)) * 3) })
    for (const p of l) {
      assert.notEqual(p.comp, 'alertes')
      assert.ok(eviter.every(e => Math.hypot(e.x - p.x, e.z - p.z) >= e.d))
      assert.ok(!(p.x > 0 && p.z > 0))
      const r = Math.hypot(p.x, p.z); assert.ok(r > 28 && r < 140)
      for (const q of l) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= 45)
    }
  }
})
test('un monde tout en pente reste sans héraut plutôt que d’en coincer un', () => assert.deepEqual(poster({ defaut: () => 50 }), []))

/* ── la quête ── */
const graphe = { agent_id: 'alpha', nodes: [], edges: [] }, POSTES = poster()
const ctx = (o = {}) => ({ agent: 'alpha', graphe, autres: [], faites: new Set(['eveil:gestes']), actives: [], eveilles: new Set(), lus: new Set(), nids: [], herauts: POSTES, generaux: {}, repris: [], niveau: 4, maintenant: 0, ...o })
const leDefi = o => proposer(ctx(o)).find(q => q.genre === 'heraut')

test('la Voix propose un défi une fois les gestes appris, jamais deux fois le même', () => {
  assert.equal(leDefi({ faites: new Set() }), undefined)
  assert.equal(leDefi({ herauts: [] }), undefined)
  const tous = proposer(ctx()).filter(q => q.genre === 'heraut').map(q => q.etapes[0].heraut)
  assert.equal(new Set(tous).size, tous.length)
  const q = leDefi()
  assert.equal(proposer(ctx({ actives: [accepter(q)] })).some(x => x.id === q.id), false)
})
test('seul le bon héraut compte, et sa chute finit la quête', () => {
  const q = accepter(leDefi()), id = q.etapes[0].heraut
  assert.deepEqual(reperes(q, 'alpha'), [{ type: 'heraut', id }])
  assert.equal(avancer(q, { type: 'defait', heraut: 'un autre' }, 'alpha'), null)
  assert.equal(avancer(q, { type: 'defait', heraut: id }, 'beta'), null) // il n'est pas ici
  assert.equal(avancer(q, { type: 'defait', heraut: id }, 'alpha').finie, true)
})
test('revenu à son poste, il se défie de nouveau sous un autre numéro', () => {
  const q = leDefi(), suite = proposer(ctx({ faites: new Set(['eveil:gestes', q.id]), herauts: POSTES.filter(p => p.id === q.etapes[0].heraut) })).find(x => x.genre === 'heraut')
  assert.notEqual(suite.id, q.id)
  assert.equal(suite.id.split('#')[0], q.id.split('#')[0])
})
test('un poste disparu : un autre héraut, ou la quête se retire sans punir', () => {
  const q = accepter(leDefi()), autres = POSTES.filter(p => p.id !== q.etapes[0].heraut)
  assert.equal(reparer(q, graphe, 'alpha', [], POSTES), null)
  assert.ok(reparer(q, graphe, 'alpha', [], autres))
  assert.equal(q.etapes[0].heraut, autres[0].id)
  assert.match(q.etapes[0].texte, new RegExp(autres[0].nom))
  const seule = accepter(leDefi())
  assert.ok(reparer(seule, graphe, 'alpha', [], []))
  assert.equal(seule.etapes.some(e => e.type === 'defier'), false)
})
test('textes des défis : chaque héraut a les siens, sans faute de montage', () => {
  const vus = new Set()
  for (let i = 0; i < 80; i++) {
    const q = leDefi({ agent: `agent-${i}`, herauts: poster({ agent: `agent-${i}` }) })
    vus.add(q.recit.replace(/« [^»]*»/g, ''))
    for (const t of [q.titre, q.recit, q.merci, ...q.etapes.map(e => e.texte)]) assert.ok(!/undefined|NaN|\[object|\s{2}|\bd [a-zé]|\bde [aeiouéè]\w|\bl [a-zé]/.test(t), t)
  }
  assert.ok(vus.size > 12)
})

/* ── la sauvegarde ── */
test('la partie garde pièces, équipement, butin au sol et hérauts vaincus ; le reste est écarté', () => {
  const t = Date.now(), p = lirePartie({
    pieces: { contretemps: 2, gourde: 99, sablier: 0, excalibur: 4, murmure: 'x' },
    equipement: { lame: 'contretemps', baton: 'contretemps', arbalete: 'pointFinal', reliques: ['gourde', 'gourde', 'contretemps', 'sablier', 'filAriane'] },
    butins: [{ piece: 'murmure', niveau: 1, agent: 'alpha', x: 3, z: -4 }, { piece: 'lutin', niveau: 1, agent: 'alpha', x: 0, z: 0 }, { piece: 'murmure', agent: 'alpha', x: NaN, z: 0 }, 'x'],
    herauts: { a: t - 1000, b: t - HERAUT.revient - 1, c: t + 1e6, d: 'hier' }, duels: 3,
  })
  assert.equal(p.pieces.contretemps, 2)
  assert.equal(p.pieces.gourde, 5)
  assert.equal(p.pieces.excalibur, undefined)
  assert.deepEqual(p.equipement, { lame: 'contretemps', baton: null, arbalete: null, reliques: ['gourde', 'sablier'] })
  assert.deepEqual(p.butins, [{ piece: 'murmure', niveau: 1, agent: 'alpha', x: 3, z: -4 }])
  assert.deepEqual(Object.keys(p.herauts), ['a'])
  assert.equal(p.duels, 3)
  assert.deepEqual(lirePartie(JSON.parse(JSON.stringify(p))), p)
})
test('une sauvegarde d’avant les hérauts s’ouvre les mains nues', () => {
  const p = lirePartie({ xp: 900, niveau: 3 })
  assert.deepEqual([p.pieces, p.equipement, p.butins, p.herauts, p.duels], [{}, { lame: null, baton: null, arbalete: null, reliques: [] }, [], {}, 0])
})
