import { useState } from "react";
import { ArchivioAppunti } from "./ArchivioAppunti";
import { Progettazione } from "./Progettazione";

export default function App() {
  const [pagina, impostaPagina] = useState<"archivio" | "progettazione">("archivio");
  const [progettazioneAperta, apriProgettazione] = useState(false);
  return (
    <div className="app">
      <header className="testata">
        <h1>Appunti Lab</h1>
        <p>Progettazione educativa a partire dal materiale di Appunti (accesso in sola lettura).</p>
        <nav className="navigazione-lab" aria-label="Aree di Appunti Lab">
          <button type="button" aria-pressed={pagina === "archivio"} onClick={() => impostaPagina("archivio")}>
            Archivio
          </button>
          <button type="button" aria-pressed={pagina === "progettazione"} onClick={() => {
            apriProgettazione(true);
            impostaPagina("progettazione");
          }}>
            Progettazione
          </button>
        </nav>
      </header>
      <main>
        <div hidden={pagina !== "archivio"}><ArchivioAppunti /></div>
        {progettazioneAperta && <div hidden={pagina !== "progettazione"}><Progettazione /></div>}
      </main>
    </div>
  );
}
