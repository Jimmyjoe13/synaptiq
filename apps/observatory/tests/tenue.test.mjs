/* Personnalisation : nom, proportions, équipement visible. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STYLES } from '../src/sylve/aventure/objets.ts'
import { CATALOGUE, Progression } from '../src/sylve/progression.ts'
import { CARRURES, FORMES, nommer, nomPropre, TAILLES, teindre, vetir } from '../src/sylve/tenue.ts'

test('un nom saisi est propre, et vide il redevient Mike', () => {
  assert.equal(nomPropre('  Jean   Luc '), 'Jean Luc'); assert.equal(nomPropre('   '), 'Mike'); assert.equal(nomPropre(3), 'Mike')
  assert.equal(nomPropre('<b>\u0000Zoé\u200b'), 'bZoé'); assert.equal([...nomPropre('é'.repeat(60))].length, 20); assert.equal(nomPropre('😀'.repeat(30)), '😀'.repeat(20))
})
test('le nom entre dans l’histoire, élision comprise', () => {
  const t = 'Que Mike se taise : la main de Mike, celle que Mike a perdue. Mike recule.'
  assert.equal(nommer(t, 'Mike'), t)
  assert.equal(nommer(t, 'Zoé'), 'Que Zoé se taise : la main de Zoé, celle que Zoé a perdue. Zoé recule.')
  assert.equal(nommer(t, 'Alice'), 'Qu’Alice se taise : la main d’Alice, celle qu’Alice a perdue. Alice recule.')
  assert.equal(nommer('Mikes, micmike', 'Zoé'), 'Mikes, micmike'); assert.equal(nommer('Mike', '$&'), '$&')
})
test('chaque taille, carrure et zone a sa valeur, la valeur par défaut ne change rien', () => {
  for (const c of CATALOGUE.taille.choix) assert.ok(TAILLES[c.id] > 0.9 && TAILLES[c.id] < 1.1)
  for (const c of CATALOGUE.carrure.choix) assert.ok(CARRURES[c.id] > 0.85 && CARRURES[c.id] < 1.2)
  assert.equal(TAILLES.moyenne, 1); assert.equal(CARRURES.normale, 1)
  const masques = new Set(CATALOGUE.masque.choix.map(c => c.id))
  for (const z of Object.keys(STYLES)) assert.ok(masques.has(FORMES[z]), z)
})
test('une pièce portée se voit, sinon les choix restent', () => {
  const choix = { cape: '#111111', gants: '#222222', bottes: '#333333', masque: 'hibou', motifCape: 'neurone' }, region = () => '#f4845f'
  assert.deepEqual(vetir(choix, null, region), choix); assert.deepEqual(vetir(choix, {}, region), choix)
  const v = vetir(choix, { cape: { zone: 'alertes', rarete: 'unique' }, masque: { zone: 'alertes', rarete: 'commun' } }, region)
  assert.equal(v.gants, choix.gants); assert.equal(v.masque, 'cerf'); assert.equal(v.motifCape, 'constellation'); assert.notEqual(v.cape, choix.cape)
  const vif = r => { const n = parseInt(teindre('#f4845f', r).slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255]; return Math.max(...c) - Math.min(...c) }
  assert.ok(vif('commun') < vif('rare') && vif('rare') < vif('epique') && vif('epique') < vif('unique'))
  assert.match(teindre('#000000', 'rare'), /^#[0-9a-f]{6}$/)
})
test('une ancienne sauvegarde garde son apparence, une valeur abîmée revient au défaut', () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} }
  const p = new Progression(); p.charger({ apparence: { silhouette: 'mage', etoffe: 'prune', cape: 'sillons' } })
  assert.deepEqual([p.d.apparence.silhouette, p.d.apparence.etoffe, p.d.apparence.cape], ['mage', 'prune', 'sillons'])
  assert.deepEqual([p.d.apparence.taille, p.d.apparence.carrure, p.d.apparence.motif, p.d.apparence.gants, p.d.apparence.bottes, p.d.apparence.teinteCape], ['moyenne', 'normale', 'uni', 'accord', 'accord', 'accord'])
  assert.equal(p.d.nom, 'Mike'); assert.equal(p.d.montrer, true)
  p.charger({ nom: ' Ada ', montrer: false, apparence: { gants: 'constructor', bottes: 'ocre' } })
  assert.deepEqual([p.d.nom, p.d.montrer, p.d.apparence.gants, p.d.apparence.bottes], ['Ada', false, 'accord', 'ocre'])
})
