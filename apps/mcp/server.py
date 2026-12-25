import logging
import os
import subprocess
import sys
import time

import requests
from dotenv import load_dotenv
from fastmcp import FastMCP
from fastmcp.exceptions import ToolError

# Rendre packages/core importable (meme hack sys.path que l'API et le worker).
_racine = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for _p in (_racine, os.path.join(_racine, "packages", "core")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from synaptiq_core.compartments import COMPARTIMENT_CROYANCES, COMPARTIMENTS, PAR_NOM
from synaptiq_core.observability import configure_logging

# Journalisation sur STDERR, jamais stdout : en transport `stdio`, stdout porte le JSON-RPC
# du protocole MCP et la moindre ligne de log y corromprait la session. Ne pas « harmoniser »
# cet appel avec les autres services (qui, eux, écrivent bien sur stdout).
configure_logging("synaptiq-mcp", stream=sys.stderr)
logger = logging.getLogger("synaptiq-mcp")

# Charger les variables d'environnement
load_dotenv()
SYNAPTIQ_API_URL = os.getenv("SYNAPTIQ_API_URL", "http://127.0.0.1:8000")
SYNAPTIQ_API_KEY = os.getenv("SYNAPTIQ_API_KEY", "")

# Identite de l'agent, fixee par la CONFIGURATION du serveur MCP et non par l'appelant.
# Jusqu'au 29/07, `agent_id` etait un parametre des outils : c'etait donc le LLM qui
# choisissait sous quelle identite lire et ecrire, et il suffisait d'une autre chaine pour
# atteindre la memoire d'un autre agent de l'instance. Une valeur d'environnement n'est
# atteignable par aucun prompt.
#
# AUCUN DEFAUT, volontairement. Il valait `qwen_code_agent`, ce qui a produit une panne en
# production le 29/07 : le serveur lisait une partition vide et repondait « aucun souvenir
# trouve » — sans erreur, sans avertissement. Pour un moteur de memoire, ce symptome est
# indiscernable d'une memoire reellement vide, donc indebuggable de l'exterieur.
# Un serveur qui refuse de demarrer vaut mieux qu'un serveur qui repond a cote en silence.
SYNAPTIQ_AGENT_ID = os.getenv("SYNAPTIQ_AGENT_ID", "").strip()

# Projet par DEFAUT de ce serveur (lot B, 26/09). Optionnel : un serveur declare par depot
# (`.mcp.json`) peut fixer `SYNAPTIQ_PROJECT` pour que les outils visent ce projet sans que
# l'agent ait a le repeter. Un parametre `project` explicite l'emporte toujours ; la valeur
# speciale "global" force un souvenir global / une lecture sans filtre.
SYNAPTIQ_PROJECT = os.getenv("SYNAPTIQ_PROJECT", "").strip() or None


def _projet(explicite: str | None) -> str | None:
    """Projet effectif d'un appel d'outil : l'argument, sinon le defaut du serveur."""
    valeur = explicite if explicite is not None else SYNAPTIQ_PROJECT
    if valeur is None or valeur.strip().lower() in ("", "global"):
        return None
    return valeur


def _refus(response) -> str | None:
    """Message `[REFUSE] ...` lisible pour un 4xx de validation, None sinon.

    `raise_for_status()` seul transformait un 422 en « 422 Client Error » : l'agent ne
    savait pas QUEL champ etait refuse (incident du 22/09 : `memory_type` au lieu de `type`,
    invisible pendant des jours). Le detail FastAPI (liste de `{loc, msg}`) est aplati en
    une ligne par champ.
    """
    if response.status_code not in (400, 404, 409, 422):
        return None
    try:
        detail = response.json().get("detail", response.text)
    except ValueError:
        detail = response.text
    if isinstance(detail, list):
        detail = " ; ".join(
            f"{'.'.join(str(x) for x in d.get('loc', []) if x != 'body')}: {d.get('msg')}"
            for d in detail if isinstance(d, dict))
    return f"[REFUSE] {detail}"


# En-tête d'auth propagé à l'API si une clé est configurée (Phase 3, multi-tenant)
HEADERS = {"Authorization": f"Bearer {SYNAPTIQ_API_KEY}"} if SYNAPTIQ_API_KEY else {}

_AIDE_AGENT_ID = (
    "SYNAPTIQ_AGENT_ID n'est pas defini. C'est l'identite memoire sous laquelle ce serveur "
    "lit et ecrit ; sans elle, toute lecture porterait sur une partition arbitraire et "
    "renverrait un resultat vide sans erreur.\n"
    "Le declarer dans la configuration MCP, par exemple :\n"
    '  "env": { "SYNAPTIQ_AGENT_ID": "mon_agent" }\n'
    "Utiliser le meme identifiant qu'a l'ecriture des souvenirs existants "
    "(SELECT DISTINCT agent_id FROM memories pour les retrouver)."
)


def require_agent_id() -> str:
    """Retourne l'identite configuree, ou echoue avec un message actionnable.

    Leve ICI, au moment de l'appel d'outil, et non au demarrage : c'est le seul endroit ou
    le message atteint reellement l'utilisateur (cf. `verifier_configuration`).
    """
    if not SYNAPTIQ_AGENT_ID:
        raise RuntimeError(_AIDE_AGENT_ID)
    return SYNAPTIQ_AGENT_ID


def verifier_configuration() -> bool:
    """Journalise l'etat de la configuration au demarrage. Retourne True si elle est complete.

    ⚠️ NE QUITTE PAS quand `SYNAPTIQ_AGENT_ID` manque, et c'est deliberé.

    La version precedente levait une RuntimeError pour « echouer vite ». En contexte MCP,
    c'etait exactement le mauvais choix : le client ne montre que
    `failed to stop mcp instance: synaptiq: exit status 1`, jette le contenu de stderr, et
    le serveur DISPARAIT de la liste des serveurs. Le message d'aide, si soigneusement
    redige soit-il, n'atteignait donc jamais personne — et l'utilisateur se retrouvait avec
    un code d'erreur opaque au lieu d'un diagnostic.

    Echouer vite n'a de valeur que si quelqu'un LIT l'echec. Ici, le seul canal que
    l'utilisateur lit vraiment est la reponse d'un outil. Le serveur demarre donc toujours,
    expose ses outils, et chaque outil renvoie l'explication complete via `require_agent_id`.
    """
    if not SYNAPTIQ_AGENT_ID:
        logger.error("DEMARRAGE DEGRADE — aucune identite memoire configuree. Le serveur "
                     "demarre et expose ses outils, mais chaque appel echouera avec ce "
                     "message : %s", _AIDE_AGENT_ID)
        return False
    logger.info("Serveur MCP SynaptiQ : agent_id=%s, API=%s.",
                SYNAPTIQ_AGENT_ID, SYNAPTIQ_API_URL)
    return True


# Initialiser FastMCP
mcp = FastMCP("SynaptiQ Memory Engine")


def ensure_api_running(timeout_s: float | None = None) -> bool:
    """Demarre l'API HTTP si elle ne repond pas. Retourne True si elle est joignable.

    ⚠️ NE BLOQUE PAS par defaut (`SYNAPTIQ_AUTOSTART_WAIT_S=0`).

    Version precedente : elle attendait jusqu'a 10 s que l'API reponde, AVANT `mcp.run()`.
    Mesure : 14 s avant le handshake MCP quand l'API etait injoignable, contre 1,9 s
    sinon. Or le client MCP a son propre delai d'initialisation, bien plus court : il tuait
    le process, et sur Windows un TerminateProcess se lit `exit status 1` — ce qui faisait
    echouer le rechargement de TOUS les serveurs du client.

    Le handshake d'un protocole ne doit jamais attendre une tache annexe. On lance donc
    uvicorn et on rend la main immediatement ; si le premier appel d'outil arrive avant que
    l'API ecoute, `_poster()` reessaie une fois (cf. RETRY_DELAI_S).

    Deux precautions sur le sous-processus :
      - stdout/stderr rediriges vers un fichier. En transport `stdio`, le protocole MCP
        utilise stdout pour son JSON-RPC : laisser uvicorn ecrire dedans CORROMPT le flux.
      - processus detache, pour qu'il survive a l'arret du client MCP sans en heriter la
        console.
    """
    if timeout_s is None:
        timeout_s = float(os.getenv("SYNAPTIQ_AUTOSTART_WAIT_S", "0"))
    def _joignable() -> bool:
        # Timeout court : c'est un appel local. Un port TENU par un process fige (plutot que
        # ferme) ferait sinon patienter le handshake pour rien.
        try:
            return requests.get(f"{SYNAPTIQ_API_URL}/health", timeout=1).status_code == 200
        except Exception:
            return False

    if _joignable():
        logger.info("API SynaptiQ deja joignable sur %s.", SYNAPTIQ_API_URL)
        return True

    racine = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    journal = os.path.join(racine, "api.log")
    logger.info("API injoignable : demarrage d'uvicorn (journal : %s).", journal)

    creation = 0
    if os.name == "nt":
        # DETACHED_PROCESS : pas de console heritee, survit a la fin du client MCP.
        creation = getattr(subprocess, "DETACHED_PROCESS", 0)

    try:
        with open(journal, "ab") as sortie:
            # Arguments entierement litteraux, aucune entree exterieure : `sys.executable`
            # est l'interpreteur courant et le reste est fige. Pas de shell.
            subprocess.Popen(  # noqa: S603
                [sys.executable, "-m", "uvicorn", "apps.api.main:app",
                 "--host", "127.0.0.1", "--port", "8000"],
                cwd=racine, stdout=sortie, stderr=sortie,
                stdin=subprocess.DEVNULL, creationflags=creation,
            )
    except Exception:
        logger.error("Impossible de demarrer l'API automatiquement.", exc_info=True)
        return False

    if timeout_s <= 0:
        # Cas par defaut : on n'attend pas. Le handshake MCP passe immediatement.
        logger.info("uvicorn lance en arriere-plan (pas d'attente, journal : %s).", journal)
        return False

    echeance = time.monotonic() + timeout_s
    while time.monotonic() < echeance:
        time.sleep(0.25)
        if _joignable():
            logger.info("API SynaptiQ demarree.")
            return True
    logger.warning("API toujours injoignable apres %.1f s : voir %s.", timeout_s, journal)
    return False

# Delai avant l'unique nouvelle tentative quand l'API n'ecoute pas encore. Le demarrage
# automatique d'uvicorn ne bloque plus le handshake : un premier appel d'outil peut donc
# arriver pendant que l'API finit de demarrer.
RETRY_DELAI_S = float(os.getenv("SYNAPTIQ_RETRY_DELAI_S", "2.0"))

# Le premier appel d'une session paie le chargement du modele d'embedding (LM Studio, en
# local) : mesure a plus de 5 s a froid, ~2,6 s une fois chaud. L'ancien defaut de 5 s en dur
# faisait donc echouer le premier `recall_memories` de chaque session -- precisement celui qui
# construit le contexte initial de l'agent, quand la memoire lui est la plus utile.
TIMEOUT_S = float(os.getenv("SYNAPTIQ_TIMEOUT_S", "30"))


def _poster(url: str, payload: dict, timeout: float | None = None):
    """POST vers l'API, avec UNE nouvelle tentative si la connexion a ete REFUSEE.

    ⚠️ La relance ne couvre que le cas ou la requete n'a PAS pu partir. `ConnectionError` de
    `requests` est plus large que ca : elle englobe aussi une connexion coupee APRES l'envoi
    (`ConnectionResetError`, `ProtocolError`), cas ou le serveur a tres bien pu committer
    avant la coupure. Relancer aveuglement sur toute `ConnectionError` faisait donc du
    serveur MCP lui-meme un producteur de doublons, sans aucune relance du client.

    On distingue les deux : seul un refus de connexion franc (`ConnectionRefusedError`, l'API
    pas encore levee -- le scenario que cette relance existe pour couvrir) est rejoue. Toute
    autre coupure remonte a l'appelant, qui saura que l'ecriture est d'issue INCONNUE.

    L'ecriture directe est desormais idempotente sur le contenu cote API, donc une relance
    legitime est un no-op ; mais une relance dont on ne sait pas si elle est legitime n'a rien
    a faire ici -- le filet cote serveur ne dispense pas d'etre correct cote client.
    """
    if timeout is None:
        timeout = TIMEOUT_S
    try:
        return requests.post(url, json=payload, headers=HEADERS, timeout=timeout)
    except requests.ConnectionError as err:
        if not _connexion_refusee(err):
            raise
        logger.info("API pas encore joignable, nouvelle tentative dans %.1f s.", RETRY_DELAI_S)
        time.sleep(RETRY_DELAI_S)
        return requests.post(url, json=payload, headers=HEADERS, timeout=timeout)


def _connexion_refusee(err: BaseException) -> bool:
    """La requete n'a-t-elle jamais atteint le serveur ?

    `requests` empile ses causes (`ConnectionError` -> `urllib3.NewConnectionError` ->
    `OSError`), donc on descend la chaine `__cause__`/`__context__` a la recherche d'un
    `ConnectionRefusedError`. Repondre False par defaut est le choix sur : on ne rejoue que
    ce qu'on a formellement identifie comme n'etant jamais parti.
    """
    vu = set()
    courant: BaseException | None = err
    while courant is not None and id(courant) not in vu:
        vu.add(id(courant))
        if isinstance(courant, ConnectionRefusedError):
            return True
        # urllib3 emballe l'OSError sans la chainer : son texte reste le seul indice.
        if "refused" in str(courant).lower():
            return True
        courant = courant.__cause__ or courant.__context__
    return False


def _lire(url: str, params: dict, timeout: float | None = None):
    """GET vers l'API, avec UNE nouvelle tentative si la connexion est refusee.

    NE PAS « harmoniser » avec `_poster` : la restriction que celui-ci s'impose n'a aucune
    raison d'etre ici. Un GET ne cree rien, donc le rejouer ne peut pas dupliquer de
    souvenir, quelle que soit l'etape ou la connexion a lache.
    """
    if timeout is None:
        timeout = TIMEOUT_S
    try:
        return requests.get(url, params=params, headers=HEADERS, timeout=timeout)
    except requests.ConnectionError:
        logger.info("API pas encore joignable, nouvelle tentative dans %.1f s.", RETRY_DELAI_S)
        time.sleep(RETRY_DELAI_S)
        return requests.get(url, params=params, headers=HEADERS, timeout=timeout)


def _echec(operation: str, err: Exception) -> str:
    """Traduit une exception d'outil en reponse MCP, selon qu'elle est corrigeable ou non.

    Une identite manquante (`RuntimeError` de `require_agent_id`) reste un message texte :
    c'est un defaut de CONFIGURATION, dont le message porte la marche a suivre, et le
    commentaire de `require_agent_id` explique pourquoi il ne doit pas traverser le protocole.

    Tout le reste -- timeout, API injoignable, 5xx -- est une PANNE, et doit sortir en
    `isError: true`. Rendu en texte, un echec est indiscernable d'un resultat : le timeout du
    30/07 est ainsi remonte jusqu'a l'agent, qui a affiche « [ERROR] Read timed out » comme
    s'il s'agissait d'un souvenir. Une memoire qui echoue en silence est pire qu'une memoire
    absente.
    """
    if isinstance(err, RuntimeError):
        return f"[ERROR] {operation} : {err}"
    logger.error("%s : %s", operation, err, exc_info=True)
    raise ToolError(f"{operation} : {err}") from err


# Fiche des compartiments pour les descriptions d'outils, DÉRIVÉE du cœur : un agent lit
# exactement la liste que le moteur applique (jamais une seconde liste écrite à la main).
_FICHE_COMPARTIMENTS = "\n".join(
    f"      - '{c.nom}' ({c.region}) : {c.description}"
    for c in COMPARTIMENTS if c.ecriture_directe)

_DESCRIPTION_STORE = f"""
    Enregistre un souvenir dans la memoire SynaptiQ, rangee comme un cerveau en compartiments
    FIXES. Tu ne crees rien : tu juges seulement dans quel compartiment ranger ce souvenir.

    Compartiments :
{_FICHE_COMPARTIMENTS}

    Si tu hesites, omets `compartment` : le moteur classe le souvenir par similarite et te
    dit ou il l'a range. Il ne choisit JAMAIS 'reflexes' a ta place (injecte dans chaque
    contexte) : pour une regle ou une preference ferme, indique-le explicitement. Pour une hypothese sur l'utilisateur ou les humains, utiliser
    note_belief (compartiment 'croyances'), jamais store_memory.

    Args:
        content: Le souvenir a retenir, en phrase autonome (ex: 'Jimmy prefere les rapports courts').
        compartment: Un des compartiments ci-dessus (ex: 'savoir_faire'). Facultatif.
        project: Projet auquel le souvenir appartient (ex: 'synaptiq', 'emile'). Omettre pour un souvenir GLOBAL, valable dans tous les projets (preferences de l'utilisateur, conventions generales). Un fait propre a un projet doit porter son projet : sinon il pollue le rappel des autres.
"""


@mcp.tool(description=_DESCRIPTION_STORE)
def store_memory(content: str, compartment: str | None = None,
                 project: str | None = None) -> str:
    url = f"{SYNAPTIQ_API_URL}/v1/memories"
    try:
        # Les croyances passent par le garde-fou de note_belief (confiance, indices, refus
        # des inferences sensibles) : les accepter ici le contournerait.
        if compartment and compartment in PAR_NOM and not PAR_NOM[compartment].ecriture_directe:
            return ("[REFUSE] Le compartiment 'croyances' se remplit avec note_belief "
                    "(hypothese + confiance + indices), pas avec store_memory.")
        # `require_agent_id()` DANS le try : une identite manquante devient un message
        # exploitable par l'agent, pas une exception qui traverse le protocole MCP.
        payload = {
            "agent_id": require_agent_id(),
            "content": content,
            "confidence": 1.0,
            "importance": 0.5,
        }
        if compartment:
            payload["compartment"] = compartment
        projet = _projet(project)
        if projet:
            payload["project"] = projet
        response = _poster(url, payload)
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        res_data = response.json()

        # ── Le rangement est RENDU a l'agent ──
        # Un moteur de memoire ne doit pas laisser croire a un classement qui n'a pas eu
        # lieu (v0.3 : un libelle metier retombait en silence dans la section par defaut).
        lieu = f"'{res_data.get('compartment')}' ({res_data.get('region')})"
        # `duplicate` : ce contenu etait deja en base sous cette identite, l'API a neutralise
        # l'ecriture et rend la ligne existante. C'est dit a l'agent plutot que presente comme
        # une creation -- sinon il croit avoir ajoute un souvenir alors qu'il a reecrit le
        # meme, et peut boucler en reformulant pour « corriger » un echec qui n'existe pas.
        if res_data.get("status") == "duplicate":
            return (f"[DEJA PRESENT] Ce contenu est deja en memoire (ID: "
                    f"{res_data.get('memory_id')}, compartiment {lieu}). Rien n'a ete "
                    f"ajoute : l'ecriture directe est idempotente sur le contenu. Pour "
                    f"corriger un souvenir, en ecrire un NOUVEAU qui enonce la version a "
                    f"jour -- une reformulation a l'identique ne cree rien.")
        portee = (f"projet '{res_data['project']}'" if res_data.get("project")
                  else "global")
        message = (f"[SUCCESS] Memoire enregistree. ID: {res_data.get('memory_id')} | "
                   f"compartiment {lieu} | {portee}")
        origine = res_data.get("compartment_origin")
        if origine == "moteur":
            demande = res_data.get("requested")
            motif = (f"'{demande}' n'est pas un compartiment" if demande
                     else "aucun compartiment indique")
            message += (f".\n[INFO] {motif} : le moteur l'a classe par similarite "
                        f"({res_data.get('classification_similarity')}). Si ce n'est pas le "
                        f"bon, reecrire en precisant compartment (cf. list_compartments).")
        elif origine == "alias":
            message += (f".\n[INFO] '{res_data.get('requested')}' est un ancien nom de "
                        f"collection, converti en '{res_data.get('compartment')}'. Utiliser "
                        f"desormais directement ce nom de compartiment.")
        return message
    except Exception as e:
        return _echec("Echec de l'enregistrement de la memoire", e)


@mcp.tool()
def list_compartments() -> str:
    """
    Liste les compartiments de la memoire (fixes, comme les regions d'un cerveau), leur
    fonction et le nombre de souvenirs que tu y as ranges. A consulter quand tu hesites
    sur le compartiment ou ranger un souvenir.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/compartments"
    try:
        response = _lire(url, {"agent_id": require_agent_id()})
        response.raise_for_status()
        data = response.json()
        lignes = ["Compartiments de la memoire SynaptiQ :"]
        for c in data.get("compartments", []):
            drapeaux = []
            if c.get("always_injected"):
                drapeaux.append("injecte a chaque contexte")
            if not c.get("direct_write"):
                drapeaux.append("via note_belief seulement")
            if c.get("max_share", 1.0) < 1.0:
                drapeaux.append(f"max {int(c['max_share'] * 100)} % du contexte")
            suffixe = f" | {', '.join(drapeaux)}" if drapeaux else ""
            lignes.append(f"- {c['name']} [{c['region']} | oubli {c['forgetting']} | "
                          f"{c['memory_count']} souvenir(s){suffixe}]\n    {c['description']}")
        return "\n".join(lignes)
    except Exception as e:
        return _echec("Echec de la lecture des compartiments", e)


@mcp.tool()
def recall_memories(query: str, limit: int = 5, compartments: list[str] | None = None,
                    project: str | None = None) -> str:
    """
    Recherche semantiquement des souvenirs dans la memoire SynaptiQ pour adapter les reponses ou actions de l'agent.

    Args:
        query: Le sujet ou mot-cle a rechercher (ex: 'preferences style ecriture').
        limit: Nombre maximum de souvenirs a ramener (default: 5).
        compartments: Restreindre a ces compartiments (ex: ['alertes', 'savoir_faire'] pour un debogage). Omettre pour tout balayer. Cf. list_compartments.
        project: Restreindre a ce projet (ex: 'synaptiq') ; les souvenirs globaux restent inclus. Fortement recommande des que la question porte sur un projet precis : sans filtre, les autres projets noient le resultat.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/retrieve"
    try:
        payload: dict = {
            "agent_id": require_agent_id(),
            "query": query,
            "limit": limit,
        }
        # Omis quand absent : une liste vide serait un filtre qui ne ramene rien, alors que
        # l'absence de filtre doit tout balayer.
        if compartments:
            payload["compartments"] = compartments
        projet = _projet(project)
        if projet:
            payload["project"] = projet
        response = _poster(url, payload)
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        memories = response.json().get("memories", [])

        if not memories:
            return "Aucun souvenir correspondant trouve dans la base."

        output = ["Souvenirs retrouves dans SynaptiQ :"]
        for mem in memories:
            # L'identifiant est affiche : c'est lui que `reinforce` et `restore_memory`
            # attendent. Sans lui, l'agent ne pourrait pas dire lequel lui a servi.
            output.append(f"- [{_libelle(mem.get('compartment'))}] {mem['content']} "
                          f"(id: {mem.get('id')}, confidence: {mem['confidence']})")
        return "\n".join(output)
    except Exception as e:
        return _echec("Echec de la recherche de souvenirs", e)


def _libelle(nom: str | None) -> str:
    """Libelle lisible d'un compartiment : sa region et son titre."""
    c = PAR_NOM.get(nom or "")
    if c is None:
        return (nom or "?").upper()
    if c.nom == COMPARTIMENT_CROYANCES:
        # Rappelle au modele que ce sont des hypotheses de l'agent, pas des faits.
        return f"{c.region.upper()} - {c.titre.upper()} (hypotheses)"
    return f"{c.region.upper()} - {c.titre.upper()}"


@mcp.tool()
def build_context(task: str, query: str, max_tokens: int = 1200,
                  compartments: list[str] | None = None,
                  project: str | None = None) -> str:
    """
    Assemble un paquet de contexte compact (Q-EM) pret a injecter dans le prompt systeme de
    l'agent, organise par compartiment (reflexes, decisions, savoir-faire, alertes,
    environnement, savoirs, episodes, observations, croyances). Les reflexes y sont injectes
    a chaque fois, quelle que soit la question.

    Args:
        task: La tache en cours (ex: 'Rediger un email de suivi B2B').
        query: La requete de rappel semantique (ex: 'style d'ecriture, preferences client').
        max_tokens: Budget de tokens du contexte (default: 1200).
        compartments: Restreindre le rappel a ces compartiments (cf. list_compartments). Omettre pour tout balayer.
        project: Projet de la tache en cours (ex: 'synaptiq'). Le paquet ne contient alors que ce projet et les souvenirs globaux.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/context/build"
    try:
        contraintes: dict = {"max_tokens": max_tokens}
        if compartments:
            contraintes["compartments"] = compartments
        projet = _projet(project)
        if projet:
            contraintes["project"] = projet
        payload = {
            "agent_id": require_agent_id(),
            "session_id": "mcp-session",
            "task": task,
            "query": query,
            "constraints": contraintes,
        }
        response = _poster(url, payload)
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        data = response.json()
        packet = data.get("context_packet", {})
        lines = [f"Contexte SynaptiQ (~{data.get('token_estimate', 0)} tokens) :"]

        # Parcours du paquet REELLEMENT renvoye (ordre des compartiments), et non d'une
        # liste figee : une cle inattendue (serveur plus recent) reste affichee, au lieu
        # d'etre ecartee en silence. Seules les sections non vides sont imprimees.
        for cle, items in packet.items():
            libelle = _libelle(cle)
            for item in items:
                lines.append(f"- [{libelle}] {item}")
        if len(lines) == 1:
            return "Aucun contexte pertinent trouve."
        # Identifiants des souvenirs servis : a passer a `reinforce` s'ils ont ete utiles.
        ids = data.get("selected_memory_ids") or []
        if ids:
            lines.append(f"(souvenirs servis : {', '.join(str(i) for i in ids)})")
        return "\n".join(lines)
    except Exception as e:
        return _echec("Echec de la construction du contexte", e)


# ─── Récompense, plasticité, archives (lot 2) ───────────────────────────────

@mcp.tool()
def reinforce(memory_ids: list[str], useful: bool = True) -> str:
    """
    Signale les souvenirs qui t'ont REELLEMENT servi (useful=True) ou induit en erreur
    (useful=False). Les souvenirs utiles remontent au rappel suivant, et les liens entre
    ceux qui ont servi ENSEMBLE se renforcent (plasticite). A appeler apres une tache, avec
    les ids affiches par recall_memories ou build_context.

    Args:
        memory_ids: Ids des souvenirs concernes (1 a 10).
        useful: True s'ils ont servi, False s'ils etaient faux ou hors sujet.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/memories/reinforce"
    try:
        response = _poster(url, {"agent_id": require_agent_id(), "memory_ids": memory_ids,
                                 "useful": useful})
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        d = response.json()
        return (f"[SUCCESS] {d.get('memories')} souvenir(s) "
                f"{'renforce(s)' if useful else 'affaibli(s)'}, {d.get('links', 0)} lien(s) "
                f"consolide(s)" + (f", {d['ignored']} id(s) inconnu(s)" if d.get("ignored") else "")
                + ".")
    except Exception as e:
        return _echec("Echec du renforcement", e)


@mcp.tool()
def restore_memory(memory_id: str) -> str:
    """
    Sort un souvenir des ARCHIVES (memoire dormante) et le remet dans son compartiment
    d'origine. Rien n'est jamais supprime dans SynaptiQ : le sommeil range l'oublie dans
    les archives, consultables avec recall_memories(compartments=['archives']).

    Args:
        memory_id: Id du souvenir archive.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/memories/{memory_id}/restore"
    try:
        response = _poster(url, {"agent_id": require_agent_id()})
        if response.status_code == 404:
            return f"[REFUSE] {response.json().get('detail', response.text)}"
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        return f"[SUCCESS] Souvenir restaure dans '{response.json().get('compartment')}'."
    except Exception as e:
        return _echec("Echec de la restauration", e)


# ─── Croyances : ce que l'agent pense (compartiment `croyances`, lot C) ─────

@mcp.tool()
def note_belief(content: str, about: str = "user", confidence: float = 0.5,
                evidence_ids: list[str] | None = None, replaces: str | None = None,
                project: str | None = None) -> str:
    """
    Note ce que tu PENSES de l'utilisateur (about='user') ou des humains et des personnes que
    tu cotoies (about='humans') : une hypothese sur une facon de travailler, une attente, une
    reaction. Ce n'est PAS un fait : elle sera servie comme « hypothese, confiance x ».

    Regles (refus sinon) :
      - decrire un comportement OBSERVABLE, jamais inferer sante, opinions politiques,
        religion, orientation sexuelle, origine ou appartenance syndicale ;
      - confiance > 0.5 : citer au moins un souvenir a l'appui (evidence_ids) ; plafond 0.9 ;
      - pour CHANGER d'avis, passer l'id de l'ancienne croyance dans `replaces` plutot que
        d'empiler deux croyances contradictoires.
    L'utilisateur peut lire (list_beliefs) et contester ce que tu penses de lui : une
    croyance contestee ne peut pas etre renotee a l'identique.

    Args:
        content: L'hypothese, formulee comme une observation (ex: 'Jimmy valide plus vite un plan illustre par un exemple').
        about: 'user' (l'utilisateur) ou 'humans' (les humains en general, les tiers).
        confidence: 0.1 (intuition) a 0.9 (tres etayee). Defaut 0.5.
        evidence_ids: Ids de souvenirs qui appuient l'hypothese (obligatoire au-dela de 0.5).
        replaces: Id d'une croyance precedente que celle-ci remplace (revision).
        project: Projet concerne ; omettre si l'hypothese vaut en general.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/memories"
    try:
        if about not in ("user", "humans"):
            return "[REFUSE] about doit valoir 'user' ou 'humans'."
        payload: dict = {
            "agent_id": require_agent_id(),
            "compartment": COMPARTIMENT_CROYANCES,
            "about": about,
            "content": content,
            "confidence": confidence,
        }
        if evidence_ids:
            payload["evidence"] = evidence_ids
        if replaces:
            payload["replaces"] = replaces
        projet = _projet(project)
        if projet:
            payload["project"] = projet
        response = _poster(url, payload)
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        data = response.json()
        if data.get("status") == "duplicate":
            return f"[DEJA PRESENT] Cette croyance est deja notee (ID: {data.get('memory_id')})."
        return (f"[SUCCESS] Croyance notee (ID: {data.get('memory_id')}), servie comme "
                f"hypothese dans le compartiment '{data.get('compartment')}' "
                f"({data.get('region')}).")
    except Exception as e:
        return _echec("Echec de l'enregistrement de la croyance", e)


@mcp.tool()
def list_beliefs(about: str | None = None) -> str:
    """
    Liste tout ce que tu penses de l'utilisateur et des humains (croyances actives), la plus
    assuree d'abord. A utiliser quand l'utilisateur demande « que penses-tu de moi ? », ou
    avant de noter une croyance pour verifier qu'elle n'existe pas deja (et la reviser via
    `replaces` le cas echeant).

    Args:
        about: 'user', 'humans', ou omis pour tout lister.
    """
    url = f"{SYNAPTIQ_API_URL}/v1/beliefs"
    try:
        params = {"agent_id": require_agent_id()}
        if about:
            params["about"] = about
        response = _lire(url, params)
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        croyances = response.json().get("beliefs", [])
        if not croyances:
            return "Aucune croyance notee."
        lignes = ["Ce que je pense (hypotheses, contestables) :"]
        for c in croyances:
            sujet = "utilisateur" if c["about"] == "user" else "humains"
            indices = len(c.get("evidence") or [])
            lignes.append(f"- [{sujet}, confiance {c['confidence']:.1f}, {indices} indice(s)] "
                          f"{c['content']} (ID: {c['id']})")
        return "\n".join(lignes)
    except Exception as e:
        return _echec("Echec de la lecture des croyances", e)


@mcp.tool()
def contest_belief(belief_id: str, reason: str | None = None) -> str:
    """
    Retire une croyance que l'utilisateur CONTESTE (« ce n'est pas vrai », « oublie ca »).
    Elle sort du contexte et ne pourra pas etre renotee a l'identique. A n'utiliser qu'a la
    demande de l'utilisateur, jamais pour « nettoyer » : pour changer d'avis toi-meme,
    utiliser note_belief(..., replaces=id).

    Args:
        belief_id: Id de la croyance (cf. list_beliefs).
        reason: Motif donne par l'utilisateur (facultatif).
    """
    url = f"{SYNAPTIQ_API_URL}/v1/beliefs/{belief_id}/contest"
    try:
        response = _poster(url, {"agent_id": require_agent_id(), "reason": reason})
        refus = _refus(response)
        if refus:
            return refus
        response.raise_for_status()
        return f"[SUCCESS] Croyance {belief_id} contestee : elle ne sera plus utilisee."
    except Exception as e:
        return _echec("Echec de la contestation", e)


def proteger_transport_http_mcp() -> bool:
    """Empêche une fermeture de session (`DELETE /mcp/`) de tuer le TaskGroup global.

    Incident observé en prod le 23/11/2026 sur `fastmcp==2.9.2` / `mcp==1.9.4` : lors d'un
    `DELETE /mcp/`, `StreamableHTTPServerTransport._terminate_session` ferme `self._read_stream`
    pendant que `session._receive_loop` itère dessus → `anyio.ClosedResourceError` remonte
    hors de `run_server`, tue le `TaskGroup` global de `StreamableHTTPSessionManager` et met
    tout le serveur HTTP en 500 permanent (« Task group is not initialized ») sans redémarrer
    uvicorn. Double garde-fou : fermeture par extrémité productrice (`EndOfStream` propre) et
    isolation des exceptions par session dans `run_server`.
    """
    from http import HTTPStatus
    from uuid import uuid4

    import anyio
    from anyio.abc import TaskStatus
    from mcp.server.streamable_http import StreamableHTTPServerTransport
    from mcp.server.streamable_http_manager import MCP_SESSION_ID_HEADER, StreamableHTTPSessionManager
    from starlette.requests import Request
    from starlette.responses import Response

    if getattr(StreamableHTTPSessionManager, "_synaptiq_guarded", False):
        return False

    async def _terminate_session_sain(self) -> None:
        self._terminated = True
        logger.info("Terminating session: %s", self.mcp_session_id)
        for key in list(self._request_streams.keys()):
            streams = self._request_streams.get(key)
            if streams:
                try:
                    await streams[0].aclose()
                except Exception as exc:
                    logger.debug("Error closing stream %s during termination: %s", key, exc)
            self._request_streams.pop(key, None)
        for stream in (self._read_stream_writer, self._write_stream):
            if stream is not None:
                try:
                    await stream.aclose()
                except Exception as exc:
                    logger.debug("Error closing transport stream during termination: %s", exc)

    async def _handle_stateful_request_isole(self, scope, receive, send) -> None:
        request = Request(scope, receive)
        request_mcp_session_id = request.headers.get(MCP_SESSION_ID_HEADER)

        if request_mcp_session_id is not None and request_mcp_session_id in self._server_instances:
            transport = self._server_instances[request_mcp_session_id]
            await transport.handle_request(scope, receive, send)
            return

        if request_mcp_session_id is None:
            async with self._session_creation_lock:
                new_session_id = uuid4().hex
                http_transport = StreamableHTTPServerTransport(
                    mcp_session_id=new_session_id,
                    is_json_response_enabled=self.json_response,
                    event_store=self.event_store,
                )
                self._server_instances[new_session_id] = http_transport
                logger.info("Created new transport with session ID: %s", new_session_id)

                async def run_server(*, task_status: TaskStatus[None] = anyio.TASK_STATUS_IGNORED) -> None:
                    started = False
                    try:
                        async with http_transport.connect() as streams:
                            read_stream, write_stream = streams
                            task_status.started()
                            started = True
                            await self.app.run(
                                read_stream,
                                write_stream,
                                self.app.create_initialization_options(),
                                stateless=False,
                            )
                    except Exception as exc:
                        logger.warning(
                            "Session MCP HTTP %s interrompue sans affecter le serveur global : %s",
                            new_session_id,
                            exc,
                        )
                        if not started:
                            raise
                    finally:
                        self._server_instances.pop(new_session_id, None)

                if self._task_group is None:
                    raise RuntimeError("Task group is not initialized. Make sure to use run().")
                await self._task_group.start(run_server)
                await http_transport.handle_request(scope, receive, send)
        else:
            response = Response(
                "Bad Request: No valid session ID provided",
                status_code=HTTPStatus.BAD_REQUEST,
            )
            await response(scope, receive, send)

    StreamableHTTPServerTransport._terminate_session = _terminate_session_sain
    StreamableHTTPSessionManager._handle_stateful_request = _handle_stateful_request_isole
    StreamableHTTPSessionManager._synaptiq_guarded = True
    return True


if __name__ == "__main__":
    transport = os.getenv("MCP_TRANSPORT", "stdio")

    # Journalise l'etat de la configuration SANS quitter : un serveur MCP qui refuse de
    # demarrer disparait de la liste du client, qui n'affiche qu'un « exit status 1 ».
    verifier_configuration()

    # Ici, en revanche, refuser de demarrer est le bon choix : exposer MCP sur le RESEAU
    # sans clé serait une ouverture, pas une gene de diagnostic.
    if transport != "stdio" and not SYNAPTIQ_API_KEY:
        raise RuntimeError("SYNAPTIQ_API_KEY est obligatoire pour exposer MCP en réseau.")

    # Demarrage de l'API a la demande. Ici et pas a l'import : un import ne doit jamais
    # lancer de serveur. Desactivable, car en conteneur l'API est un service a part.
    if os.getenv("SYNAPTIQ_AUTOSTART_API", "true").lower() in ("1", "true", "yes"):
        ensure_api_running()

    if transport == "stdio":
        # ⚠️ Limite CONNUE du transport stdio avec ce client.
        #
        # Apres fermeture de stdin, `mcp.run()` met 141 a 250 ms (mediane 157) a se
        # denouer — le temps est passe dans la boucle anyio de fastmcp, pas dans l'arret de
        # l'interpreteur : un `os._exit()` en sortie de `mcp.run()` n'y change donc RIEN
        # (verifie). Or antigravity CLI n'accorde qu'une fenetre de grace de l'ordre de
        # 100 ms avant d'appeler Kill() ; sur Windows, TerminateProcess(handle, 1) se lit
        # « exit status 1 », et son gestionnaire abandonne alors le rechargement de TOUS ses
        # serveurs. Les serveurs Node passent sous cette limite, Python non.
        #
        # Contournement recommande avec ce client : exposer ce serveur en HTTP/SSE et le
        # declarer avec `serverUrl` cote client. Il n'y a alors plus de processus enfant a
        # arreter, donc plus de fenetre de grace a respecter (cf. README, section MCP).
        mcp.run()
    else:
        # 0.0.0.0 est intentionnel : en conteneur, se lier a 127.0.0.1 rendrait le serveur
        # injoignable depuis l'hote. Le port n'est publie que sur 127.0.0.1 par Compose,
        # et ce transport exige SYNAPTIQ_API_KEY (verifie ci-dessus).
        proteger_transport_http_mcp()
        host = os.getenv("MCP_HOST", "0.0.0.0")  # noqa: S104
        port = int(os.getenv("MCP_PORT", "8765"))
        logger.info(f"Démarrage du serveur MCP en transport '{transport}' sur {host}:{port}")
        mcp.run(transport=transport, host=host, port=port)
