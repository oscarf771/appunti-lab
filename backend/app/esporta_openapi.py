"""Esporta il contratto delle API in ``docs/api/``.

Scrive lo schema OpenAPI (``openapi.json``) e alcune risposte di esempio calcolate dal
backend vero con **dati inventati** (``esempi/*.json``), utili a chi costruisce
l'interfaccia senza poter avviare il server.

Serve a chi costruisce l'interfaccia (anche con un'altra AI) senza avviare il server.
Uso, dalla cartella ``backend/``::

    .venv/bin/python -m app.esporta_openapi            # rigenera il file
    .venv/bin/python -m app.esporta_openapi --controlla # esce con 1 se il file non è aggiornato

Il test ``tests/test_openapi.py`` fa lo stesso controllo in CI.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .config import Impostazioni
from .main import crea_app

RADICE = Path(__file__).resolve().parents[2]
CARTELLA_API = RADICE / "docs" / "api"
FILE_OPENAPI = CARTELLA_API / "openapi.json"
ESEMPIO_COMUNITA = RADICE / "esempi" / "formati" / "educativo-limited-edition-2026.json"


def _json(dati: object) -> str:
    return json.dumps(dati, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def schema_openapi() -> str:
    # Impostazioni neutre: lo schema non dipende dalla cartella di Appunti né dal frontend.
    imp = Impostazioni(radice_appunti=Path("/data/appunti"), max_byte_lettura=1, cartella_frontend=None)
    return _json(crea_app(imp).openapi())


def risposte_di_esempio() -> dict[str, str]:
    """Risposte delle API dei format, calcolate con le stesse funzioni usate dal server."""
    from .formati.api import calcola_quadro, dettaglio_formato, elenca_formati
    from .formati.modello import Compilazione

    file = {"esempi/GET-formati.json": _json(elenca_formati())}
    for f in elenca_formati()["formati"]:
        file[f"esempi/GET-formati-{f['id']}.json"] = _json(dettaglio_formato(f["id"]).model_dump(mode="json"))
    comp = Compilazione.model_validate_json(ESEMPIO_COMUNITA.read_text(encoding="utf-8"))
    assert comp.quadro_economico is not None
    file["esempi/POST-formati-progetto_comunita-quadro-economico.json"] = _json(
        calcola_quadro(comp.formato_id, comp.quadro_economico).model_dump(mode="json")
    )
    return file


def tutti_i_file() -> dict[Path, str]:
    file = {FILE_OPENAPI: schema_openapi()}
    file.update({CARTELLA_API / nome: testo for nome, testo in risposte_di_esempio().items()})
    return file


def main(argomenti: list[str]) -> int:
    file = tutti_i_file()
    if "--controlla" in argomenti:
        vecchi = [p for p, t in file.items() if not p.is_file() or p.read_text(encoding="utf-8") != t]
        for p in vecchi:
            print(f"{p.relative_to(RADICE)} non è aggiornato: rigeneralo con `python -m app.esporta_openapi`.")
        if not vecchi:
            print("Contratto delle API aggiornato.")
        return 1 if vecchi else 0
    for percorso, testo in file.items():
        percorso.parent.mkdir(parents=True, exist_ok=True)
        percorso.write_text(testo, encoding="utf-8")
        print(f"Scritto {percorso.relative_to(RADICE)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
