/* Combat : altérations, fusions, élan, foule d'ennemis et pièces légendaires. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alterer, consumer, fusionDe, guerir, indemne } from '../src/sylve/aventure/alterations.ts'
import { JaugeElan } from '../src/sylve/aventure/elan.ts'
import { Foule, ID_GENERAL, ID_HERAUT } from '../src/sylve/aventure/foule.ts'
import { FICHES } from '../src/sylve/aventure/herauts.ts'
import { apport, bonusArme, bonusVie, BUTIN, equiper, lacher, LEGENDAIRES, NB_RELIQUES, nu, PIECE_MAX, porte } from '../src/sylve/aventure/legendaires.ts'
import { ALTERATIONS, ARMES, BRULURE, ELAN, EVEIL, FUSIONS, HERAUTS, NIVEAU_MAX, RELAIS, degatsCreature, degatsGeneral, niveauHeraut, puissance, vieGeneral, vieMax, xpHeraut, xpPour } from '../src/sylve/aventure/regles.ts'

/* ── altérations et fusions ── */
test('deux éléments différents fusionnent dans un sens comme dans l’autre, puis disparaissent', () => {
  const els = Object.keys(ALTERATIONS)
  for (const a of els) for (const b of els) {
    const x = indemne()
    assert.equal(alterer(x, a, 20), null)
    const f = alterer(x, b, 20)
    if (a === b) { assert.equal(f, null); assert.equal(x.el, a) } else { assert.ok(f && FUSIONS[f], `${a} + ${b}`); assert.equal(f, fusionDe(b, a)); assert.equal(x.el, null) }
  }
})
test('une altération finie ne fusionne plus', () => {
  const x = indemne()
  alterer(x, 'givre', 20)
  consumer(x, ALTERATIONS.givre.duree + 0.01)
  assert.equal(x.el, null)
  assert.equal(alterer(x, 'foudre', 20), null)
})
test('la brûlure ronge par à-coups, quelle que soit la cadence d’images, et jamais au-delà de sa durée', () => {
  const total = pas => { const x = indemne(); let s = 0; alterer(x, 'brulure', 50); for (let t = 0; t < 10; t += pas) s += consumer(x, pas); return s }
  const attendu = Math.round(50 * BRULURE.part * BRULURE.tic) * Math.round(ALTERATIONS.brulure.duree / BRULURE.tic)
  for (const pas of [1 / 144, 1 / 60, 1 / 20]) assert.ok(Math.abs(total(pas) - attendu) <= 50 * BRULURE.part * BRULURE.tic + 1, `${total(pas)} au lieu de ${attendu}`)
})
test('une brûlure renouvelée garde la plus forte ; un autre élément ne garde rien d’elle', () => {
  const x = indemne()
  alterer(x, 'brulure', 80); const fort = x.feu
  alterer(x, 'brulure', 10); assert.equal(x.feu, fort)
  guerir(x); assert.deepEqual(x, indemne())
  alterer(x, 'givre', 80); assert.equal(x.feu, 0)
})

/* ── élan ── */
test('varier ses coups fait monter l’élan plus vite que répéter', () => {
  const a = new JaugeElan(), b = new JaugeElan()
  for (let i = 0; i < 10; i++) { a.frapper('lame1'); b.frapper('lame' + (i % 3)) }
  assert.ok(b.valeur > a.valeur)
})
test('plein, l’élan se dépense en un Éveil qui finit toujours', () => {
  const j = new JaugeElan()
  assert.equal(j.eveiller(), false)
  for (let i = 0; i < 40; i++) j.beau('grace')
  assert.equal(j.valeur, ELAN.max)
  assert.ok(j.plein && j.eveiller() && j.enEveil)
  assert.ok(j.degats > 1 + ELAN.degats.at(-1))
  j.frapper('x'); assert.equal(j.valeur, 0) // pas de réserve pendant l'Éveil
  for (let t = 0; t < EVEIL.duree + 0.1; t += 0.05) j.maj(0.05)
  assert.equal(j.enEveil, false)
  assert.equal(j.degats, 1)
})
test('l’élan attend avant de retomber, et deux fois moins vite avec le Masque sans Nom', () => {
  const chute = tenace => { const j = new JaugeElan(); j.tenace = tenace; for (let i = 0; i < 6; i++) j.beau('parade'); const v = j.valeur; j.maj(ELAN.repos * 0.9); assert.equal(j.valeur, v); j.maj(1); j.maj(1); return v - j.valeur }
  assert.ok(chute(false) > 0)
  assert.ok(Math.abs(chute(false) - 2 * chute(true)) < 1e-9)
  const j = new JaugeElan(); j.tenace = true; j.entrer(); assert.equal(j.palier, 1)
})
test('un coup reçu coûte de l’élan sans passer sous zéro', () => { const j = new JaugeElan(); j.perdre(); assert.equal(j.valeur, 0) })

/* ── foule ── */
const cible = (id, x, z) => ({ id, x, y: 0, z, haut: 1, vie: 10, vieMax: 10, rupture: -1, espece: 'brumelle', faible: null, element: null })
const groupe = (depuis, l, actif = true) => ({
  depuis, actif,
  viser: (x, z, cap, portee) => l.find(v => Math.hypot(v.x - x, v.z - z) < portee) ?? null,
  suivre: id => l.find(v => v.id === id) ?? null,
  frapper: () => l.map(v => ({ id: v.id, degats: 1, mort: false })), percuter: () => [], achever: () => null, autour: () => l,
})
test('chaque identifiant retrouve son groupe, et un groupe absent ne répond plus', () => {
  const f = new Foule(), c = groupe(0, [cible(3, 0, 5)]), h = groupe(ID_HERAUT, [cible(ID_HERAUT + 1, 0, 9)]), g = groupe(ID_GENERAL, [cible(ID_GENERAL, 0, 20)], false)
  for (const x of [c, h, g, c]) f.ajouter(x)
  assert.equal(f.suivre(3).z, 5)
  assert.equal(f.suivre(ID_HERAUT + 1).z, 9)
  assert.equal(f.suivre(ID_GENERAL), null)
  assert.equal(f.frapper({}).length, 2) // ajouté deux fois, compté une seule
  f.retirer(h)
  assert.equal(f.suivre(ID_HERAUT + 1), null)
})
test('la visée préfère ce qui est devant, même un peu plus loin', () => {
  const f = new Foule()
  f.ajouter(groupe(0, [cible(1, 5, 0)])); f.ajouter(groupe(ID_HERAUT, [cible(ID_HERAUT, 0, 9)]))
  assert.equal(f.viser(0, 0, 0, 20, 3).id, ID_HERAUT) // cap 0 : vers +z
  assert.equal(f.viser(0, 0, Math.PI / 2, 20, 3).id, 1)
})

/* ── pièces légendaires ── */
test('chaque pièce est portée par un seul héraut, et chaque héraut en porte quatre', () => {
  const l = Object.values(BUTIN).flat()
  assert.equal(new Set(l).size, l.length)
  assert.deepEqual([...l].sort(), Object.keys(LEGENDAIRES).sort())
  for (const h of Object.keys(FICHES)) assert.equal(BUTIN[h].length, 4)
})
test('un héraut lâche d’abord ce que l’on n’a pas, puis renforce la plus faible, puis plus rien', () => {
  for (const h of Object.keys(BUTIN)) for (const hasard of [0, 0.5, 0.9999, 1]) {
    const p = {}
    for (let i = 0; i < 4; i++) { const b = lacher(h, p, () => hasard); assert.ok(b.neuve && !p[b.piece]); p[b.piece] = b.niveau }
    for (let i = 0; i < 4 * (PIECE_MAX - 1); i++) { const b = lacher(h, p, () => hasard); assert.equal(b.neuve, false); assert.equal(b.niveau, p[b.piece] + 1); p[b.piece] = b.niveau }
    assert.ok(Object.values(p).every(n => n === PIECE_MAX))
    assert.equal(lacher(h, p, () => hasard), null)
  }
})
test('équiper : chaque pièce à sa place, la re-choisir la retire, la troisième relique chasse la plus ancienne', () => {
  let e = equiper(nu(), 'contretemps')
  assert.deepEqual([e.lame, porte(e, 'contretemps')], ['contretemps', true])
  e = equiper(e, 'derniereVersion'); assert.equal(e.lame, 'derniereVersion')
  e = equiper(e, 'derniereVersion'); assert.equal(e.lame, null)
  for (const r of ['sablier', 'gourde', 'filAriane']) e = equiper(e, r)
  assert.deepEqual(e.reliques, ['gourde', 'filAriane'])
  assert.equal(e.reliques.length, NB_RELIQUES)
  assert.deepEqual(equiper(e, 'gourde').reliques, ['filAriane'])
})
test('le niveau d’une pièce compte, et l’apport affiché dit vrai', () => {
  const e = { ...nu(), lame: 'contretemps', reliques: ['gourde'] }
  for (let n = 1; n <= PIECE_MAX; n++) {
    assert.equal(apport('contretemps', n), `+${Math.round(100 * bonusArme(e, 'lame', { contretemps: n }))} % de dégâts`)
    assert.equal(apport('gourde', n), `+${Math.round(100 * bonusVie(e, { gourde: n }))} % de vie`)
  }
  assert.equal(bonusArme(e, 'baton', { contretemps: 3 }), 0)
  assert.equal(bonusArme(e, 'lame', {}), 0) // portée mais pas possédée : rien
})

/* ── hérauts : entre la Fièvre et un général ── */
test('un héraut : un vrai duel, ni un mur ni une formalité, et aucun coup ne tue d’un trait', () => {
  for (const [h, r] of Object.entries(HERAUTS)) for (const n of [1, 5, 15, NIVEAU_MAX]) {
    const g = niveauHeraut(n), coups = vieGeneral(r.vie, g) / ((12 + 13 + 21) / 3 * puissance(n))
    assert.ok(coups > 90 && coups < 190, `${h} au niveau ${n} : ${Math.round(coups)} coups de lame`)
    assert.ok(degatsGeneral(r.degats, g) < vieMax(n) / 3, `${h} au niveau ${n}`)
    assert.ok(degatsGeneral(r.degats, g) > degatsCreature('brumelle', n))
  }
})
test('un héraut rapporte à peu près un cinquième de niveau', () => { for (const n of [2, 5, 15, NIVEAU_MAX]) { const k = xpHeraut(n) / xpPour(Math.min(n, NIVEAU_MAX - 1)); assert.ok(k > 0.17 && k < 0.23, `niveau ${n} : ${k}`) } })
test('un relais ne peut pas s’enchaîner sans fin', () => { for (const a of Object.values(ARMES)) assert.ok(RELAIS.pause > a.frappes[0].duree) })
