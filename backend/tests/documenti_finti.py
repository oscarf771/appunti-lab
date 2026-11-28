"""Generatori di documenti DOCX e PDF fittizi per i test (nessun dato reale).

Usati anche per creare i file di esempio in ``esempi/archivio-demo``.
"""

from __future__ import annotations

import io
import zipfile
from xml.sax.saxutils import escape

_TIPI = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""

_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""


def _paragrafo(testo: str, stile: str | None = None, elenco: bool = False) -> str:
    ppr = ""
    if stile or elenco:
        ppr = "<w:pPr>"
        if stile:
            ppr += f'<w:pStyle w:val="{stile}"/>'
        if elenco:
            ppr += '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
        ppr += "</w:pPr>"
    return f'<w:p>{ppr}<w:r><w:t xml:space="preserve">{escape(testo)}</w:t></w:r></w:p>'


def crea_docx(blocchi: list) -> bytes:
    """Crea un DOCX minimo. Ogni blocco è:

    - ``"testo"`` per un paragrafo normale;
    - ``("Heading1", "testo")`` per un paragrafo con stile;
    - ``("elenco", "testo")`` per una voce di elenco;
    - ``[["a", "b"], ["c", "d"]]`` per una tabella.
    """
    corpo = []
    for b in blocchi:
        if isinstance(b, str):
            corpo.append(_paragrafo(b))
        elif isinstance(b, tuple) and b[0] == "elenco":
            corpo.append(_paragrafo(b[1], elenco=True))
        elif isinstance(b, tuple):
            corpo.append(_paragrafo(b[1], stile=b[0]))
        else:
            righe = "".join(
                "<w:tr>" + "".join(f"<w:tc>{_paragrafo(c)}</w:tc>" for c in riga) + "</w:tr>" for riga in b
            )
            corpo.append(f"<w:tbl>{righe}</w:tbl>")
    documento = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{''.join(corpo)}<w:sectPr/></w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", _TIPI)
        z.writestr("_rels/.rels", _RELS)
        z.writestr("word/document.xml", documento)
    return buf.getvalue()


def _stringa_pdf(testo: str) -> bytes:
    t = testo.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return b"(" + t.encode("cp1252") + b")"


def crea_pdf(pagine: list[list[str]]) -> bytes:
    """Crea un PDF valido con una pagina per elemento; ogni pagina è una lista di righe.

    Una pagina vuota (``[]``) simula una scansione senza testo selezionabile.
    """
    oggetti: list[bytes] = []
    n = len(pagine)
    # 1 catalogo, 2 albero pagine, 3 font, poi per ogni pagina: oggetto pagina + contenuto.
    figli = " ".join(f"{4 + 2 * i} 0 R" for i in range(n))
    oggetti.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    oggetti.append(f"<< /Type /Pages /Kids [{figli}] /Count {n} >>".encode())
    oggetti.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    for i, righe in enumerate(pagine):
        flusso = b"BT /F1 12 Tf 72 770 Td 16 TL\n"
        for r in righe:
            flusso += _stringa_pdf(r) + b" Tj T*\n"
        flusso += b"ET"
        oggetti.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {5 + 2 * i} 0 R >>".encode()
        )
        oggetti.append(b"<< /Length " + str(len(flusso)).encode() + b" >>\nstream\n" + flusso + b"\nendstream")
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    posizioni = []
    for i, corpo in enumerate(oggetti, start=1):
        posizioni.append(out.tell())
        out.write(f"{i} 0 obj\n".encode() + corpo + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(oggetti) + 1}\n0000000000 65535 f \n".encode())
    for p in posizioni:
        out.write(f"{p:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(oggetti) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return out.getvalue()
