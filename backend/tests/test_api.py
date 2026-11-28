from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Impostazioni
from app.main import crea_app


def _client(radice: Path) -> TestClient:
    return TestClient(crea_app(Impostazioni(radice_appunti=radice, max_byte_lettura=1024 * 1024, cartella_frontend=None)))


def test_salute(radice: Path) -> None:
    r = _client(radice).get("/api/salute")
    assert r.status_code == 200
    assert r.json()["archivio_disponibile"] is True


def test_elenca_api(radice: Path) -> None:
    r = _client(radice).get("/api/archivio", params={"percorso": "Grest 2026"})
    assert r.status_code == 200
    assert {v["nome"] for v in r.json()["voci"]} == {"riunione.md", "trascrizione.txt", "verbale.docx", "programma.pdf"}


def test_leggi_api(radice: Path) -> None:
    r = _client(radice).get("/api/archivio/file", params={"percorso": "note.md"})
    assert r.status_code == 200
    assert r.json()["testo"] == "Nota in radice"


def test_codici_errore(radice: Path) -> None:
    c = _client(radice)
    assert c.get("/api/archivio/file", params={"percorso": "../fuori.txt"}).status_code == 400
    assert c.get("/api/archivio", params={"percorso": "Manca"}).status_code == 404
    assert c.get("/api/archivio/file", params={"percorso": "Documenti/vecchio.doc"}).status_code == 415
    assert c.get("/api/archivio/file", params={"percorso": "Documenti/danneggiato.docx"}).status_code == 422
    assert c.get("/api/archivio/file", params={"percorso": "Documenti/danneggiato.pdf"}).status_code == 422


def test_leggi_docx_e_pdf_api(radice: Path) -> None:
    c = _client(radice)
    docx = c.get("/api/archivio/file", params={"percorso": "Grest 2026/verbale.docx"}).json()
    assert docx["formato"] == "docx"
    assert docx["testo"].startswith("# Verbale riunione animatori")
    pdf = c.get("/api/archivio/file", params={"percorso": "Grest 2026/programma.pdf"}).json()
    assert pdf["formato"] == "pdf"
    assert pdf["pagine"] == 2
    assert pdf["avvisi"] == []
    testo = c.get("/api/archivio/file", params={"percorso": "note.md"}).json()
    assert testo["formato"] == "testo" and testo["pagine"] is None


def test_archivio_non_montato(tmp_path: Path) -> None:
    r = _client(tmp_path / "assente").get("/api/archivio")
    assert r.status_code == 503


def test_nessun_metodo_di_scrittura(radice: Path) -> None:
    c = _client(radice)
    for metodo in ("post", "put", "patch", "delete"):
        assert getattr(c, metodo)("/api/archivio", params={"percorso": "note.md"}).status_code == 405


def test_sorgente_alternativa_tramite_interfaccia(radice: Path) -> None:
    """Le API funzionano con qualsiasi sorgente che rispetti SorgenteArchivio (es. futura Nextcloud)."""
    from app.archivio import ContenutoFile, SorgenteArchivio, Voce

    class SorgenteFinta:
        def disponibile(self) -> bool:
            return True

        def elenca(self, relativo: str = "") -> list[Voce]:
            return [Voce("remoto.md", "remoto.md", "file", "testo", 3, "")]

        def leggi_testo(self, relativo: str) -> ContenutoFile:
            return ContenutoFile("remoto.md", "remoto.md", 3, "", "ciao")

    assert isinstance(SorgenteFinta(), SorgenteArchivio)
    imp = Impostazioni(radice_appunti=radice, max_byte_lettura=1024, cartella_frontend=None)
    c = TestClient(crea_app(imp, sorgente=SorgenteFinta()))
    assert c.get("/api/archivio").json()["voci"][0]["nome"] == "remoto.md"
    assert c.get("/api/archivio/file", params={"percorso": "remoto.md"}).json()["testo"] == "ciao"
