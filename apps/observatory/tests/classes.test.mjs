/* Classes et Sève blanche. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLASSES, ORDRE_CLASSES, prendreClasse, sevesBlanches } from '../src/sylve/aventure/classes.ts'
import { ORDRE_ATTRIBUTS, pointsLibres, profil, vierge } from '../src/sylve/aventure/talents.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'

const partie = (o = {}) => ({ ...lirePartie({ xp: 13500 }), ...o })

test('chaque classe donne autant de points innés, et sa faculté principale domine', () => {
  for (const k of ORDRE_CLASSES) {
    const C = CLASSES[k], l = ORDRE_ATTRIBUTS.map(a => C.innes[a])
    assert.equal(l.reduce((a, b) => a + b), 5, k)
    assert.equal(C.innes[C.principal], Math.max(...l), k)
  }
  assert.equal(new Set(ORDRE_CLASSES.map(k => CLASSES[k].effet)).size, 4)
})
test('la première classe est offerte et garde les points déjà placés', () => {
  const d = partie({ attributs: { raison: 3, instinct: 0, memoire: 0 }, talents: { 5: 'raison' } })
  assert.ok(prendreClasse(d, 'tisseur'))
  assert.deepEqual([d.classe, d.mues, d.attributs.raison, d.talents], ['tisseur', 0, 3, { 5: 'raison' }])
})
test('sans Sève blanche, la classe ne change pas et rien ne bouge', () => {
  const d = partie({ classe: 'tisseur', duels: 9, attributs: { raison: 3, instinct: 0, memoire: 0 } }), avant = JSON.stringify(d)
  assert.equal(prendreClasse(d, 'rempart'), false)
  assert.equal(JSON.stringify(d), avant)
})
test('une Sève blanche change la classe, rend tout, et ne sert qu’une fois', () => {
  const d = partie({ classe: 'tisseur', duels: 10, attributs: { raison: 9, instinct: 0, memoire: 0 }, talents: { 5: 'raison', 10: 'raison' } }), niveau = 12
  assert.equal(sevesBlanches(d), 1)
  assert.equal(prendreClasse(d, 'tisseur'), false) // reprendre la même ne gaspille rien
  assert.equal(sevesBlanches(d), 1)
  assert.ok(prendreClasse(d, 'rempart'))
  assert.deepEqual([d.classe, d.attributs, d.talents, sevesBlanches(d)], ['rempart', vierge(), {}, 0])
  assert.equal(pointsLibres(d.attributs, niveau), 11)
  assert.equal(prendreClasse(d, 'duelliste'), false)
})
test('les généraux repris en donnent aussi', () => {
  assert.equal(sevesBlanches({ duels: 0, repris: [1, 2], mues: 0 }), 0)
  assert.equal(sevesBlanches({ duels: 23, repris: [1, 2, 3], mues: 1 }), 2)
})
test('le profil ajoute points innés et spécialité, et le plafond ne les rabote pas', () => {
  const p = profil(vierge(), {}, 'duelliste'), sans = profil(vierge(), {})
  assert.ok(Math.abs(p.arme.lame - 1.08 * 1.1) < 1e-9 && Math.abs(p.arme.arbalete - 1.08) < 1e-9)
  assert.equal(sans.arme.lame, 1); assert.equal(sans.classe, null)
  assert.ok(profil({ raison: 0, instinct: 15, memoire: 0 }, {}, 'duelliste').parade > profil({ raison: 0, instinct: 15, memoire: 0 }, {}).parade)
  assert.ok(Math.abs(profil(vierge(), {}, 'rempart').vie - 1.06 * 1.1) < 1e-9)
})
test('ancienne partie : pas de classe ; classe inconnue : à choisir de nouveau', () => {
  assert.deepEqual([lirePartie({}).classe, lirePartie({}).mues], [null, 0])
  assert.equal(lirePartie({ classe: 'constructor' }).classe, null)
  assert.deepEqual([lirePartie({ classe: 'rempart', mues: 2 }).classe, lirePartie({ classe: 'rempart', mues: 2 }).mues], ['rempart', 2])
})
