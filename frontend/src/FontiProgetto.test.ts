import { afterEach, expect, it, vi } from "vitest";
import { generaPropostaComunita } from "./apiFormati";

afterEach(() => vi.restoreAllMocks());

it("invia appunti e fonti all’endpoint locale della proposta", async () => {
  const dati = { testo: "Un doposcuola", fonti: [{ nome: "guida.txt", testo: "Lavoro tra pari" }] };
  const risposta = { valori: { titolo: "Doposcuola tra pari" }, azioni: [] };
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(risposta));
  expect(await generaPropostaComunita(dati)).toEqual(risposta);
  expect(fetch).toHaveBeenCalledWith("/api/formati/progetto_comunita/proposta", expect.objectContaining({
    method: "POST", body: JSON.stringify(dati),
  }));
});

it("se il modello è indisponibile mostra il suo errore", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ detail: "Ollama non raggiungibile" }, { status: 503 }));
  await expect(generaPropostaComunita({ testo: "Un progetto", fonti: [] })).rejects.toThrow("Ollama non raggiungibile");
});
