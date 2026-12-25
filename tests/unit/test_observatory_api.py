"""Contrats du BFF de l'Observatoire : même origine seulement, graphe léger, aucun plafond discret,
lecture seule imposée à Postgres, files d'attente plutôt qu'erreurs."""
import importlib.util
import os
import threading
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from psycopg2 import OperationalError

SOURCE = Path(__file__).parents[2] / "apps" / "observatory" / "server" / "graph_api.py"


class _Curseur:
    """Curseur factice : rejoue des lignes préparées et garde trace du SQL reçu."""

    def __init__(self, journal, lots):
        self.journal, self.lots = journal, lots

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, sql, params=None):
        if sql == "SELECT 1":  # vérification de la connexion, sans intérêt pour les contrats
            return
        self.journal.append((sql, params))

    def fetchall(self):
        return self.lots.pop(0)

    def fetchone(self):
        return self.lots.pop(0)


class _Connexion:
    def __init__(self, journal, lots):
        self.journal, self.lots = journal, lots

    def cursor(self, **_):
        return _Curseur(self.journal, self.lots)

    def commit(self):
        pass


class _Pool:
    def __init__(self, lots):
        self.journal, self.lots = [], lots

    def getconn(self):
        return _Connexion(self.journal, self.lots)

    def putconn(self, _):
        pass


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setitem(os.environ, "DATABASE_URL", "postgresql://factice")
    spec = importlib.util.spec_from_file_location("graph_api_test", SOURCE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    noeud = {
        "id": "a", "compartment": "savoirs", "type": "semantic", "importance": 0.8,
        "confidence": 1.0, "reward": 0.0, "access_count": 3,
        "created_at": datetime(2026, 12, 1, tzinfo=UTC), "project": None, "excerpt": "extrait",
    }
    module._pool = _Pool([[noeud], []])
    # sans `with` : l'évènement de démarrage (vraie connexion) n'est pas déclenché
    return module, TestClient(module.app)


def test_aucun_cors_meme_pour_une_origine_etrangere(api):
    _, client = api
    r = client.get("/v1/graph/brain/master", headers={"Origin": "https://exemple.invalid"})
    assert r.status_code == 200
    assert "access-control-allow-origin" not in r.headers


def test_le_graphe_n_embarque_pas_le_texte_complet(api):
    module, client = api
    noeud = client.get("/v1/graph/brain/master").json()["nodes"][0]
    assert noeud["x"] == "extrait"
    assert "content" not in noeud
    assert "AS content" not in module._pool.journal[0][0]


def test_limite_par_defaut_au_dessus_du_plus_gros_cerveau(api):
    module, client = api
    client.get("/v1/graph/brain/master")
    assert module._pool.journal[0][1][-1] >= 4000


def _sql(module, i=0):
    return " ".join(module._pool.journal[i][0].split())


def test_postgres_refuse_lui_meme_les_ecritures_et_coupe_les_requetes_longues(api, monkeypatch):
    module, _ = api
    recu = {}

    def faux_pool(mini, maxi, dsn, **options):
        recu.update(maxi=maxi, dsn=dsn, **options)
        return object()

    monkeypatch.setattr(module.pg_pool, "ThreadedConnectionPool", faux_pool)
    module._startup()
    assert "default_transaction_read_only=on" in recu["options"]
    assert "statement_timeout=15000" in recu["options"]
    assert recu["maxi"] == module.CONNEXIONS == 4


def test_base_indisponible_repond_503(api):
    module, client = api
    module._pool = None
    assert client.get("/v1/graph/overview").status_code == 503


def test_limite_du_graphe_bornee_entre_1_et_10000(api):
    module, client = api
    for limite in (0, -1, 10001):
        assert client.get(f"/v1/graph/brain/master?limit={limite}").status_code == 422
    assert client.get("/v1/graph/brain/master?limit=10000").status_code == 200
    assert module._pool.journal[0][1][-1] == 10000


def test_limite_de_recherche_bornee_entre_1_et_100(api):
    module, client = api
    for limite in (0, -1, 101):
        assert client.get(f"/v1/graph/search?q=abc&limit={limite}").status_code == 422
    module._pool.lots[:] = [[]]
    assert client.get("/v1/graph/search?q=abc&limit=100").status_code == 200
    assert module._pool.journal[0][1][-1] == 100


def test_identifiant_de_souvenir_invalide_est_refuse_avant_la_base(api):
    module, client = api
    assert client.get("/v1/graph/memory/pas-un-uuid").status_code == 422
    assert module._pool.journal == []


def test_souvenir_inconnu_repond_404(api):
    module, client = api
    module._pool.lots[:] = [None]
    r = client.get("/v1/graph/memory/11111111-1111-1111-1111-111111111111")
    assert r.status_code == 404


def test_detail_du_souvenir_lit_des_colonnes_explicites_et_la_seule_source(api):
    module, client = api
    ligne = {
        "id": "11111111-1111-1111-1111-111111111111", "agent_id": "master", "compartment": "savoirs",
        "type": "semantic", "status": "active", "content": "texte complet", "importance": 0.8,
        "confidence": 1.0, "reward": 0.0, "access_count": 3, "project": None,
        "created_at": datetime(2026, 12, 1, tzinfo=UTC), "last_accessed_at": datetime(2026, 12, 2, tzinfo=UTC),
        "provenance": "event",
    }
    module._pool.lots[:] = [ligne, []]
    r = client.get("/v1/graph/memory/11111111-1111-1111-1111-111111111111")
    assert r.status_code == 200
    assert r.json()["memory"]["content"] == "texte complet"
    assert r.json()["memory"]["last_accessed_at"].startswith("2026-12-02")
    requete = _sql(module, 0)
    assert "SELECT *" not in requete
    # de la provenance, seule la source affichée sort : ni les sujets, ni les indices d'une croyance
    assert requete.count("provenance") == 2 and "provenance->>'source' AS provenance" in requete
    assert r.json()["memory"]["provenance"] == "event"
    assert "embedding" not in requete


def test_liens_du_detail_filtres_par_tenant_et_statut_actif(api):
    module, client = api
    module._pool.lots[:] = [
        {"id": "x", "created_at": datetime(2026, 12, 1, tzinfo=UTC)},
        [],
    ]
    client.get("/v1/graph/memory/11111111-1111-1111-1111-111111111111")
    requete = _sql(module, 1)
    assert "m.tenant_id = %s" in requete
    assert "m.status = 'active'" in requete
    assert module._pool.journal[1][1][-1] == module.TENANT


def test_importance_d_un_cerveau_est_la_moyenne_ponderee_par_compartiment(api):
    module, client = api
    t = datetime(2026, 12, 1, tzinfo=UTC)
    module._pool.lots[:] = [
        [
            {"agent_id": "master", "compartment": "savoirs", "n": 3, "importance": 0.9, "last_write": t},
            {"agent_id": "master", "compartment": "alertes", "n": 1, "importance": 0.1, "last_write": t},
        ],
        {"edges": 0, "entangled": 0},
        {"total": 4, "agents": 1},
    ]
    brain = client.get("/v1/graph/overview").json()["brains"][0]
    assert brain["total"] == 4
    assert brain["importance"] == 0.7  # (3 x 0,9 + 1 x 0,1) / 4, et non 0,1 : la dernière ligne lue


def test_au_dela_des_places_du_pool_une_demande_attend_puis_aboutit(api):
    module, _ = api
    places = module.CONNEXIONS
    tenues, liberer, entrees = threading.Semaphore(0), threading.Event(), []

    def occuper():
        with module._conn():
            entrees.append(1)
            tenues.release()
            liberer.wait(5)

    occupants = [threading.Thread(target=occuper) for _ in range(places)]
    for t in occupants:
        t.start()
    for _ in range(places):
        assert tenues.acquire(timeout=5)

    attendu = threading.Event()

    def demandeur():
        with module._conn():
            entrees.append(2)
        attendu.set()

    dernier = threading.Thread(target=demandeur)
    dernier.start()
    # toutes les places sont prises : la demande en trop attend, sans erreur
    assert not attendu.wait(0.3)
    assert 2 not in entrees
    liberer.set()
    assert attendu.wait(5)
    for t in (*occupants, dernier):
        t.join(5)
    assert entrees.count(2) == 1


class _ConnexionMorte:
    def cursor(self, **_):
        raise OperationalError("server closed the connection unexpectedly")


class _PoolApresPanne(_Pool):
    """Pool qui rend d'abord des connexions mortes, comme après un redémarrage de Postgres."""

    def __init__(self, lots, mortes):
        super().__init__(lots)
        self.mortes, self.jetees = mortes, 0

    def getconn(self):
        if self.mortes:
            self.mortes -= 1
            return _ConnexionMorte()
        return super().getconn()

    def putconn(self, _, close=False):
        self.jetees += close


def test_les_connexions_mortes_sont_jetees_sans_erreur_pour_le_joueur(api):
    module, client = api
    module._pool = _PoolApresPanne([], mortes=module.CONNEXIONS)
    assert client.get("/health").status_code == 200
    assert module._pool.jetees == module.CONNEXIONS


def test_postgres_injoignable_repond_503_et_libere_la_place(api, monkeypatch):
    module, client = api

    def refuse():
        raise OperationalError("the database system is not yet accepting connections")

    monkeypatch.setattr(module._pool, "getconn", refuse)
    # plus d'essais que de places : une place perdue bloquerait la dernière demande
    for _ in range(module.CONNEXIONS + 1):
        assert client.get("/health").status_code == 503
