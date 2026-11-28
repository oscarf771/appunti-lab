// Client minimo per le API del backend. Tutte le chiamate sono in sola lettura.

export type Voce = {
  nome: string;
  percorso: string;
  tipo: "cartella" | "file";
  categoria: "testo" | "documento" | "audio" | "altro" | null;
  dimensione: number | null;
  modificato: string;
};

export type Elenco = { percorso: string; voci: Voce[] };

export type ContenutoFile = {
  percorso: string;
  nome: string;
  dimensione: number;
  modificato: string;
  testo: string;
  // "testo" per i file di testo, "docx" e "pdf" per il testo estratto dai documenti.
  formato?: "testo" | "docx" | "pdf";
  // Solo PDF: numero di pagine. Nel testo le pagine sono separate da "\f".
  pagine?: number | null;
  avvisi?: string[];
};

export const SEPARATORE_PAGINA = "\f";

async function leggiJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) {
    let messaggio = `Errore ${r.status}`;
    try {
      const corpo = await r.json();
      if (corpo?.detail) messaggio = String(corpo.detail);
    } catch {
      /* risposta non JSON */
    }
    throw new Error(messaggio);
  }
  return (await r.json()) as T;
}

export function elencaCartella(percorso: string): Promise<Elenco> {
  return leggiJson<Elenco>(`/api/archivio?percorso=${encodeURIComponent(percorso)}`);
}

export function leggiFile(percorso: string): Promise<ContenutoFile> {
  return leggiJson<ContenutoFile>(`/api/archivio/file?percorso=${encodeURIComponent(percorso)}`);
}

export function formattaDimensione(byte: number | null): string {
  if (byte === null) return "";
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${(byte / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${(byte / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
