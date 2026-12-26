"""Tests unitaires du serveur MCP — la surface exposée aux agents (audit F18).

136 lignes sans aucun test jusqu'ici, alors que c'est le point d'entrée par lequel un LLM
écrit et lit la mémoire. Le test le plus important est
`test_agent_id_n_est_pas_un_parametre_d_outil` : il verrouille le correctif F2, où
`agent_id` était un paramètre choisi par le modèle lui-même.
"""
import inspect
import logging
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

pytest.importorskip("fastmcp", reason="serveur MCP non installé (requirements-dev)")

from fastmcp.exceptions import ToolError

import apps.mcp.server as mcp_server


class _Reponse:
    def __init__(self, charge, status=200):
        self._charge = charge
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return self._charge


@pytest.fixture
def appels(monkeypatch):
    """Intercepte les appels HTTP sortants et rejoue une réponse contrôlée.

    Fixe aussi une identité : `SYNAPTIQ_AGENT_ID` n'a plus de défaut, les outils refusent
    donc de partir sans elle (c'est le correctif de l'incident du 29/07).
    """
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_de_test")
    enregistres = []
    reponse = {"charge": {"memory_id": "mem-1", "memories": [], "context_packet": {}}}

    def _post(url, json=None, headers=None, timeout=None):
        enregistres.append({"url": url, "payload": json, "headers": headers})
        return _Reponse(reponse["charge"])

    monkeypatch.setattr(mcp_server.requests, "post", _post)
    enregistres_et_reponse = (enregistres, reponse)
    return enregistres_et_reponse


# ─── Le correctif de sécurité F2 ─────────────────────────────────────────────

@pytest.mark.parametrize("outil", ["store_memory", "recall_memories", "build_context"])
def test_agent_id_n_est_pas_un_parametre_d_outil(outil):
    """RÉGRESSION F2 : aucun outil ne doit exposer `agent_id`.

    Tant qu'il était paramètre, l'identité mémoire était choisie par le LLM : il suffisait
    d'une autre chaîne dans un appel d'outil pour lire la mémoire d'un autre agent.
    """
    fonction = getattr(mcp_server, outil)
    # `@mcp.tool()` enveloppe la fonction : on inspecte la fonction sous-jacente si besoin.
    cible = getattr(fonction, "fn", getattr(fonction, "__wrapped__", fonction))
    parametres = inspect.signature(cible).parameters
    assert "agent_id" not in parametres, f"{outil} expose encore agent_id au modèle"


def test_l_identite_vient_de_l_environnement(appels, monkeypatch):
    enregistres, _ = appels
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_configure")
    mcp_server.store_memory.fn(content="un fait")
    assert enregistres[0]["payload"]["agent_id"] == "agent_configure"


# ─── Identité obligatoire (incident de production du 29/07) ───────────────────

def test_aucun_defaut_d_identite():
    """RÉGRESSION : le défaut `qwen_code_agent` a causé une panne en production.

    Le serveur lisait une partition vide et répondait « aucun souvenir trouvé », sans
    erreur — symptôme indiscernable d'une mémoire réellement vide.
    """
    import inspect
    source = inspect.getsource(mcp_server)
    assert 'os.getenv("SYNAPTIQ_AGENT_ID", "qwen_code_agent")' not in source


def test_une_identite_manquante_ne_tue_pas_le_serveur(monkeypatch, caplog):
    """RÉGRESSION : « échouer vite » rendait le serveur INVISIBLE dans le client MCP.

    Le garde-fou levait une RuntimeError au démarrage. Résultat côté client :
    `failed to stop mcp instance: synaptiq: exit status 1`, stderr jeté, et le serveur
    absent de la liste. Le message d'aide n'atteignait donc personne.

    Échouer vite n'a de valeur que si quelqu'un lit l'échec. Le serveur démarre désormais
    toujours et c'est l'appel d'outil qui explique le problème.
    """
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "")
    with caplog.at_level(logging.ERROR):
        assert mcp_server.verifier_configuration() is False
    assert "DEMARRAGE DEGRADE" in caplog.text
    assert "SYNAPTIQ_AGENT_ID" in caplog.text


def test_configuration_complete_est_signalee(monkeypatch, caplog):
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_configure")
    with caplog.at_level(logging.INFO):
        assert mcp_server.verifier_configuration() is True
    assert "agent_configure" in caplog.text


def test_le_demarrage_ne_leve_pas_sans_identite():
    """Le bloc __main__ ne doit plus contenir de `raise` sur l'identité manquante."""
    import inspect
    source = inspect.getsource(mcp_server)
    bloc_main = source[source.index('if __name__ == "__main__":'):]
    assert "raise RuntimeError(_AIDE_AGENT_ID)" not in bloc_main


def test_require_agent_id_echoue_avec_un_message_actionnable(monkeypatch):
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "")
    with pytest.raises(RuntimeError) as exc:
        mcp_server.require_agent_id()
    message = str(exc.value)
    assert "SYNAPTIQ_AGENT_ID" in message
    # Le message doit dire QUOI faire, pas seulement ce qui manque.
    assert "env" in message
    assert "agent_id FROM memories" in message


@pytest.mark.parametrize("outil", ["store_memory", "recall_memories", "build_context"])
def test_sans_identite_les_outils_refusent_plutot_que_de_lire_a_cote(outil, monkeypatch):
    """Aucune requête ne doit partir sans identité : mieux vaut une erreur qu'un vide."""
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "")
    partis = []
    monkeypatch.setattr(mcp_server.requests, "post",
                        lambda *a, **kw: partis.append(kw) or _Reponse({}))

    fonction = getattr(mcp_server, outil).fn
    arguments = {
        "store_memory": {"content": "x"},
        "recall_memories": {"query": "x"},
        "build_context": {"task": "t", "query": "q"},
    }[outil]
    resultat = fonction(**arguments)
    assert resultat.startswith("[ERROR]")
    assert "SYNAPTIQ_AGENT_ID" in resultat
    assert partis == []          # rien n'a été envoyé à l'API


# ─── Aucun effet de bord à l'import ──────────────────────────────────────────

def test_l_import_ne_demarre_aucun_serveur():
    """RÉGRESSION : `ensure_api_running()` était appelée au niveau module.

    Importer ce module lançait donc un uvicorn — y compris depuis la suite de tests, où
    cela ajoutait plusieurs secondes d'attente et laissait un processus orphelin.
    """
    import inspect
    lignes = inspect.getsource(mcp_server).splitlines()
    # Un appel au niveau module (colonne 0), hors du bloc __main__.
    appels_module = [n for n, ligne in enumerate(lignes)
                     if ligne.startswith("ensure_api_running(")]
    assert appels_module == [], f"appel à l'import en ligne(s) {appels_module}"


def test_le_sous_processus_ne_pollue_pas_stdout():
    """En transport stdio, stdout porte le JSON-RPC : uvicorn ne doit pas y écrire."""
    import inspect
    source = inspect.getsource(mcp_server.ensure_api_running)
    assert "stdout=sortie" in source
    assert "stderr=sortie" in source


def test_ensure_api_running_ne_lance_rien_si_l_api_repond(monkeypatch):
    lances = []
    monkeypatch.setattr(mcp_server.requests, "get", lambda *a, **kw: _Reponse({}, 200))
    monkeypatch.setattr(mcp_server.subprocess, "Popen",
                        lambda *a, **kw: lances.append(a) or None)
    assert mcp_server.ensure_api_running() is True
    assert lances == []


def test_le_demarrage_de_l_api_ne_bloque_pas_le_handshake(monkeypatch):
    """RÉGRESSION : l'attente de l'API retardait le handshake MCP de 14 s.

    Le client MCP a son propre délai d'initialisation, bien plus court : il tuait le
    process, ce qui se lit `exit status 1` sur Windows et faisait échouer le rechargement
    de TOUS les serveurs du client. Un handshake de protocole ne doit jamais attendre une
    tâche annexe.
    """
    monkeypatch.delenv("SYNAPTIQ_AUTOSTART_WAIT_S", raising=False)
    attentes = []

    def _get_injoignable(*a, **kw):
        raise ConnectionError("refuse")

    monkeypatch.setattr(mcp_server.requests, "get", _get_injoignable)
    monkeypatch.setattr(mcp_server.subprocess, "Popen", lambda *a, **kw: None)
    monkeypatch.setattr(mcp_server.time, "sleep", lambda s: attentes.append(s))

    assert mcp_server.ensure_api_running() is False
    assert attentes == [], f"a attendu {sum(attentes)} s au lieu de rendre la main"


def test_l_attente_reste_possible_explicitement(monkeypatch):
    """`SYNAPTIQ_AUTOSTART_WAIT_S` permet de la réactiver (scripts, mise au point)."""
    monkeypatch.setattr(mcp_server.requests, "get",
                        lambda *a, **kw: (_ for _ in ()).throw(ConnectionError("refuse")))
    monkeypatch.setattr(mcp_server.subprocess, "Popen", lambda *a, **kw: None)
    dormi = []
    monkeypatch.setattr(mcp_server.time, "sleep", lambda s: dormi.append(s))

    assert mcp_server.ensure_api_running(timeout_s=1.0) is False
    assert sum(dormi) > 0      # il a bien patienté


def test_un_premier_appel_trop_tot_reessaie_une_fois(monkeypatch):
    """L'API peut ne pas encore écouter : `_poster` réessaie au lieu d'échouer.

    L'erreur simulée est un REFUS de connexion, parce que c'est celle que produit
    réellement une API pas encore levée — et parce que depuis le 01/08 `_poster` ne rejoue
    que ce cas-là : une coupure survenue APRÈS l'envoi peut avoir été committée côté
    serveur, et la rejouer fabriquait des doublons.
    """
    tentatives = []

    def _post(url, **kw):
        tentatives.append(url)
        if len(tentatives) == 1:
            raise mcp_server.requests.ConnectionError(
                "HTTPConnectionPool(host='127.0.0.1', port=8000): "
                "[Errno 111] Connection refused")
        return _Reponse({"memories": []})

    monkeypatch.setattr(mcp_server.requests, "post", _post)
    monkeypatch.setattr(mcp_server.time, "sleep", lambda s: None)
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_de_test")

    resultat = mcp_server.recall_memories.fn(query="q")
    assert len(tentatives) == 2
    assert not resultat.startswith("[ERROR]")


def test_le_retry_ne_masque_pas_une_panne_durable(monkeypatch):
    """Deux échecs de connexion doivent remonter une erreur, pas boucler.

    Refus de connexion là aussi : c'est le seul cas rejoué, donc le seul où « deux
    tentatives » a un sens à vérifier.
    """
    tentatives = []

    def _post(url, **kw):
        tentatives.append(url)
        raise mcp_server.requests.ConnectionError("[Errno 111] Connection refused")

    monkeypatch.setattr(mcp_server.requests, "post", _post)
    monkeypatch.setattr(mcp_server.time, "sleep", lambda s: None)
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_de_test")

    with pytest.raises(ToolError):
        mcp_server.recall_memories.fn(query="q")
    assert len(tentatives) == 2


# ─── Contrats d'appel ────────────────────────────────────────────────────────

def test_store_memory_appelle_le_bon_endpoint(appels):
    enregistres, _ = appels
    resultat = mcp_server.store_memory.fn(content="un fait", compartment="savoirs")
    assert enregistres[0]["url"].endswith("/v1/memories")
    assert enregistres[0]["payload"]["compartment"] == "savoirs"
    assert "type" not in enregistres[0]["payload"]
    assert "mem-1" in resultat


def test_recall_memories_formate_les_resultats(appels):
    enregistres, reponse = appels
    reponse["charge"] = {"memories": [
        {"compartment": "reflexes", "content": "mails courts", "confidence": 0.9},
    ]}
    resultat = mcp_server.recall_memories.fn(query="style")
    assert enregistres[0]["url"].endswith("/v1/retrieve")
    assert "mails courts" in resultat
    # Le compartiment est rendu par sa région et son titre.
    assert "[TRONC CÉRÉBRAL - RÉFLEXES]" in resultat


def test_recall_memories_sans_resultat(appels):
    _, reponse = appels
    reponse["charge"] = {"memories": []}
    assert "Aucun souvenir" in mcp_server.recall_memories.fn(query="inconnu")


def test_build_context_aplati_les_compartiments(appels):
    enregistres, reponse = appels
    reponse["charge"] = {
        "token_estimate": 42,
        "context_packet": {"reflexes": ["une regle"], "savoirs": ["un fait"],
                           "alertes": ["une erreur"], "croyances": ["(hypothèse) x"],
                           "decisions": []},
    }
    resultat = mcp_server.build_context.fn(task="tache", query="requete")
    assert enregistres[0]["url"].endswith("/v1/context/build")
    # Aucune liste de compartiments imposée : le serveur prend les 9.
    assert "compartments" not in enregistres[0]["payload"]["constraints"]
    assert "42" in resultat
    assert "[TRONC CÉRÉBRAL - RÉFLEXES] une regle" in resultat
    assert "[LOBE TEMPORAL - SAVOIRS] un fait" in resultat
    assert "[AMYGDALE - ALERTES] une erreur" in resultat
    assert "(hypotheses)" in resultat
    # Les sections vides ne produisent aucune ligne.
    assert "DÉCISIONS" not in resultat


def test_une_panne_sort_en_erreur_de_protocole(monkeypatch):
    """RÉGRESSION : une panne rendue en TEXTE est indiscernable d'un souvenir.

    Ces outils renvoyaient `"[ERROR] ..."` pour tout échec, y compris un timeout ou une API
    morte. Côté client MCP, cette chaîne est un résultat valide : le 30/07, un `Read timed
    out` s'est ainsi affiché dans la conversation comme s'il s'agissait du contenu de la
    mémoire. Une panne doit sortir en `isError: true` — d'où `ToolError`.

    Le défaut de CONFIGURATION reste du texte, lui : cf.
    `test_les_outils_refusent_de_travailler_sans_identite`.
    """
    monkeypatch.setattr(mcp_server, "SYNAPTIQ_AGENT_ID", "agent_de_test")

    def _post_casse(*a, **kw):
        raise ConnectionError("API injoignable")

    monkeypatch.setattr(mcp_server.requests, "post", _post_casse)
    with pytest.raises(ToolError, match="injoignable"):
        mcp_server.store_memory.fn(content="x")


# ─── Idempotence de l'écriture directe (correctif du 01/08) ──────────────────

def test_un_doublon_est_annonce_comme_tel_a_l_agent(appels):
    """`status: duplicate` ne doit pas être présenté comme une création.

    Sinon l'agent croit avoir ajouté un souvenir alors qu'il a réécrit le même, et peut
    boucler en reformulant pour « corriger » un échec qui n'existe pas.
    """
    _, reponse = appels
    reponse["charge"] = {"status": "duplicate", "memory_id": "mem-existante",
                         "compartment": "savoirs", "region": "Lobe temporal",
                         "compartment_origin": "agent"}

    message = mcp_server.store_memory.fn(content="un fait")

    assert "DEJA PRESENT" in message
    assert "mem-existante" in message
    assert "SUCCESS" not in message


def test_une_creation_reste_annoncee_comme_un_succes(appels):
    _, reponse = appels
    reponse["charge"] = {"status": "created", "memory_id": "mem-1",
                         "compartment": "savoirs", "region": "Lobe temporal",
                         "compartment_origin": "agent"}

    message = mcp_server.store_memory.fn(content="un fait")

    assert "[SUCCESS]" in message
    assert "DEJA PRESENT" not in message


# ─── La relance de `_poster` ne doit pas fabriquer de doublons ───────────────

def test_poster_rejoue_quand_la_connexion_est_refusee(monkeypatch):
    """Cas historique : l'API pas encore levée. La requête n'est jamais partie."""
    tentatives = []

    def _post(url, json=None, headers=None, timeout=None):
        tentatives.append(url)
        if len(tentatives) == 1:
            raise mcp_server.requests.ConnectionError(
                "HTTPConnectionPool: [Errno 111] Connection refused")
        return _Reponse({"status": "created"})

    monkeypatch.setattr(mcp_server.requests, "post", _post)
    monkeypatch.setattr(mcp_server, "RETRY_DELAI_S", 0.0)

    reponse = mcp_server._poster("http://api/v1/memories", {"content": "x"})

    assert len(tentatives) == 2
    assert reponse.json()["status"] == "created"


def test_poster_ne_rejoue_PAS_une_connexion_coupee_apres_envoi(monkeypatch):
    """RÉGRESSION : le serveur MCP fabriquait des doublons tout seul.

    `requests.ConnectionError` englobe aussi une coupure APRÈS l'envoi
    (`ConnectionResetError`), cas où le serveur a très bien pu committer avant la coupure.
    Rejouer là-dessus dupliquait le souvenir sans aucune relance du client. L'écriture est
    d'issue INCONNUE : elle doit remonter à l'appelant, pas être rejouée.
    """
    tentatives = []

    def _post(url, json=None, headers=None, timeout=None):
        tentatives.append(url)
        raise mcp_server.requests.ConnectionError(
            "Connection aborted", ConnectionResetError(104, "Connection reset by peer"))

    monkeypatch.setattr(mcp_server.requests, "post", _post)
    monkeypatch.setattr(mcp_server, "RETRY_DELAI_S", 0.0)

    with pytest.raises(mcp_server.requests.ConnectionError):
        mcp_server._poster("http://api/v1/memories", {"content": "x"})

    assert len(tentatives) == 1, "une coupure post-envoi ne doit JAMAIS être rejouée"


def test_delete_session_streamable_http_ne_tue_pas_le_task_group():
    """RÉGRESSION (prod OCI 23/11/2026) : `DELETE /mcp/` tuait tout le serveur HTTP.

    Dans `mcp==1.9.4`, `_terminate_session()` fermait `self._read_stream` en pleine lecture
    (`ClosedResourceError` → crash du `TaskGroup` global → `500 Task group is not
    initialized` sur toutes les sessions suivantes). Avec `proteger_transport_http_mcp()`,
    une nouvelle session après `DELETE /mcp/` doit réussir normalement en `200 OK`.
    """
    from starlette.testclient import TestClient

    mcp_server.proteger_transport_http_mcp()
    app = mcp_server.mcp.http_app(path="/mcp/", transport="streamable-http")
    headers_base = {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    init_body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "pytest", "version": "1.0"},
        },
    }

    with TestClient(app) as client:
        r1 = client.post("/mcp/", json=init_body, headers=headers_base)
        assert r1.status_code == 200
        sid1 = r1.headers.get("mcp-session-id")
        assert sid1

        r_del = client.delete("/mcp/", headers={"mcp-session-id": sid1})
        assert r_del.status_code == 200

        r2 = client.post("/mcp/", json={**init_body, "id": 2}, headers=headers_base)
        assert r2.status_code == 200, f"Nouveau initialize apres DELETE en echec : {r2.text}"
        sid2 = r2.headers.get("mcp-session-id")
        assert sid2 and sid2 != sid1

        r_notif = client.post(
            "/mcp/",
            json={"jsonrpc": "2.0", "method": "notifications/initialized"},
            headers={**headers_base, "mcp-session-id": sid2},
        )
        assert r_notif.status_code in (200, 202)

        r_tools = client.post(
            "/mcp/",
            json={"jsonrpc": "2.0", "id": 3, "method": "tools/list", "params": {}},
            headers={**headers_base, "mcp-session-id": sid2},
        )
        assert r_tools.status_code == 200
        assert "store_memory" in r_tools.text
