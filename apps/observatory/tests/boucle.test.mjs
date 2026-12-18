import test from 'node:test'
import assert from 'node:assert/strict'
import { debutBoucle, lireBoucle, identifierBoucle, ORIGINAL_BOUCLE, TOTAL_BOUCLE } from '../src/sylve/aventure/boucle.ts'

test('chaque passage réécrit exactement une phrase différente', () => {
  let etat = debutBoucle()
  const changements = []
  for (let i = 0; i < TOTAL_BOUCLE; i++) {
    const lignes = lireBoucle(etat)
    const indices = lignes.flatMap((texte, index) => texte === ORIGINAL_BOUCLE[index] ? [] : [index])
    assert.equal(indices.length, 1)
    changements.push(indices[0])
    etat = identifierBoucle(etat, indices[0])
  }
  assert.equal(new Set(changements).size, TOTAL_BOUCLE)
  assert.equal(lireBoucle(etat), null)
  assert.strictEqual(identifierBoucle(etat, 0), etat)
})

test('une erreur rembobine le même passage sans effacer les réussites', () => {
  const premier = identifierBoucle(debutBoucle(), 0)
  const erreur = identifierBoucle(premier, 2)
  assert.equal(erreur.passage, 1)
  assert.notEqual(erreur.retour, premier.retour)
  assert.deepEqual(lireBoucle(erreur), lireBoucle(premier))
  assert.equal(identifierBoucle(erreur, 1).passage, 2)
  assert.deepEqual(debutBoucle(), { passage: 0, retour: '' })
})
