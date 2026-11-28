import { useState } from "react";
import { ArchivioAppunti } from "./ArchivioAppunti";
import { Progettazione } from "./Progettazione";
import { CHIAVE_PAGINA, leggiBozza, salvaBozza } from "./bozza";

export default function App() {
  const [pagina, impostaPagina] = useState<"archivio" | "progettazione">(() =>
    leggiBozza<string>(CHIAVE_PAGINA) === "progettazione" ? "progettazione" : "archivio");
  const [progettazioneAperta, apriProgettazione] = useState(pagina === "progettazione");

  function vaiA(destinazione: typeof pagina) {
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
        {progettazioneAperta && <div hidden={pagina !== "progettazione"}><Progettazione /></div>}
      </main>
    </div>
  );
}
