"""Modello dati dei format di progettazione e delle loro compilazioni.

Un **format** descrive la struttura di un documento (un PEI, un progetto per la
comunità, una scheda Grest...) come elenco ordinato di elementi. Gli elementi sono
di tre nature, decise nel documento di progettazione:

* **campi anagrafici** (``natura="anagrafico"``): li compila Oscar a mano e non
  vengono mai inviati a un'AI esterna. Comprendono anagrafica del minore e dei
  genitori, telefoni, educatore, giorni e luoghi, luogo e data, firmatari;
* **campi di contenuto** (``natura="contenuto"``): obiettivi, attività,
  monitoraggio, azioni... In futuro potranno essere proposti dall'AI;
* **parti fisse** (``tipo="fisso"`` e ``tipo="firme"``): intestazione, consensi,
  spazi per le firme. Fanno parte del format e non si possono compilare.

Il quadro economico è un elemento a sé: ore, tariffe e quote sono dati inseriti,
mentre tutti i totali li calcola il programma (vedi ``quadro_economico.py``).

Una **compilazione** contiene i valori dati a un format: non modifica mai il
format, che resta riutilizzabile.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated, Iterator, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, model_validator

ID = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")]

Natura = Literal["anagrafico", "contenuto"]
Allineamento = Literal["sinistra", "centro", "destra"]

SEGNAPOSTO_DA_DEFINIRE = "[DA DEFINIRE]"


class _Base(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ParteFissa(_Base):
    """Testo che fa parte del format e non si compila (intestazione, consensi...)."""

    tipo: Literal["fisso"] = "fisso"
    id: ID
    testo: str
    stile: Literal["intestazione", "titolo", "paragrafo", "nota"] = "paragrafo"
    grassetto: bool = False
    allineamento: Allineamento | None = None
    # Immagine fissa sopra il testo (es. lo stemma del Comune), file in ``formati/immagini/``.
    immagine: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9_-]*\.(png|jpg|jpeg)$")
    altezza_immagine_mm: int = Field(default=22, ge=5, le=80)


class Campo(_Base):
    """Un campo da compilare.

    ``resa`` dice come appare nel DOCX:

    * ``cella``: etichetta in grassetto e sotto una tabella a una cella, come nei
      moduli del Comune;
    * ``paragrafo``: etichetta come titoletto (se ``mostra_etichetta``) e testo sotto;
    * ``in_linea``: etichetta in grassetto all'inizio dello stesso paragrafo;
    * ``titolo``: il valore diventa il titolo del documento.
    """

    tipo: Literal["campo"] = "campo"
    id: ID
    etichetta: str
    natura: Natura
    resa: Literal["cella", "paragrafo", "in_linea", "titolo"] = "cella"
    mostra_etichetta: bool = True
    allineamento: Allineamento | None = None
    obbligatorio: bool = True
    # Righe vuote lasciate nel DOCX quando un campo facoltativo resta vuoto.
    righe_vuote: int = Field(default=1, ge=0, le=20)
    suggerimento: str | None = None


class Azioni(_Base):
    """Un blocco ripetibile: ogni azione ha gli stessi campi (titolo, proposta...)."""

    tipo: Literal["azioni"] = "azioni"
    id: ID
    etichetta: str
    campi: list[Campo] = Field(min_length=1)
    campo_titolo: ID
    numerate: bool = True
    minimo: int = Field(default=1, ge=0)

    @model_validator(mode="after")
    def _titolo_esistente(self) -> "Azioni":
        if self.campo_titolo not in {c.id for c in self.campi}:
            raise ValueError(f"campo_titolo '{self.campo_titolo}' non è tra i campi dell'azione")
        return self


class QuadroEconomico(_Base):
    """Posizione e parametri predefiniti del quadro economico."""

    tipo: Literal["quadro_economico"] = "quadro_economico"
    id: ID
    etichetta: str = "Quadro economico"
    percentuale_gestione: Decimal = Field(default=Decimal("5"), ge=0, le=100)
    percentuale_iva: Decimal = Field(default=Decimal("5"), ge=0, le=100)
    descrizione_gestione: str = "Ipotesi {percentuale}% sui costi diretti"
    descrizione_iva: str = "{percentuale}% sull'intero subtotale"


class Firme(_Base):
    """Spazi per le firme, affiancati su una riga (parte fissa)."""

    tipo: Literal["firme"] = "firme"
    id: ID
    colonne: list[str] = Field(min_length=1, max_length=4)


Elemento = Annotated[Union[ParteFissa, Campo, Azioni, QuadroEconomico, Firme], Field(discriminator="tipo")]


class Formato(_Base):
    id: ID
    nome: str
    descrizione: str = ""
    tipologia: Literal["individuale", "gruppo", "comunita", "percorso"]
    # Livello di riservatezza: decide dove potranno andare i dati (vedi sezione Privacy).
    riservatezza: Literal["generale", "interno", "caso"]
    ente: str | None = None
    obbligatorio: bool = False
    versione: int = Field(default=1, ge=1)
    elementi: list[Elemento] = Field(min_length=1)

    @model_validator(mode="after")
    def _coerenza(self) -> "Formato":
        visti: set[str] = set()
        for el in self.elementi:
            if el.id in visti:
                raise ValueError(f"id duplicato nel format: '{el.id}'")
            visti.add(el.id)
            if isinstance(el, Azioni):
                interni = [c.id for c in el.campi]
                if len(interni) != len(set(interni)):
                    raise ValueError(f"id duplicato nei campi di '{el.id}'")
        if sum(isinstance(el, QuadroEconomico) for el in self.elementi) > 1:
            raise ValueError("un format può avere al massimo un quadro economico")
        return self

    # --- accesso comodo agli elementi -----------------------------------------
    def campi(self) -> Iterator[Campo]:
        """Campi di primo livello (esclusi quelli dentro le azioni)."""
        return (el for el in self.elementi if isinstance(el, Campo))

    def blocchi_azioni(self) -> Iterator[Azioni]:
        return (el for el in self.elementi if isinstance(el, Azioni))

    def quadro(self) -> QuadroEconomico | None:
        return next((el for el in self.elementi if isinstance(el, QuadroEconomico)), None)

    def id_fissi(self) -> set[str]:
        return {el.id for el in self.elementi if isinstance(el, (ParteFissa, Firme))}


# --- Quadro economico: dati inseriti ------------------------------------------


class Voce(_Base):
    """Una riga del quadro economico.

    O ``ore`` e ``tariffa`` (l'importo lo calcola il programma), oppure un
    ``importo`` forfettario (una quota, un preventivo). Mai entrambi.
    """

    gruppo: str = Field(min_length=1, description="Azione a cui sommare la voce, es. '3'")
    azione: str = Field(min_length=1, description="Nome mostrato in tabella, es. '3) Vitamine'")
    risorsa: str = Field(min_length=1)
    ore: Decimal | None = Field(default=None, gt=0)
    numero_educatori: int | None = Field(default=None, ge=1, le=100000)
    tariffa: Decimal | None = Field(default=None, ge=0)
    importo: Decimal | None = Field(default=None, ge=0)
    criterio: str | None = None
    tipo_ore: Literal["frontali", "back_office"] | None = None
    categoria_ore: Literal["educative", "specialistiche"] | None = None

    @model_validator(mode="after")
    def _ore_o_importo(self) -> "Voce":
        a_ore = self.ore is not None or self.tariffa is not None
        if a_ore and self.importo is not None:
            raise ValueError("indica ore e tariffa oppure un importo, non entrambi")
        if a_ore and (self.ore is None or self.tariffa is None):
            raise ValueError("con le ore serve anche la tariffa (e viceversa)")
        if not a_ore and self.importo is None:
            raise ValueError("indica ore e tariffa oppure un importo")
        if self.numero_educatori is not None and self.ore is None:
            raise ValueError("il numero di educatori vale solo per le voci a ore")
        if self.tipo_ore and self.ore is None:
            raise ValueError("tipo_ore vale solo per le voci a ore")
        if self.categoria_ore and self.ore is None:
            raise ValueError("categoria_ore vale solo per le voci a ore")
        return self


class DatiQuadro(_Base):
    voci: list[Voce] = Field(default_factory=list)
    # Se assenti valgono i predefiniti del format.
    percentuale_gestione: Decimal | None = Field(default=None, ge=0, le=100)
    percentuale_iva: Decimal | None = Field(default=None, ge=0, le=100)
    massimale: Decimal | None = Field(default=None, ge=0)
    nota_costi_diretti: str | None = None


# --- Compilazione --------------------------------------------------------------


class Compilazione(_Base):
    formato_id: ID
    versione_formato: int | None = None
    valori: dict[str, str] = Field(default_factory=dict)
    azioni: dict[str, list[dict[str, str]]] = Field(default_factory=dict)
    quadro_economico: DatiQuadro | None = None
    testi_fissi: dict[ID, str] = Field(default_factory=dict)


class CompilazioneNonValida(ValueError):
    def __init__(self, errori: list[str]):
        super().__init__("; ".join(errori))
        self.errori = errori


def verifica(formato: Formato, comp: Compilazione) -> list[str]:
    """Restituisce gli avvisi (campi obbligatori vuoti) o solleva CompilazioneNonValida."""
    errori: list[str] = []
    avvisi: list[str] = []
    if comp.formato_id != formato.id:
        errori.append(f"la compilazione è per il format '{comp.formato_id}', non '{formato.id}'")
    if comp.versione_formato is not None and comp.versione_formato != formato.versione:
        avvisi.append(
            f"compilazione preparata per la versione {comp.versione_formato}, il format è alla {formato.versione}"
        )

    fissi = formato.id_fissi()
    campi = {c.id: c for c in formato.campi()}
    for chiave in comp.valori:
        if formato.id == "progetto_comunita" and chiave == "oggetto":
            continue  # Compatibilità con le compilazioni archiviate.
        if chiave in fissi:
            errori.append(f"'{chiave}' è una parte fissa del format e non si può compilare")
        elif chiave not in campi:
            errori.append(f"campo sconosciuto: '{chiave}'")

    testi_modificabili = {el.id for el in formato.elementi if isinstance(el, ParteFissa)}
    for chiave in comp.testi_fissi.keys() - testi_modificabili:
        errori.append(f"testo fisso sconosciuto: '{chiave}'")

    blocchi = {b.id: b for b in formato.blocchi_azioni()}
    for chiave, elenco in comp.azioni.items():
        blocco = blocchi.get(chiave)
        if blocco is None:
            errori.append(f"blocco di azioni sconosciuto: '{chiave}'")
            continue
        ammessi = {c.id for c in blocco.campi}
        for i, azione in enumerate(elenco, start=1):
            for k in azione:
                if k not in ammessi:
                    errori.append(f"azione {i} di '{chiave}': campo sconosciuto '{k}'")

    if comp.quadro_economico is not None and formato.quadro() is None:
        errori.append("questo format non ha un quadro economico")
    if errori:
        raise CompilazioneNonValida(errori)

    for c in campi.values():
        if c.obbligatorio and not comp.valori.get(c.id, "").strip():
            avvisi.append(f"campo da completare: {c.etichetta}")
    for b in blocchi.values():
        elenco = comp.azioni.get(b.id, [])
        if len(elenco) < b.minimo:
            avvisi.append(f"{b.etichetta}: servono almeno {b.minimo} azioni")
        for i, azione in enumerate(elenco, start=1):
            for c in b.campi:
                if c.obbligatorio and not azione.get(c.id, "").strip():
                    avvisi.append(f"{b.etichetta}, azione {i}: campo da completare: {c.etichetta}")
    return avvisi


def contenuto_per_ai(formato: Formato, comp: Compilazione) -> dict:
    """Solo i campi di contenuto: è l'unica parte che in futuro potrà uscire verso un'AI.

    I campi anagrafici e le parti fisse non vengono mai inclusi. Le cifre del quadro
    economico restano fuori: i conti li fa il programma.
    """
    verifica(formato, comp)
    valori = {
        c.id: comp.valori[c.id]
        for c in formato.campi()
        if c.natura == "contenuto" and comp.valori.get(c.id, "").strip()
    }
    azioni: dict[str, list[dict[str, str]]] = {}
    for b in formato.blocchi_azioni():
        contenuto = {c.id for c in b.campi if c.natura == "contenuto"}
        azioni[b.id] = [{k: v for k, v in a.items() if k in contenuto} for a in comp.azioni.get(b.id, [])]
    return {"formato_id": formato.id, "valori": valori, "azioni": azioni}
