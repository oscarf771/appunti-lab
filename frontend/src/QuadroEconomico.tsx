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

const categorie = [
  { gruppo: "personale", azione: "Personale", risorsa: "Educatori", ore: "", tariffa: "",
    numero_educatori: 1, categoria_ore: "educative" },
  { gruppo: "materiale", azione: "Materiale", risorsa: "Materiale", importo: "", criterio: "" },
  { gruppo: "gestione", azione: "Spese di gestione", risorsa: "Spese di gestione", importo: "", criterio: "" },
  { gruppo: "assicurazione", azione: "Assicurazione", risorsa: "Assicurazione", importo: "", criterio: "" },
] satisfies VoceQuadro[];

const quadroComunita: DatiQuadro = { ...vuoto, percentuale_gestione: "0", voci: categorie };

export function aggiornaBudgetComunita(precedente?: DatiQuadro): DatiQuadro {
  if (!precedente) return quadroComunita;
  const mancanti = categorie.filter((categoria) => !precedente.voci.some((voce) =>
    voce.gruppo === categoria.gruppo && ("ore" in voce) === ("ore" in categoria)));
  return { ...precedente, voci: [...mancanti, ...precedente.voci] };
}

function voceDaCalcolare(voce: VoceQuadro) {
  return "ore" in voce ? Boolean(voce.ore || voce.tariffa) : Boolean(voce.importo);
}

export function quadroPerDocumento(dati: DatiQuadro | undefined): DatiQuadro | undefined {
  return dati && { ...dati, voci: dati.voci.filter(voceDaCalcolare) };
}

export function QuadroEconomico({ formatoId, quadro, iniziale, strutturato, modifica }: {
  formatoId: string;
  quadro: Quadro;
  iniziale?: DatiQuadro;
  strutturato?: boolean;
  modifica: (dati: DatiQuadro) => void;
}) {
  const [dati, impostaDati] = useState(iniziale ?? (strutturato ? quadroComunita : vuoto));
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
      impostaRisultato(await calcolaQuadro(formatoId, quadroPerDocumento(dati) ?? dati));
    } catch (errore) {
      impostaErrore(errore instanceof Error ? errore.message : "Calcolo non riuscito.");
    } finally {
      impostaAttesa(false);
    }
  }

  return <section className="pannello">
    <h4>{strutturato ? "Budget" : quadro.etichetta}</h4>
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
        const categoria = strutturato ? categorie.find((c) => c.gruppo === voce.gruppo && ("ore" in c) === ("ore" in voce)) : undefined;
        const attiva = voceDaCalcolare(voce);
        const indiceRisultato = dati.voci.slice(0, indice).filter(voceDaCalcolare).length;
        const totale = attiva ? risultato?.righe?.[indiceRisultato]?.importo : undefined;
        const base = { gruppo: voce.gruppo, azione: voce.azione, risorsa: voce.risorsa };
        return <fieldset key={chiavi[indice]} className="progetto-riga">
          <legend>{categoria ? categoria.azione : `Voce di costo ${indice + 1}`}</legend>
          <div className="quadro-griglia">
            {!categoria && <><label>Gruppo (es. 1)
              <input required pattern={String.raw`.*\S.*`} value={voce.gruppo}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, gruppo: evento.target.value })} />
            </label>
            <label>Nome dell’azione
              <input required pattern={String.raw`.*\S.*`} value={voce.azione}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, azione: evento.target.value })} />
            </label>
            </>}
            <label>{categoria?.gruppo === "personale" ? "Educatori / ruolo" : "Risorsa"}
              <input required pattern={String.raw`.*\S.*`} value={voce.risorsa}
                onChange={(evento) => aggiornaVoce(indice, { ...voce, risorsa: evento.target.value })} />
            </label>
          </div>
          {!categoria && <label>Tipo di costo
            <select value={"ore" in voce ? "ore" : "quota"} onChange={(evento) => aggiornaVoce(indice,
              evento.target.value === "ore"
                ? { ...base, ore: "", tariffa: "", categoria_ore: null }
                : { ...base, importo: "", criterio: "" }
            )}>
              <option value="quota">Quota forfettaria</option>
              <option value="ore">Ore e tariffa</option>
            </select>
          </label>}
          <div className="quadro-griglia" key={"ore" in voce ? "ore" : "quota"}>
            {"ore" in voce ? <>
              {categoria?.gruppo === "personale" && <label>Numero di educatori
                <input type="number" min={1} max={100000} step={1} required={attiva}
                  value={voce.numero_educatori ?? ""} onChange={(evento) =>
                    aggiornaVoce(indice, { ...voce, numero_educatori: evento.target.value ? evento.target.valueAsNumber : undefined })} />
              </label>}
              <Importo etichetta={categoria?.gruppo === "personale" ? "Ore per educatore" : "Ore"} valore={voce.ore} obbligatorio={!categoria || attiva} positivo
                modifica={(ore) => aggiornaVoce(indice, { ...voce, ore })} />
              <Importo etichetta="Tariffa oraria (€)" valore={voce.tariffa} obbligatorio={!categoria || attiva}
                modifica={(tariffa) => aggiornaVoce(indice, { ...voce, tariffa })} />
              <label>Tipo di ore
                <select value={voce.tipo_ore ?? ""} onChange={(evento) => {
                  const valore = evento.target.value;
                  const tipo_ore = valore === "frontali" || valore === "back_office" ? valore : null;
                  aggiornaVoce(indice, { ...voce, tipo_ore });
                }}>
                  <option value="">Non classificate</option>
                  <option value="frontali">Frontali (attività in presenza)</option>
                  <option value="back_office">Back office (programmazione, riunioni, verifiche)</option>
                </select>
              </label>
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
              <Importo etichetta="Importo (€)" valore={voce.importo} obbligatorio={!categoria}
                modifica={(importo) => aggiornaVoce(indice, { ...voce, importo })} />
              <label>Criterio della quota
                <input value={voce.criterio}
                  onChange={(evento) => aggiornaVoce(indice, { ...voce, criterio: evento.target.value })} />
              </label>
            </>}
          </div>
          {totale !== undefined && <p>Totale voce <strong>{euro.format(Number(totale))}</strong></p>}
          <button type="button" onClick={() => {
            impostaChiavi(chiavi.filter((_, i) => i !== indice));
            aggiorna({ ...dati, voci: dati.voci.filter((_, i) => i !== indice) });
          }}>Rimuovi voce {indice + 1}</button>
        </fieldset>;
      })}
      <div className="progetto-pulsanti">
        {strutturato && categorie.filter((c) => !dati.voci.some((v) => v.gruppo === c.gruppo) || c.gruppo === "personale")
          .map((c) => <button key={c.gruppo} type="button" onClick={() => {
            impostaChiavi([...chiavi, prossimaChiave.current++]);
            aggiorna({ ...dati, voci: [...dati.voci, c] });
          }}>Aggiungi {c.azione.toLowerCase()}</button>)}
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
        {risultato.ore_frontali !== undefined && <>
          <div><dt>Ore-persona frontali</dt><dd>{numero.format(Number(risultato.ore_frontali))}</dd></div>
          <div><dt>Ore-persona di back office</dt><dd>{numero.format(Number(risultato.ore_back_office ?? 0))}</dd></div>
          {Number(risultato.ore_non_classificate ?? 0) > 0 &&
            <div><dt>Ore-persona non classificate</dt><dd>{numero.format(Number(risultato.ore_non_classificate))}</dd></div>}
        </>}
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
