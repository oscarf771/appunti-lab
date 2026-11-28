"""Rigenera i documenti DOCX e PDF fittizi di ``archivio-demo``.

Uso (dalla radice del repository): python esempi/genera_documenti_demo.py
Tutti i contenuti sono inventati: nessun dato reale di persone o minori.
"""

from __future__ import annotations

import sys
from pathlib import Path

QUI = Path(__file__).resolve().parent
sys.path.insert(0, str(QUI.parent / "backend" / "tests"))

from documenti_finti import crea_docx, crea_pdf  # noqa: E402

DEMO = QUI / "archivio-demo"

(DEMO / "Grest 2026" / "verbale-animatori.docx").write_bytes(
    crea_docx(
        [
            ("Heading1", "Grest 2026 — verbale riunione animatori"),
            "Data: 12 marzo 2026. Presenti: coordinatore e 10 animatori (nomi di fantasia).",
            ("Heading2", "Decisioni"),
            ("elenco", "Tema confermato: \"Ponti\"."),
            ("elenco", "Ogni settimana si chiude con una festa aperta alle famiglie."),
            ("elenco", "Formazione animatori in due sabati di maggio."),
            ("Heading2", "Suddivisione dei laboratori"),
            [
                ["Laboratorio", "Fascia d'età", "Referente"],
                ["Costruzioni", "9-11", "Animatore A"],
                ["Teatro", "12-14", "Animatore B"],
                ["Giochi d'acqua", "6-8", "Animatore C"],
            ],
            "Prossimo incontro: verifica del budget materiali.",
        ]
    )
)

(DEMO / "Doposcuola 2025" / "programma-doposcuola.pdf").write_bytes(
    crea_pdf(
        [
            [
                "Doposcuola 2025 - programma del primo quadrimestre",
                "",
                "Obiettivi: sostegno nei compiti, autonomia nello studio, relazione tra pari.",
                "Giorni: lunedì, mercoledì e giovedì, dalle 14.30 alle 17.",
                "Gruppo: 18 ragazzi della scuola secondaria di primo grado.",
            ],
            [
                "Attività settimanali",
                "",
                "- Spazio compiti a piccoli gruppi",
                "- Laboratorio di metodo di studio (giovedì)",
                "- Merenda e gioco libero",
                "",
                "Verifica con le famiglie a fine gennaio.",
            ],
        ]
    )
)
print("Documenti demo rigenerati in", DEMO)
