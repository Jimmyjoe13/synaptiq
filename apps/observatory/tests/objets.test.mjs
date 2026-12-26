/* Butin ordinaire : chute, chiffres, sac, résine et sauvegarde. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHUTE, NOMS, ORDRE_SORTES, PLUS_MAX, RARETES, SAC_MAX, STYLES, accorder, ameliorer, comparer, coutPlus, depassees, elementDe, habits, nomObjet, porterObjet, ranger, recycler, resineDe, stats, tirer, valeur } from '../src/sylve/aventure/objets.ts'
import { bonusArme } from '../src/sylve/aventure/legendaires.ts'
import { profil, vierge } from '../src/sylve/aventure/talents.ts'
import { lirePartie } from '../src/sylve/aventure/partie.ts'

const o = (p = {}) => ({ u: 1, sorte: 'cape', rarete: 'commun', zone: 'alertes', niveau: 10, plus: 0, ...p })
const suite = l => { let i = 0; return () => l[i++ % l.length] }
const graine = (n = 7) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648 }

test('les fréquences de chute sont celles annoncées', () => {
  const a = graine(), n = 20000
  for (const s of ['creature', 'nid', 'quete']) {
    const l = Array.from({ length: n }, () => tirer(s, 'savoirs', 5, 1, a)).filter(Boolean)
    assert.ok(Math.abs(l.length / n - CHUTE[s].chance) < 0.015, s)
    assert.ok(Math.abs(l.filter(x => x.rarete === 'epique').length / l.length - CHUTE[s].epique) < 0.02, s)
  }
  assert.ok(Array.from({ length: 500 }, () => tirer('quete', null, 5, 1, a)).every(x => x.rarete !== 'commun' && x.zone === 'archives'))
})
test('la faveur augmente la chance, sans jamais la garantir seule', () => {
  assert.equal(tirer('creature', 'savoirs', 5, 1, suite([0.08])), null)
  assert.ok(tirer('creature', 'savoirs', 5, 1.3, suite([0.08])))
})
test('plus rare, plus haut ou amélioré vaut toujours mieux', () => {
  for (const sorte of ORDRE_SORTES) for (const zone of Object.keys(STYLES)) {
    const v = p => valeur(o({ sorte, zone, ...p }))
    assert.ok(v({}) < v({ rarete: 'rare' }) && v({ rarete: 'rare' }) < v({ rarete: 'epique' }) && v({}) < v({ niveau: 20 }) && v({}) < v({ plus: 1 }))
  }
})
test('chaque zone a son style, chaque nom est lisible', () => {
  assert.ok(stats(o({ rarete: 'rare' })).resistance > 0)
  assert.equal(stats(o()).resistance, undefined)
  assert.equal(elementDe(o({ sorte: 'lame', rarete: 'epique' })), 'brulure')
  assert.equal(elementDe(o({ rarete: 'epique' })), null)
  assert.equal(nomObjet(o({ rarete: 'rare' })), 'Cape doublée des Alertes')
  assert.equal(new Set(ORDRE_SORTES.flatMap(s => Object.values(NOMS[s]))).size, 28)
})
test('une arme ordinaire, même au maximum, reste sous une légendaire de même rang', () => {
  const max = habits([o({ sorte: 'lame', rarete: 'epique', niveau: 30, plus: PLUS_MAX })], { lame: 1 }).arme.lame
  assert.ok(max < bonusArme({ lame: 'contretemps', baton: null, arbalete: null, reliques: [] }, 'lame', { contretemps: 3 }), String(max))
})
test('la tenue complète reste raisonnable', () => {
  const sac = ORDRE_SORTES.map((sorte, i) => o({ u: i + 1, sorte, rarete: 'epique', niveau: 30, plus: PLUS_MAX })), h = habits(sac, Object.fromEntries(sac.map(x => [x.sorte, x.u])))
  assert.ok(h.stats.resistance <= 0.25 && h.stats.vie < 0.4)
  const p = profil(vierge(), {}, null, h)
  assert.ok(p.vie > 1.1 && p.esquive > 0.5 && p.resistance === h.stats.resistance)
})
test('rien de porté ne change rien', () => {
  const p = profil(vierge(), {}, null, habits())
  for (const k of ['pouvoir', 'regen', 'parade', 'esquive', 'vie', 'soin', 'lecture', 'butin']) assert.equal(p[k], 1, k)
  assert.deepEqual([p.influx, p.resistance], [0, 0])
})
test('un objet trouvé se porte si la place est vide, sinon il attend', () => {
  const d = lirePartie({}), a = ranger(d, o()), b = ranger(d, o({ rarete: 'epique' }))
  assert.deepEqual([a.porte, b.porte, d.tenue.cape], [true, false, a.objet.u])
  assert.notEqual(a.objet.u, b.objet.u)
  porterObjet(d, b.objet.u); assert.equal(d.tenue.cape, b.objet.u)
  porterObjet(d, b.objet.u); assert.equal(d.tenue.cape, undefined)
})
test('arme ordinaire et légendaire ne se portent jamais ensemble', () => {
  const d = lirePartie({ pieces: { contretemps: 1 }, equipement: { lame: 'contretemps' } }), r = ranger(d, o({ sorte: 'lame' }))
  assert.equal(r.porte, false)
  porterObjet(d, r.objet.u); assert.deepEqual([d.equipement.lame, d.tenue.lame], [null, r.objet.u])
  d.equipement = { ...d.equipement, lame: 'contretemps' }; accorder(d); assert.equal(d.tenue.lame, undefined)
  assert.equal(d.sac.length, 1) // elle reste dans le sac
})
test('sac plein : le moins bon fond, jamais ce que l’on porte', () => {
  const d = lirePartie({})
  const porte = ranger(d, o({ niveau: 1 })).objet
  for (let i = 1; i < SAC_MAX; i++) ranger(d, o({ niveau: 10 + (i % 5) }))
  const r = ranger(d, o({ rarete: 'epique' }))
  assert.equal(d.sac.length, SAC_MAX)
  assert.ok(r.fondu && r.fondu.u !== porte.u && d.sac.includes(porte) && d.sac.includes(r.objet))
  assert.equal(d.resine, 1)
})
test('recycler puis améliorer : la résine tombe juste et ne se crée pas', () => {
  const d = lirePartie({}), cape = ranger(d, o()).objet, rare = ranger(d, o({ rarete: 'rare' })).objet
  assert.equal(recycler(d, [cape.u]), 0) // portée
  assert.equal(recycler(d, [rare.u]), 3)
  assert.ok(ameliorer(d, cape.u)); assert.deepEqual([d.resine, cape.plus], [2, 1])
  assert.ok(ameliorer(d, cape.u)); assert.equal(ameliorer(d, cape.u), false)
  for (const rarete of Object.keys(RARETES)) for (let plus = 1; plus <= PLUS_MAX; plus++) {
    const cout = Array.from({ length: plus }, (_, i) => coutPlus(o({ rarete, plus: i }))).reduce((a, b) => a + b)
    assert.ok(resineDe(o({ rarete, plus })) < RARETES[rarete].resine + cout)
  }
})
test('seules les pièces dépassées se recyclent en lot', () => {
  const d = lirePartie({}); d.resine = 0
  ranger(d, o({ rarete: 'rare' })); const faible = ranger(d, o()).objet; ranger(d, o({ rarete: 'epique' }))
  d.sac.push(o({ u: 99, sorte: 'gants' })) // rien de porté aux mains : on n'y touche pas
  assert.deepEqual(depassees(d).map(x => x.u), [faible.u])
})
test('la comparaison dit le gain, et ce que l’on perdrait', () => {
  const l = comparer(stats(o({ zone: 'savoirs', rarete: 'rare' })), stats(o({ rarete: 'rare', plus: 1 })))
  assert.ok(l.find(x => x.stat === 'vie').ecart < 0 && l.find(x => x.stat === 'pouvoir').ecart > 0)
  const p = l.find(x => x.stat === 'resistance'); assert.ok(p.perdu && p.ecart < 0)
  assert.ok(comparer(stats(o()), null).every(x => !x.dit))
})
test('sauvegarde : relue à l’identique, abîmée elle ne perd que l’objet abîmé', () => {
  const d = lirePartie({}); ranger(d, o()); ranger(d, o({ sorte: 'gants', rarete: 'rare', plus: 2 })); d.resine = 7
  const r = lirePartie(JSON.parse(JSON.stringify(d)))
  assert.deepEqual([r.sac, r.tenue, r.resine], [d.sac, d.tenue, 7])
  const c = lirePartie({ sac: [o(), o(), o({ u: 2, rarete: 'constructor' }), 'x', o({ u: 3, zone: '__proto__', plus: 99 })], tenue: { cape: 3, gants: 1, lame: 'x' }, resine: -4 })
  assert.deepEqual([c.sac.map(x => x.u), c.sac[1].zone, c.sac[1].plus, c.tenue, c.resine], [[1, 3], 'archives', PLUS_MAX, { cape: 3 }, 0])
  assert.deepEqual([lirePartie({}).sac, lirePartie({}).tenue, lirePartie({}).resine], [[], {}, 0])
})
test('une pièce unique ne fond jamais sans qu’on le demande', () => {
  const o = (u, rarete, niveau) => ({ u, sorte: 'masque', rarete, zone: 'savoirs', niveau, plus: 0 })
  const d = { sac: [o(1, 'epique', 30), { ...o(2, 'unique', 1), nom: 'Un souvenir' }, ...Array.from({ length: 38 }, (_, i) => o(3 + i, 'rare', 20))], tenue: { masque: 1 }, equipement: {}, resine: 0 }
  assert.ok(!depassees(d).some(x => x.u === 2))
  const { fondu } = ranger(d, { sorte: 'cape', rarete: 'rare', zone: 'savoirs', niveau: 30, plus: 0 })
  assert.equal(fondu.rarete, 'rare'); assert.ok(d.sac.some(x => x.u === 2)); assert.equal(d.sac.length, SAC_MAX)
})
