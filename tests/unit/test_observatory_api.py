"""Contrats du BFF de l'Observatoire : même origine seulement, graphe léger, aucun plafond discret."""
import importlib.util
import os
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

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
        self.journal.append((sql, params))

    def fetchall(self):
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
