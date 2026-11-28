from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture()
def radice(tmp_path: Path) -> Path:
    """Crea una radice di Appunti sintetica, senza dati reali."""
    r = tmp_path / "appunti"
    (r / "Grest 2026").mkdir(parents=True)
    (r / "Grest 2026" / "riunione.md").write_text("# Riunione animatori\nDecisioni prese.", encoding="utf-8")
    (r / "Grest 2026" / "trascrizione.txt").write_text("Testo trascritto.", encoding="utf-8")
    (r / "Grest 2026" / "verbale.docx").write_bytes(b"PK\x03\x04finto")
    (r / "Doposcuola").mkdir()
    (r / ".nascosta").mkdir()
    (r / ".nascosta" / "segreto.txt").write_text("non visibile", encoding="utf-8")
    (r / "note.md").write_text("Nota in radice", encoding="utf-8")
    fuori = tmp_path / "fuori.txt"
    fuori.write_text("fuori dalla radice", encoding="utf-8")
    (r / "collegamento.txt").symlink_to(fuori)
    return r
