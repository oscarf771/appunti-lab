"""Estrazione del testo da documenti DOCX e PDF, senza mai toccare i file originali.

Le funzioni di questo modulo lavorano solo su **byte già letti in memoria**: non
ricevono percorsi e non aprono file, quindi non possono scrivere nell'archivio di
Appunti. L'estrazione è locale: nessun dato viene inviato a servizi esterni.
"""

from __future__ import annotations

import io
import logging
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

from defusedxml import ElementTree as ET  # protegge da entità XML malevole

# Separatore di pagina nel testo estratto dai PDF (carattere "form feed").
SEPARATORE_PAGINA = "\f"

# Limiti di sicurezza contro documenti anomali o "bombe" di compressione.
MAX_BYTE_XML_DOCX = 50 * 1024 * 1024
MAX_PAGINE_PDF = 500
MAX_CARATTERI_TESTO = 2_000_000

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

FORMATI_ESTRAIBILI = {".docx": "docx", ".pdf": "pdf"}


class DocumentoIlleggibile(Exception):
    """Il documento è danneggiato, protetto o non interpretabile."""


@dataclass(frozen=True)
class Estratto:
    testo: str
    formato: str  # "docx" | "pdf"
    pagine: int | None = None
    avvisi: list[str] = field(default_factory=list)


def formato_estraibile(nome: str) -> str | None:
    return FORMATI_ESTRAIBILI.get(Path(nome).suffix.lower())


def estrai(nome: str, dati: bytes) -> Estratto:
    formato = formato_estraibile(nome)
    if formato == "docx":
        estratto = estrai_docx(dati)
    elif formato == "pdf":
        estratto = estrai_pdf(dati)
    else:
        raise ValueError(f"Formato non estraibile: {nome}")
    if len(estratto.testo) > MAX_CARATTERI_TESTO:
        return Estratto(
            estratto.testo[:MAX_CARATTERI_TESTO],
            estratto.formato,
            estratto.pagine,
            [*estratto.avvisi, "Il testo è stato troncato perché troppo lungo per l'anteprima."],
        )
    return estratto


# -- DOCX ------------------------------------------------------------------------------


def _testo_paragrafo(p) -> str:
    parti: list[str] = []
    for el in p.iter():
        if el.tag == f"{_W}t":
            parti.append(el.text or "")
        elif el.tag == f"{_W}tab":
            parti.append("\t")
        elif el.tag in (f"{_W}br", f"{_W}cr"):
            parti.append("\n")
    return "".join(parti)


def _stile_paragrafo(p) -> tuple[int | None, bool]:
    """Restituisce (livello del titolo, è un elemento di elenco)."""
    ppr = p.find(f"{_W}pPr")
    if ppr is None:
        return None, False
    elenco = ppr.find(f"{_W}numPr") is not None
    stile = ppr.find(f"{_W}pStyle")
    livello = None
    if stile is not None:
        valore = (stile.get(f"{_W}val") or "").lower()
        if valore in ("title", "titolo"):
            livello = 1
        else:
            for prefisso in ("heading", "titolo"):
                if valore.startswith(prefisso) and valore[len(prefisso):].isdigit():
                    livello = min(int(valore[len(prefisso):]), 6)
    return livello, elenco


def _blocchi(contenitore, righe: list[str]) -> None:
    for el in contenitore:
        if el.tag == f"{_W}p":
            testo = _testo_paragrafo(el)
            livello, elenco = _stile_paragrafo(el)
            if livello and testo.strip():
                if righe:
                    righe.append("")  # riga vuota prima di ogni titolo, per leggibilità
                righe.append("#" * livello + " " + testo.strip())
            elif elenco and testo.strip():
                righe.append("• " + testo.strip())
            else:
                righe.append(testo)
        elif el.tag == f"{_W}tbl":
            for riga in el.iter(f"{_W}tr"):
                celle = []
                for cella in riga.findall(f"{_W}tc"):
                    interne: list[str] = []
                    _blocchi(cella, interne)
                    celle.append(" ".join(t.strip() for t in interne if t.strip()))
                righe.append(" | ".join(celle))
            righe.append("")
        elif el.tag == f"{_W}sdt":
            contenuto = el.find(f"{_W}sdtContent")
            if contenuto is not None:
                _blocchi(contenuto, righe)


def estrai_docx(dati: bytes) -> Estratto:
    try:
        with zipfile.ZipFile(io.BytesIO(dati)) as z:
            info = z.getinfo("word/document.xml")
            if info.file_size > MAX_BYTE_XML_DOCX:
                raise DocumentoIlleggibile("Il documento DOCX è troppo grande da estrarre.")
            xml = z.read(info)
    except KeyError as e:
        raise DocumentoIlleggibile("Il file non sembra un documento Word (manca word/document.xml).") from e
    except (zipfile.BadZipFile, zipfile.LargeZipFile, OSError) as e:
        raise DocumentoIlleggibile("Il documento DOCX è danneggiato o non è un file Word valido.") from e
    try:
        radice = ET.fromstring(xml)
    except Exception as e:  # noqa: BLE001 - XML malformato o vietato da defusedxml
        raise DocumentoIlleggibile("Il contenuto del documento DOCX non è leggibile.") from e
    corpo = radice.find(f"{_W}body")
    righe: list[str] = []
    if corpo is not None:
        _blocchi(corpo, righe)
    testo = _compatta("\n".join(righe))
    avvisi = [] if testo else ["Il documento non contiene testo."]
    return Estratto(testo, "docx", None, avvisi)


# -- PDF -------------------------------------------------------------------------------


def estrai_pdf(dati: bytes) -> Estratto:
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError

    logging.getLogger("pypdf").setLevel(logging.ERROR)
    try:
        lettore = PdfReader(io.BytesIO(dati))
        if lettore.is_encrypted:
            # Molti PDF hanno solo restrizioni di stampa e si aprono con password vuota.
            try:
                riuscito = lettore.decrypt("")
            except Exception:  # noqa: BLE001
                riuscito = 0
            if not riuscito:
                raise DocumentoIlleggibile("Il PDF è protetto da password e non può essere letto.")
        totale = len(lettore.pages)
    except DocumentoIlleggibile:
        raise
    except (PdfReadError, ValueError, KeyError, TypeError, OSError) as e:
        raise DocumentoIlleggibile("Il PDF è danneggiato o non è un file PDF valido.") from e

    avvisi: list[str] = []
    pagine: list[str] = []
    for i, pagina in enumerate(lettore.pages):
        if i >= MAX_PAGINE_PDF:
            avvisi.append(f"Mostrate solo le prime {MAX_PAGINE_PDF} pagine su {totale}.")
            break
        try:
            pagine.append(_compatta(pagina.extract_text() or ""))
        except Exception:  # noqa: BLE001 - una pagina difettosa non blocca le altre
            pagine.append("")
            avvisi.append(f"Non è stato possibile leggere il testo della pagina {i + 1}.")
    if not any(p.strip() for p in pagine):
        avvisi.append(
            "Il PDF non contiene testo selezionabile: probabilmente è una scansione. Il riconoscimento del testo (OCR) arriverà più avanti."
        )
    return Estratto(SEPARATORE_PAGINA.join(pagine), "pdf", totale, avvisi)


def _compatta(testo: str) -> str:
    """Toglie spazi finali e riduce a una sola le righe vuote consecutive."""
    righe = [r.rstrip() for r in testo.replace("\r\n", "\n").split("\n")]
    uscita: list[str] = []
    for r in righe:
        if r == "" and (not uscita or uscita[-1] == ""):
            continue
        uscita.append(r)
    return "\n".join(uscita).strip()
