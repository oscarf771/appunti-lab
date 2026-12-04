"""API dei format: consultazione, calcolo del quadro economico, generazione DOCX.

Le richieste POST non modificano l’archivio. La conversione in PDF usa file
temporanei. La proposta per la comunità usa un modello Infomaniak.
"""

from __future__ import annotations

from base64 import b64encode
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

from ..estrazione import DocumentoIlleggibile, estrai, formato_estraibile

from .generazione_docx import genera_docx
from .generazione_pdf import ConversionePDFNonRiuscita, crea_anteprima
from .libreria import libreria_predefinita
from .modello import Compilazione, CompilazioneNonValida, DatiQuadro, Formato, verifica
from .proposta_comunita import MaterialeProgetto, PropostaNonDisponibile, proponi_comunita
from .quadro_economico import RisultatoQuadro, calcola

MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

router = APIRouter(prefix="/api/formati", tags=["format"])


def _formato(formato_id: str) -> Formato:
    formato = libreria_predefinita().get(formato_id)
    if formato is None:
        raise HTTPException(404, "Format non trovato.")
    return formato


def _compilazione(formato: Formato, comp: Compilazione) -> list[str]:
    try:
        return verifica(formato, comp)
    except CompilazioneNonValida as e:
        raise HTTPException(422, {"errori": e.errori}) from e


@router.get("")
def elenca_formati() -> dict:
    return {
        "formati": [
            {
                "id": f.id,
                "nome": f.nome,
                "descrizione": f.descrizione,
                "tipologia": f.tipologia,
                "riservatezza": f.riservatezza,
                "ente": f.ente,
                "versione": f.versione,
            }
            for f in libreria_predefinita().values()
        ]
    }


@router.post("/fonti/estrai")
async def estrai_fonte(nome: str, richiesta: Request) -> JSONResponse:
    documento = formato_estraibile(nome)
    if not documento and Path(nome).suffix.lower() not in {".txt", ".md", ".csv"}:
        raise HTTPException(415, "Scegli un PDF, DOCX, TXT, MD o CSV.")
    dati = bytearray()
    async for blocco in richiesta.stream():
        if len(dati) + len(blocco) > 25 * 1024 * 1024:
            raise HTTPException(413, "Il documento supera 25 MB.")
        dati.extend(blocco)
    try:
        if documento:
            risultato = await run_in_threadpool(estrai, nome, bytes(dati))
            testo, avvisi = risultato.testo, risultato.avvisi
        else:
            testo, avvisi = dati.decode("utf-8-sig"), []
    except (DocumentoIlleggibile, UnicodeDecodeError) as errore:
        raise HTTPException(422, "Impossibile estrarre il testo da questo documento.") from errore
    return JSONResponse({"testo": testo, "avvisi": avvisi}, headers={"Cache-Control": "no-store"})


@router.post("/progetto_comunita/proposta")
def proposta_comunita(materiale: MaterialeProgetto) -> JSONResponse:
    try:
        proposta = proponi_comunita(materiale)
    except PropostaNonDisponibile as errore:
        raise HTTPException(503, str(errore)) from errore
    return JSONResponse(proposta, headers={"Cache-Control": "no-store"})


@router.get("/{formato_id}")
def dettaglio_formato(formato_id: str) -> Formato:
    return _formato(formato_id)


@router.post("/{formato_id}/quadro-economico")
def calcola_quadro(formato_id: str, dati: DatiQuadro) -> RisultatoQuadro:
    formato = _formato(formato_id)
    parametri = formato.quadro()
    if parametri is None:
        raise HTTPException(422, "Questo format non ha un quadro economico.")
    return calcola(dati, parametri)


@router.post("/{formato_id}/verifica")
def verifica_compilazione(formato_id: str, comp: Compilazione) -> dict:
    return {"avvisi": _compilazione(_formato(formato_id), comp)}


@router.post(
    "/{formato_id}/docx",
    response_class=Response,
    responses={
        200: {"content": {MIME_DOCX: {}}, "description": "Il documento Word generato (byte del file DOCX)."},
        422: {"description": "Compilazione non valida: `detail.errori` elenca i problemi."},
    },
)
def scarica_docx(formato_id: str, comp: Compilazione) -> Response:
    formato = _formato(formato_id)
    _compilazione(formato, comp)
    dati = genera_docx(formato, comp)
    # Nome del file neutro: mai nomi di persone ricavati dai campi.
    return Response(
        dati,
        media_type=MIME_DOCX,
        headers={"Cache-Control": "no-store", "Content-Disposition": f'attachment; filename="{formato.id}.docx"'},
    )


@router.post("/{formato_id}/anteprima")
def anteprima_pdf(formato_id: str, comp: Compilazione) -> Response:
    formato = _formato(formato_id)
    _compilazione(formato, comp)
    try:
        pdf, pagine = crea_anteprima(genera_docx(formato, comp))
    except ConversionePDFNonRiuscita as errore:
        raise HTTPException(503, str(errore)) from errore
    return JSONResponse(
        {"pdf": b64encode(pdf).decode("ascii"), "pagine": [b64encode(p).decode("ascii") for p in pagine]},
        headers={"Cache-Control": "no-store"},
    )
