import { useEffect, useState } from "react";
import { ContenutoFile, Elenco, elencaCartella, formattaDimensione, leggiFile, Voce } from "./api";

const ICONE: Record<string, string> = { cartella: "📁", testo: "📄", documento: "📝", audio: "🎧", altro: "📎" };

export function ArchivioAppunti() {
  const [percorso, setPercorso] = useState("");
  const [elenco, setElenco] = useState<Elenco | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [file, setFile] = useState<ContenutoFile | null>(null);
  const [erroreFile, setErroreFile] = useState<string | null>(null);

  useEffect(() => {
    let attivo = true;
    setErrore(null);
    elencaCartella(percorso)
      .then((e) => attivo && setElenco(e))
      .catch((e: Error) => attivo && setErrore(e.message));
    return () => {
      attivo = false;
    };
  }, [percorso]);

  const apri = (v: Voce) => {
    if (v.tipo === "cartella") {
      setFile(null);
      setErroreFile(null);
      setPercorso(v.percorso);
      return;
    }
    setErroreFile(null);
    leggiFile(v.percorso)
      .then(setFile)
      .catch((e: Error) => {
        setFile(null);
        setErroreFile(e.message);
      });
  };

  const segmenti = percorso ? percorso.split("/") : [];

  return (
    <div className="archivio">
      <section className="pannello elenco" aria-label="Cartelle di Appunti">
        <nav className="briciole" aria-label="Percorso">
          <button onClick={() => setPercorso("")}>Archivio</button>
          {segmenti.map((s, i) => (
            <span key={i}>
              {" / "}
              <button onClick={() => setPercorso(segmenti.slice(0, i + 1).join("/"))}>{s}</button>
            </span>
          ))}
        </nav>
        {errore && <p role="alert" className="errore">{errore}</p>}
        {elenco && elenco.voci.length === 0 && <p className="vuoto">Cartella vuota.</p>}
        <ul>
          {elenco?.voci.map((v) => (
            <li key={v.percorso}>
              <button className="voce" onClick={() => apri(v)}>
                <span aria-hidden="true">{ICONE[v.tipo === "cartella" ? "cartella" : v.categoria ?? "altro"]}</span>
                <span className="nome">{v.nome}</span>
                <span className="meta">{formattaDimensione(v.dimensione)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="pannello anteprima" aria-label="Anteprima">
        {erroreFile && <p role="alert" className="errore">{erroreFile}</p>}
        {file ? (
          <>
            <h2>{file.nome}</h2>
            <pre>{file.testo}</pre>
          </>
        ) : (
          !erroreFile && <p className="vuoto">Seleziona un file per vederne l'anteprima. I file non vengono mai modificati.</p>
        )}
      </section>
    </div>
  );
}
