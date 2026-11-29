"""Generazione di un documento DOCX da un format compilato.

Il documento viene costruito **in memoria** e restituito come byte: questo modulo
non scrive su disco e non tocca l'archivio di Appunti. Il salvataggio nella cartella
AppuntiLab/<anno> arriverà più avanti, sempre su conferma esplicita.
"""

from __future__ import annotations

import io
import re

from docx import Document
from docx.document import Document as DocumentoDocx
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from docx.table import _Cell

from .libreria import CARTELLA_IMMAGINI
from .modello import (
    SEGNAPOSTO_DA_DEFINIRE,
    Azioni,
    Campo,
    Compilazione,
    Firme,
    Formato,
    ParteFissa,
    QuadroEconomico,
    verifica,
)
from .quadro_economico import RisultatoQuadro, calcola, formatta_euro

_ALLINEAMENTI = {
    "sinistra": WD_ALIGN_PARAGRAPH.LEFT,
    "centro": WD_ALIGN_PARAGRAPH.CENTER,
    "destra": WD_ALIGN_PARAGRAPH.RIGHT,
}
_PUNTO_ELENCO = re.compile(r"^\s*(?:[-•·*])\s+")
_NERO = RGBColor(0, 0, 0)


def genera_docx(formato: Formato, comp: Compilazione) -> bytes:
    """Restituisce i byte del DOCX. Solleva CompilazioneNonValida se i dati non tornano."""
    verifica(formato, comp)
    doc = _nuovo_documento(formato)
    for el in formato.elementi:
        if isinstance(el, ParteFissa):
            testo = comp.testi_fissi.get(el.id, el.testo)
            if testo.strip() or el.immagine:
                _parte_fissa(doc, el, testo)
        elif isinstance(el, Campo):
            _campo(doc, el, comp.valori.get(el.id, ""))
        elif isinstance(el, Azioni):
            _azioni(doc, el, comp.azioni.get(el.id, []))
        elif isinstance(el, QuadroEconomico):
            _quadro(doc, el, comp)
        elif isinstance(el, Firme):
            _firme(doc, el)
    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


# --- impostazione del documento ------------------------------------------------


def _nuovo_documento(formato: Formato) -> DocumentoDocx:
    doc = Document()
    sezione = doc.sections[0]
    sezione.page_width, sezione.page_height = Mm(210), Mm(297)
    for lato in ("left_margin", "right_margin"):
        setattr(sezione, lato, Mm(20))
    sezione.top_margin = sezione.bottom_margin = Mm(18)

    normale = doc.styles["Normal"]
    normale.font.name = "Calibri"
    normale.font.size = Pt(11)
    for nome in ("Heading 1", "Heading 2"):
        stile = doc.styles[nome]
        stile.font.color.rgb = _NERO
        stile.font.name = "Calibri"
    doc.styles["Heading 1"].font.size = Pt(13)
    doc.styles["Heading 2"].font.size = Pt(11.5)

    # Metadati neutri: nel file non finiscono nomi di persone.
    prop = doc.core_properties
    prop.title = formato.nome
    prop.author = "Appunti Lab"
    prop.last_modified_by = "Appunti Lab"
    prop.comments = ""
    prop.keywords = ""
    prop.subject = ""
    return doc


def _paragrafi(testo: str) -> list[str]:
    return [riga for riga in testo.replace("\r\n", "\n").split("\n")]


def _scrivi_testo(contenitore, testo: str, allineamento=None, grassetto: bool = False, primo=None) -> None:
    """Scrive righe di testo; le righe che iniziano con '-' o '•' diventano elenchi puntati."""
    righe = _paragrafi(testo)
    for i, riga in enumerate(righe):
        elenco = bool(_PUNTO_ELENCO.match(riga))
        if i == 0 and primo is not None:
            p = primo
            if elenco and not p.runs:
                p.style = "List Bullet"
        else:
            p = contenitore.add_paragraph(style="List Bullet" if elenco else None)
        if elenco:
            riga = _PUNTO_ELENCO.sub("", riga)
        run = p.add_run(riga)
        run.bold = grassetto
        if allineamento is not None:
            p.alignment = allineamento


def _parte_fissa(doc: DocumentoDocx, el: ParteFissa, testo: str) -> None:
    allinea = _ALLINEAMENTI.get(el.allineamento or "")
    if el.immagine:
        p = doc.add_paragraph()
        p.alignment = allinea if allinea is not None else WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(4)
        p.add_run().add_picture(str(CARTELLA_IMMAGINI / el.immagine), height=Mm(el.altezza_immagine_mm))
    for riga in _paragrafi(testo) if testo.strip() else []:
        p = doc.add_paragraph()
        run = p.add_run(riga)
        run.bold = el.grassetto or el.stile in ("intestazione", "titolo")
        if el.stile == "intestazione":
            run.font.size = Pt(13)
            p.alignment = allinea if allinea is not None else WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(0)
        elif el.stile == "titolo":
            run.font.size = Pt(15)
            p.alignment = allinea if allinea is not None else WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(12)
        elif el.stile == "nota":
            run.font.size = Pt(8.5)
            p.alignment = allinea if allinea is not None else WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(0)
        elif allinea is not None:
            p.alignment = allinea


def _valore_o_segnaposto(campo: Campo, valore: str) -> str | None:
    """None = lasciare righe vuote (campo facoltativo da completare a mano)."""
    if valore.strip():
        return valore.strip("\n")
    return SEGNAPOSTO_DA_DEFINIRE if campo.obbligatorio else None


def _campo(doc: DocumentoDocx, campo: Campo, valore: str) -> None:
    testo = _valore_o_segnaposto(campo, valore)
    allinea = _ALLINEAMENTI.get(campo.allineamento or "")

    if campo.resa == "titolo":
        p = doc.add_paragraph()
        run = p.add_run(testo or SEGNAPOSTO_DA_DEFINIRE)
        run.bold = True
        run.font.size = Pt(16)
        p.alignment = allinea if allinea is not None else WD_ALIGN_PARAGRAPH.LEFT
        return

    if campo.resa == "cella":
        etichetta = doc.add_paragraph()
        etichetta.add_run(campo.etichetta).bold = True
        etichetta.paragraph_format.space_before = Pt(8)
        etichetta.paragraph_format.space_after = Pt(2)
        tabella = doc.add_table(rows=1, cols=1)
        tabella.style = "Table Grid"
        cella: _Cell = tabella.rows[0].cells[0]
        cella.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        margini = OxmlElement("w:tcMar")
        for lato, valore in (("top", "80"), ("left", "120"), ("bottom", "80"), ("right", "120")):
            margine = OxmlElement(f"w:{lato}")
            margine.set(qn("w:w"), valore)
            margine.set(qn("w:type"), "dxa")
            margini.append(margine)
        cella._tc.get_or_add_tcPr().insert_element_before(margini, "w:vAlign")
        if allinea is None:
            allinea = WD_ALIGN_PARAGRAPH.LEFT
        if testo is None:
            for _ in range(max(campo.righe_vuote, 1) - 1):
                cella.add_paragraph()
        else:
            _scrivi_testo(cella, testo, allinea, primo=cella.paragraphs[0])
        for paragrafo in cella.paragraphs:
            paragrafo.paragraph_format.space_before = Pt(0)
            paragrafo.paragraph_format.space_after = Pt(0)
        return

    if campo.resa == "in_linea":
        p = doc.add_paragraph()
        if campo.mostra_etichetta:
            p.add_run(campo.etichetta.rstrip() + " ").bold = True
        if testo is None:
            p.add_run("_" * 40)
        else:
            _scrivi_testo(doc, testo, allinea, primo=p)
        if allinea is not None:
            p.alignment = allinea
        return

    # resa "paragrafo"
    if testo is None and campo.righe_vuote == 0:
        return
    if campo.mostra_etichetta:
        doc.add_heading(campo.etichetta, level=2)
    if testo is None:
        for _ in range(campo.righe_vuote):
            doc.add_paragraph()
        return
    for blocco in re.split(r"\n\s*\n", testo):
        _scrivi_testo(doc, blocco, allinea)


def _azioni(doc: DocumentoDocx, blocco: Azioni, elenco: list[dict[str, str]]) -> None:
    if not elenco:
        if blocco.minimo > 0:
            doc.add_heading(blocco.etichetta, level=1)
            doc.add_paragraph(SEGNAPOSTO_DA_DEFINIRE)
        return
    for numero, azione in enumerate(elenco, start=1):
        titolo = azione.get(blocco.campo_titolo, "").strip() or SEGNAPOSTO_DA_DEFINIRE
        doc.add_heading(f"{numero}. {titolo}" if blocco.numerate else titolo, level=1)
        for campo in blocco.campi:
            if campo.id != blocco.campo_titolo:
                _campo(doc, campo, azione.get(campo.id, ""))


# --- quadro economico ----------------------------------------------------------


def _riga_tabella(tabella, valori: list[str], grassetto: bool = False, intestazione: bool = False) -> None:
    celle = tabella.add_row().cells
    for i, (cella, testo) in enumerate(zip(celle, valori)):
        p = cella.paragraphs[0]
        run = p.add_run(testo)
        # Nelle righe dei totali vanno in grassetto solo voce e importo.
        run.bold = intestazione or (grassetto and i in (0, len(valori) - 1))
        run.font.size = Pt(9.5)
        if i == len(valori) - 1:
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def _quadro(doc: DocumentoDocx, el: QuadroEconomico, comp: Compilazione) -> None:
    doc.add_heading(el.etichetta, level=1)
    if comp.quadro_economico is None:
        doc.add_paragraph(SEGNAPOSTO_DA_DEFINIRE)
        return
    r: RisultatoQuadro = calcola(comp.quadro_economico, el)

    tabella = doc.add_table(rows=0, cols=4)
    tabella.style = "Table Grid"
    tabella.alignment = WD_TABLE_ALIGNMENT.CENTER
    _riga_tabella(tabella, ["Azione", "Risorsa / voce di spesa", "Ore o criterio di stima", "Importo"], intestazione=True)

    totali = {t.gruppo: t for t in r.totali_azione}
    for i, riga in enumerate(r.righe):
        _riga_tabella(tabella, [riga.azione, riga.risorsa, riga.criterio, formatta_euro(riga.importo)])
        ultimo_del_gruppo = i == len(r.righe) - 1 or r.righe[i + 1].gruppo != riga.gruppo
        if ultimo_del_gruppo:
            t = totali[riga.gruppo]
            _riga_tabella(tabella, [t.etichetta, "", "", formatta_euro(t.totale)], True)

    _riga_tabella(
        tabella, ["Totale costi diretti", r.descrizione_costi_diretti, "", formatta_euro(r.totale_costi_diretti)], True
    )
    _riga_tabella(
        tabella, ["Costi amministrativi e di gestione", r.descrizione_gestione, "", formatta_euro(r.gestione)]
    )
    _riga_tabella(tabella, ["Subtotale prima dell'IVA", "", "", formatta_euro(r.subtotale)], True)
    _riga_tabella(tabella, ["IVA", r.descrizione_iva, "", formatta_euro(r.iva)])
    _riga_tabella(tabella, ["TOTALE PROPOSTO", "", "", formatta_euro(r.totale)], True)
    if r.massimale is not None and r.disponibilita is not None:
        if r.supera_massimale:
            _riga_tabella(
                tabella, ["Eccedenza rispetto al massimale", "Da ridurre", "", formatta_euro(-r.disponibilita)], True
            )
        else:
            _riga_tabella(
                tabella,
                ["Disponibilità non assegnata", "Differenza tra massimale e totale proposto", "",
                 formatta_euro(r.disponibilita)],
            )
        _riga_tabella(tabella, ["MASSIMALE", "", "", formatta_euro(r.massimale)], True)
    for avviso in r.avvisi:
        doc.add_paragraph().add_run(avviso).bold = True
    doc.add_paragraph()


def _firme(doc: DocumentoDocx, el: Firme) -> None:
    doc.add_paragraph()
    tabella = doc.add_table(rows=1, cols=len(el.colonne))
    for cella, etichetta in zip(tabella.rows[0].cells, el.colonne):
        cella.paragraphs[0].add_run(etichetta)
        cella.add_paragraph("_" * 28)
