import { useEffect, useState } from "react";
import { ArchivioAppunti } from "./ArchivioAppunti";
import { Progettazione } from "./Progettazione";
import { CHIAVE_FORMATO, CHIAVE_PAGINA, leggiBozza, salvaBozza } from "./bozza";

export default function App() {
  const [formatIniziale] = useState(() => new URL(window.location.href).searchParams.get("format") || undefined);
  const [pagina, impostaPagina] = useState<"archivio" | "progettazione">(() =>
    formatIniziale || leggiBozza<string>(CHIAVE_PAGINA) === "progettazione" ? "progettazione" : "archivio");
  const [progettazioneAperta, apriProgettazione] = useState(pagina === "progettazione");

  useEffect(() => {
    if (!formatIniziale) return;
    salvaBozza(CHIAVE_PAGINA, "progettazione");
    salvaBozza(CHIAVE_FORMATO, formatIniziale);
  }, [formatIniziale]);

  function vaiA(destinazione: typeof pagina) {
    if (destinazione === "archivio") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("format")) {
        url.searchParams.delete("format");
        window.history.replaceState(null, "", url);
      }
    }
    if (destinazione === "progettazione") apriProgettazione(true);
    impostaPagina(destinazione);
    salvaBozza(CHIAVE_PAGINA, destinazione);
  }
  return (
    <div className="app">
      <header className="testata">
        <h1>Appunti Lab</h1>
        <p>Progettazione educativa a partire dal materiale di Appunti (accesso in sola lettura).</p>
        <nav className="navigazione-lab" aria-label="Aree di Appunti Lab">
          <button type="button" aria-pressed={pagina === "archivio"} onClick={() => vaiA("archivio")}>
            Archivio
          </button>
          <button type="button" aria-pressed={pagina === "progettazione"} onClick={() => vaiA("progettazione")}>
            Progettazione
          </button>
        </nav>
      </header>
      <main>
        <div hidden={pagina !== "archivio"}><ArchivioAppunti /></div>
        {progettazioneAperta && <div hidden={pagina !== "progettazione"}><Progettazione formatIniziale={formatIniziale} /></div>}
      </main>
    </div>
  );
}
