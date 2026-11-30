import { useState } from "react";
import { elencaCartella, leggiFile, type Elenco } from "./api";
import { generaPropostaComunita, type PropostaComunita, type RigaOreProposta } from "./apiFormati";

type Fonte = { id: string; nome: string; testo: string };
export type Materiale = { testo: string; fonti: Fonte[]; chiarimenti?: Record<string, string> };
export const materialeVuoto: Materiale = { testo: "", fonti: [] };

const limite = 12;
const lunghezza = 40_000;

export function FontiProgetto({ materiale, modifica, applica, proposta, scegliTitolo, aggiungiOre }: {
  materiale: Materiale;
  modifica: (materiale: Materiale) => void;
  applica: (proposta: PropostaComunita) => void;
  proposta?: PropostaComunita;
  scegliTitolo: (titolo: string) => void;
  aggiungiOre: (riga: RigaOreProposta) => boolean;
}) {
  const [archivio, impostaArchivio] = useState<Elenco>();
  const [aperto, impostaAperto] = useState(false);
  const [attesa, impostaAttesa] = useState(false);
  const [avviso, impostaAvviso] = useState("");
  const [messaggio, impostaMessaggio] = useState("");
  const [generando, impostaGenerando] = useState(false);
  const [erroreProposta, impostaErroreProposta] = useState("");
  async function sfoglia(percorso: string) {
    impostaAperto(true);
    impostaAttesa(true);
    impostaAvviso("");
    try { impostaArchivio(await elencaCartella(percorso)); }
    catch (e) { impostaAvviso(e instanceof Error ? e.message : "Archivio non disponibile."); }
    finally { impostaAttesa(false); }
  }

  async function aggiungi(fonti: { id: string; nome: string; leggi: () => Promise<{ testo: string; avvisi?: string[] }> }[]) {
    impostaAttesa(true);
    const nuove = [...materiale.fonti];
    const avvisi: string[] = [];
    for (const fonte of fonti) {
      if (nuove.some((f) => f.id === fonte.id)) continue;
      if (nuove.length >= limite) { avvisi.push(`Puoi allegare fino a ${limite} fonti per progetto.`); break; }
      try {
        const { testo, avvisi: estrazione } = await fonte.leggi();
        if (!testo.trim()) { avvisi.push(`${fonte.nome}: nessun testo leggibile.`); continue; }
        nuove.push({ id: fonte.id, nome: fonte.nome, testo: testo.slice(0, lunghezza) });
        if (testo.length > lunghezza) avvisi.push(`${fonte.nome}: utilizzati i primi ${lunghezza.toLocaleString("it-IT")} caratteri.`);
        if (estrazione?.length) avvisi.push(...estrazione.map((a) => `${fonte.nome}: ${a}`));
      } catch (e) { avvisi.push(`${fonte.nome}: ${e instanceof Error ? e.message : "lettura non riuscita"}`); }
    }
    modifica({ ...materiale, fonti: nuove });
    impostaAvviso(avvisi.join(" "));
    impostaAttesa(false);
  }

  async function genera() {
    impostaGenerando(true);
    impostaErroreProposta("");
    impostaMessaggio("");
    try {
      const nuova = await generaPropostaComunita({
        testo: materiale.testo, fonti: materiale.fonti.map(({ nome, testo }) => ({ nome, testo })),
        chiarimenti: Object.entries(materiale.chiarimenti ?? {})
          .filter(([, risposta]) => risposta.trim()).slice(-16)
          .map(([domanda, risposta]) => `Domanda: ${domanda}\nRisposta: ${risposta.trim()}`),
      });
      applica(nuova);
      impostaMessaggio("Bozza pronta. Rivedi i campi sotto. Le modifiche che hai già fatto sono state conservate.");
    } catch (errore) {
      impostaErroreProposta(errore instanceof Error ? errore.message : "Elaborazione non riuscita.");
    } finally {
      impostaGenerando(false);
    }
  }

  return <section className="pannello accompagnamento-campo">
    <h4>Idea di progetto</h4>
    <label>Descrivi l’idea di progetto
      <textarea rows={6} disabled={attesa || generando} maxLength={40000} value={materiale.testo}
        placeholder="Descrivi l’idea, il contesto, i destinatari, i bisogni e le attività già ipotizzate."
        onChange={(e) => modifica({ ...materiale, testo: e.target.value })} />
    </label>
    <h4>Documenti e fonti</h4>
    <label>Carica file dal computer
      <input type="file" multiple accept=".pdf,.docx,.txt,.md,.csv" disabled={attesa || generando} onChange={(e) => {
        const file = Array.from(e.target.files ?? []);
        e.target.value = "";
        void aggiungi(file.map((f) => ({ id: `locale:${f.name}:${f.size}:${f.lastModified}`, nome: f.name, leggi: async () => {
          if (f.size > 25 * 1024 * 1024) throw new Error("Il documento supera 25 MB.");
          const r = await fetch(`/api/formati/fonti/estrai?nome=${encodeURIComponent(f.name)}`,
            { method: "POST", body: f, headers: { "Content-Type": "application/octet-stream" } });
          const risultato = await r.json();
          if (!r.ok) throw new Error(risultato.detail ?? "Estrazione non riuscita.");
          return risultato;
        } })));
      }} />
      <small>PDF con testo, Word DOCX, TXT, Markdown o CSV.</small>
    </label>
    <div><button type="button" disabled={attesa || generando} onClick={() => aperto ? impostaAperto(false) : void sfoglia(archivio?.percorso ?? "")}>
      {aperto ? "Chiudi Archivio Appunti" : "Scegli dall’Archivio Appunti"}
    </button></div>
    {aperto && archivio && <div className="pannello">
      <p>{archivio.percorso || "Archivio Appunti"}</p>
      {archivio.percorso && <button type="button" disabled={attesa || generando}
        onClick={() => void sfoglia(archivio.percorso.split("/").slice(0, -1).join("/"))}>Cartella superiore</button>}
      <ul>{archivio.voci.filter((v) => v.tipo === "cartella" || /\.(pdf|docx|txt|md|csv)$/i.test(v.nome)).map((v) =>
        <li key={v.percorso}><button type="button" disabled={attesa || generando || materiale.fonti.some((f) => f.id === `nas:${v.percorso}`)}
          onClick={() => v.tipo === "cartella" ? void sfoglia(v.percorso) :
            void aggiungi([{ id: `nas:${v.percorso}`, nome: v.nome, leggi: () => leggiFile(v.percorso) }])}>
          {v.tipo === "cartella" ? "Apri " : "Allega "}{v.nome}
        </button></li>)}</ul>
    </div>}
    {materiale.fonti.length > 0 && <ul>{materiale.fonti.map((fonte) => <li key={fonte.id} className="progetto-pulsanti">
      <span>{fonte.nome}</span><button type="button" disabled={attesa || generando} aria-label={`Rimuovi ${fonte.nome}`}
        onClick={() => modifica({ ...materiale, fonti: materiale.fonti.filter((f) => f.id !== fonte.id) })}>Rimuovi</button>
    </li>)}</ul>}
    {attesa && <p role="status">Lettura delle fonti in corso…</p>}
    {avviso && <p className="avviso" role="status">{avviso}</p>}
    <p className="dettagli">Per generare la bozza, l’idea e gli estratti delle fonti selezionate vengono inviati a Infomaniak. Per questa prova usa solo dati fittizi.</p>
    <div><button className="progetto-primario" type="button"
      disabled={attesa || generando || (!materiale.testo.trim() && !materiale.fonti.length)}
      onClick={() => void genera()}>
      {generando ? "Elaborazione in corso…" : proposta ? "Aggiorna la bozza" : "Proponi prima compilazione"}
    </button></div>
    {generando && <p role="status">Il modello sta elaborando la bozza. Il sistema può effettuare fino a tre chiamate per completare la bozza.</p>}
    {erroreProposta && <p className="errore" role="alert">{erroreProposta}</p>}
    {messaggio && <p role="status">{messaggio}</p>}
    {!!proposta?.titoli_alternativi?.length && <div>
      <h4>Titoli alternativi</h4>
      <div className="progetto-pulsanti">{proposta.titoli_alternativi.map((titolo) =>
        <button key={titolo} type="button" disabled={generando} onClick={() => scegliTitolo(titolo)}
          aria-label={`Usa il titolo ${titolo}`}>{titolo}</button>)}</div>
    </div>}
    {!!proposta?.domande?.length && <fieldset disabled={generando}>
      <legend>Domande per completare il progetto</legend>
      {proposta.domande.map((domanda) => <label key={domanda}>{domanda}
        <textarea rows={2} maxLength={600} value={materiale.chiarimenti?.[domanda] ?? ""}
          onChange={(e) => modifica({ ...materiale, chiarimenti: { ...materiale.chiarimenti, [domanda]: e.target.value } })} />
      </label>)}
      <button type="button" onClick={() => void genera()}>Aggiorna con le risposte</button>
    </fieldset>}
    {!!proposta?.piano_ore?.length && <div>
      <h4>Proposta di ore per il personale</h4>
      {(["frontali", "back_office"] as const).map((tipo) => {
        const righe = proposta.piano_ore?.filter((riga) => riga.tipo === tipo) ?? [];
        return righe.length > 0 && <div key={tipo}>
          <strong>{tipo === "frontali" ? "Ore frontali" : "Ore di back office"}</strong>
          <ul>{righe.map((riga, indice) => {
            const unitarie = riga.educatori * riga.ore_per_occorrenza;
            const numero = (ore: number) => ore.toLocaleString("it-IT", { maximumFractionDigits: 3 });
            return <li key={indice}>
              <strong>{riga.voce}</strong> · {riga.educatori} educatori × {numero(riga.ore_per_occorrenza)} ore
              {riga.occorrenze === null ? ` = ${numero(unitarie)} ore-persona per volta`
                : ` × ${riga.occorrenze} = ${numero(unitarie * riga.occorrenze)} ore-persona`}
              <div>{riga.criterio}</div>
              {riga.occorrenze !== null && <button type="button" disabled={generando}
                onClick={() => impostaMessaggio(aggiungiOre(riga)
                  ? "Voce inserita nel budget. Puoi completarla con la tariffa oraria."
                  : "Una voce con questo nome è già nel budget.")}>Aggiungi al budget</button>}
            </li>;
          })}</ul>
        </div>;
      })}
    </div>}
  </section>;
}
