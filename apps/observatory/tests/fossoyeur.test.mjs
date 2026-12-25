/* La veille des trois stèles : relire doit suffire à gagner, foncer ne doit jamais suffire. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { VEILLE, Veille } from '../src/sylve/aventure/fossoyeur.ts'

const R = VEILLE.rayon, DT = 1 / 60
const STELES = [90, 210, 330].map(a => ({ x: R * Math.cos(a * Math.PI / 180), z: R * Math.sin(a * Math.PI / 180) }))
const nouvelle = () => new Veille(STELES, { x: 0, z: R + 6 })
/** Joueur simulé : va à la stèle choisie, lit, réagit après un délai. `relit` : sait qu'il faut relire la plus ancienne. */
function jouer({ relit, vitesse, reaction }, maxi = 120) {
  const v = nouvelle(), j = { x: 0, z: -R - 3 }
  let but = null, attente = 0, enterrees = 0
  while (v.temps < maxi) {
    for (const e of v.maj(DT, j)) {
      if (e.type === 'aube') return { duree: v.temps, enterrees }
      if (e.type === 'enterree') enterrees++
      else { but = null; attente = reaction }
    }
    if ((attente -= DT) > 0) continue
    if (but === null) {
      const d = i => Math.hypot(STELES[i].x - j.x, STELES[i].z - j.z), dorment = [0, 1, 2].filter(i => v.lues[i] === null)
      if (dorment.length) but = dorment.sort((a, b) => d(a) - d(b))[0]
      else if (relit) but = [0, 1, 2].sort((a, b) => v.lues[a] - v.lues[b])[0]
      else continue
    }
    const s = STELES[but], dx = s.x - j.x, dz = s.z - j.z, d = Math.hypot(dx, dz)
    if (d > 1.4) { j.x += dx / d * vitesse * DT; j.z += dz / d * vitesse * DT } else v.lire(j)
  }
  return null
}

test('foncer sans relire ne mène jamais à l’aube', () => {
  for (const vitesse of [4, 6, 8]) assert.equal(jouer({ relit: false, vitesse, reaction: 0.6 }), null)
})
test('relire suffit, même pour un joueur lent', () => {
  const lent = jouer({ relit: true, vitesse: 4, reaction: 1.2 }), moyen = jouer({ relit: true, vitesse: 6, reaction: 0.6 })
  assert.ok(lent && lent.duree < 90, 'lent')
  assert.ok(moyen && moyen.duree < 45, 'moyen')
  assert.ok(moyen.duree >= VEILLE.aube)
})
test('il va vers la stèle la moins récemment relue, et la relire le détourne', () => {
  const v = nouvelle()
  const lire = i => { assert.ok(v.lire(STELES[i])); while (v.lecture) v.maj(DT, STELES[i]) }
  lire(0); lire(1)
  assert.equal(v.cible, 0)
  lire(0)
  assert.equal(v.cible, 1)
  assert.equal(v.creuse, 0)
})
test('s’éloigner interrompt la lecture sans rien éveiller', () => {
  const v = nouvelle()
  assert.equal(v.lire({ x: 0, z: 0 }), false)
  assert.ok(v.lire(STELES[1]))
  v.maj(DT, { x: 0, z: 0 })
  assert.equal(v.lecture, null)
  assert.deepEqual(v.lues, [null, null, null])
  assert.equal(v.cible, null)
})
test('une stèle recouverte s’éveille de nouveau et remet l’attente à zéro', () => {
  const v = nouvelle(), loin = { x: 0, z: -20 }
  v.lues[0] = 0; v.lues[1] = 1; v.lues[2] = 2
  let e
  do { e = v.maj(DT, loin).find(x => x.type === 'enterree') } while (!e && v.temps < 30)
  assert.equal(e.i, 0)
  assert.equal(v.tenue, 0)
  assert.ok(v.lire(STELES[0]))
  assert.equal(v.lecture.duree, VEILLE.eveil)
})
test('l’aube exige les trois stèles ensemble, et n’arrive qu’une fois', () => {
  const v = nouvelle()
  let aubes = 0
  for (let t = 0; t < 40; t += DT) {
    v.lues.fill(v.temps); v.creuse = 0 // toutes relues à chaque image : personne ne les recouvre
    aubes += v.maj(DT, { x: 0, z: 0 }).filter(e => e.type === 'aube').length
  }
  assert.equal(aubes, 1)
  assert.equal(v.finie, true)
  assert.equal(v.lire(STELES[0]), false)
})
