"""SynaptiQ Observatory — API lecture seule pour la vue graphique des cerveaux.

Tourne dans le conteneur `synaptiq-observatory-api` (image python:3.12-alpine),
accès Postgres direct, aucune écriture. Servi par l'edge Caddy web sur /v1/graph/*.
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from threading import BoundedSemaphore
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query
from psycopg2 import InterfaceError, OperationalError
from psycopg2 import pool as pg_pool
from psycopg2.extras import RealDictCursor

DATABASE_URL = os.environ["DATABASE_URL"]
TENANT = os.environ.get("SYNAPTIQ_TENANT", os.environ.get("SYNAPTIQ_TENANT_ID", "default"))

app = FastAPI(title="SynaptiQ Observatory", docs_url=None, redoc_url=None)
# Volontairement AUCUN CORS : le front est servi par la même origine (Caddy). L'ouvrir
# laisserait n'importe quel site visité depuis un appareil du tailnet lire la mémoire.

CONNEXIONS = 4
# Postgres refuse lui-même toute écriture venant d'ici, et coupe une requête qui s'éternise.
OPTIONS_PG = "-c default_transaction_read_only=on -c statement_timeout=15000"

_pool: pg_pool.ThreadedConnectionPool | None = None
# Le pool lève une erreur quand il est vide : au-delà de quatre demandes à la fois, on attend son tour.
_places = BoundedSemaphore(CONNEXIONS)


@app.on_event("startup")
def _startup() -> None:
    global _pool
    _pool = pg_pool.ThreadedConnectionPool(1, CONNEXIONS, DATABASE_URL, options=OPTIONS_PG)


def _connexion_vivante():
    """Connexion du pool vérifiée avant usage. Un redémarrage de Postgres laisse des connexions
    mortes dans le pool : on les jette, au lieu de faire échouer une demande pour chacune."""
    for _ in range(CONNEXIONS + 1):  # au pire tout le pool est mort, puis une connexion neuve
        try:
            c = _pool.getconn()
        except OperationalError as e:
            raise HTTPException(503, "base indisponible") from e
        try:
            with c.cursor() as cur:
                cur.execute("SELECT 1")
            return c
        except (OperationalError, InterfaceError):
            _pool.putconn(c, close=True)
    raise HTTPException(503, "base indisponible")


@contextmanager
def _conn():
    if _pool is None:
        raise HTTPException(503, "base indisponible")
    with _places:
        c = _connexion_vivante()
        try:
            yield c
            c.commit()
        finally:
            _pool.putconn(c)


@app.get("/health")
def health():
    with _conn() as c, c.cursor() as cur:
        cur.execute("SELECT 1")
    return {"status": "ok"}


@app.get("/v1/graph/overview")
def overview():
    """Cerveaux (agents), volumes par compartiment, santé du graphe."""
    with _conn() as c, c.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT agent_id, compartment, count(*) AS n,
                   avg(importance) AS importance, max(created_at) AS last_write
            FROM memories
            WHERE tenant_id = %s AND status = 'active'
            GROUP BY agent_id, compartment
            ORDER BY agent_id, n DESC
            """,
            (TENANT,),
        )
        rows = cur.fetchall()
        cur.execute(
            """
            SELECT count(*) AS edges,
                   count(*) FILTER (WHERE relation_type = 'entangled_with') AS entangled
            FROM relationships r
            JOIN memories m ON m.id = r.source_memory_id
            WHERE m.tenant_id = %s
            """,
            (TENANT,),
        )
        graph = cur.fetchone()
        cur.execute(
            "SELECT count(*) AS total, count(DISTINCT agent_id) AS agents FROM memories WHERE tenant_id = %s AND status = 'active'",
            (TENANT,),
        )
        totals = cur.fetchone()
    brains: dict = {}
    for r in rows:
        b = brains.setdefault(r["agent_id"], {"agent_id": r["agent_id"], "total": 0, "compartments": {}, "importance": 0.0, "last_write": None})
        b["compartments"][r["compartment"]] = r["n"]
        b["total"] += r["n"]
        b["importance"] += float(r["importance"] or 0.5) * r["n"]  # moyenne pondérée, divisée plus bas
        # Comparer des datetime entre eux ; convertir en ISO seulement à la fin.
        if r["last_write"] and (b["last_write"] is None or r["last_write"] > b["last_write"]):
            b["last_write"] = r["last_write"]
    for b in brains.values():
        b["importance"] = round(b["importance"] / b["total"], 3)
        if b["last_write"] is not None:
            b["last_write"] = b["last_write"].isoformat()
    return {
        "brains": sorted(brains.values(), key=lambda b: -b["total"]),
        "graph": dict(graph),
        "totals": dict(totals),
    }


@app.get("/v1/graph/brain/{agent_id}")
def brain(agent_id: str, limit: int = Query(4000, ge=1, le=10000)):
    """Nœuds (souvenirs résumés) + arêtes d'intrication pour un cerveau."""
    with _conn() as c, c.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT id, compartment, type, importance, confidence, reward,
                   access_count, created_at, project,
                   left(coalesce(summary, content), 240) AS excerpt
            FROM memories
            WHERE tenant_id = %s AND agent_id = %s AND status = 'active'
            ORDER BY importance DESC, created_at DESC
            LIMIT %s
            """,
            (TENANT, agent_id, limit),
        )
        nodes = cur.fetchall()
        ids = [str(n["id"]) for n in nodes]
        cur.execute(
            """
            SELECT r.source_memory_id AS s, r.target_memory_id AS t,
                   r.relation_type, r.weight
            FROM relationships r
            WHERE r.source_memory_id = ANY(%s::uuid[]) AND r.target_memory_id = ANY(%s::uuid[])
            """,
            (ids, ids),
        )
        edges = cur.fetchall()
    out_nodes = []
    for n in nodes:
        out_nodes.append(
            {
                "id": str(n["id"]),
                "c": n["compartment"],
                "t": n["type"],
                "i": round(float(n["importance"] or 0.5), 3),
                "f": round(float(n["confidence"] or 1.0), 3),
                "r": round(float(n["reward"] or 0.0), 3),
                "a": n["access_count"],
                "ts": n["created_at"].isoformat(),
                "p": n["project"],
                # le texte complet se lit à la demande via /v1/graph/memory/{id}
                "x": n["excerpt"],
            }
        )
    out_edges = [
        {"s": str(e["s"]), "t": str(e["t"]), "k": e["relation_type"], "w": round(float(e["weight"] or 1.0), 3)}
        for e in edges
    ]
    return {"agent_id": agent_id, "nodes": out_nodes, "edges": out_edges}


@app.get("/v1/graph/search")
def search(q: str = Query(..., min_length=2), agent_id: str | None = None, limit: int = Query(25, ge=1, le=100)):
    with _conn() as c, c.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT id, agent_id, compartment, importance,
                   left(coalesce(summary, content), 200) AS excerpt,
                   ts_rank(content_tsv, websearch_to_tsquery('french', %s)) AS rank
            FROM memories
            WHERE tenant_id = %s AND status = 'active'
              AND (%s::varchar IS NULL OR agent_id = %s)
              AND content_tsv @@ websearch_to_tsquery('french', %s)
            ORDER BY rank DESC, importance DESC
            LIMIT %s
            """,
            (q, TENANT, agent_id, agent_id, q, limit),
        )
        rows = cur.fetchall()
    return {
        "results": [
            {"id": str(r["id"]), "agent_id": r["agent_id"], "c": r["compartment"],
             "i": round(float(r["importance"] or 0.5), 3), "x": r["excerpt"]}
            for r in rows
        ]
    }


@app.get("/v1/graph/memory/{memory_id}")
def memory(memory_id: UUID):
    with _conn() as c, c.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT id, agent_id, compartment, type, status, content, importance, confidence, reward,
                   access_count, created_at, last_accessed_at, project, provenance->>'source' AS provenance
            FROM memories WHERE id = %s::uuid AND tenant_id = %s
            """,
            (str(memory_id), TENANT),
        )
        m = cur.fetchone()
        if not m:
            raise HTTPException(404, "souvenir introuvable")
        cur.execute(
            """
            SELECT r.target_memory_id AS id, r.relation_type, r.weight,
                   m.agent_id, m.compartment, left(coalesce(m.summary, m.content), 160) AS excerpt
            FROM relationships r JOIN memories m ON m.id = r.target_memory_id
            WHERE r.source_memory_id = %s::uuid AND m.tenant_id = %s AND m.status = 'active'
            ORDER BY r.weight DESC LIMIT 20
            """,
            (str(memory_id), TENANT),
        )
        links = cur.fetchall()
    for k, v in list(m.items()):
        if hasattr(v, "isoformat"):
            m[k] = v.isoformat()
    m["id"] = str(m["id"])
    return {
        "memory": m,
        "links": [
            {"id": str(lien["id"]), "k": lien["relation_type"], "w": float(lien["weight"] or 1.0),
             "agent_id": lien["agent_id"], "c": lien["compartment"], "x": lien["excerpt"]}
            for lien in links
        ],
    }


if __name__ == "__main__":
    import uvicorn
    # toutes les interfaces DU CONTENEUR : sans cela, l'edge Caddy ne pourrait pas joindre l'API
    uvicorn.run(app, host="0.0.0.0", port=8010, log_level="warning")  # noqa: S104
