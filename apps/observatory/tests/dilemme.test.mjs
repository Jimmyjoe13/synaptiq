import { test } from 'node:test'
import assert from 'node:assert/strict'
import { debutDilemme, MANCHES, riposter } from '../src/sylve/aventure/dilemme.ts'
import { filHistoire } from '../src/sylve/aventure/histoire.ts'
import { Partie } from '../src/sylve/aventure/partie.ts'

test('une riposte incorrecte coûte de l’aplomb sans escamoter la manche', () => {
  const d = debutDilemme()
  const e = riposter(d, 'trancher')
  assert.equal(e.aplomb, 2)
  assert.equal(e.manche, 0)
  assert.equal(d.aplomb, 3)
  const perdu = ['trancher', 'resister'].reduce(riposter, e)
  assert.equal(perdu.aplomb, 0)
  assert.equal(riposter(perdu, 'observer'), perdu)
})

test('les trois signes permettent de gagner et la victoire arrête le duel', () => {
  const gagne = ['observer', 'resister', 'trancher'].reduce(riposter, debutDilemme())
  assert.equal(gagne.manche, MANCHES.length)
  assert.equal(gagne.aplomb, 3)
  assert.equal(riposter(gagne, 'observer'), gagne)
})

test('une partie rechargée conserve le Dilemme et la révélation du carnet', () => {
  const mem = new Map()
  const stock = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const d = new Partie(stock)
  d.d.repris.push('tocsin', 'dilemme')
  d.ecrire()
  const reprise = new Partie(stock).d
  assert.deepEqual(reprise.repris, ['tocsin', 'dilemme'])
  assert.match(filHistoire(reprise, 'alpha').recit, /œil gauche/)
})
