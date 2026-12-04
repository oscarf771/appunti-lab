"""Il contratto delle API in docs/api/ deve restare allineato al codice."""

import json

from app.esporta_openapi import RADICE, schema_openapi, tutti_i_file


def test_contratto_salvato_aggiornato():
    for percorso, testo in tutti_i_file().items():
        nome = percorso.relative_to(RADICE)
        assert percorso.is_file(), f"manca {nome}: esegui python -m app.esporta_openapi"
        assert percorso.read_text(encoding="utf-8") == testo, f"{nome} non è aggiornato: esegui python -m app.esporta_openapi"


def test_schema_contiene_le_api_dei_format():
    percorsi = json.loads(schema_openapi())["paths"]
    for p in ("/api/formati", "/api/formati/{formato_id}", "/api/formati/{formato_id}/quadro-economico",
              "/api/formati/{formato_id}/verifica", "/api/formati/{formato_id}/docx", "/api/archivio"):
        assert p in percorsi


def test_esempio_del_quadro_riproduce_il_totale():
    quadro = next(t for p, t in tutti_i_file().items() if p.name.endswith("quadro-economico.json"))
    dati = json.loads(quadro)
    assert dati["totale"] == "15166.44"
    assert dati["disponibilita"] == "0.00"
