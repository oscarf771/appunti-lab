import { useState } from "react";
import type { ParteFissa, Valori } from "./apiFormati";

const etichette: Record<string, string> = {
  intestazione: "Intestazione",
  contatti_ente: "Recapiti dell’ente",
  titolo: "Titolo fisso",
  consenso_scuola: "Consenso per i contatti con la scuola",
  consenso_privacy: "Testo sul trattamento dei dati personali",
  firma_servizio: "Testo per la firma del servizio",
};

export function leggiTestiFissi(chiave: string): Valori {
  try {
    return JSON.parse(window.localStorage.getItem(chiave) ?? "{}") as Valori;
  } catch {
    return {};
  }
}

export function TestiFissi({ elementi, personalizzati, chiave, salva, annulla }: {
  elementi: ParteFissa[];
  personalizzati: Valori;
  chiave: string;
  salva: (testi: Valori) => void;
  annulla: () => void;
}) {
  const [testi, impostaTesti] = useState(personalizzati);
  const [errore, impostaErrore] = useState(false);

  return <form className="pannello" onSubmit={(evento) => {
    evento.preventDefault();
    try {
      window.localStorage.setItem(chiave, JSON.stringify(testi));
      salva(testi);
    } catch {
      impostaErrore(true);
    }
  }}>
    <div>
      <h4>Testi fissi del format</h4>
      <p>Le modifiche salvate valgono per i progetti di questo format in questo browser.</p>
    </div>
    {elementi.map((el) => <label key={el.id}>
      {etichette[el.id] ?? el.id.replaceAll("_", " ")}
      <textarea rows={Math.max(2, el.testo.split("\n").length)}
        value={testi[el.id] ?? el.testo}
        onChange={(evento) => impostaTesti({ ...testi, [el.id]: evento.target.value })} />
    </label>)}
    {errore && <p className="errore" role="alert">Il browser non ha potuto salvare i testi fissi.</p>}
    <div className="progetto-pulsanti">
      <button type="submit" className="progetto-primario">Salva testi fissi</button>
      <button type="button" onClick={annulla}>Annulla</button>
      <button type="button" onClick={() => impostaTesti({})}>Ripristina testi originali</button>
    </div>
  </form>;
}
