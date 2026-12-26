/* Points, talents et progression ressentie. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ARMES, NIVEAU_MAX, puissance, vieCreature, xpPour } from '../src/sylve/aventure/regles.ts'
import { ATTRIBUT_MAX, PALIERS, TALENTS, apprendre, lireAttributs, lireTalents, paliersLibres, placer, pointsLibres, profil, vierge } from '../src/sylve/aventure/talents.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'

const xpDe = n => { let s = 0; for (let k = 1; k < n; k++) s += xpPour(k); return s }

test('un point par niveau, rien au premier, et jamais de quoi tout remplir', () => {
  assert.equal(pointsLibres(vierge(), 1), 0)
  assert.equal(pointsLibres(vierge(), 7), 6)
  assert.ok(pointsLibres(vierge(), NIVEAU_MAX) < 3 * ATTRIBUT_MAX)
})
test('placer s’arrête aux points gagnés et au plafond', () => {
  let a = vierge()
  for (let i = 0; i < 9; i++) a = placer(a, 'raison', 4)
  assert.deepEqual(a, { raison: 3, instinct: 0, memoire: 0 })
  for (let i = 0; i < 40; i++) a = placer(a, 'raison', NIVEAU_MAX)
  assert.equal(a.raison, ATTRIBUT_MAX)
})
test('un talent par palier atteint, une seule fois', () => {
  assert.deepEqual(paliersLibres({}, 4), [])
  assert.deepEqual(paliersLibres({}, 12), [5, 10])
  const t = apprendre({}, 5, 'instinct', 6)
  assert.equal(apprendre(t, 5, 'raison', 6), t)
  assert.equal(apprendre(t, 10, 'raison', 6), t)
  assert.deepEqual([...profil(vierge(), t).talents], ['instinct5'])
})
test('dix-huit talents, tous nommés et tous différents', () => {
  const noms = PALIERS.flatMap(p => Object.values(TALENTS[p]).map(t => t.nom))
  assert.equal(noms.length, 18); assert.equal(new Set(noms).size, 18)
})
test('sans point ni talent, le profil ne change rien', () => {
  const p = profil(vierge(), {})
  for (const k of ['pouvoir', 'regen', 'parade', 'esquive', 'vie', 'soin', 'lecture']) assert.equal(p[k], 1, k)
  assert.equal(p.influx, 0); assert.deepEqual(p.arme, { lame: 1, arbalete: 1, baton: 1 })
})
test('une ancienne partie garde tout et reçoit ses points', () => {
  const d = lirePartie({ xp: xpDe(12), repris: ['tocsin'], pieces: { contretemps: 2 } })
  assert.equal(pointsLibres(d.attributs, 12), 11)
  assert.deepEqual(paliersLibres(d.talents, 12), [5, 10])
  assert.deepEqual([d.repris, d.pieces], [['tocsin'], { contretemps: 2 }])
})
test('une sauvegarde abîmée ou trafiquée rend les points au lieu de casser', () => {
  assert.deepEqual(lireAttributs({ raison: 99, instinct: 'x', memoire: -4 }, 30), { raison: 15, instinct: 0, memoire: 0 })
  assert.deepEqual(lireAttributs({ raison: 9, instinct: 9 }, 5), vierge())
  assert.deepEqual(lireTalents({ 5: 'raison', 10: 'magie', 20: 'memoire' }, 12), { 5: 'raison' })
})
test('monter se sent : une ronce demande de moins en moins de coups', () => {
  const coups = (n, points) => Math.ceil(vieCreature('ronce', n) / (ARMES.lame.frappes[0].degats * puissance(n) * profil({ raison: 0, instinct: points, memoire: 0 }, {}).arme.lame))
  const l = [[1, 0], [10, 5], [20, 10], [30, 15]].map(([n, p]) => coups(n, p))
  assert.deepEqual(l, [...l].sort((a, b) => b - a)); assert.ok(l[0] >= 7 && l[3] <= 4, l.join())
})
