"""Genera un DOCX da riga di comando, senza avviare il server.

    python -m app.formati compilazione.json uscita.docx

Scrive solo il file di uscita indicato; non legge né scrive nell'archivio di Appunti.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .generazione_docx import genera_docx
from .libreria import libreria_predefinita
from .modello import Compilazione, CompilazioneNonValida, verifica


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    sorgente, uscita = Path(argv[0]), Path(argv[1])
    comp = Compilazione.model_validate(json.loads(sorgente.read_text(encoding="utf-8")))
    formato = libreria_predefinita().get(comp.formato_id)
    if formato is None:
        print(f"Format non trovato: {comp.formato_id}", file=sys.stderr)
        return 1
    try:
        avvisi = verifica(formato, comp)
    except CompilazioneNonValida as e:
        for errore in e.errori:
            print(f"Errore: {errore}", file=sys.stderr)
        return 1
    if uscita.exists():
        print(f"Il file {uscita} esiste già: scegli un altro nome.", file=sys.stderr)
        return 1
    uscita.write_bytes(genera_docx(formato, comp))
    for avviso in avvisi:
        print(f"Avviso: {avviso}")
    print(f"Creato {uscita}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
