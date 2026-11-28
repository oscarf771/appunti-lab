import { useState } from "react";
import type { Campo, Valori } from "./apiFormati";
import { proponiPercorso, type Proposta, type Incontro } from "./propostaEducativa";

export const ACCOMPAGNAMENTO = "accompagnamento_educativo";

const gruppi = {
  nome_cognome: [["nome", "Nome"], ["cognome", "Cognome"]],
  nascita: [["data", "Data di nascita", "date"], ["luogo", "Luogo di nascita"]],
  residenza: [["via", "Via"], ["civico", "Numero civico"], ["cap", "CAP"], ["paese", "Paese / Comune"], ["provincia", "Provincia"]],
  genitori: [["nome_madre", "Nome madre"], ["cognome_madre", "Cognome madre"], ["nome_padre", "Nome padre"], ["cognome_padre", "Cognome padre"]],
  telefono: [["telefono_madre", "Telefono madre", "tel"], ["telefono_padre", "Telefono padre", "tel"]],
} as const;

type Gruppo = keyof typeof gruppi;
export type DatiAccompagnamento = { campi: Partial<Record<Gruppo, Valori>>; incontri: Incontro[]; anamnesi: string };
export const datiVuoti: DatiAccompagnamento = { campi: {}, incontri: [], anamnesi: "" };
const giorni = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const unisci = (valori: (string | undefined)[], separatore = " ") => valori.map((v) => v?.trim()).filter(Boolean).join(separatore);

export function campoStrutturato(id: string): id is Gruppo | "giorni_ora_luogo" {
  return Object.hasOwn(gruppi, id) || id === "giorni_ora_luogo";
}

export function valoriPerWord(valori: Valori, dati: DatiAccompagnamento): Valori {
  const { nome_cognome: n = {}, nascita = {}, residenza: r = {}, genitori: g = {}, telefono = {} } = dati.campi;
  const data = nascita.data?.split("-").reverse().join("/");
  const madre = unisci([g.nome_madre, g.cognome_madre]);
  const padre = unisci([g.nome_padre, g.cognome_padre]);
  const strutturati: Valori = {
    nome_cognome: unisci([n.nome, n.cognome]),
    nascita: unisci([data, nascita.luogo], " · "),
    residenza: unisci([unisci([r.via, r.civico]), unisci([r.cap, r.paese, r.provincia?.toUpperCase()])], ", "),
    genitori: unisci([madre && `Madre: ${madre}`, padre && `Padre: ${padre}`], "\n"),
    telefono: unisci([telefono.numero, telefono.telefono_madre && `Madre: ${telefono.telefono_madre.trim()}`,
      telefono.telefono_padre && `Padre: ${telefono.telefono_padre.trim()}`], "\n"),
    giorni_ora_luogo: unisci(dati.incontri.map(({ giorno, inizio, fine, luogo }) =>
      unisci([giorno, unisci([inizio, fine], "–"), luogo], " · ")), "\n"),
  };
  const risultato = { ...valori };
  for (const [id, testo] of Object.entries(strutturati)) {
    if (testo) risultato[id] = unisci([valori[id], testo], "\n");
  }
  return risultato;
}

export function CampoAccompagnamento({ campo, dati, precedente, modificaPrecedente, modifica }: {
  campo: Campo & { id: Gruppo | "giorni_ora_luogo" };
  dati: DatiAccompagnamento;
  precedente: string;
  modificaPrecedente: (testo: string) => void;
  modifica: (dati: DatiAccompagnamento) => void;
}) {
  const [mostraPrecedente] = useState(Boolean(precedente));
  const [mostraTelefonoPrecedente] = useState(Boolean(dati.campi.telefono?.numero));
  const id = campo.id;
  return <div className="accompagnamento-campo">
    <h4>{campo.etichetta}</h4>
    {id === "telefono" && mostraTelefonoPrecedente && <label>Numero già salvato senza genitore associato
      <input type="tel" value={dati.campi.telefono?.numero ?? ""} onChange={(e) => modifica({ ...dati, campi: {
        ...dati.campi, telefono: { ...dati.campi.telefono, numero: e.target.value },
      } })} />
    </label>}
    {mostraPrecedente && <label>Testo dalla bozza precedente
      <textarea rows={2} value={precedente} onChange={(e) => modificaPrecedente(e.target.value)} />
      <small>Puoi rimuoverlo dopo aver trasferito i dati nei nuovi campi.</small>
    </label>}
    {id === "giorni_ora_luogo" ? <Orari incontri={dati.incontri}
      modifica={(incontri) => modifica({ ...dati, incontri })} /> :
      <div className="quadro-griglia">
        {gruppi[id].map(([chiave, etichetta, tipo]) => <label key={chiave}>{etichetta}
          <input type={tipo ?? "text"} value={dati.campi[id]?.[chiave] ?? ""}
            inputMode={chiave === "cap" ? "numeric" : undefined}
            pattern={chiave === "cap" ? "[0-9]{5}" : chiave === "provincia" ? "[A-Za-z]{2}" :
              tipo === "tel" ? String.raw`\+?(?=(?:\D*[0-9]){5,15}\D*$)[0-9 \(\)\-]{5,24}` : undefined}
            maxLength={chiave === "cap" ? 5 : chiave === "provincia" ? 2 : tipo === "tel" ? 24 : undefined}
            placeholder={chiave === "cap" ? "37029" : chiave === "provincia" ? "VR" : tipo === "tel" ? "+39 045 1234567" : undefined}
            onChange={(e) => modifica({ ...dati, campi: { ...dati.campi,
              [id]: { ...dati.campi[id], [chiave]: chiave === "provincia" ? e.target.value.toUpperCase() : e.target.value },
            } })} />
        </label>)}
      </div>}
  </div>;
}

function Orari({ incontri, modifica }: { incontri: Incontro[]; modifica: (incontri: Incontro[]) => void }) {
  return <div>
    {incontri.map((incontro, indice) => {
      function aggiorna(campo: keyof Incontro, valore: string) {
        modifica(incontri.map((riga, i) => i === indice ? { ...riga, [campo]: valore } : riga));
      }
      return <fieldset className="progetto-riga" key={indice}>
        <legend>Incontro {indice + 1}</legend>
        <div className="quadro-griglia">
          <label>Giorno della settimana
            <select value={incontro.giorno} onChange={(e) => aggiorna("giorno", e.target.value)}>
              <option value="">Scegli un giorno</option>
              {giorni.map((giorno) => <option key={giorno}>{giorno}</option>)}
            </select>
          </label>
          <label>Ora di inizio<input type="time" value={incontro.inizio} onChange={(e) => aggiorna("inizio", e.target.value)} /></label>
          <label>Ora di fine<input type="time" value={incontro.fine} onChange={(e) => aggiorna("fine", e.target.value)} /></label>
          <label>Luogo<input value={incontro.luogo} onChange={(e) => aggiorna("luogo", e.target.value)} /></label>
        </div>
        <button type="button" onClick={() => modifica(incontri.filter((_, i) => i !== indice))}>Rimuovi incontro {indice + 1}</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => modifica([...incontri, { giorno: "", inizio: "", fine: "", luogo: "" }])}>Aggiungi incontro</button>
  </div>;
}

const sezioni = { obiettivi: "Obiettivi", attivita: "Attività", monitoraggio: "Azioni di monitoraggio" } as const;

export function Anamnesi({ testo, modifica, applica }: {
  testo: string; modifica: (testo: string) => void; applica: (proposta: Proposta) => void;
}) {
  const [proposta, impostaProposta] = useState<Proposta>();
  return <section className="pannello accompagnamento-campo">
    <h4>Punto di partenza</h4>
    <label>Breve anamnesi e bisogno educativo
      <textarea rows={5} value={testo} onChange={(e) => {
        modifica(e.target.value);
        impostaProposta(undefined);
      }} placeholder="Descrivi il bisogno, quando si manifesta e quali risorse sono già presenti." />
    </label>
    <div><button type="button" disabled={!testo.trim()} onClick={() => impostaProposta(proponiPercorso(testo))}>Proponi percorso educativo</button></div>
    {proposta && <div className="proposta-educativa" aria-label="Proposta educativa">
      {Object.entries(sezioni).map(([id, titolo]) => <div key={id}>
        <strong>{titolo}</strong>
        <ul>{proposta[id as keyof typeof sezioni].map((riga) => <li key={riga}>{riga}</li>)}</ul>
      </div>)}
      {proposta.educatore && <div><strong>Educatore</strong><p>{proposta.educatore}</p></div>}
      {proposta.incontri.length > 0 && <div><strong>Disponibilità per gli incontri</strong>
        <ul>{proposta.incontri.map((riga) => <li key={JSON.stringify(riga)}>
          {unisci([riga.giorno, unisci([riga.inizio, riga.fine], "–"), riga.luogo], " · ")}
        </li>)}</ul>
      </div>}
      <button type="button" onClick={() => { applica(proposta); impostaProposta(undefined); }}>Aggiungi ai campi del progetto</button>
    </div>}
  </section>;
}
