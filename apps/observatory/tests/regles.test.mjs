/* Règles chiffrées : niveaux, équilibre entre armes et créatures. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ARMES, ESPECES, ESQUIVE, NIVEAU_MAX, PARADE, TOCSIN, degatsCreature, degatsGeneral, niveauDe, niveauGeneral, puissance, vieCreature, vieGeneral, vieMax, xpGeneral, xpPour } from '../src/sylve/aventure/regles.ts'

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

test('le Tocsin : un combat long, mais ni un mur ni une formalité', () => {
  for (const n of [1, TOCSIN.niveauMin, 10, 20, NIVEAU_MAX]) {
    const g = niveauGeneral(n), vie = vieGeneral(TOCSIN.vie, g), coups = vie / ((12 + 13 + 21) / 3 * puissance(n))
    assert.ok(coups > 90 && coups < 220, `niveau ${n} : ${Math.round(coups)} coups de lame`)
    for (const [nom, d] of Object.entries(TOCSIN.degats)) assert.ok(degatsGeneral(d, g) < vieMax(n) / 3, `${nom} au niveau ${n}`)
  }
  assert.ok(vieGeneral(TOCSIN.vie, niveauGeneral(1)) > vieGeneral(TOCSIN.vie, 1)) // venir trop tôt se sent
})
test('reprendre un général vaut presque un niveau, sans jamais en sauter un', () => {
  for (const n of [1, 4, 12, NIVEAU_MAX]) assert.ok(xpGeneral(n) >= xpPour(Math.min(n, NIVEAU_MAX - 1)) * 0.6 && xpGeneral(n) <= xpPour(Math.min(n, NIVEAU_MAX - 1)), `niveau ${n}`)
})
test('la parade parfaite demande plus de précision que l’esquive', () => {
  assert.ok(PARADE.parfaite < ESQUIVE.intouchable && PARADE.parfaite < PARADE.duree)
})
