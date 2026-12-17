/* Placement des nids : données inventées, aucune donnée réelle. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placerNids, totalNids } from '../src/sylve/aventure/nids.ts'

const ZONES = ['reflexes', 'episodes', 'savoirs', 'decisions', 'alertes', 'archives', 'croyances', 'observations', 'savoir_faire', 'environnement']

/** Monde inventé : souvenirs en couronne autour d'un centre vide, confiance et âge variés. */
function monde(n, graine = 'inventé') {
  let s = 12345
  const alea = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const souvenirs = Array.from({ length: n }, (_, i) => {
    const z = 1 + (i % (ZONES.length - 1)), ang = ((z - 1) / 9) * Math.PI * 2 + (alea() - 0.5) * 0.5, r = 40 + alea() * 120
    return {
      id: `s${i}`, x: Math.sin(ang) * r, z: Math.cos(ang) * r, comp: ZONES[z], isole: alea() < 0.15,
      confiance: 0.3 + alea() * 0.7, importance: alea(), ts: new Date(2025, 0, 1 + Math.floor(alea() * 600)).toISOString(),
    }
  })
  const portails = [{ x: 20, z: 5 }, { x: -18, z: 12 }, { x: 3, z: -22 }]
  return { souvenirs, rayonCentre: 30, limite: 175, portails, lave: { x: 90, z: 60, r: 11 }, graine }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

test('le nombre de nids suit la taille du cerveau', () => {
  assert.equal(placerNids(monde(0)).length, 0)
  assert.ok(placerNids(monde(2)).length <= 1)
  assert.ok(placerNids(monde(4)).length <= 1)
  const petit = placerNids(monde(48)).length
  assert.ok(petit >= 3 && petit <= 5, `48 souvenirs : ${petit}`)
  const grand = placerNids(monde(2302)).length
  assert.ok(grand >= 26 && grand <= 32, `2302 souvenirs : ${grand}`)
  assert.ok(totalNids(470) > petit && totalNids(470) < grand)
})

test('les contraintes de distance tiennent', () => {
  for (const n of [48, 470, 2302]) {
    const m = monde(n), nids = placerNids(m)
    nids.forEach((a, i) => {
      assert.ok(Math.hypot(a.x, a.z) >= 16, 'centre')
      assert.ok(Math.hypot(a.x, a.z) <= m.limite, 'bord')
      for (const p of m.portails) assert.ok(dist(a, p) >= 14, 'portail')
      assert.ok(dist(a, m.lave) > m.lave.r, 'lave')
      for (const b of nids.slice(i + 1)) assert.ok(dist(a, b) >= 24, 'entre nids')
    })
  }
})

test('l’état du cerveau décide des espèces', () => {
  const m = monde(470), nids = placerNids(m), par = id => m.souvenirs.find(s => s.id === id)
  const de = e => nids.filter(n => n.espece === e)
  assert.equal(de('fievre').length >= 1, true)
  // fièvres : zone des alertes, souvenirs parmi les plus importants de cette zone
  const alertes = m.souvenirs.filter(s => s.comp === 'alertes').map(s => s.importance).sort((a, b) => a - b)
  for (const n of de('fievre')) assert.ok(par(n.garde).importance >= alertes[Math.floor(alertes.length / 2)], 'plus important')
  // mirages : confiance sous la médiane du cerveau
  const confs = m.souvenirs.map(s => s.confiance).sort((a, b) => a - b)
  for (const n of de('mirage')) assert.ok(par(n.garde).confiance <= confs[Math.floor(confs.length / 2)], 'moins sûr')
  // ronces : parmi la moitié la plus ancienne
  const ages = m.souvenirs.map(s => Date.parse(s.ts)).sort((a, b) => a - b)
  for (const n of de('ronce')) assert.ok(Date.parse(par(n.garde).ts) <= ages[Math.floor(ages.length / 2)], 'plus ancien')
  // brumelles : souvenirs isolés quand il y en a assez
  for (const n of de('brumelle')) assert.ok(par(n.garde).isole, 'isolé')
})

test('chaque nid garde un souvenir différent, et les effectifs sont sensés', () => {
  const nids = placerNids(monde(470))
  assert.equal(new Set(nids.map(n => n.garde)).size, nids.length)
  assert.equal(new Set(nids.map(n => n.id)).size, nids.length)
  for (const n of nids) {
    if (n.espece === 'brumelle') assert.ok(n.nombre >= 3 && n.nombre <= 5)
    if (n.espece === 'mirage' || n.espece === 'ronce') assert.ok(n.nombre >= 1 && n.nombre <= 2)
    if (n.espece === 'fievre') assert.equal(n.nombre, 1)
  }
})

test('les nids couvrent les zones qui ont des souvenirs', () => {
  const m = monde(2302), zones = new Set(placerNids(m).map(n => n.comp))
  assert.ok(zones.size >= 8, `zones couvertes : ${zones.size}`)
  assert.equal(zones.has('reflexes'), false)
})

test('déterministe, et sensible à la graine', () => {
  const a = placerNids(monde(470)), b = placerNids(monde(470)), c = placerNids(monde(470, 'autre'))
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, c)
})

test('le terrain peut refuser un emplacement', () => {
  const m = monde(470)
  const nids = placerNids({ ...m, libre: (x, z) => x > 0 })
  assert.ok(nids.length > 0)
  for (const n of nids) assert.ok(n.x > 0)
})
