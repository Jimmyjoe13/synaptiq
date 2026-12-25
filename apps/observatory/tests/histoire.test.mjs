import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filHistoire, filTocsin, numeroChapitre } from '../src/sylve/aventure/histoire.ts'
import { lirePartie, Partie } from '../src/sylve/aventure/partie.ts'

test('la piste suit le Tocsin sans modifier la partie ni créer de quête', () => {
  const d = lirePartie({ generaux: { tocsin: 'alpha' } })
  const avant = JSON.stringify(d)
  assert.match(filTocsin(d, 'beta').piste, /portail vers alpha/)
  assert.match(filTocsin(d, 'alpha').piste, /lac de lave/)
  assert.equal(JSON.stringify(d), avant)
  d.repris.push('tocsin')
  assert.match(filTocsin(d, 'alpha').recit, /Un œil est revenu/)
  assert.match(filTocsin(d, 'alpha').piste, /Voix cache/)
})

test('le souvenir facultatif est absent des anciennes parties et persiste une fois lu', () => {
  const mem = new Map()
  const stock = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const p = new Partie(stock)
  assert.equal(p.d.souvenirVeilleLu, false)
  p.d.souvenirVeilleLu = true
  p.ecrire()
  assert.equal(new Partie(stock).d.souvenirVeilleLu, true)
})

test('Le Doute prend le relais dans le carnet après le Tocsin, sans changer la sauvegarde', () => {
  const d = lirePartie({ generaux: { tocsin: 'alpha', dilemme: 'beta' } })
  assert.equal(filHistoire(d, 'alpha').titre, 'La cloche qui ne dort jamais')
  d.repris.push('tocsin')
  const avant = JSON.stringify(d)
  const chapitre = filHistoire(d, 'alpha')
  assert.equal(chapitre.titre, 'Le Doute')
  assert.match(chapitre.recit, /Higgs/)
  assert.match(chapitre.piste, /portail de beta/)
  assert.match(filHistoire(d, 'beta').piste, /Parler à la Voix ici/)
  assert.match(filHistoire(lirePartie({ repris: ['tocsin'] }), 'alpha').piste, /Chercher dans les Décisions/)
  assert.equal(JSON.stringify(d), avant)
})

test('après La Boucle, la piste mène au Fossoyeur, puis le récit nomme l’auteur de l’ordre', () => {
  const repris = ['tocsin', 'dilemme', 'savant', 'maitre', 'oeil', 'boucle'], d = lirePartie({ generaux: { fossoyeur: 'gamma' }, repris })
  assert.equal(filHistoire(d, 'alpha').titre, 'Le Fossoyeur')
  assert.match(filHistoire(d, 'alpha').piste, /portail vers gamma/)
  assert.match(filHistoire(d, 'gamma').piste, /veiller les stèles/)
  assert.match(filHistoire(lirePartie({ repris }), 'alpha').piste, /Chercher dans les Archives/)
  d.repris.push('fossoyeur')
  assert.match(filHistoire(d, 'gamma').recit, /c’est Mike/)
})

test('le carnet numérote les sept chapitres dans l’ordre du récit', () => {
  const d = lirePartie({}), n = () => numeroChapitre(filHistoire(d, 'alpha').titre), vus = [n()]
  for (const g of ['tocsin', 'dilemme', 'savant', 'maitre', 'oeil', 'boucle']) { d.repris.push(g); vus.push(n()) }
  assert.deepEqual(vus, ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'])
})
