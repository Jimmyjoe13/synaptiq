# SynaptiQ Worker & Sommeil (`apps/worker`)

Service asynchrone de consolidation mémorielle (`worker.py`) et tâche nocturne d'entretien (`sommeil.py`).

## Rôle de `worker.py`
- **Consommation Redis Streams** : lit le flux publié par `apps/relay/relay.py` (consumer group, ACK, reprises bornées et DLQ `synaptiq:events:dlq`).
- **Extraction structurée** : extrait faits, décisions, règles et alertes via LLM (`LLM_PROVIDER=opencode-go` avec rotation automatique des modèles `-free`, `lmstudio`, etc., ou fallback regex).
- **Embeddings & graphe Q-EM** : vérifie la cohérence du modèle d'embedding au démarrage (`EMBEDDING_COHERENCE_CHECK`), vectorise et tisse les liens `entangled_with`.

## Rôle de `sommeil.py` (`v0.5.0`)
Exécuté périodiquement (ou manuellement avec `--dry-run`) sans jamais supprimer physiquement de données :
1. Déduplication sémantique vers `archives` (le souvenir le mieux classé survit).
2. Consolidation LLM des épisodes anciens en souvenirs durables.
3. Oubli réversible des souvenirs jamais relus vers `archives` (jamais `reflexes` ni `croyances`).
4. Réparation du graphe des nœuds isolés et décroissance plastique des liens déjà renforcés (plancher `0,5`).

## Lancement local
```bash
python apps/worker/worker.py
python apps/worker/sommeil.py --dry-run
```

Références : [`docs/configuration.md`](../../docs/configuration.md) · [`docs/suivi/EXPLOITATION.md`](../../docs/suivi/EXPLOITATION.md)
