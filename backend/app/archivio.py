"""Accesso in SOLA LETTURA alle cartelle e ai file prodotti da Appunti.

Questo modulo non scrive, non sposta e non cancella mai nulla nella radice di
Appunti. Ogni percorso richiesto viene risolto e verificato: non è possibile
uscire dalla radice né con ``..`` né tramite collegamenti simbolici.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Protocol, runtime_checkable

from .estrazione import DocumentoIlleggibile, estrai, formato_estraibile

# Estensioni che il backend sa già restituire come testo.
ESTENSIONI_TESTO = {".txt", ".md", ".markdown", ".json", ".csv", ".srt", ".vtt", ".html", ".htm", ".xml", ".yaml", ".yml"}
# Documenti: DOCX e PDF vengono estratti come testo, gli altri sono solo elencati.
ESTENSIONI_DOCUMENTO = {".docx", ".doc", ".pdf", ".odt", ".rtf"}
ESTENSIONI_AUDIO = {".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac", ".webm"}


class ErroreArchivio(Exception):
    """Errore generico dell'archivio."""


class PercorsoNonValido(ErroreArchivio):
    """Il percorso richiesto esce dalla radice o non è ammesso."""


class NonTrovato(ErroreArchivio):
    """Il percorso non esiste."""


class FileTroppoGrande(ErroreArchivio):
    """Il file supera il limite di lettura."""


class TipoNonSupportato(ErroreArchivio):
    """Il file non è leggibile come testo."""


class DocumentoNonLeggibile(ErroreArchivio):
    """Il documento è danneggiato, protetto da password o non interpretabile."""


@dataclass(frozen=True)
class Voce:
    nome: str
    percorso: str  # relativo alla radice, separatore "/"
    tipo: str  # "cartella" | "file"
    categoria: str | None  # "testo" | "documento" | "audio" | "altro" (solo file)
    dimensione: int | None
    modificato: str  # ISO 8601 UTC


@dataclass(frozen=True)
class ContenutoFile:
    percorso: str
    nome: str
    dimensione: int
    modificato: str
    testo: str
    formato: str = "testo"  # "testo" | "docx" | "pdf"
    pagine: int | None = None  # solo PDF; nel testo le pagine sono separate da "\f"
    avvisi: list[str] = field(default_factory=list)


def categoria_di(nome: str) -> str:
    est = Path(nome).suffix.lower()
    if est in ESTENSIONI_TESTO:
        return "testo"
    if est in ESTENSIONI_DOCUMENTO:
        return "documento"
    if est in ESTENSIONI_AUDIO:
        return "audio"
    return "altro"


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


@runtime_checkable
class SorgenteArchivio(Protocol):
    """Interfaccia comune a ogni sorgente dell'archivio di Appunti, sempre in sola lettura.

    Oggi esiste solo ``ArchivioLocale`` (cartella montata in sola lettura). Altre sorgenti,
    ad esempio Nextcloud via WebDAV, potranno implementare questa stessa interfaccia senza
    cambiare le API né il frontend. Percorsi sempre relativi alla radice, separatore "/".
    """

    def disponibile(self) -> bool: ...

    def elenca(self, relativo: str = "") -> list[Voce]: ...

    def leggi_testo(self, relativo: str) -> ContenutoFile:
        """Testo di un file: file di testo così come sono, DOCX e PDF tramite estrazione."""
        ...


class ArchivioLocale:
    """Sorgente basata su una cartella locale (o montata dal NAS) in sola lettura."""

    def __init__(
        self,
        radice: Path,
        max_byte_lettura: int = 2 * 1024 * 1024,
        max_byte_documento: int = 25 * 1024 * 1024,
    ) -> None:
        self._radice = Path(radice).resolve()
        self._max_byte = max_byte_lettura
        self._max_byte_documento = max_byte_documento

    @property
    def radice(self) -> Path:
        return self._radice

    def disponibile(self) -> bool:
        return self._radice.is_dir()

    # -- risoluzione sicura dei percorsi -------------------------------------------------

    def _risolvi(self, relativo: str) -> Path:
        relativo = (relativo or "").replace("\\", "/").strip()
        if "\x00" in relativo:
            raise PercorsoNonValido("Percorso non valido.")
        parti = PurePosixPath(relativo).parts
        if relativo.startswith("/") or any(p == ".." for p in parti):
            raise PercorsoNonValido("Il percorso deve essere relativo alla radice di Appunti.")
        if any(p.startswith(".") for p in parti if p != "."):
            raise PercorsoNonValido("I file e le cartelle nascosti non sono accessibili.")
        candidato = (self._radice.joinpath(*parti)).resolve()
        if candidato != self._radice and self._radice not in candidato.parents:
            # Ad esempio un collegamento simbolico che punta fuori dalla radice.
            raise PercorsoNonValido("Il percorso esce dalla radice di Appunti.")
        if not candidato.exists():
            raise NonTrovato(f"Percorso non trovato: {relativo or '/'}")
        return candidato

    def _relativo(self, assoluto: Path) -> str:
        rel = assoluto.relative_to(self._radice).as_posix()
        return "" if rel == "." else rel

    # -- API pubblica -------------------------------------------------------------------

    def elenca(self, relativo: str = "") -> list[Voce]:
        """Elenca il contenuto di una cartella: prima le cartelle, poi i file, in ordine alfabetico."""
        cartella = self._risolvi(relativo)
        if not cartella.is_dir():
            raise PercorsoNonValido("Il percorso indicato non è una cartella.")
        voci: list[Voce] = []
        with os.scandir(cartella) as it:
            for elemento in it:
                if elemento.name.startswith("."):
                    continue
                assoluto = Path(elemento.path)
                try:
                    reale = assoluto.resolve()
                except OSError:
                    continue
                # Salta i collegamenti simbolici che puntano fuori dalla radice.
                if reale != self._radice and self._radice not in reale.parents:
                    continue
                try:
                    st = reale.stat()
                except OSError:
                    continue
                if reale.is_dir():
                    voci.append(Voce(elemento.name, self._relativo(assoluto), "cartella", None, None, _iso(st.st_mtime)))
                elif reale.is_file():
                    voci.append(
                        Voce(
                            elemento.name,
                            self._relativo(assoluto),
                            "file",
                            categoria_di(elemento.name),
                            st.st_size,
                            _iso(st.st_mtime),
                        )
                    )
        voci.sort(key=lambda v: (v.tipo != "cartella", v.nome.casefold()))
        return voci

    def leggi_testo(self, relativo: str) -> ContenutoFile:
        """Restituisce il testo di un file, aprendolo in sola lettura.

        I file di testo sono restituiti così come sono; DOCX e PDF vengono letti in
        memoria e il testo è estratto localmente, senza modificare l'originale.
        """
        file = self._risolvi(relativo)
        if not file.is_file():
            raise PercorsoNonValido("Il percorso indicato non è un file.")
        formato = formato_estraibile(file.name)
        if categoria_di(file.name) != "testo" and formato is None:
            raise TipoNonSupportato(
                "Anteprima non disponibile per questo tipo di file: si possono leggere file di testo, DOCX e PDF."
            )
        limite = self._max_byte if formato is None else self._max_byte_documento
        st = file.stat()
        if st.st_size > limite:
            raise FileTroppoGrande(f"Il file supera il limite di {limite} byte.")
        dati = self._leggi_byte(file, limite)
        rel, modificato = self._relativo(file), _iso(st.st_mtime)
        if formato is None:
            testo = dati.decode("utf-8", errors="replace")
            return ContenutoFile(rel, file.name, st.st_size, modificato, testo)
        try:
            estratto = estrai(file.name, dati)
        except DocumentoIlleggibile as e:
            raise DocumentoNonLeggibile(str(e)) from e
        return ContenutoFile(
            rel, file.name, st.st_size, modificato, estratto.testo, estratto.formato, estratto.pagine, list(estratto.avvisi)
        )

    @staticmethod
    def _leggi_byte(file: Path, limite: int) -> bytes:
        fd = os.open(file, os.O_RDONLY)
        with os.fdopen(fd, "rb") as f:
            dati = f.read(limite + 1)
        if len(dati) > limite:
            raise FileTroppoGrande(f"Il file supera il limite di {limite} byte.")
        return dati


# Nome storico, mantenuto per compatibilità.
ArchivioAppunti = ArchivioLocale
