import { useEffect, useRef, useState } from "react";
import { elencaFormati, leggiFormato, scaricaProgetto, verificaProgetto } from "./apiFormati";
import type { Campo, Compilazione, DatiQuadro, Formato, Scheda, Valori } from "./apiFormati";
import { QuadroEconomico } from "./QuadroEconomico";
import { CHIAVE_FORMATO, leggiBozza, salvaBozza } from "./bozza";
import { ACCOMPAGNAMENTO, Anamnesi, CampoAccompagnamento, campoStrutturato, datiVuoti, valoriPerWord } from "./Accompagnamento";
import type { DatiAccompagnamento } from "./Accompagnamento";
import "./progettazione.css";

function messaggio(errore: unknown) {
  return errore instanceof Error ? errore.message : "Richiesta non riuscita.";
}

export function Progettazione() {
  const [schede, impostaSchede] = useState<Scheda[]>();
  const [scelta, scegli] = useState(() => leggiBozza<string>(CHIAVE_FORMATO) ?? "");
  const [aperti, apri] = useState<string[]>(scelta ? [scelta] : []);
  const [errore, impostaErrore] = useState("");
  const [tentativo, riprova] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    elencaFormati(controller.signal).then(({ formati }) => impostaSchede(formati)).catch((errore: unknown) => {
      if (!controller.signal.aborted) impostaErrore(messaggio(errore));
    });
    return () => controller.abort();
  }, [tentativo]);

  return (
    <section className="progettazione" aria-labelledby="titolo-progettazione">
      <header className="progettazione-intro">
        <h2 id="titolo-progettazione">Nuovo progetto educativo</h2>
        {schede && schede.length > 0 && <label>
          Format di progettazione
          <select value={scelta} onChange={(evento) => {
            const id = evento.target.value;
            scegli(id);
            salvaBozza(CHIAVE_FORMATO, id);
            if (id) apri((correnti) => correnti.includes(id) ? correnti : [...correnti, id]);
          }}>
            <option value="">Scegli un format</option>
            {schede.map((scheda) => <option key={scheda.id} value={scheda.id}>{scheda.nome}</option>)}
          </select>
        </label>}
      </header>
      {errore ? <div className="pannello">
        <p className="errore" role="alert">{errore}</p>
        <button type="button" onClick={() => { impostaErrore(""); riprova(tentativo + 1); }}>Riprova</button>
      </div> : !schede ? <p role="status">Caricamento dei format…</p> :
        schede.length === 0 && <p>Nessun format disponibile.</p>}
      {aperti.filter((id) => schede?.some((scheda) => scheda.id === id)).map((id) => <div key={id} hidden={id !== scelta}><CaricaFormato id={id} /></div>)}
    </section>
  );
}

function CaricaFormato({ id }: { id: string }) {
  const [formato, impostaFormato] = useState<Formato>();
  const [errore, impostaErrore] = useState("");
  const [tentativo, riprova] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    leggiFormato(id, controller.signal).then(impostaFormato).catch((errore: unknown) => {
      if (!controller.signal.aborted) impostaErrore(messaggio(errore));
    });
    return () => controller.abort();
  }, [id, tentativo]);
  if (errore) return <div className="pannello">
    <p className="errore" role="alert">{errore}</p>
    <button type="button" onClick={() => { impostaErrore(""); riprova(tentativo + 1); }}>Riprova</button>
  </div>;
  return formato ? <EditorProgetto formato={formato} /> : <p role="status">Caricamento del format…</p>;
}

function CampoProgetto({ campo, valore, modifica }: {
  campo: Campo; valore: string; modifica: (valore: string) => void;
}) {
  return <label>
    {campo.etichetta}{campo.obbligatorio && <span className="campo-obbligatorio"> · da compilare</span>}
    {campo.natura === "contenuto" && campo.resa !== "titolo" && campo.resa !== "in_linea" ?
      <textarea rows={4} value={valore} onChange={(evento) => modifica(evento.target.value)} /> :
      <input value={valore} onChange={(evento) => modifica(evento.target.value)} />}
    {campo.suggerimento && <small>{campo.suggerimento}</small>}
  </label>;
}

type RigaAzione = { chiave: number; valori: Valori };
type Bozza = { valori: Valori; azioni: Record<string, RigaAzione[]>; quadro?: DatiQuadro; accompagnamento?: DatiAccompagnamento };

function EditorProgetto({ formato }: { formato: Formato }) {
  const chiaveBozza = `appunti-lab:bozza:${formato.id}:${formato.versione}`;
  const [iniziale] = useState(() => leggiBozza<Bozza>(chiaveBozza));
  const prossimoId = useRef(Math.max(-1, ...Object.values(iniziale?.azioni ?? {}).flat().map((riga) => riga.chiave)) + 1);
  const modulo = useRef<HTMLFormElement>(null);
  const [valori, impostaValori] = useState<Valori>(iniziale?.valori ?? {});
  const [azioni, impostaAzioni] = useState<Record<string, RigaAzione[]>>(iniziale?.azioni ?? {});
  const [quadro, impostaQuadro] = useState<DatiQuadro | undefined>(iniziale?.quadro);
  const individuale = formato.id === ACCOMPAGNAMENTO;
  const [accompagnamento, impostaAccompagnamento] = useState(iniziale?.accompagnamento ?? datiVuoti);
  const [bozzaSalvata, impostaBozzaSalvata] = useState<boolean>();
  const [attesa, impostaAttesa] = useState(false);
  const [errore, impostaErrore] = useState("");
  const [avvisi, impostaAvvisi] = useState<string[]>();
  const [scaricato, impostaScaricato] = useState(false);

  useEffect(() => {
    impostaBozzaSalvata(salvaBozza(chiaveBozza, { valori, azioni, quadro, accompagnamento: individuale ? accompagnamento : undefined }));
  }, [chiaveBozza, valori, azioni, quadro, individuale, accompagnamento]);

  function invalidaEsito() {
    impostaAvvisi(undefined);
    impostaErrore("");
    impostaScaricato(false);
  }

  async function invia(scarica: boolean) {
    if (attesa || !modulo.current?.reportValidity()) return;
    invalidaEsito();
    impostaAttesa(true);
    const dati: Compilazione = {
      formato_id: formato.id,
      versione_formato: formato.versione,
      valori: individuale ? valoriPerWord(valori, accompagnamento) : valori,
      azioni: Object.fromEntries(Object.entries(azioni).map(([id, righe]) => [id, righe.map((riga) => riga.valori)])),
      quadro_economico: quadro,
    };
    try {
      const verifica = await verificaProgetto(dati);
      impostaAvvisi(verifica.avvisi);
      if (scarica) {
        const file = await scaricaProgetto(dati);
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${formato.id}.docx`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        impostaScaricato(true);
      }
    } catch (errore) {
      impostaErrore(messaggio(errore));
    } finally {
      impostaAttesa(false);
    }
  }

  return (
    <form ref={modulo} onSubmit={(evento) => { evento.preventDefault(); void invia(false); }}>
      <div className="pannello progetto-intestazione">
        <h3>{formato.nome}</h3>
        {formato.descrizione && <p>{formato.descrizione}</p>}
      </div>
      <fieldset disabled={attesa} className="progetto-campi" onChange={invalidaEsito}>
        {individuale && <Anamnesi testo={accompagnamento.anamnesi}
          modifica={(anamnesi) => impostaAccompagnamento({ ...accompagnamento, anamnesi })}
          applica={(proposta) => {
            impostaValori((correnti) => {
              const aggiornati = { ...correnti };
              for (const id of ["obiettivi", "attivita", "monitoraggio"] as const) {
                const righe = proposta[id];
                const testo = correnti[id] ?? "";
                const nuove = righe.map((riga) => `- ${riga}`).filter((riga) => !testo.split("\n").includes(riga));
                aggiornati[id] = [testo, ...nuove].filter(Boolean).join("\n");
              }
              if (proposta.educatore && !correnti.educatore?.trim()) aggiornati.educatore = proposta.educatore;
              return aggiornati;
            });
            impostaAccompagnamento((corrente) => {
              const incontri = [...corrente.incontri];
              for (const incontro of proposta.incontri) {
                if (!incontri.some((riga) => riga.giorno === incontro.giorno && riga.inizio === incontro.inizio &&
                  riga.fine === incontro.fine && riga.luogo === incontro.luogo)) incontri.push(incontro);
              }
              return { ...corrente, incontri };
            });
            invalidaEsito();
          }} />}
        {formato.elementi.map((elemento) => {
          switch (elemento.tipo) {
            case "campo":
              if (individuale && campoStrutturato(elemento.id)) {
                return <div className="pannello" key={elemento.id}>
                  <CampoAccompagnamento campo={{ ...elemento, id: elemento.id }} dati={accompagnamento}
                    precedente={valori[elemento.id] ?? ""}
                    modificaPrecedente={(testo) => impostaValori({ ...valori, [elemento.id]: testo })}
                    modifica={(dati) => { impostaAccompagnamento(dati); invalidaEsito(); }} />
                </div>;
              }
              return <div className="pannello" key={elemento.id}>
                <CampoProgetto campo={elemento} valore={valori[elemento.id] ?? ""}
                  modifica={(valore) => impostaValori({ ...valori, [elemento.id]: valore })} />
              </div>;
            case "fisso":
              return <div className="pannello progetto-testo-fisso" key={elemento.id}>{elemento.testo}</div>;
            case "firme":
              return <div className="pannello progetto-firme" key={elemento.id}>
                {elemento.colonne.map((firma, indice) => <span key={indice}>{firma}</span>)}
              </div>;
            case "quadro_economico":
              return <QuadroEconomico key={elemento.id} formatoId={formato.id} quadro={elemento} iniziale={iniziale?.quadro} modifica={(dati) => {
                impostaQuadro(dati);
                invalidaEsito();
              }} />;
            case "azioni": {
              const righe = azioni[elemento.id] ?? [];
              function aggiorna(nuove: RigaAzione[]) {
                impostaAzioni({ ...azioni, [elemento.id]: nuove });
                invalidaEsito();
              }
              return <section className="pannello" key={elemento.id}>
                <h4>{elemento.etichetta}</h4>
                {elemento.minimo > 0 && <p>Azioni previste dal format: almeno {elemento.minimo}.</p>}
                {righe.map((riga, indice) => <fieldset key={riga.chiave} className="progetto-riga">
                  <legend>Azione {indice + 1}</legend>
                  {elemento.campi.map((campo) => <CampoProgetto key={campo.id} campo={campo}
                    valore={riga.valori[campo.id] ?? ""} modifica={(valore) => aggiorna(righe.map((corrente) =>
                      corrente.chiave === riga.chiave ? { ...riga, valori: { ...riga.valori, [campo.id]: valore } } : corrente
                    ))} />)}
                  <button type="button" onClick={() => aggiorna(righe.filter((corrente) => corrente.chiave !== riga.chiave))}>
                    Rimuovi azione {indice + 1}
                  </button>
                </fieldset>)}
                <button type="button" onClick={() => aggiorna([...righe, { chiave: prossimoId.current++, valori: {} }])}>
                  Aggiungi azione
                </button>
              </section>;
            }
          }
        })}
      </fieldset>
      <footer className="pannello progetto-comandi">
        {bozzaSalvata === false && <p className="errore" role="alert">Il browser non ha potuto salvare la bozza. Scarica il Word prima di ricaricare la pagina.</p>}
        {bozzaSalvata && <p className="dettagli">La bozza viene salvata automaticamente in questa scheda.</p>}
        <p>I campi obbligatori vuoti compariranno nel Word come [DA DEFINIRE].</p>
        <div className="progetto-pulsanti">
          <button type="submit" disabled={attesa}>Verifica compilazione</button>
          <button className="progetto-primario" type="button" disabled={attesa} onClick={() => void invia(true)}>
            Scarica Word
          </button>
        </div>
        {attesa && <p role="status">Elaborazione in corso…</p>}
        {scaricato && <p role="status">Download del documento avviato.</p>}
        {errore && <p className="errore" role="alert">{errore}</p>}
        {avvisi && <div role="status">
          {avvisi.length === 0 ? <p>Compilazione completa.</p> : <ul className="progetto-avvisi">
            {avvisi.map((avviso, indice) => <li key={indice}>{avviso}</li>)}
          </ul>}
        </div>}
      </footer>
    </form>
  );
}
