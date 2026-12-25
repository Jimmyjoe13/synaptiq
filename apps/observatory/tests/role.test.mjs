/* Origine, entretiens et penchant envers Higgs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLASSES } from '../src/sylve/aventure/classes.ts'
import { GENERAUX } from '../src/sylve/aventure/generaux.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'
import { ENTRETIENS, ENVERS, entretien, estOrigine, ORIGINES, PENCHANTS, tendance } from '../src/sylve/aventure/role.ts'
import { ORDRE_ATTRIBUTS } from '../src/sylve/aventure/talents.ts'

test('un entretien au début, puis un après chaque chapitre, dans l’ordre du récit', () => {
  assert.equal(ENTRETIENS[0].apres, null)
  const recit = ['tocsin', 'dilemme', 'savant', 'maitre', 'oeil', 'boucle', 'fossoyeur']
  assert.deepEqual(ENTRETIENS.slice(1).map(e => e.apres), recit); assert.ok(recit.every(g => GENERAUX[g]))
  assert.equal(entretien([], []).id, 'visage'); assert.equal(entretien(['visage'], []), null)
  assert.equal(entretien(['visage'], ['tocsin']).id, 'cloche')
  assert.equal(entretien(ENTRETIENS.map(e => e.id), ENTRETIENS.flatMap(e => e.apres ?? [])), null)
})
test('chaque réplique existe, propre, et ne se répète pas', () => {
  const tout = ENTRETIENS.flatMap(e => [e.question, ...Object.values(e.origine).flat(), e.faculte.dit, e.faculte.reponse, ...PENCHANTS.flatMap(p => e.positions[p])])
  for (const e of ENTRETIENS) assert.deepEqual(Object.keys(e.origine), Object.keys(ORIGINES))
  assert.equal(new Set(tout).size, tout.length)
  for (const t of tout) { assert.ok(t.trim() === t && t.length > 3 && t.length < 230, t); assert.ok(!/'|—|\s{2}| [?!:;](?=\S)/.test(t), t) }
})
test('les facultés demandées montent, tournent, et aucune ne dépasse ce que l’on peut avoir', () => {
  for (const k of ORDRE_ATTRIBUTS) {
    const l = ENTRETIENS.filter(e => e.faculte.k === k).map(e => e.faculte.besoin)
    assert.ok(l.length >= 2, k); assert.deepEqual(l, [...l].sort((a, b) => a - b)); assert.ok(l.at(-1) <= 15)
  }
  assert.equal(Object.keys(CLASSES).length, 4)
})
test('le penchant ne se déclare qu’avec deux choix et une majorité', () => {
  const p = (detruire, enfermer, accepter) => tendance({ detruire, enfermer, accepter })
  assert.equal(p(0, 0, 0), null); assert.equal(p(1, 0, 0), null); assert.equal(p(1, 1, 0), null); assert.equal(p(2, 2, 1), null)
  assert.equal(p(2, 0, 0), 'detruire'); assert.equal(p(1, 3, 2), 'enfermer'); assert.equal(p(0, 1, 2), 'accepter')
  for (const x of [...PENCHANTS, 'indecis']) assert.ok(ENVERS[x])
})
test('la sauvegarde garde le rôle, et écarte ce qui n’existe pas', () => {
  const d = lirePartie({ origine: 'veilleur', entretiens: ['visage', 'visage', 'inconnu', 4], sondes: ['cloche', 'x'] })
  assert.deepEqual([d.origine, d.entretiens, d.sondes], ['veilleur', ['visage'], ['cloche']])
  assert.equal(lirePartie({ origine: 'constructor' }).origine, null); assert.equal(estOrigine('toString'), false); assert.deepEqual(lirePartie({}).entretiens, [])
})
