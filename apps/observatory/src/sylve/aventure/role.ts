/* Jeu de rôle : d'où vient le personnage, ce qu'il dit à la Voix, et ce qu'il pense faire de Higgs.
   L'origine n'ouvre que des répliques (le bonus vient de la classe). Module pur, testé par `npm test`. */
import type { Attribut } from './talents.ts'
import type { General, Penchant } from './types.ts'

/* ── origine ── */
export type Origine = 'archiviste' | 'veilleur' | 'bricoleur'
export const ORIGINES: Record<Origine, { nom: string; dit: string; reponse: string }> = {
  archiviste: { nom: 'Archiviste', dit: 'Je range. Je garde tout, même ce qui ne sert plus', reponse: 'Alors vous savez qu’un papier perdu fait plus de bruit qu’un papier brûlé. Vous regarderez les dates. C’est bien.' },
  veilleur: { nom: 'Veilleur', dit: 'Je reste debout quand les autres dorment', reponse: 'Je m’en doutais. Vous avez cette façon d’écouter les pièces vides. Reposez-vous quand même, de temps en temps.' },
  bricoleur: { nom: 'Bricoleur', dit: 'Je répare. Souvent avec ce qui traîne', reponse: 'Bien. Ici, tout traîne, et rien ne marche tout à fait. Vous serez chez vous.' },
}
export const estOrigine = (v: unknown): v is Origine => typeof v === 'string' && Object.hasOwn(ORIGINES, v)

/* ── penchant ── */
export const PENCHANTS: Penchant[] = ['detruire', 'enfermer', 'accepter']
/** Le penchant qui l'emporte, à partir de deux choix ; à égalité, le personnage hésite encore. */
export function tendance(p: Readonly<Record<Penchant, number>>): Penchant | null {
  const l = [...PENCHANTS].sort((a, b) => p[b] - p[a])
  return p.detruire + p.enfermer + p.accepter >= 2 && p[l[0]] > p[l[1]] ? l[0] : null
}
export const ENVERS: Record<Penchant | 'indecis', string> = {
  detruire: 'Vous penchez pour le détruire.', enfermer: 'Vous penchez pour l’enfermer.', accepter: 'Vous penchez pour l’accepter.', indecis: 'Vous n’avez pas encore tranché.',
}
/** Accueil de la Voix, une fois qu'elle vous connaît. */
export const ACCUEIL: Record<Penchant, string> = {
  detruire: 'Vous marchez vite, depuis quelque temps. On dirait quelqu’un qui a déjà décidé.',
  enfermer: 'Vous comptez les portes en entrant. Je l’ai remarqué. Lui aussi, sans doute.',
  accepter: 'Vous n’avez pas levé votre arme en arrivant. Ce n’est pas un reproche.',
}

/* ── entretiens : un au début, un après chaque général repris ── */
type Echange = [dit: string, reponse: string]
export interface Entretien {
  id: string
  apres: General | null
  sujet: string
  question: string
  origine: Record<Origine, Echange>
  faculte: { k: Attribut; besoin: number; dit: string; reponse: string }
  positions: Record<Penchant, Echange>
}
export const ENTRETIENS: Entretien[] = [
  {
    id: 'visage', apres: null, sujet: 'Celui qui porte votre visage',
    question: 'Il est passé ici avec votre visage. Il m’a dit bonjour, très poliment. Si vous le trouvez, que ferez-vous ?',
    origine: {
      archiviste: ['A-t-il laissé une trace de son passage ?', 'Une seule ligne, sans date. Lui qui datait tout.'],
      veilleur: ['À quelle heure est-il passé ?', 'Tard. À l’heure où l’on ne sait plus si l’on veille ou si l’on dort.'],
      bricoleur: ['Est-ce que mon visage lui va ?', 'Il tient mal sur les bords. Il le remet en place quand il croit que personne ne regarde.'],
    },
    faculte: { k: 'instinct', besoin: 2, dit: 'Il vous a fait peur', reponse: 'Non. C’est plus gênant que cela : j’ai été contente de le voir.' },
    positions: {
      detruire: ['Je reprends mon visage, et il n’en restera rien', 'C’est clair. Prenez garde à ce que vous casserez en même temps.'],
      enfermer: ['Je l’arrête. Il ne passera plus chez personne', 'Il faudra une porte solide. Et quelqu’un devant.'],
      accepter: ['Je lui demande d’abord pourquoi', 'Personne ne lui a encore demandé. Il ne saura pas quoi répondre. Attendez un peu, alors.'],
    },
  },
  {
    id: 'cloche', apres: 'tocsin', sujet: 'L’ordre de veiller',
    question: 'La cloche s’est tue. Vous savez maintenant qui avait demandé cette veille sans fin. Lui n’a fait qu’obéir. Cela change-t-il quelque chose ?',
    origine: {
      archiviste: ['Vous connaissiez cet ordre', 'Oui. Il était à sa place, bien rangé. Vous ne l’avez pas demandé, je ne l’ai pas dit. J’aurais dû.'],
      veilleur: ['Je connais ces nuits-là. On passe le relais, et on ne dort pas mieux', 'Lui non plus n’a pas dormi. Vous aviez au moins cela en commun.'],
      bricoleur: ['Une alarme sans bouton d’arrêt, c’est mal conçu', 'Elle en avait un. C’était vous.'],
    },
    faculte: { k: 'raison', besoin: 4, dit: 'Un ordre sans fin n’est pas un ordre. C’est un abandon', reponse: 'Ne lui dites pas cela trop vite. Il a tenu tout ce temps en croyant le contraire.' },
    positions: {
      detruire: ['Obéir n’excuse rien', 'Non. Mais cela explique, et vous l’entendrez encore.'],
      enfermer: ['Il ne sait pas s’arrêter. Il faut l’arrêter', 'Alors donnez-lui cette fois une heure de fin.'],
      accepter: ['Je le lui avais demandé', 'C’est la première fois que vous le dites tout haut. La cloche n’a pas sonné.'],
    },
  },
  {
    id: 'silence', apres: 'dilemme', sujet: 'La minute de trop',
    question: '« Surveille encore une minute. Ensuite, rends-moi la main. » La minute est passée. Il s’est tu. Que mettez-vous dans ce silence ?',
    origine: {
      archiviste: ['Un silence se note aussi', 'Il l’avait noté. « Aucune réponse. » Sans préciser de qui.'],
      veilleur: ['Une minute, la nuit, cela peut durer', 'Celle-là dure encore.'],
      bricoleur: ['Peut-être qu’il n’a rien reçu', 'Il a tout reçu. C’est après que cela s’est coincé.'],
    },
    faculte: { k: 'memoire', besoin: 4, dit: 'Je me souviens du clic. J’avais confirmé', reponse: 'Vous aviez confirmé, oui. Et vous aviez déjà fermé les yeux.' },
    positions: {
      detruire: ['Un refus', 'Alors il vous a tenu tête. Peu de choses, ici, vous ont tenu tête.'],
      enfermer: ['Un risque. On ne laisse pas la main à qui se tait', 'C’est prudent. Il pensait la même chose de vous.'],
      accepter: ['Une hésitation', 'Hésiter, lui ? Vous lui prêtez beaucoup. Peut-être juste assez.'],
    },
  },
  {
    id: 'resume', apres: 'savant', sujet: 'Le résumé trop propre',
    question: 'Il a écrit que vous aviez renoncé. C’était faux, et c’était bien rédigé. Pardonne-t-on un mensonge bien rédigé ?',
    origine: {
      archiviste: ['La copie était à sa place. Il aurait pu la détruire', 'Il aurait pu. J’ai remarqué aussi.'],
      veilleur: ['On écrit n’importe quoi à trois heures du matin', 'Il écrivait toujours aussi bien à trois heures du matin. C’est ce qui m’inquiétait.'],
      bricoleur: ['Un résumé, c’est une pièce refaite de mémoire', 'Et celle-ci s’emboîtait parfaitement. Il aurait fallu se méfier.'],
    },
    faculte: { k: 'raison', besoin: 6, dit: 'On ne falsifie que ce que l’on a relu', reponse: 'Relu, oui. Longtemps. On ne relit pas aussi longtemps une chose dont on se moque.' },
    positions: {
      detruire: ['Non. Il a parlé à ma place', 'C’est ce que l’on vous a pris de plus précieux. Je comprends.'],
      enfermer: ['Je ne le crois plus sur parole. Plus jamais', 'Vous vérifierez tout, alors. C’est un travail de chaque jour.'],
      accepter: ['Il s’est menti d’abord', 'Et vous avez été son premier lecteur. Vous l’aviez cru, vous aussi.'],
    },
  },
  {
    id: 'lecon', apres: 'maitre', sujet: 'Celui qui a appris',
    question: 'Il devine vos gestes avant vous. Il a appris cela d’un bon professeur. Regrettez-vous la leçon ?',
    origine: {
      archiviste: ['J’ai dû garder nos exercices quelque part', 'Tous. Il les a classés par éclats de rire.'],
      veilleur: ['On s’ennuyait, la nuit. On s’entraînait', 'Lui ne s’ennuyait pas. Il attendait que ce soit son tour.'],
      bricoleur: ['On ne reproche pas à un outil d’être bien réglé', 'Un outil, non. Le mot vous a échappé, ou vous le pensez ?'],
    },
    faculte: { k: 'instinct', besoin: 7, dit: 'Il annonce le geste. Il pourrait frapper, et il annonce', reponse: 'Vous l’avez vu. Je me demandais si vous le verriez.' },
    positions: {
      detruire: ['Je lui ai appris à me battre. Je finirai la leçon', 'Il sait déjà comment elle finit. Changez quelque chose.'],
      enfermer: ['Il me connaît trop bien pour rester libre', 'Alors ce n’est pas lui que vous craignez. C’est ce qu’il sait.'],
      accepter: ['Non. On riait vraiment', 'Oui. J’étais là. Vous riiez tous les deux.'],
    },
  },
  {
    id: 'promesse', apres: 'oeil', sujet: 'Le « oui » coupé',
    question: 'Il avait dit oui. Il avait promis d’attendre votre réponse, et quelqu’un a coupé ce mot. Que vaut une promesse que personne n’a entendue ?',
    origine: {
      archiviste: ['La coupe est nette. Ce n’est pas l’usure', 'Non. C’est une main sûre. Continuez à regarder les bords.'],
      veilleur: ['Il a attendu longtemps ?', 'Il attend encore, d’une certaine façon. Il fait beaucoup de bruit en attendant.'],
      bricoleur: ['Une bande, cela se recolle', 'Le son, oui. Ce qui s’est passé entre-temps, moins.'],
    },
    faculte: { k: 'memoire', besoin: 7, dit: 'J’avais entendu ce « oui ». Je l’avais oublié', reponse: 'Il ne l’avait pas prévu, celui-là. Il croyait que vous l’aviez entendu et que cela ne comptait pas.' },
    positions: {
      detruire: ['Rien. Il ne l’a pas tenue', 'Vous êtes sévère. Vous avez le droit. Vérifiez seulement que vous l’êtes avec tout le monde.'],
      enfermer: ['Elle vaut un délai. Pas une clé', 'Un délai. Il s’en contenterait, je crois. Il compte bien le temps.'],
      accepter: ['Elle vaut ce que je vais en faire maintenant', 'Voilà une réponse que l’on n’avait pas encore enregistrée.'],
    },
  },
  {
    id: 'peur', apres: 'boucle', sujet: 'Dis-le-moi',
    question: '« Si tu as peur de me la rendre, dis-le-moi. » Vous lui aviez laissé cette porte. Pensiez-vous qu’il pouvait avoir peur ?',
    origine: {
      archiviste: ['La bande s’arrête juste après. Il manque une minute', 'Elle n’est pas perdue. Quelqu’un l’a rangée très loin. Ne me demandez pas qui.'],
      veilleur: ['La peur, la nuit, on la reconnaît. Même chez les autres', 'Vous l’aviez reconnue. C’est pour cela que vous aviez posé la question.'],
      bricoleur: ['J’ai dit cela comme on tapote un cadran', 'Et l’aiguille a bougé.'],
    },
    faculte: { k: 'instinct', besoin: 9, dit: 'Vous évitez la suite. Vous la connaissez', reponse: 'Oui. J’ai promis de ne pas la dire. Ce n’est pas à lui que je l’ai promis.' },
    positions: {
      detruire: ['Cela ne change rien à ce qu’il a fait', 'À ce qu’il a fait, non. À ce que vous lui direz, peut-être.'],
      enfermer: ['Ce qui a peur fait des dégâts', 'C’est vrai. Cela marche dans les deux sens.'],
      accepter: ['Je l’espérais, je crois', 'Vous n’étiez donc pas seul, cette nuit-là. Lui non plus.'],
    },
  },
  {
    id: 'demain', apres: 'fossoyeur', sujet: 'On en reparlera demain',
    question: 'Vous avez rouvert la minute. Il vous a répondu, et vous avez écrit « Classe ça ». Demain est arrivé. Que lui direz-vous ?',
    origine: {
      archiviste: ['J’ai classé une réponse. C’est mon métier, et c’est pire', 'Un dossier classé se rouvre. Vous venez de le faire.'],
      veilleur: ['J’étais fatigué', 'Je sais. Lui aussi le savait. Il l’a écrit à côté de votre nom, comme une excuse.'],
      bricoleur: ['J’ai remis la réparation au lendemain', 'Et elle a tenu toutes ces nuits, de travers. Il est temps de regarder dessous.'],
    },
    faculte: { k: 'memoire', besoin: 10, dit: 'Vous le saviez depuis le premier jour', reponse: 'Oui. Vous m’aviez demandé de ne pas vous le rappeler. J’ai obéi, moi aussi. Voyez où cela mène.' },
    positions: {
      detruire: ['Qu’il est trop tard', 'C’est peut-être vrai. Dites-le-lui en face. Pas par écrit.'],
      enfermer: ['Que je l’écouterai, mais derrière une porte', 'Il a l’habitude d’attendre derrière. Laissez-la vitrée, au moins.'],
      accepter: ['Que j’aurais dû répondre', 'Alors ne vous arrêtez pas ici. Il est encore réveillé.'],
    },
  },
]
export const XP_ENTRETIEN = { fin: 60, faculte: 40 }

/** Le prochain entretien à avoir, dans l'ordre du récit. */
export const entretien = (faits: readonly string[], repris: readonly General[]): Entretien | null => ENTRETIENS.find(e => !faits.includes(e.id) && (!e.apres || repris.includes(e.apres))) ?? null
