from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from documenti_finti import crea_docx, crea_pdf  # noqa: E402


@pytest.fixture()
def radice(tmp_path: Path) -> Path:
    """Crea una radice di Appunti sintetica, senza dati reali."""
    r = tmp_path / "appunti"
    (r / "Grest 2026").mkdir(parents=True)
    (r / "Grest 2026" / "riunione.md").write_text("# Riunione animatori\nDecisioni prese.", encoding="utf-8")
    (r / "Grest 2026" / "trascrizione.txt").write_text("Testo trascritto.", encoding="utf-8")
    (r / "Grest 2026" / "verbale.docx").write_bytes(
        crea_docx(
            [
                ("Heading1", "Verbale riunione animatori"),
                "Presenti: coordinatore e animatori (nomi di fantasia).",
                ("elenco", "Scelta del tema della settimana"),
                [["Attività", "Responsabile"], ["Caccia al tesoro", "Animatore A"]],
            ]
        )
    )
    (r / "Grest 2026" / "programma.pdf").write_bytes(
        crea_pdf([["Programma del Grest", "Lunedì: accoglienza e giochi"], ["Martedì: uscita al parco"]])
    )
    (r / "Documenti").mkdir()
    (r / "Documenti" / "scansione.pdf").write_bytes(crea_pdf([[]]))
    (r / "Documenti" / "danneggiato.docx").write_bytes(b"PK\x03\x04finto")
    (r / "Documenti" / "danneggiato.pdf").write_bytes(b"%PDF-1.4 non proprio")
    (r / "Documenti" / "vecchio.doc").write_bytes(b"\xd0\xcf\x11\xe0finto")
    (r / "Doposcuola").mkdir()
    (r / ".nascosta").mkdir()
    (r / ".nascosta" / "segreto.txt").write_text("non visibile", encoding="utf-8")
    (r / "note.md").write_text("Nota in radice", encoding="utf-8")
    fuori = tmp_path / "fuori.txt"
    fuori.write_text("fuori dalla radice", encoding="utf-8")
    (r / "collegamento.txt").symlink_to(fuori)
    return r
