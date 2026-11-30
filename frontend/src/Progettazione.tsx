import { useEffect, useRef, useState } from "react";
import { creaAnteprima, elencaFormati, leggiFormato, scaricaProgetto, verificaProgetto } from "./apiFormati";
import type { Campo, Compilazione, DatiQuadro, DocumentoRenderizzato, Formato, PropostaComunita, Scheda, Valori } from "./apiFormati";
import { aggiornaBudgetComunita, quadroPerDocumento, QuadroEconomico } from "./QuadroEconomico";
import { CHIAVE_FORMATO, leggiBozza, salvaBozza } from "./bozza";
import { ACCOMPAGNAMENTO, Anamnesi, CampoAccompagnamento, campoStrutturato, datiVuoti, valoriPerWord } from "./Accompagnamento";
import type { DatiAccompagnamento } from "./Accompagnamento";
import { FontiProgetto, materialeVuoto, type Materiale } from "./FontiProgetto";
import { leggiTestiFissi, TestiFissi } from "./TestiFissi";
import "./progettazione.css";

function messaggio(errore: unknown) {
  return errore instanceof Error ? errore.message : "Richiesta non riuscita.";
}

export function Progettazione({ formatIniziale }: { formatIniziale?: string }) {
  const [schede, impostaSchede] = useState<Scheda[]>();
  const [scelta, scegli] = useState(() => formatIniziale ?? leggiBozza<string>(CHIAVE_FORMATO) ?? "");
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
            const url = new URL(window.location.href);
            if (url.searchParams.has("format")) {
              url.searchParams.delete("format");
              window.history.replaceState(null, "", url);
            }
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
type Anteprima = { dati: Compilazione; documento: DocumentoRenderizzato };
type Bozza = { archivioId?: string; valori: Valori; azioni: Record<string, RigaAzione[]>; quadro?: DatiQuadro; accompagnamento?: DatiAccompagnamento; materiale?: Materiale; budgetComunitaAggiornato?: boolean; ultimaProposta?: PropostaComunita };

type BozzaArchiviata = { id: string; titolo: string; aggiornata: string; dati: Bozza };

function EditorProgetto({ formato }: { formato: Formato }) {
  const chiaveBozza = `appunti-lab:bozza:${formato.id}:${formato.versione}`;
  const chiaveArchivio = `appunti-lab:archivio-bozze:${formato.id}:${formato.versione}`;
  const [revisione, impostaRevisione] = useState(0);
  const [erroreArchivio, impostaErroreArchivio] = useState("");
  const [esitoArchivio, impostaEsitoArchivio] = useState("");
  const [archivio, impostaArchivio] = useState<BozzaArchiviata[]>();

  function leggiArchivio(): BozzaArchiviata[] {
    return JSON.parse(window.localStorage.getItem(chiaveArchivio) ?? "[]") as BozzaArchiviata[];
  }

  function sostituisciBozza(dati?: Bozza) {
    if (dati) {
      if (!salvaBozza(chiaveBozza, dati)) throw new Error("Salvataggio temporaneo non disponibile.");
    } else {
      window.sessionStorage.removeItem(chiaveBozza);
    }
    impostaRevisione((corrente) => corrente + 1);
  }

  function ricomincia() {
    if (!window.confirm("Vuoi ricominciare da zero? Perderai tutti i dati della bozza di questo modulo, compresi idea, allegati selezionati, attività e budget. L’operazione è irreversibile.")) return;
    try {
      sostituisciBozza();
      impostaErroreArchivio("");
      impostaEsitoArchivio("");
    } catch {
      impostaErroreArchivio("Non è stato possibile cancellare la bozza corrente. Riprova.");
    }
  }

  function salvaInArchivio(dati: Bozza) {
    try {
      const precedenti = leggiArchivio();
      const id = dati.archivioId ?? crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
      const ora = new Date();
      const titolo = dati.valori.titolo?.trim() || dati.materiale?.testo.trim().split("\n")[0].slice(0, 100)
        || `Bozza del ${ora.toLocaleDateString("it-IT")} alle ${ora.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`;
      const nuova = { id, titolo, aggiornata: ora.toISOString(), dati: { ...dati, archivioId: id } };
      const aggiornato = [nuova, ...precedenti.filter((bozza) => bozza.id !== id)];
      window.localStorage.setItem(chiaveArchivio, JSON.stringify(aggiornato));
      impostaArchivio(aggiornato);
      impostaErroreArchivio("");
      impostaEsitoArchivio(`«${titolo}» salvata nell’archivio.`);
      try {
        sostituisciBozza();
      } catch {
        impostaErroreArchivio("La bozza è in archivio. Il modulo corrente è rimasto aperto.");
      }
    } catch {
      impostaErroreArchivio("Non è stato possibile salvare in archivio. La compilazione corrente è ancora disponibile.");
    }
  }

  function apriArchivio() {
    impostaErroreArchivio("");
    if (archivio) {
      impostaArchivio(undefined);
      return;
    }
    try {
      impostaArchivio(leggiArchivio());
    } catch {
      impostaErroreArchivio("Non è stato possibile leggere l’archivio delle bozze.");
    }
  }

  function riprendi(bozza: BozzaArchiviata, modifiche: boolean) {
    if (modifiche && !window.confirm("Aprendo questa bozza perderai la compilazione corrente. Vuoi continuare?")) return;
    try {
      sostituisciBozza(bozza.dati);
      impostaArchivio(undefined);
      impostaErroreArchivio("");
      impostaEsitoArchivio(`«${bozza.titolo}» aperta per la modifica.`);
    } catch {
      impostaErroreArchivio("Non è stato possibile aprire la bozza. La compilazione corrente è ancora disponibile.");
    }
  }

  return <CompilazioneProgetto key={revisione} formato={formato} chiaveBozza={chiaveBozza} ricomincia={ricomincia}
    salvaInArchivio={salvaInArchivio} apriArchivio={apriArchivio} riprendi={riprendi}
    archivio={archivio} erroreArchivio={erroreArchivio} esitoArchivio={esitoArchivio} />;
}

function CompilazioneProgetto({
  formato, chiaveBozza, ricomincia, salvaInArchivio, apriArchivio, riprendi, archivio, erroreArchivio, esitoArchivio,
}: {
  formato: Formato;
  chiaveBozza: string;
  ricomincia: () => void;
  salvaInArchivio: (dati: Bozza) => void;
  apriArchivio: () => void;
  riprendi: (bozza: BozzaArchiviata, modifiche: boolean) => void;
  archivio?: BozzaArchiviata[];
  erroreArchivio: string;
  esitoArchivio: string;
}) {
  const [iniziale] = useState(() => leggiBozza<Bozza>(chiaveBozza));
  const prossimoId = useRef(Math.max(-1, ...Object.values(iniziale?.azioni ?? {}).flat().map((riga) => riga.chiave)) + 1);
  const modulo = useRef<HTMLFormElement>(null);
  const [valori, impostaValori] = useState<Valori>(iniziale?.valori ?? {});
  const [azioni, impostaAzioni] = useState<Record<string, RigaAzione[]>>(iniziale?.azioni ?? {});
  const comunita = formato.id === "progetto_comunita" && formato.elementi.some((el) => el.id === "bisogni");
  const [quadro, impostaQuadro] = useState<DatiQuadro | undefined>(() =>
    comunita && !iniziale?.budgetComunitaAggiornato ? aggiornaBudgetComunita(iniziale?.quadro) : iniziale?.quadro);
  const [materiale, impostaMateriale] = useState(iniziale?.materiale ?? materialeVuoto);
  const [revisioneBudget, impostaRevisioneBudget] = useState(0);
  const [ultimaProposta, impostaUltimaProposta] = useState(iniziale?.ultimaProposta);
  const individuale = formato.id === ACCOMPAGNAMENTO;
  const [accompagnamento, impostaAccompagnamento] = useState(iniziale?.accompagnamento ?? datiVuoti);
  const [bozzaSalvata, impostaBozzaSalvata] = useState<boolean>();
  const [attesa, impostaAttesa] = useState(false);
  const [errore, impostaErrore] = useState("");
  const [avvisi, impostaAvvisi] = useState<string[]>();
  const [anteprima, impostaAnteprima] = useState<Anteprima>();
  const chiaveTesti = `appunti-lab:testi-fissi:${formato.id}:${formato.versione}`;
  const elementiFissi = formato.elementi.filter((elemento) => elemento.tipo === "fisso");
  const [testiFissi, impostaTestiFissi] = useState(() => leggiTestiFissi(chiaveTesti));
  const [apriTestiFissi, impostaApriTestiFissi] = useState(false);

  const bozzaCorrente: Bozza = {
    archivioId: iniziale?.archivioId, valori, azioni, quadro,
    accompagnamento: individuale ? accompagnamento : undefined,
    materiale: comunita ? materiale : undefined,
    budgetComunitaAggiornato: comunita || undefined, ultimaProposta,
  };
  const serializzata = JSON.stringify(bozzaCorrente);
  const vuota = JSON.stringify({
    valori: {}, azioni: {}, quadro: comunita ? aggiornaBudgetComunita() : undefined,
    accompagnamento: individuale ? datiVuoti : undefined,
    materiale: comunita ? materialeVuoto : undefined,
    budgetComunitaAggiornato: comunita || undefined,
  });
  const puoSalvare = serializzata !== vuota;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(chiaveBozza, serializzata);
      impostaBozzaSalvata(true);
    } catch {
      impostaBozzaSalvata(false);
    }
  }, [chiaveBozza, serializzata]);

  function invalidaEsito() {
    impostaAvvisi(undefined);
    impostaErrore("");
  }

  async function invia(finalizza: boolean) {
    if (attesa || !modulo.current?.reportValidity()) return;
    invalidaEsito();
    impostaAttesa(true);
    const dati: Compilazione = {
      formato_id: formato.id,
      versione_formato: formato.versione,
      valori: individuale ? valoriPerWord(valori, accompagnamento) : valori,
      azioni: Object.fromEntries(Object.entries(azioni).map(([id, righe]) => [id, righe.map((riga) => riga.valori)])),
      quadro_economico: comunita ? quadroPerDocumento(quadro) : quadro,
      testi_fissi: Object.fromEntries(elementiFissi.filter((el) => Object.hasOwn(testiFissi, el.id))
        .map((el) => [el.id, testiFissi[el.id]])),
    };
    try {
      const verifica = await verificaProgetto(dati);
      impostaAvvisi(verifica.avvisi);
      if (finalizza) impostaAnteprima({ dati, documento: await creaAnteprima(dati) });
    } catch (errore) {
      impostaErrore(messaggio(errore));
    } finally {
      impostaAttesa(false);
    }
  }

  return (
    <>
      <div hidden={Boolean(anteprima)}>
        <div className="pannello progetto-intestazione">
          <h3>{formato.nome}</h3>
          <div className="progetto-pulsanti">
            <button type="button" disabled={attesa || apriTestiFissi || !puoSalvare}
              onClick={() => salvaInArchivio(bozzaCorrente)}>Salva in archivio</button>
            <button type="button" aria-expanded={Boolean(archivio)} onClick={apriArchivio}>Archivio bozze</button>
            <button type="button" disabled={attesa || apriTestiFissi} onClick={ricomincia}>Ricomincia da zero</button>
          </div>
          {erroreArchivio && <p className="errore" role="alert">{erroreArchivio}</p>}
          {esitoArchivio && <p role="status">{esitoArchivio}</p>}
          {archivio && <section aria-label="Archivio bozze del format">
            <h4>Bozze salvate</h4>
            <p className="dettagli">Archivio di questo format, disponibile in questo browser.</p>
            {archivio.length === 0 ? <p>Nessuna bozza salvata.</p> : <ul>
              {archivio.map((bozza) => <li key={bozza.id}>
                <strong>{bozza.titolo}</strong>{" · "}
                <time dateTime={bozza.aggiornata}>{new Date(bozza.aggiornata).toLocaleString("it-IT")}</time>{" "}
                <button type="button" disabled={attesa || apriTestiFissi} aria-label={`Riprendi ${bozza.titolo}`}
                  onClick={() => riprendi(bozza, puoSalvare && (!iniziale?.archivioId || serializzata !== JSON.stringify(iniziale)))}>Riprendi</button>
              </li>)}
            </ul>}
          </section>}
          {elementiFissi.length > 0 && <nav className="progetto-pulsanti" aria-label="Schede del format">
            <button type="button" aria-pressed={!apriTestiFissi} onClick={() => impostaApriTestiFissi(false)}>Compilazione</button>
            <button type="button" disabled={attesa} aria-pressed={apriTestiFissi}
              onClick={() => impostaApriTestiFissi(true)}>Testi fissi</button>
          </nav>}
        </div>
        {apriTestiFissi && <TestiFissi elementi={elementiFissi} chiave={chiaveTesti} personalizzati={testiFissi}
          annulla={() => impostaApriTestiFissi(false)} salva={(testi) => {
            impostaTestiFissi(testi);
            impostaApriTestiFissi(false);
            invalidaEsito();
          }} />}
        <div hidden={apriTestiFissi}>
          <form ref={modulo} onSubmit={(evento) => { evento.preventDefault(); void invia(false); }}>
            <fieldset disabled={attesa} className="progetto-campi" onChange={invalidaEsito}>
              {comunita && <FontiProgetto materiale={materiale} modifica={impostaMateriale} proposta={ultimaProposta}
                scegliTitolo={(titolo) => {
                  impostaValori((correnti) => ({ ...correnti, titolo }));
                  invalidaEsito();
                }} aggiungiOre={(riga) => {
                  if (!quadro || riga.occorrenze === null || quadro.voci.some((voce) =>
                    voce.gruppo === "personale" && voce.azione.toLowerCase() === riga.voce.toLowerCase())) return false;
                  impostaQuadro({ ...quadro, voci: [...quadro.voci, {
                    gruppo: "personale", azione: riga.voce, risorsa: riga.voce,
                    numero_educatori: riga.educatori, tipo_ore: riga.tipo, categoria_ore: "educative",
                    ore: String(Math.round(riga.ore_per_occorrenza * riga.occorrenze * 1000) / 1000), tariffa: "",
                  }] });
                  impostaRevisioneBudget((corrente) => corrente + 1);
                  invalidaEsito();
                  return true;
                }} applica={(proposta) => {
                impostaValori((correnti) => ({ ...proposta.valori, ...Object.fromEntries(
                  Object.entries(correnti).filter(([id, valore]) => valore.trim() && valore !== ultimaProposta?.valori[id]),
                ) }));
                const nuoveAzioni = proposta.azioni.map((valori) => ({ chiave: prossimoId.current++, valori }));
                impostaAzioni((correnti) => {
                  const righe = correnti.azioni ?? [];
                  const coincidono = JSON.stringify(righe.map((riga) => riga.valori)) === JSON.stringify(ultimaProposta?.azioni);
                  return righe.length && !coincidono ? correnti : { ...correnti, azioni: nuoveAzioni };
                });
                impostaUltimaProposta(proposta);
                invalidaEsito();
              }} />}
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
                          modifica={(dati) => { impostaAccompagnamento(dati); invalidaEsito(); }} />
                      </div>;
                    }
                    return <div className="pannello" key={elemento.id}>
                      <CampoProgetto campo={elemento} valore={valori[elemento.id] ?? ""}
                        modifica={(valore) => impostaValori({ ...valori, [elemento.id]: valore })} />
                    </div>;
                  case "fisso":
                  case "firme":
                    return null;
                  case "quadro_economico":
                    return <QuadroEconomico key={`${elemento.id}:${revisioneBudget}`} formatoId={formato.id} quadro={elemento} strutturato={comunita} iniziale={quadro} modifica={(dati) => {
                      impostaQuadro(dati);
                      invalidaEsito();
                    }} />;
                  case "azioni": {
                    const righe = azioni[elemento.id] ?? [];
                  const voce = elemento.id === "sezioni" ? "sezione" : "azione";
                    function aggiorna(nuove: RigaAzione[]) {
                      impostaAzioni({ ...azioni, [elemento.id]: nuove });
                      invalidaEsito();
                    }
                    return <section className="pannello" key={elemento.id}>
                      <h4>{elemento.etichetta}</h4>
                      {elemento.minimo > 0 && <p>Azioni previste dal format: almeno {elemento.minimo}.</p>}
                      {righe.map((riga, indice) => <fieldset key={riga.chiave} className="progetto-riga">
                        <legend>{voce[0].toUpperCase() + voce.slice(1)} {indice + 1}</legend>
                        {elemento.campi.map((campo) => <CampoProgetto key={campo.id} campo={campo}
                          valore={riga.valori[campo.id] ?? ""} modifica={(valore) => aggiorna(righe.map((corrente) =>
                            corrente.chiave === riga.chiave ? { ...riga, valori: { ...riga.valori, [campo.id]: valore } } : corrente
                          ))} />)}
                        <button type="button" onClick={() => aggiorna(righe.filter((corrente) => corrente.chiave !== riga.chiave))}>
                          Rimuovi {voce} {indice + 1}
                        </button>
                      </fieldset>)}
                      <button type="button" onClick={() => aggiorna([...righe, { chiave: prossimoId.current++, valori: {} }])}>
                        Aggiungi {voce}
                      </button>
                    </section>;
                  }
                }
              })}
            </fieldset>
            <footer className="pannello progetto-comandi">
              {bozzaSalvata === false && <p className="errore" role="alert">Il browser non ha potuto salvare la bozza. Tieni aperta la pagina fino all’esportazione.</p>}
              {bozzaSalvata && <p className="dettagli">La bozza viene salvata automaticamente in questa scheda.</p>}
              <p>I campi obbligatori vuoti compariranno nel Word come [DA DEFINIRE].</p>
              <div className="progetto-pulsanti">
                <button type="submit" disabled={attesa}>Verifica compilazione</button>
                <button className="progetto-primario" type="button" disabled={attesa} onClick={() => void invia(true)}>
                  Finalizza e visualizza anteprima
                </button>
              </div>
              {attesa && <p role="status">Elaborazione in corso…</p>}
              {errore && <p className="errore" role="alert">{errore}</p>}
              {avvisi && <div role="status">
                {avvisi.length === 0 ? <p>Compilazione completa.</p> : <ul className="progetto-avvisi">
                  {avvisi.map((avviso, indice) => <li key={indice}>{avviso}</li>)}
                </ul>}
              </div>}
            </footer>
          </form>
        </div>
      </div>
      {anteprima && <AnteprimaDocumento anteprima={anteprima} avvisi={avvisi ?? []} modifica={() => {
        impostaAnteprima(undefined);
        invalidaEsito();
      }} />}
    </>
  );
}

function AnteprimaDocumento({ anteprima, avvisi, modifica }: {
  anteprima: Anteprima; avvisi: string[]; modifica: () => void;
}) {
  const [url, impostaUrl] = useState("");
  const [attesa, impostaAttesa] = useState(false);
  const [errore, impostaErrore] = useState("");
  const titolo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const byte = Uint8Array.from(atob(anteprima.documento.pdf), (carattere) => carattere.charCodeAt(0));
    const indirizzo = URL.createObjectURL(new Blob([byte], { type: "application/pdf" }));
    impostaUrl(indirizzo);
    titolo.current?.focus();
    return () => URL.revokeObjectURL(indirizzo);
  }, [anteprima.documento.pdf]);

  async function scaricaWord() {
    impostaAttesa(true);
    impostaErrore("");
    try {
      const file = await scaricaProgetto(anteprima.dati);
      const indirizzo = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = indirizzo;
      link.download = `${anteprima.dati.formato_id}.docx`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(indirizzo), 30_000);
    } catch (errore) {
      impostaErrore(messaggio(errore));
    } finally {
      impostaAttesa(false);
    }
  }

  return <section className="pannello progetto-anteprima" aria-label="Anteprima del documento">
    <h3 ref={titolo} tabIndex={-1}>Anteprima del documento</h3>
    {avvisi.length > 0 && <ul className="progetto-avvisi">{avvisi.map((avviso, indice) =>
      <li key={indice}>{avviso}</li>)}</ul>}
    <div className="progetto-pulsanti">
      <button type="button" onClick={modifica} disabled={attesa}>Torna alla compilazione</button>
      <button className="progetto-primario" type="button" disabled={attesa} onClick={() => void scaricaWord()}>
        {attesa ? "Preparazione Word…" : "Scarica Word"}
      </button>
      {url && <a className="progetto-download" href={url} download={`${anteprima.dati.formato_id}.pdf`}>Scarica PDF</a>}
    </div>
    {errore && <p className="errore" role="alert">{errore}</p>}
    <div className="progetto-pagine">
      {anteprima.documento.pagine.map((pagina, indice) => <img key={indice}
        src={`data:image/png;base64,${pagina}`} alt={`Pagina ${indice + 1} del documento`} />)}
    </div>
  </section>;
}
