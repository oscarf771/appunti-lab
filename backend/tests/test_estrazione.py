from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest

from app import estrazione
from app.archivio import ArchivioLocale, DocumentoNonLeggibile, FileTroppoGrande
from app.estrazione import SEPARATORE_PAGINA, DocumentoIlleggibile, estrai, estrai_docx, estrai_pdf
from documenti_finti import crea_docx, crea_pdf


def test_docx_paragrafi_titoli_elenchi_e_tabelle() -> None:
    dati = crea_docx(
        [
            ("Title", "Progetto doposcuola"),
            ("Heading2", "Obiettivi"),
            ("elenco", "Sostenere i compiti"),
            ("elenco", "Favorire la relazione"),
            "Paragrafo con accenti: attività, perché, città.",
            [["Giorno", "Attività"], ["Lunedì", "Compiti"]],
        ]
    )
    e = estrai_docx(dati)
    assert e.formato == "docx"
    assert e.testo.splitlines() == [
        "# Progetto doposcuola",
        "",
        "## Obiettivi",
        "• Sostenere i compiti",
        "• Favorire la relazione",
        "Paragrafo con accenti: attività, perché, città.",
        "Giorno | Attività",
        "Lunedì | Compiti",
    ]
    assert e.avvisi == []


def test_docx_vuoto_ha_avviso() -> None:
    assert estrai_docx(crea_docx([])).avvisi == ["Il documento non contiene testo."]


@pytest.mark.parametrize("dati", [b"non uno zip", b"PK\x03\x04finto"])
def test_docx_danneggiato(dati: bytes) -> None:
    with pytest.raises(DocumentoIlleggibile):
        estrai_docx(dati)


def test_docx_senza_documento_word() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("altro.txt", "ciao")
    with pytest.raises(DocumentoIlleggibile, match="word/document.xml"):
        estrai_docx(buf.getvalue())


def test_docx_rifiuta_entita_xml() -> None:
    """Un DOCX con entità XML (attacco "billion laughs" o XXE) viene rifiutato."""
    xml = (
        '<?xml version="1.0"?><!DOCTYPE d [<!ENTITY a "aaaa">]>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body><w:p><w:r><w:t>&a;</w:t></w:r></w:p></w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    with pytest.raises(DocumentoIlleggibile):
        estrai_docx(buf.getvalue())


def test_docx_troppo_grande_da_decomprimere(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(estrazione, "MAX_BYTE_XML_DOCX", 100)
    with pytest.raises(DocumentoIlleggibile, match="troppo grande"):
        estrai_docx(crea_docx(["x" * 500]))


def test_pdf_pagine_separate() -> None:
    e = estrai_pdf(crea_pdf([["Prima pagina", "Attività di gruppo"], ["Seconda pagina"]]))
    assert e.formato == "pdf"
    assert e.pagine == 2
    prima, seconda = e.testo.split(SEPARATORE_PAGINA)
    assert "Prima pagina" in prima and "Attività di gruppo" in prima
    assert "Seconda pagina" in seconda
    assert e.avvisi == []


def test_pdf_scansionato_avvisa_ocr() -> None:
    e = estrai_pdf(crea_pdf([[], []]))
    assert e.pagine == 2
    assert e.testo.strip(SEPARATORE_PAGINA) == ""
    assert any("OCR" in a for a in e.avvisi)


def test_pdf_limite_pagine(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(estrazione, "MAX_PAGINE_PDF", 2)
    e = estrai_pdf(crea_pdf([["uno"], ["due"], ["tre"]]))
    assert e.pagine == 3
    assert "tre" not in e.testo
    assert "prime 2 pagine su 3" in e.avvisi[0]


def test_pdf_danneggiato() -> None:
    with pytest.raises(DocumentoIlleggibile):
        estrai_pdf(b"%PDF-1.4 non proprio")


def test_testo_troncato(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(estrazione, "MAX_CARATTERI_TESTO", 10)
    e = estrai("lungo.docx", crea_docx(["a" * 50]))
    assert e.testo == "a" * 10
    assert "troncato" in e.avvisi[-1]


def test_archivio_limite_documenti(radice: Path) -> None:
    with pytest.raises(FileTroppoGrande):
        ArchivioLocale(radice, max_byte_documento=10).leggi_testo("Grest 2026/verbale.docx")


def test_archivio_documento_danneggiato(radice: Path) -> None:
    with pytest.raises(DocumentoNonLeggibile):
        ArchivioLocale(radice).leggi_testo("Documenti/danneggiato.docx")


def test_estrazione_non_riceve_percorsi() -> None:
    """Le funzioni di estrazione lavorano solo su byte: non possono aprire né scrivere file."""
    import inspect

    sorgente = inspect.getsource(estrazione)
    for vietato in ("open(", "os.", "write", "unlink", "rename"):
        assert vietato not in sorgente.replace("# ", "")
