export const CHIAVE_PAGINA = "appunti-lab:pagina";
export const CHIAVE_FORMATO = "appunti-lab:format-selezionato";

export function leggiBozza<T>(chiave: string): T | undefined {
  try {
    const testo = window.sessionStorage.getItem(chiave);
    return testo === null ? undefined : JSON.parse(testo) as T;
  } catch {
    return undefined;
  }
}

export function salvaBozza(chiave: string, valore: unknown): boolean {
  try {
    window.sessionStorage.setItem(chiave, JSON.stringify(valore));
    return true;
  } catch {
    return false;
  }
}
