"""Renderizza le pagine del documento e il PDF in una cartella temporanea."""

from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory


class ConversionePDFNonRiuscita(RuntimeError):
    pass


def crea_anteprima(docx: bytes) -> tuple[bytes, list[bytes]]:
    soffice = shutil.which("soffice")
    pdftoppm = shutil.which("pdftoppm")
    if not soffice or not pdftoppm:
        raise ConversionePDFNonRiuscita("Per generare l’anteprima servono LibreOffice Writer e Poppler.")

    with TemporaryDirectory(prefix="appunti-lab-") as cartella:
        radice = Path(cartella)
        sorgente = radice / "progetto.docx"
        destinazione = radice / "progetto.pdf"
        try:
            sorgente.write_bytes(docx)
            subprocess.run(
                [soffice, f"-env:UserInstallation={(radice / 'profilo').as_uri()}", "--headless",
                 "--convert-to", "pdf:writer_pdf_Export", "--outdir", str(radice), str(sorgente)],
                check=True, timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            pdf = destinazione.read_bytes()
            subprocess.run(
                [pdftoppm, "-r", "120", "-png", str(destinazione), str(radice / "pagina")],
                check=True, timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            immagini = sorted(radice.glob("pagina-*.png"), key=lambda p: int(p.stem.rsplit("-", 1)[1]))
            pagine = [immagine.read_bytes() for immagine in immagini]
        except (OSError, subprocess.SubprocessError) as errore:
            raise ConversionePDFNonRiuscita("Impossibile generare l’anteprima. Riprova.") from errore
        if not pdf.startswith(b"%PDF-") or not pagine:
            raise ConversionePDFNonRiuscita("Il documento non è stato renderizzato correttamente.")
        return pdf, pagine
