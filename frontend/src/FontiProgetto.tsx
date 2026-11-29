import { useState } from "react";
import { elencaCartella, leggiFile, type Elenco } from "./api";
import type { Valori } from "./apiFormati";

type Fonte = { id: string; nome: string; testo: string };
export type Materiale = { testo: string; fonti: Fonte[] };
export const materialeVuoto: Materiale = { testo: "", fonti: [] };

const criteri = {
  riferimenti_normativi: /\b(legge|decreto|regolamento|normativ\w*|deliber\w*|articolo|art\.)/i,
  riferimenti_educativi: /\b(pedagog\w*|metodolog\w*|approccio|inclus\w*|educativ\w*|linee guida)/i,
  bisogni: /\b(bisogn\w*|necessit\w*|difficolt\w*|critic\w*|manc\w*|ostacol\w*)/i,
  finalita: /\b(finalit\w*|promuov\w*|favorir\w*|sosten\w*|miglior\w*)/i,
  obiettivi: /\b(obiettiv\w*|increment\w*|ridurr\w*|svilupp\w*|raggiung\w*)/i,
  attivita: /\b(attivit\w*|laborator\w*|incontr\w*|uscit\w*|percors\w*|organizz\w*)/i,
  destinatari: /\b(destinatar\w*|beneficiar\w*|rivolt\w*|partecipant\w*)/i,
};

function estratti(testo: string, appunti = false): string[] {
  const separatore = appunti ? /\r?\n|(?<=[.!?])\s+(?=[A-ZÀ-Ü])/u : /\r?\n\s*\r?\n|\f|(?<=[.!?])\s+(?=[A-ZÀ-Ü])/u;
  return [...new Set(testo.split(separatore)
    .map((frase) => frase.replace(/\s+/g, " ").trim().slice(0, 450)).filter((frase) => frase.length >= 12))];
}

export function proponiComunita(materiale: Materiale) {
  const dati = [
    ...estratti(materiale.testo, true).map((frase) => ({ frase, fonte: "" })),
    ...materiale.fonti.flatMap((fonte) => estratti(fonte.testo).map((frase) => ({ frase, fonte: fonte.nome }))),
  ];
  const cerca = (criterio: RegExp, massimo = 3) => dati.filter(({ frase }) => criterio.test(frase)).slice(0, massimo);
  const cita = ({ frase, fonte }: typeof dati[number]) => fonte ? `${frase} [Fonte: ${fonte}]` :
    frase.replace(/^(?:contesto|bisogni?|finalità|obiettivi?|attività|destinatari)\s*:\s*/i, "");
  const elenco = (criterio: RegExp, daDocumenti = false) => (daDocumenti
    ? [...dati.filter((v) => v.fonte), ...dati.filter((v) => !v.fonte)].filter(({ frase }) => criterio.test(frase)).slice(0, 5)
    : cerca(criterio)).map((voce) => `- ${cita(voce)}`).join("\n");
  const primaRiga = materiale.testo.split("\n").find((riga) => riga.trim())?.trim() ?? "";
  const titolo = primaRiga.match(/^titolo\s*:\s*(.+)/i)?.[1] ??
    (primaRiga.length <= 90 && !/[.!?]$/.test(primaRiga) && !primaRiga.includes(":") ? primaRiga : "");
  const destinatari = cerca(criteri.destinatari, 1).map(cita).join("");
  const passaggiContesto = dati.filter(({ frase }) =>
    !/^titolo\s*:/i.test(frase) && !/^(?:bisogni?|finalità|obiettivi?|attività)\s*:/i.test(frase) &&
    !criteri.riferimenti_normativi.test(frase)).slice(0, 3);
  const contesto = passaggiContesto.map(cita).join("\n\n") ||
    (titolo ? `Il progetto «${titolo}» prende avvio dai bisogni descritti nella proposta.` : "");
  const valori: Valori = {
    titolo,
    premessa: contesto,
    bisogni: elenco(criteri.bisogni) || "Rilevare con i destinatari quali esigenze sono prioritarie e quali risorse sono già disponibili.",
    finalita: elenco(criteri.finalita) || "Sostenere la partecipazione dei destinatari e dare una risposta condivisa ai bisogni emersi.",
    obiettivi: elenco(criteri.obiettivi) || "Concordare con i destinatari un risultato osservabile e rilevare partecipazione e riscontro a fine attività.",
    riferimenti_normativi: elenco(criteri.riferimenti_normativi, true),
    riferimenti_educativi: elenco(criteri.riferimenti_educativi, true),
  };
  const azioni = cerca(criteri.attivita).map((voce, i) => ({
    titolo: voce.frase.match(/^attività\s*:\s*(.{1,75})(?:[.!?]|$)/i)?.[1] ?? `Attività ${i + 1}`,
    proposta: cita(voce), beneficiari: destinatari,
  }));
  if (!azioni.length) azioni.push({ titolo: "Rilevazione e progettazione condivisa",
    proposta: "Organizzare un incontro iniziale per rilevare i bisogni, scegliere un’attività pilota e definire come valutarla.", beneficiari: destinatari });
  return { valori, azioni };
}

const limite = 12;
const lunghezza = 40_000;

export function FontiProgetto({ materiale, modifica, applica }: {
  materiale: Materiale;
  modifica: (materiale: Materiale) => void;
  applica: (proposta: ReturnType<typeof proponiComunita>) => void;
}) {
  const [archivio, impostaArchivio] = useState<Elenco>();
  const [aperto, impostaAperto] = useState(false);
  const [attesa, impostaAttesa] = useState(false);
  const [avviso, impostaAvviso] = useState("");
  const [messaggio, impostaMessaggio] = useState("");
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

  return <section className="pannello accompagnamento-campo">
    <h4>Idea di progetto</h4>
    <label>Descrivi l’idea di progetto
      <textarea rows={6} disabled={attesa} maxLength={40000} value={materiale.testo}
        placeholder="Descrivi l’idea, il contesto, i destinatari, i bisogni e le attività già ipotizzate."
        onChange={(e) => modifica({ ...materiale, testo: e.target.value })} />
    </label>
    <h4>Documenti e fonti</h4>
    <label>Carica file dal computer
      <input type="file" multiple accept=".pdf,.docx,.txt,.md,.csv" disabled={attesa} onChange={(e) => {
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
    <div><button type="button" disabled={attesa} onClick={() => aperto ? impostaAperto(false) : void sfoglia(archivio?.percorso ?? "")}>
      {aperto ? "Chiudi Archivio Appunti" : "Scegli dall’Archivio Appunti"}
    </button></div>
    {aperto && archivio && <div className="pannello">
      <p>{archivio.percorso || "Archivio Appunti"}</p>
      {archivio.percorso && <button type="button" disabled={attesa}
        onClick={() => void sfoglia(archivio.percorso.split("/").slice(0, -1).join("/"))}>Cartella superiore</button>}
      <ul>{archivio.voci.filter((v) => v.tipo === "cartella" || /\.(pdf|docx|txt|md|csv)$/i.test(v.nome)).map((v) =>
        <li key={v.percorso}><button type="button" disabled={attesa || materiale.fonti.some((f) => f.id === `nas:${v.percorso}`)}
          onClick={() => v.tipo === "cartella" ? void sfoglia(v.percorso) :
            void aggiungi([{ id: `nas:${v.percorso}`, nome: v.nome, leggi: () => leggiFile(v.percorso) }])}>
          {v.tipo === "cartella" ? "Apri " : "Allega "}{v.nome}
        </button></li>)}</ul>
    </div>}
    {materiale.fonti.length > 0 && <ul>{materiale.fonti.map((fonte) => <li key={fonte.id} className="progetto-pulsanti">
      <span>{fonte.nome}</span><button type="button" disabled={attesa} aria-label={`Rimuovi ${fonte.nome}`}
        onClick={() => modifica({ ...materiale, fonti: materiale.fonti.filter((f) => f.id !== fonte.id) })}>Rimuovi</button>
    </li>)}</ul>}
    {attesa && <p role="status">Lettura delle fonti in corso…</p>}
    {avviso && <p className="avviso" role="status">{avviso}</p>}
    <p className="dettagli">La proposta seleziona passaggi pertinenti dai materiali forniti. Verifica i riferimenti prima di usarli nel progetto.</p>
    <div><button className="progetto-primario" type="button" disabled={attesa || (!materiale.testo.trim() && !materiale.fonti.length)}
      onClick={() => { applica(proponiComunita(materiale)); impostaMessaggio("Proposta elaborata. Controlla i campi e i riferimenti qui sotto. I testi già modificati vengono conservati."); }}>
      Proponi prima compilazione
    </button></div>
    {messaggio && <p role="status">{messaggio}</p>}
  </section>;
}
