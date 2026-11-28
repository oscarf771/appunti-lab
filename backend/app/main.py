"""Applicazione FastAPI di Appunti Lab."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .archivio import (
    ArchivioLocale,
    DocumentoNonLeggibile,
    FileTroppoGrande,
    NonTrovato,
    PercorsoNonValido,
    SorgenteArchivio,
    TipoNonSupportato,
)
from .config import Impostazioni, carica_impostazioni
from .formati.api import router as router_formati


def crea_app(impostazioni: Impostazioni | None = None, sorgente: SorgenteArchivio | None = None) -> FastAPI:
    imp = impostazioni or carica_impostazioni()
    archivio: SorgenteArchivio = sorgente or ArchivioLocale(
        imp.radice_appunti, imp.max_byte_lettura, imp.max_byte_documento
    )
    app = FastAPI(title="Appunti Lab", version=__version__)

    def _errore(e: Exception) -> HTTPException:
        if isinstance(e, NonTrovato):
            return HTTPException(404, str(e))
        if isinstance(e, FileTroppoGrande):
            return HTTPException(413, str(e))
        if isinstance(e, TipoNonSupportato):
            return HTTPException(415, str(e))
        if isinstance(e, DocumentoNonLeggibile):
            return HTTPException(422, str(e))
        if isinstance(e, PercorsoNonValido):
            return HTTPException(400, str(e))
        raise e

    @app.get("/api/salute")
    def salute() -> dict:
        return {"stato": "ok", "versione": __version__, "archivio_disponibile": archivio.disponibile()}

    @app.get("/api/archivio")
    def elenca(percorso: str = Query("", description="Cartella relativa alla radice di Appunti")) -> dict:
        if not archivio.disponibile():
            raise HTTPException(503, "La cartella di Appunti non è montata.")
        try:
            voci = archivio.elenca(percorso)
        except Exception as e:  # noqa: BLE001
            raise _errore(e) from e
        return {"percorso": percorso.strip("/"), "voci": [asdict(v) for v in voci]}

    @app.get("/api/archivio/file")
    def leggi(percorso: str = Query(..., description="File relativo alla radice di Appunti")) -> dict:
        if not archivio.disponibile():
            raise HTTPException(503, "La cartella di Appunti non è montata.")
        try:
            contenuto = archivio.leggi_testo(percorso)
        except Exception as e:  # noqa: BLE001
            raise _errore(e) from e
        return asdict(contenuto)

    app.include_router(router_formati)

    # Frontend compilato servito dallo stesso container (facoltativo).
    if imp.cartella_frontend and imp.cartella_frontend.is_dir():
        cartella = imp.cartella_frontend
        app.mount("/assets", StaticFiles(directory=cartella / "assets"), name="assets")

        @app.get("/{resto:path}", include_in_schema=False)
        def spa(resto: str) -> FileResponse:
            if resto.startswith("api/"):
                raise HTTPException(404, "Risorsa non trovata.")
            return FileResponse(cartella / "index.html")

    return app


app = crea_app()
