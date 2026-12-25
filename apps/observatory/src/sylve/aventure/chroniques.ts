/* Quêtes nées des nouveaux souvenirs. Chaque arrivée en donne une, selon la zone où elle se range : traque, dilemme, épreuve de gestes ou enquête.
   Les plus marquantes donnent une chronique : une quête longue et difficile, avec un choix, une ombre à vaincre et une pièce unique.
   Trames écrites à la main, remplies par des règles : aucun appel à un modèle, rien n'est envoyé (ADR-012). Module pur, testé par `npm test`. */
import type { Sorte } from './objets.ts'
import { court, effectif, enc, guil, hache, Maj, nb, parImportance, prep, proposer, question, similaires, titre, variante, zoneDe, ZONES, type Prep } from './quetes.ts'
import type { Contexte, Etape, Geste, Heraut, Ombre, Quete } from './types.ts'

const JOUR = 86400000
export const ARRIVEES = { premiere: 7 * JOUR, garde: 30 * JOUR, max: 12, offres: 2 }
export const CHRONIQUE = { repos: 7 * JOUR, part: 0.15, niveau: 3, xp: 420, souvenirs: 8 }

/* ── ce qui est arrivé depuis la dernière visite ── */
/** `vu` : date du souvenir le plus récent déjà connu (horloge du serveur) ; `ids` : arrivées qui n'ont pas encore eu leur quête. */
export interface Arrivees { vu: number; ids: string[] }
/** Compare le cerveau à la dernière visite. À la toute première, seuls les sept derniers jours comptent. */
export function relever(avant: Arrivees | undefined, noeuds: readonly { id: string; ts: string }[], maintenant: number): { etat: Arrivees; frais: string[] } {
  const depuis = avant?.vu ?? maintenant - ARRIVEES.premiere, dates = new Map<string, number>()
  for (const n of noeuds) { const t = Date.parse(n.ts); if (Number.isFinite(t)) dates.set(n.id, t) }
  const frais = [...dates].filter(([, t]) => t > depuis).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id)
  const restes = (avant?.ids ?? []).filter(id => !frais.includes(id) && (dates.get(id) ?? 0) > maintenant - ARRIVEES.garde)
  return { etat: { vu: Math.max(depuis, ...dates.values()), ids: [...frais, ...restes].slice(0, ARRIVEES.max) }, frais }
}
/** « Trois souvenirs sont arrivés… : deux dans les Alertes, un dans les Savoirs. » */
export function annonce(frais: readonly string[], noeuds: readonly { id: string; c: string }[], premiere: boolean): string | null {
  if (!frais.length) return null
  const vus = new Set(frais), par = new Map<string, number>(), n = frais.length
  for (const x of noeuds) if (vus.has(x.id)) { const z = zoneDe(x.c); par.set(z, (par.get(z) ?? 0) + 1) }
  const ou = [...par].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([z, k]) => `${nb(k)} ${ZONES[z].dans}`).join(', ') + (par.size > 3 ? ', le reste ailleurs' : '')
  return `${n === 1 ? 'Un souvenir est arrivé' : `${Maj(nb(n))} souvenirs sont arrivés`} ${premiere ? 'ces derniers jours' : 'depuis votre dernière visite'}${par.size > 1 || n === 1 ? ` : ${ou}` : ` ${ZONES[[...par.keys()][0]].dans}`}. La Voix vous en parlera.`
}

/* ── briques ── */
type Trame = 'traque' | 'dilemme' | 'gestes' | 'enquete'
/** La zone dit de quoi parle le souvenir, donc ce qu'il demande. */
export const trameDe = (zone: string): Trame => (zone === 'alertes' ? 'traque' : zone === 'decisions' || zone === 'croyances' ? 'dilemme' : zone === 'savoir_faire' || zone === 'reflexes' ? 'gestes' : 'enquete')
const lire = (P: Prep, l: number[], texte: string): Etape => ({ type: 'lire', texte, cibles: l.map(i => P.noeuds[i].id), besoin: l.length })
const GESTES: Record<Geste, (n: number) => string> = {
  parade: n => `Réussir ${nb(n, true)} parades parfaites`,
  frole: n => `Réussir ${nb(n, true)} esquives parfaites`,
  relais: n => `Enchaîner ${nb(n)} relais : toucher, puis changer d’arme aussitôt`,
  fusion: n => `Provoquer ${nb(n, true)} fusions d’éléments, avec les pouvoirs de deux armes`,
}
function geste(cle: string, niveau: number, n: number): Etape {
  const l: Geste[] = niveau < 3 ? ['parade', 'frole'] : ['parade', 'frole', 'relais', 'fusion'], g = l[hache(cle + 'geste') % l.length]
  return { type: 'geste', texte: GESTES[g](n), geste: g, besoin: n }
}
function vaincre(c: Contexte, z: string, n: number): Etape {
  const ici = effectif(c, z) >= n
  return { type: 'vaincre', texte: `Repousser ${nb(n, true)} créatures ${ici ? ZONES[z].dans : 'de l’Oubli'}`, espece: null, comp: ici ? z : null, besoin: n }
}
/** Souvenirs qui entourent `i` : ceux qui lui sont liés, puis ceux qui lui ressemblent, puis les plus importants de sa zone. */
function entourage(P: Prep, i: number, n: number, pris: readonly number[] = []): number[] {
  const l: number[] = [], noms = new Set([titre(P, i).toLowerCase().slice(0, 18)])
  const ajouter = (j: number) => {
    const t = titre(P, j), k = t.toLowerCase().slice(0, 18)
    if (l.length < n && j !== i && t && !pris.includes(j) && !l.includes(j) && !noms.has(k)) { l.push(j); noms.add(k) }
  }
  for (const j of [...P.noeuds[i].lies].sort((a, b) => P.noeuds[b].imp - P.noeuds[a].imp || a - b)) ajouter(j)
  for (const s of similaires(P, i)) ajouter(s.j)
  for (const j of parImportance(P)) if (P.noeuds[j].comp === P.noeuds[i].comp) ajouter(j)
  return l
}
const autour = (P: Prep, l: number[]) => (l.length === 1 ? `Lire ${guil(titre(P, l[0]))}, tout proche` : `Lire ${nb(l.length)} souvenirs qui l’entourent`)

/* ── une arrivée, une quête ── */
function quete(P: Prep, c: Contexte, i: number): Quete | null {
  const N = P.noeuds[i], t = titre(P, i)
  if (!t) return null
  const z = N.comp, id = `souvenir:${enc(c.agent)}:${enc(N.id)}`, T = guil(t), combat = effectif(c, null) >= 3
  let trame = trameDe(z)
  if (!combat && trame !== 'dilemme') trame = 'enquete' // un cerveau sans créature n'a ni traque ni épreuve
  const proches = entourage(P, i, 2), etapes: Etape[] = [lire(P, [i], `Lire ${T}`)], q = () => question(P, [i, ...proches], id, c.agent)
  let nom: string, recit: string
  if (trame === 'traque') {
    etapes.push(vaincre(c, z, 4))
    nom = 'Traque'
    recit = variante([
      () => `Une alerte vient d’arriver : ${T}. Higgs sent ces choses-là, ses créatures rôdent déjà. Lisez-la, puis faites place nette.`,
      () => `Il s’est passé quelque chose : ${T}. Une alerte que l’on ne regarde pas en face attire l’Oubli. Regardez-la, puis chassez-le.`,
    ], id)
  } else if (trame === 'dilemme') {
    const eprouver: Etape[] = proches.length ? [lire(P, proches, autour(P, proches))] : [], e = q()
    if (e) eprouver.push(e)
    if (!eprouver.length) eprouver.push({ type: 'zone', texte: `Rejoindre la zone ${ZONES[z].nom}`, comp: z })
    etapes.push({
      type: 'dilemme', texte: 'Dire à la Voix ce que vous en faites', question: `${T}. Vous l’avez relu. Que fait-on d’une chose pareille ?`,
      choix: [
        combat ? { texte: 'La défendre', sous: 'Repousser ceux qui la contestent', suite: [geste(id, c.niveau, 2)], merci: 'Vous n’avez pas cédé. Elle tiendra debout, maintenant.' }
          : { texte: 'La garder telle quelle', sous: 'Et le dire à la Voix', suite: [{ type: 'parler', texte: 'Le confirmer à la Voix' }], merci: 'C’est dit, et c’est gardé.' },
        { texte: 'L’éprouver', sous: 'Relire ce qui l’entoure avant de trancher', suite: eprouver, merci: 'Vous avez vérifié avant de croire. Lui ne vérifie jamais.' },
      ],
    })
    nom = 'Dilemme'
    recit = variante([
      () => `Quelqu’un a tranché, et c’est arrivé jusqu’ici : ${T}. Faut-il la défendre, ou l’éprouver ? Lisez, puis dites-moi.`,
      () => `Une conviction toute fraîche : ${T}. Higgs adore celles que personne ne relit. Relisez-la, et décidez.`,
    ], id)
  } else if (trame === 'gestes') {
    etapes.push(geste(id, c.niveau, 3))
    nom = 'Épreuve'
    recit = variante([
      () => `Une manière de faire est arrivée : ${T}. Savoir ne suffit pas, il faut que la main suive. Lisez, puis montrez-moi un geste juste.`,
      () => `On a appris à bien faire quelque chose : ${T}. Chez nous, cela se fête par des gestes précis. À vous.`,
    ], id)
  } else {
    if (proches.length) etapes.push(lire(P, proches, autour(P, proches)))
    const e = q()
    if (e) etapes.push(e)
    if (etapes.length < 2) etapes.push({ type: 'zone', texte: `Rejoindre la zone ${ZONES[z].nom}`, comp: z })
    nom = 'Enquête'
    recit = variante([
      () => `Un souvenir est arrivé sans dire d’où il venait : ${T}. Lisez-le, puis ce qui l’entoure. Je vous demanderai ce que vous en avez compris.`,
      () => `Du nouveau ${ZONES[z].dans} : ${T}. Seul, il ne raconte pas grand-chose. Retrouvez ce qui va avec.`,
    ], id)
  }
  const merci = variante([() => 'Il a sa place, maintenant. Higgs aura plus de mal à l’alourdir.', () => 'Un souvenir lu dès son arrivée tient bien mieux. Merci.', () => 'Celui-là ne tombera pas.'], id + 'merci')
  return { id, agent: c.agent, genre: 'souvenir', titre: `${nom} : ${court(P, i, 34)}`, recit, merci, comp: z, etapes, xp: 130 }
}

/* ── chroniques : une trame longue par sorte de souvenir ── */
interface Chronique {
  titre: string
  recit: (t: string, ou: string) => string
  dilemme: (t: string) => string
  ombre: { heraut: Heraut; nom: string; defi: string; chute: string }
}
const CHRONIQUES: Record<Trame, Chronique> = {
  traque: {
    titre: 'Ce qui a failli casser',
    recit: t => `Je ne dors plus depuis que ${t} est arrivé. Higgs l’a trouvé avant moi. Il en a tiré une ombre, et elle répète la même chose à qui veut l’entendre : cela recommencera. Ce sera long, et elle frappe fort. Mais ce souvenir est à vous.`,
    dilemme: t => `Vous savez maintenant ce que Higgs a fait de ${t}. L’ombre attend. Elle ne vous laissera pas repartir sans que vous ayez choisi.`,
    ombre: { heraut: 'bourreau', nom: 'La Rechute', defi: 'Cela recommencera. Vous le savez. Cela recommence toujours.', chute: 'Alors… cette fois… c’était réparé.' },
  },
  dilemme: {
    titre: 'Le chemin que l’on n’a pas pris',
    recit: (t, ou) => `Vous avez tranché : ${t}. Quelqu’un, ${ou}, vit encore dans l’autre réponse. Il a votre voix, et il vous demande chaque soir si vous en êtes bien sûr. Higgs n’a presque rien eu à faire. Allez lui répondre.`,
    dilemme: t => `Celui qui vit dans l’autre réponse a tout entendu. Au sujet de ${t}, il ne vous reste qu’une chose à décider : ce que vous faites de cette ombre.`,
    ombre: { heraut: 'chantre', nom: 'L’Autre Choix', defi: 'Vous pouviez encore dire non. Vous le pouvez toujours. Demain, peut-être.', chute: 'Va pour celui-ci, alors. Je peux… cesser d’attendre.' },
  },
  gestes: {
    titre: 'La main qui se trompe',
    recit: (t, ou) => `Quelqu’un refait vos gestes, ${ou}, et les refait mal. Il a volé ${t}. Tout y est, sauf le pourquoi. Si on le laisse faire, c’est sa version que l’on retiendra.`,
    dilemme: t => `Il connaît ${t} par cœur, et n’y comprend rien. Vous, si. Ce n’est qu’une ombre qui vous imite. Qu’en faites-vous ?`,
    ombre: { heraut: 'bretteur', nom: 'Le Geste Faux', defi: 'Je fais exactement comme vous. Où est la différence ?', chute: 'Ah. C’était donc… pour cela.' },
  },
  enquete: {
    titre: 'La version de Higgs',
    recit: (t, ou) => `Deux récits circulent ${ou} depuis que ${t} est arrivé. Le vôtre, et un autre, mieux raconté. Dans l’autre, tout était perdu d’avance. Devinez qui l’a écrit. Retrouvez ce qui s’est vraiment passé, puis faites taire celui qui le raconte.`,
    dilemme: t => `Vous avez relu ce qui entoure ${t}. Vous savez ce qui est vrai. Reste l’ombre qui raconte l’autre version, et qui y croit. Qu’en faites-vous ?`,
    ombre: { heraut: 'chantre', nom: 'Le Beau Mensonge', defi: 'Laissez-moi raconter. C’est tellement plus beau quand tout s’effondre.', chute: 'La vôtre est… moins belle. Mais elle tient.' },
  },
}
const NOMBRE_ENTOURAGE = 2

function chronique(P: Prep, c: Contexte, i: number): Quete {
  const N = P.noeuds[i], z = N.comp, trame = trameDe(z), C = CHRONIQUES[trame], T = guil(titre(P, i)), id = `saga:${enc(c.agent)}:${enc(N.id)}`, ou = ZONES[z].dans
  const un = entourage(P, i, NOMBRE_ENTOURAGE), deux = entourage(P, i, NOMBRE_ENTOURAGE, un), combat = effectif(c, null) >= 4, e = question(P, [i, ...un], id, c.agent)
  const etapes: Etape[] = [lire(P, [i], `Lire ${T}`), lire(P, un, autour(P, un))]
  if (e) etapes.push(e)
  if (combat) etapes.push(trame === 'gestes' ? geste(id, c.niveau, 3) : vaincre(c, z, 5))
  // plus on se prépare, moins l'ombre est forte
  const ombre = (vie: number, degats: number): Etape => {
    const o: Ombre = { ...C.ombre, titre: `L’ombre de ${guil(court(P, i, 40))}`, pres: N.id, vie, degats }
    return { type: 'defier', texte: `Vaincre ${C.ombre.nom}`, heraut: `ombre:${id}`, ombre: o }
  }
  etapes.push({
    type: 'dilemme', texte: 'Décider du sort de l’ombre', question: C.dilemme(T),
    choix: [
      { texte: 'La détruire', sous: 'Le duel tout de suite, contre une ombre entière. Une arme à la clé', penchant: 'detruire', sorte: (['lame', 'baton', 'arbalete'] as Sorte[])[hache(id) % 3],
        suite: [ombre(1.7, 1.2)], merci: 'Il n’en reste rien. C’est net. J’espère que rien de vous n’est parti avec.' },
      { texte: 'L’enfermer', sous: `${combat ? 'Un combat de plus pour l’affaiblir' : 'Un détour pour l’affaiblir'}, puis le duel. Une cape à la clé`, penchant: 'enfermer', sorte: 'cape',
        suite: [combat ? vaincre(c, z, 6) : { type: 'zone', texte: `Refermer la zone ${ZONES[z].nom}`, comp: z }, ombre(1.35, 1.1)], merci: 'Elle est derrière une porte, et vous avez la clé. Pensez à vérifier la serrure, de temps en temps.' },
      { texte: 'L’accepter', sous: 'Relire encore pour la comprendre, puis le duel. Un masque à la clé', penchant: 'accepter', sorte: 'masque',
        suite: [...(deux.length ? [lire(P, deux, `Lire ${deux.length === 1 ? guil(titre(P, deux[0])) : `${nb(deux.length)} souvenirs de plus`}, pour comprendre`)] : []), ombre(1.35, 1.1)], merci: 'Elle avait seulement besoin qu’on lui réponde. Elle marche derrière vous, maintenant, comme une ombre ordinaire.' },
    ],
  }, { type: 'parler', texte: 'Revenir auprès de la Voix' })
  return { id, agent: c.agent, genre: 'saga', titre: C.titre, recit: C.recit(T, ou), merci: 'C’est fini.', comp: z, etapes, xp: CHRONIQUE.xp, unique: { sorte: 'cape', nom: court(P, i, 30) } }
}

/** Le souvenir assez marquant pour une chronique : parmi les arrivées, le mieux classé de tout son cerveau. */
export function marquant(P: Prep, arrivees: readonly string[]): number | null {
  if (P.nN < CHRONIQUE.souvenirs) return null
  const rang = new Map(parImportance(P).map((i, r) => [i, r])), limite = Math.max(3, Math.ceil(P.nN * CHRONIQUE.part))
  return arrivees.map(id => P.index.get(id)).filter((i): i is number => i !== undefined && titre(P, i) !== '' && rang.get(i)! < limite && entourage(P, i, NOMBRE_ENTOURAGE).length === NOMBRE_ENTOURAGE)
    .sort((a, b) => rang.get(a)! - rang.get(b)!)[0] ?? null
}

/** Toutes les offres du moment : la chronique, le fil conducteur, deux arrivées, puis les quêtes de toujours. */
export function proposerTout(c: Contexte): Quete[] {
  const base = proposer(c), arrivees = c.arrivees ?? []
  if (!arrivees.length || !c.faites.has('eveil:gestes')) return base // d'abord les gestes
  const P = prep(c.graphe), prise = (id: string) => c.faites.has(id) || c.actives.some(a => a.id === id)
  const cle = (g: string, id: string) => `${g}:${enc(c.agent)}:${enc(id)}`
  const libres = arrivees.filter(id => !prise(cle('saga', id)) && !prise(cle('souvenir', id)))
  const reposee = c.maintenant - (c.saga ?? -Infinity) > CHRONIQUE.repos && !c.actives.some(a => a.genre === 'saga' && a.agent === c.agent)
  const m = c.niveau >= CHRONIQUE.niveau && reposee ? marquant(P, libres) : null, longue = m === null ? [] : [chronique(P, c, m)]
  const courtes = libres.map(id => P.index.get(id)).filter((i): i is number => i !== undefined && i !== m).flatMap(i => quete(P, c, i) ?? []).slice(0, ARRIVEES.offres)
  const fil = base.filter(q => q.genre === 'eveil' || q.genre === 'general'), reste = base.filter(q => !fil.includes(q) && !(courtes.length && q.genre === 'nouvelles'))
  return [...longue, ...fil, ...courtes, ...reste].slice(0, 6)
}
