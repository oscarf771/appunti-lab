"""Libreria dei format predefiniti (file JSON in ``predefiniti/``)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .modello import Formato

CARTELLA_PREDEFINITI = Path(__file__).resolve().parent / "predefiniti"


def carica_cartella(cartella: Path) -> dict[str, Formato]:
    formati: dict[str, Formato] = {}
    for file in sorted(cartella.glob("*.json")):
        formato = Formato.model_validate(json.loads(file.read_text(encoding="utf-8")))
        if formato.id in formati:
            raise ValueError(f"format duplicato: '{formato.id}' ({file.name})")
        formati[formato.id] = formato
    return formati


@lru_cache(maxsize=1)
def libreria_predefinita() -> dict[str, Formato]:
    return carica_cartella(CARTELLA_PREDEFINITI)
