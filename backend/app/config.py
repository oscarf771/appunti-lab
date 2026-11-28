"""Configurazione letta dalle variabili d'ambiente."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Impostazioni:
    # Cartella radice dei materiali prodotti da Appunti, montata in sola lettura.
    radice_appunti: Path
    # Dimensione massima (byte) di un file restituito come testo.
    max_byte_lettura: int
    # Cartella con il frontend compilato (facoltativa).
    cartella_frontend: Path | None
    # Dimensione massima (byte) di un documento DOCX o PDF da cui estrarre il testo.
    max_byte_documento: int = 25 * 1024 * 1024


def carica_impostazioni() -> Impostazioni:
    frontend = os.environ.get("APPUNTI_LAB_FRONTEND")
    return Impostazioni(
        radice_appunti=Path(os.environ.get("APPUNTI_ROOT", "/data/appunti")),
        max_byte_lettura=int(os.environ.get("APPUNTI_MAX_BYTE_LETTURA", str(2 * 1024 * 1024))),
        cartella_frontend=Path(frontend) if frontend else None,
        max_byte_documento=int(os.environ.get("APPUNTI_MAX_BYTE_DOCUMENTO", str(25 * 1024 * 1024))),
    )
