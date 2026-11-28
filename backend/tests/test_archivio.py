from __future__ import annotations

import hashlib
from pathlib import Path

import pytest

from app.archivio import (
    ArchivioAppunti,
    FileTroppoGrande,
    NonTrovato,
    PercorsoNonValido,
    TipoNonSupportato,
)


def _impronta(radice: Path) -> dict[str, str]:
    return {
        p.relative_to(radice).as_posix(): (hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else "dir")
        for p in sorted(radice.rglob("*"))
        if not p.is_symlink()
    }


def test_elenca_radice_cartelle_prima(radice: Path) -> None:
    voci = ArchivioAppunti(radice).elenca()
    nomi = [v.nome for v in voci]
    assert nomi == ["Documenti", "Doposcuola", "Grest 2026", "note.md"]
    assert voci[0].tipo == "cartella"


def test_nasconde_file_nascosti_e_link_esterni(radice: Path) -> None:
    nomi = [v.nome for v in ArchivioAppunti(radice).elenca()]
    assert ".nascosta" not in nomi
    assert "collegamento.txt" not in nomi


def test_elenca_sottocartella_con_categorie(radice: Path) -> None:
    voci = {v.nome: v for v in ArchivioAppunti(radice).elenca("Grest 2026")}
    assert voci["riunione.md"].categoria == "testo"
    assert voci["verbale.docx"].categoria == "documento"
    assert voci["riunione.md"].percorso == "Grest 2026/riunione.md"


def test_leggi_testo(radice: Path) -> None:
    c = ArchivioAppunti(radice).leggi_testo("Grest 2026/riunione.md")
    assert c.testo.startswith("# Riunione animatori")


@pytest.mark.parametrize("percorso", ["../fuori.txt", "/etc/passwd", "Grest 2026/../../fuori.txt", "collegamento.txt", ".nascosta/segreto.txt"])
def test_blocca_uscita_dalla_radice(radice: Path, percorso: str) -> None:
    with pytest.raises(PercorsoNonValido):
        ArchivioAppunti(radice).leggi_testo(percorso)


def test_non_trovato(radice: Path) -> None:
    with pytest.raises(NonTrovato):
        ArchivioAppunti(radice).elenca("Inesistente")


def test_formati_senza_estrazione(radice: Path) -> None:
    with pytest.raises(TipoNonSupportato):
        ArchivioAppunti(radice).leggi_testo("Documenti/vecchio.doc")


def test_limite_dimensione(radice: Path) -> None:
    with pytest.raises(FileTroppoGrande):
        ArchivioAppunti(radice, max_byte_lettura=5).leggi_testo("note.md")


def test_non_modifica_mai_i_file(radice: Path) -> None:
    prima = _impronta(radice)
    a = ArchivioAppunti(radice)
    a.elenca()
    a.elenca("Grest 2026")
    a.leggi_testo("note.md")
    a.leggi_testo("Grest 2026/trascrizione.txt")
    a.leggi_testo("Grest 2026/verbale.docx")
    a.leggi_testo("Grest 2026/programma.pdf")
    a.leggi_testo("Documenti/scansione.pdf")
    assert _impronta(radice) == prima


def test_funziona_su_radice_in_sola_lettura(radice: Path) -> None:
    for p in [radice, *radice.rglob("*")]:
        if not p.is_symlink():
            p.chmod(0o555 if p.is_dir() else 0o444)
    try:
        a = ArchivioAppunti(radice)
        assert a.elenca("Grest 2026")
        assert a.leggi_testo("note.md").testo == "Nota in radice"
        assert "Verbale" in a.leggi_testo("Grest 2026/verbale.docx").testo
        assert "Programma" in a.leggi_testo("Grest 2026/programma.pdf").testo
    finally:
        for p in [radice, *radice.rglob("*")]:
            if not p.is_symlink():
                p.chmod(0o755 if p.is_dir() else 0o644)
