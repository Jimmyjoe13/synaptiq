/* Sauvegarde de l'aventure : lecture prudente, export et import. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Partie, exporter, importer, lirePartie } from '../src/sylve/aventure/partie.ts'

const quete = (id, plus = {}) => ({
  id, agent: 'a', genre: 'projet', titre: 'T', recit: 'R', merci: 'M', comp: 'savoirs', xp: 90, etape: 0, faits: [], bonus: true,
  etapes: [{ type: 'lire', texte: 'Lire', cibles: ['1', '2'], besoin: 2 }, { type: 'question', texte: 'Épreuve', question: '?', choix: ['x', 'y', 'z'], bon: 2 }], ...plus,
})
const memoire = (d = {}) => ({ d, getItem: c => d[c] ?? null, setItem: (c, v) => { d[c] = v } })

test('une sauvegarde vide ou illisible donne une nouvelle partie', () => {
  for (const v of [undefined, null, 3, 'x', [], {}]) { const p = lirePartie(v); assert.equal(p.mode, null); assert.equal(p.xp, 0); assert.deepEqual(p.actives, []) }
  assert.equal(new Partie({ getItem: () => '{cassé', setItem() {} }).commencee, false)
})
test('chaque champ abîmé revient à son défaut sans emporter les autres', () => {
  const p = lirePartie({ xp: 'beaucoup', mode: 'triche', arme: 'constructor', vaincues: 12, faites: ['q1', 4, 'q1'], sons: { effets: 9 }, liens: { a: [['1', '2'], ['3'], 'x'], b: 5 } })
  assert.deepEqual([p.xp, p.mode, p.arme, p.vaincues], [0, null, 'lame', 12])
  assert.deepEqual(p.faites, ['q1'])
  assert.equal(p.sons.effets, 1)
  assert.deepEqual({ ...p.liens }, { a: [['1', '2']] })
})
test('une quête injouable est écartée, les autres restent', () => {
  const p = lirePartie({ suivie: 'q2', actives: [quete('q1'), quete('q2', { etape: 7 }), quete('q3', { etapes: [{ type: 'danser', texte: 'x' }] }), quete('q1'), quete('q4', { etapes: [{ type: 'question', texte: 'x', question: '?', choix: ['a', 'b'], bon: 2 }] }), 'x'] })
  assert.deepEqual(p.actives.map(q => q.id), ['q1'])
  assert.equal(p.suivie, 'q1') // la quête suivie a disparu : on suit la première
})
test('un agent nommé __proto__ reste une simple clé', () => {
  const p = lirePartie(JSON.parse('{"liens":{"__proto__":[["1","2"]]}}'))
  assert.deepEqual(p.liens['__proto__'], [['1', '2']])
})
test('la partie se relit à l’identique', () => {
  const s = memoire(), p = new Partie(s)
  p.d.xp = 420; p.d.actives.push(quete('q1')); p.d.suivie = 'q1'; p.d.liens.a = [['1', '2']]
  p.ecrire()
  assert.deepEqual(structuredClone(new Partie(s).d), structuredClone(p.d))
})
test('export puis import rendent la même partie', () => {
  const d = lirePartie({ xp: 300, actives: [quete('q1')] }), r = importer(exporter(d, { lus: { a: ['1'] } }))
  assert.deepEqual(structuredClone(r.aventure), structuredClone(d))
  assert.deepEqual(r.exploration, { lus: { a: ['1'] } })
})
test('un fichier étranger est refusé avec un message clair', () => {
  for (const f of ['', 'bonjour', '{}', '{"jeu":"autre"}']) assert.throws(() => importer(f), /pas une sauvegarde/)
  assert.throws(() => importer('{"jeu":"synaptiq-sylve","version":9}'), /plus récente/)
})
test('un stockage plein n’arrête pas la partie', () => assert.doesNotThrow(() => new Partie({ getItem: () => null, setItem() { throw new Error('quota') } }).ecrire()))
