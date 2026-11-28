"""Libreria dei format predefiniti (file JSON in ``predefiniti/``)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .modello import Formato, ParteFissa

CARTELLA_PREDEFINITI = Path(__file__).resolve().parent / "predefiniti"
CARTELLA_IMMAGINI = Path(__file__).resolve().parent / "immagini"


def carica_cartella(cartella: Path) -> dict[str, Formato]:
    formati: dict[str, Formato] = {}
    for file in sorted(cartella.glob("*.json")):
        formato = Formato.model_validate(json.loads(file.read_text(encoding="utf-8")))
        for el in formato.elementi:
            if isinstance(el, ParteFissa) and el.immagine and not (CARTELLA_IMMAGINI / el.immagine).is_file():
                raise ValueError(f"immagine mancante per '{formato.id}': {el.immagine}")
        if formato.id in formati:
            raise ValueError(f"format duplicato: '{formato.id}' ({file.name})")
        formati[formato.id] = formato
    return formati


@lru_cache(maxsize=1)
def libreria_predefinita() -> dict[str, Formato]:
    return carica_cartella(CARTELLA_PREDEFINITI)
