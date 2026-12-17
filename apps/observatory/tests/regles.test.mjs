/* Règles chiffrées : niveaux, équilibre entre armes et créatures. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ARMES, ESPECES, NIVEAU_MAX, degatsCreature, niveauDe, puissance, vieCreature, vieMax, xpPour } from '../src/sylve/aventure/regles.ts'

test('le niveau monte exactement au seuil', () => {
  assert.deepEqual(niveauDe(0), { niveau: 1, dans: 0, sur: xpPour(1) })
  assert.equal(niveauDe(xpPour(1) - 1).niveau, 1)
  assert.deepEqual(niveauDe(xpPour(1)), { niveau: 2, dans: 0, sur: xpPour(2) })
})
test('le niveau est plafonné et la barre reste pleine', () => {
  const n = niveauDe(1e9)
  assert.equal(n.niveau, NIVEAU_MAX)
  assert.equal(n.dans, n.sur)
})
test('une expérience négative ne casse rien', () => assert.equal(niveauDe(-50).niveau, 1))

test('chaque créature tombe en un nombre de coups raisonnable, à tout niveau', () => {
  const bornes = { brumelle: [1, 3], mirage: [2, 5], ronce: [3, 8], fievre: [7, 17] }
  for (const n of [1, 10, 20, NIVEAU_MAX]) for (const [arme, r] of Object.entries(ARMES)) for (const e of Object.keys(ESPECES)) {
    const moyen = (r.frappes.reduce((s, f) => s + f.degats, 0) / r.frappes.length) * puissance(n), coups = Math.ceil(vieCreature(e, n) / moyen)
    assert.ok(coups >= bornes[e][0] && coups <= bornes[e][1], `${arme} contre ${e} au niveau ${n} : ${coups} coups`)
  }
})
test('aucun coup ne tue un joueur en pleine forme', () => {
  for (const n of [1, 10, 20, NIVEAU_MAX]) for (const e of Object.keys(ESPECES)) assert.ok(degatsCreature(e, n) < vieMax(n) / 3, `${e} au niveau ${n}`)
})
test('chaque attaque laisse le temps de réagir', () => { for (const [e, r] of Object.entries(ESPECES)) assert.ok(r.annonce >= 0.4, e) })
