import { useRef, useState } from "react";
import { calcolaQuadro } from "./apiFormati";
import type { DatiQuadro, Quadro, Risultato, VoceQuadro } from "./apiFormati";

const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const numero = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 12 });

function Importo({ etichetta, valore, modifica, predefinito, obbligatorio, max, positivo }: {
  etichetta: string;
  valore: string;
  modifica: (valore: string) => void;
  predefinito?: string;
  obbligatorio?: boolean;
  max?: number;
  positivo?: boolean;
}) {
  return <label>
    {etichetta}
    <input type="number" min={0} max={max} step="any" required={obbligatorio}
      inputMode="decimal" value={valore} placeholder={predefinito}
      onChange={(evento) => {
        const input = evento.currentTarget;
        input.setCustomValidity(positivo && input.value !== "" && input.valueAsNumber <= 0
          ? "Inserisci un numero di ore maggiore di zero." : "");
        modifica(input.value);
      }} />
  </label>;
}

const vuoto: DatiQuadro = {
  voci: [],
  massimale: null,
  percentuale_gestione: null,
  percentuale_iva: null,
  nota_costi_diretti: "",
};

export function QuadroEconomico({ formatoId, quadro, iniziale, modifica }: {
  formatoId: string;
  quadro: Quadro;
  iniziale?: DatiQuadro;
  modifica: (dati: DatiQuadro) => void;
}) {
  const [dati, impostaDati] = useState(iniziale ?? vuoto);
  const [chiavi, impostaChiavi] = useState(() => dati.voci.map((_, indice) => indice));
  const prossimaChiave = useRef(chiavi.length);
  const campi = useRef<HTMLFieldSetElement>(null);
  const [risultato, impostaRisultato] = useState<Risultato>();
  const [attesa, impostaAttesa] = useState(false);
  const [errore, impostaErrore] = useState("");

  function aggiorna(nuovi: DatiQuadro) {
    impostaDati(nuovi);
    impostaRisultato(undefined);
    impostaErrore("");
    modifica(nuovi);
  }

  function aggiornaVoce(indice: number, voce: VoceQuadro) {
    aggiorna({ ...dati, voci: dati.voci.map((corrente, i) => i === indice ? voce : corrente) });
  }

  async function calcola() {
    if (attesa || !campi.current) return;
    const nonValido = campi.current.querySelector<HTMLInputElement>("input:invalid");
    if (nonValido) {
      nonValido.reportValidity();
      return;
    }
    impostaErrore("");
    impostaAttesa(true);
    try {
      impostaRisultato(await calcolaQuadro(formatoId, dati));
    } catch (errore) {
      impostaErrore(errore instanceof Error ? errore.message : "Calcolo non riuscito.");
    } finally {
      impostaAttesa(false);
    }
  }

  return <section className="pannello">
    <h4>{quadro.etichetta}</h4>
    <fieldset className="quadro-campi" ref={campi} disabled={attesa}>
      <div className="quadro-griglia">
        <Importo etichetta="Massimale (€)" valore={dati.massimale ?? ""}
          modifica={(massimale) => aggiorna({ ...dati, massimale: massimale || null })} />
        <Importo etichetta="Gestione (%)" valore={dati.percentuale_gestione ?? ""} max={100}
          predefinito={numero.format(Number(quadro.percentuale_gestione))}
          modifica={(percentuale_gestione) => aggiorna({ ...dati, percentuale_gestione: percentuale_gestione || null })} />
        <Importo etichetta="IVA (%)" valore={dati.percentuale_iva ?? ""} max={100}
          predefinito={numero.format(Number(quadro.percentuale_iva))}
          modifica={(percentuale_iva) => aggiorna({ ...dati, percentuale_iva: percentuale_iva || null })} />
      </div>
      <label>Nota sui costi diretti
        <input value={dati.nota_costi_diretti}
          onChange={(evento) => aggiorna({ ...dati, nota_costi_diretti: evento.target.value })} />
      </label>
      {dati.voci.map((voce, indice) => {
        const base = { gruppo: voce.gruppo, azione: voce.azione, risorsa: voce.risorsa };
        return <fieldset key={chiavi[indice]} className="progetto-riga">
          <legend>Voce di costo {indice + 1}</legend>
          <div className="quadro-griglia">
            <label>Gruppo (es. 1)
              <input required pattern={String.raw`.*\S.*`} value={voce.gruppo}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, gruppo: evento.target.value })} />
            </label>
            <label>Nome dell’azione
              <input required pattern={String.raw`.*\S.*`} value={voce.azione}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, azione: evento.target.value })} />
            </label>
            <label>Risorsa
              <input required pattern={String.raw`.*\S.*`} value={voce.risorsa}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, risorsa: evento.target.value })} />
            </label>
          </div>
          <label>Tipo di costo
            <select value={"ore" in voce ? "ore" : "quota"} onChange={(evento) => aggiornaVoce(indice,
              evento.target.value === "ore"
                ? { ...base, ore: "", tariffa: "", categoria_ore: null }
                : { ...base, importo: "", criterio: "" }
            )}>
              <option value="quota">Quota forfettaria</option>
              <option value="ore">Ore e tariffa</option>
            </select>
          </label>
          <div className="quadro-griglia" key={"ore" in voce ? "ore" : "quota"}>
            {"ore" in voce ? <>
              <Importo etichetta="Ore" valore={voce.ore} obbligatorio positivo
                modifica={(ore) => aggiornaVoce(indice, { ...voce, ore })} />
              <Importo etichetta="Tariffa oraria (€)" valore={voce.tariffa} obbligatorio
                modifica={(tariffa) => aggiornaVoce(indice, { ...voce, tariffa })} />
              <label>Categoria delle ore
                <select value={voce.categoria_ore ?? ""} onChange={(evento) => {
                  const valore = evento.target.value;
                  const categoria_ore = valore === "educative" || valore === "specialistiche" ? valore : null;
                  aggiornaVoce(indice, { ...voce, categoria_ore });
                }}>
                  <option value="">Non specificata</option>
                  <option value="educative">Educative</option>
                  <option value="specialistiche">Specialistiche</option>
                </select>
              </label>
            </> : <>
              <Importo etichetta="Importo (€)" valore={voce.importo} obbligatorio
                modifica={(importo) => aggiornaVoce(indice, { ...voce, importo })} />
              <label>Criterio della quota
                <input value={voce.criterio}
                  onChange={(evento) => aggiornaVoce(indice, { ...voce, criterio: evento.target.value })} />
              </label>
            </>}
          </div>
          <button type="button" onClick={() => {
            impostaChiavi(chiavi.filter((_, i) => i !== indice));
            aggiorna({ ...dati, voci: dati.voci.filter((_, i) => i !== indice) });
          }}>Rimuovi voce {indice + 1}</button>
        </fieldset>;
      })}
      <div className="progetto-pulsanti">
        <button type="button" onClick={() => {
          impostaChiavi([...chiavi, prossimaChiave.current++]);
          aggiorna({ ...dati, voci: [...dati.voci, { gruppo: "", azione: "", risorsa: "", importo: "", criterio: "" }] });
        }}>Aggiungi voce di costo</button>
        <button type="button" onClick={() => void calcola()}>Calcola budget</button>
      </div>
    </fieldset>
    {attesa && <p role="status">Calcolo in corso…</p>}
    {errore && <p className="errore" role="alert">{errore}</p>}
    {risultato && <div className="quadro-risultato" aria-live="polite">
      <dl>
        {risultato.totali_azione.map((azione) =>
          <div key={azione.gruppo}><dt>{azione.etichetta}</dt><dd>{euro.format(Number(azione.totale))}</dd></div>)}
        <div><dt>Costi diretti</dt><dd>{euro.format(Number(risultato.totale_costi_diretti))}</dd></div>
        <div><dt>Gestione ({numero.format(Number(risultato.percentuale_gestione))}%)</dt><dd>{euro.format(Number(risultato.gestione))}</dd></div>
        <div><dt>Subtotale</dt><dd>{euro.format(Number(risultato.subtotale))}</dd></div>
        <div><dt>IVA ({numero.format(Number(risultato.percentuale_iva))}%)</dt><dd>{euro.format(Number(risultato.iva))}</dd></div>
        <div className="quadro-totale"><dt>Totale</dt><dd>{euro.format(Number(risultato.totale))}</dd></div>
        {risultato.disponibilita !== null &&
          <div><dt>Disponibilità residua</dt><dd>{euro.format(Number(risultato.disponibilita))}</dd></div>}
      </dl>
      {risultato.avvisi.map((avviso) => <p key={avviso} className="avviso">{avviso}</p>)}
    </div>}
  </section>;
}
