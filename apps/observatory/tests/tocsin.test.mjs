/* Règles, zones d'impact et transitions du Tocsin (module pur sans Three.js). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { multZoneTocsin, phaseTocsin } from '../src/sylve/aventure/generaux.ts'
import { Partie, lirePartie } from '../src/sylve/aventure/partie.ts'
import { TOCSIN, degatsGeneral, niveauGeneral, vieGeneral, vieMax } from '../src/sylve/aventure/regles.ts'

test('les trois phases du Tocsin suivent des seuils décroissants et la lave monte à chaque phase', () => {
  assert.equal(TOCSIN.seuils.length, 2)
  assert.ok(TOCSIN.seuils[0] > TOCSIN.seuils[1] && TOCSIN.seuils[1] > 0)
  assert.equal(phaseTocsin(1), 1)
  assert.equal(phaseTocsin(TOCSIN.seuils[0] + 0.01), 1)
  assert.equal(phaseTocsin(TOCSIN.seuils[0]), 2)
  assert.equal(phaseTocsin(TOCSIN.seuils[1] + 0.01), 2)
  assert.equal(phaseTocsin(TOCSIN.seuils[1]), 3)
  assert.equal(phaseTocsin(0), 3)
  // la lave monte à chaque phase mais laisse toujours de la terrasse praticable
  assert.ok(TOCSIN.lave[0] < TOCSIN.lave[1] && TOCSIN.lave[1] < TOCSIN.lave[2])
  const riveMax = TOCSIN.arene.lac + (TOCSIN.lave[2] - TOCSIN.arene.sol) / TOCSIN.arene.pente
  assert.ok(TOCSIN.arene.rayon - riveMax >= 6, `terrasse phase 3 trop étroite : ${(TOCSIN.arene.rayon - riveMax).toFixed(1)} m`)
})

test('les zones du Tocsin récompensent la main plantée et la cloche ouverte, jamais le corps blindé', () => {
  assert.equal(multZoneTocsin('main', false, true), TOCSIN.mult.mainPlantee)
  assert.equal(multZoneTocsin('main', false, false), TOCSIN.mult.main)
  assert.equal(multZoneTocsin('cloche', true, false), TOCSIN.mult.cloche)
  assert.equal(multZoneTocsin('cloche', false, false), TOCSIN.mult.corps)
  assert.equal(multZoneTocsin('casque', false, false), TOCSIN.mult.casque)
  assert.equal(multZoneTocsin('corps', false, false), TOCSIN.mult.corps)
  assert.ok(TOCSIN.mult.mainPlantee > TOCSIN.mult.main)
  assert.ok(TOCSIN.mult.cloche > TOCSIN.mult.casque)
  assert.ok(TOCSIN.mult.casque > TOCSIN.mult.corps)
  assert.ok(TOCSIN.genou.fort >= 1.5)
})

test('les anneaux du Tocsin accélèrent par phase et restent franchissables au saut', () => {
  assert.equal(TOCSIN.anneau.vitesse.length, 3)
  assert.ok(TOCSIN.anneau.vitesse[0] < TOCSIN.anneau.vitesse[1] && TOCSIN.anneau.vitesse[1] < TOCSIN.anneau.vitesse[2])
  assert.ok(TOCSIN.anneau.marche > 0.3 && TOCSIN.anneau.marche < 1.2)
  for (const n of [1, 4, 12, 30]) {
    const g = niveauGeneral(n)
    assert.ok(vieGeneral(TOCSIN.vie, g) >= TOCSIN.vie)
    for (const k of Object.keys(TOCSIN.degats)) {
      assert.ok(degatsGeneral(TOCSIN.degats[k], g) < vieMax(Math.max(n, TOCSIN.niveauMin)) * 0.5, `${k} au niveau ${n}`)
    }
  }
})

test('la sauvegarde conserve les scènes vues du Lot 1 et écarte les entrées invalides', () => {
  const brut = lirePartie({ scenes: ['prologue', 'tocsin_eveil', 'tocsin_chute', 'prologue', 42, null] })
  assert.deepEqual(brut.scenes, ['prologue', 'tocsin_eveil', 'tocsin_chute'])
  const mem = new Map()
  const stockage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const p = new Partie(stockage)
  p.d.scenes.push('prologue', 'tocsin_eveil')
  p.ecrire()
  assert.deepEqual(new Partie(stockage).d.scenes, ['prologue', 'tocsin_eveil'])
})
