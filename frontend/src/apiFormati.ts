export type Campo = {
  tipo: "campo";
  id: string;
  etichetta: string;
  natura: "anagrafico" | "contenuto";
  resa: "cella" | "paragrafo" | "in_linea" | "titolo";
  obbligatorio: boolean;
  suggerimento: string | null;
};

export type Quadro = {
  tipo: "quadro_economico";
  id: string;
  etichetta: string;
  percentuale_gestione: string;
  percentuale_iva: string;
};

export type ParteFissa = { tipo: "fisso"; id: string; testo: string };

type Elemento = Campo | Quadro | ParteFissa
  | { tipo: "firme"; id: string; colonne: string[] }
  | { tipo: "azioni"; id: string; etichetta: string; campi: Campo[]; minimo: number };

export type Scheda = { id: string; nome: string; descrizione: string; versione: number };
export type Formato = Scheda & { elementi: Elemento[] };

type BaseVoce = { gruppo: string; azione: string; risorsa: string };
export type VoceQuadro = BaseVoce & (
  | { ore: string; tariffa: string; numero_educatori?: number; tipo_ore?: "frontali" | "back_office" | null; categoria_ore: "educative" | "specialistiche" | null }
  | { importo: string; criterio: string }
);
export type DatiQuadro = {
  voci: VoceQuadro[];
  massimale: string | null;
  percentuale_gestione: string | null;
  percentuale_iva: string | null;
  nota_costi_diretti: string;
};
export type Risultato = {
  ore_frontali?: string;
  ore_back_office?: string;
  ore_non_classificate?: string;
  righe?: { importo: string }[];
  totale_costi_diretti: string;
  percentuale_gestione: string;
  gestione: string;
  subtotale: string;
  percentuale_iva: string;
  iva: string;
  totale: string;
  massimale: string | null;
  disponibilita: string | null;
  avvisi: string[];
  totali_azione: { gruppo: string; etichetta: string; totale: string }[];
};
export type Valori = Record<string, string>;
export type Compilazione = {
  formato_id: string;
  versione_formato: number;
  valori: Valori;
  azioni: Record<string, Valori[]>;
  quadro_economico?: DatiQuadro;
  testi_fissi?: Valori;
};

const radice = "/api/formati";

async function richiesta(url: string, dati?: object, signal?: AbortSignal): Promise<Response> {
  const risposta = await fetch(url, dati === undefined ? { signal, cache: "no-store" } : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dati),
  });
  if (!risposta.ok) {
    const corpo = await risposta.json().catch(() => null);
    const dettaglio = corpo?.detail;
    if (typeof dettaglio === "string") throw new Error(dettaglio);
    if (Array.isArray(dettaglio?.errori)) throw new Error(dettaglio.errori.join(". "));
    if (risposta.status === 422) throw new Error("Controlla i valori inseriti nel modulo.");
    throw new Error(`Richiesta non riuscita (errore ${risposta.status}).`);
  }
  return risposta;
}

const percorso = (id: string) => `${radice}/${encodeURIComponent(id)}`;

export async function elencaFormati(signal: AbortSignal): Promise<{ formati: Scheda[] }> {
  return (await richiesta(radice, undefined, signal)).json();
}

export async function leggiFormato(id: string, signal: AbortSignal): Promise<Formato> {
  return (await richiesta(percorso(id), undefined, signal)).json();
}

export async function calcolaQuadro(id: string, dati: DatiQuadro): Promise<Risultato> {
  return (await richiesta(`${percorso(id)}/quadro-economico`, dati)).json();
}

export async function verificaProgetto(dati: Compilazione): Promise<{ avvisi: string[] }> {
  return (await richiesta(`${percorso(dati.formato_id)}/verifica`, dati)).json();
}

export async function scaricaProgetto(dati: Compilazione): Promise<Blob> {
  return (await richiesta(`${percorso(dati.formato_id)}/docx`, dati)).blob();
}

export type DocumentoRenderizzato = { pdf: string; pagine: string[] };

export async function creaAnteprima(dati: Compilazione): Promise<DocumentoRenderizzato> {
  return (await richiesta(`${percorso(dati.formato_id)}/anteprima`, dati)).json();
}

export type RigaOreProposta = {
  voce: string;
  tipo: "frontali" | "back_office";
  educatori: number;
  ore_per_occorrenza: number;
  occorrenze: number | null;
  criterio: string;
};

export type PropostaComunita = {
  valori: Valori;
  azioni: Valori[];
  titoli_alternativi?: string[];
  domande?: string[];
  piano_ore?: RigaOreProposta[];
};

export async function generaPropostaComunita(dati: {
  testo: string; fonti: { nome: string; testo: string }[]; chiarimenti?: string[];
}): Promise<PropostaComunita> {
  return (await richiesta(`${percorso("progetto_comunita")}/proposta`, dati)).json();
}
