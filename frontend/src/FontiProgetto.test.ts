import { expect, it } from "vitest";
import { proponiComunita } from "./FontiProgetto";

it("ricava i riferimenti dalle fonti e le attività dagli appunti", () => {
  const risultato = proponiComunita({
    testo: "Titolo: Doposcuola\nBisogno: difficoltà nei compiti.\nAttività: laboratorio settimanale.",
    fonti: [
      { id: "1", nome: "regolamento.txt", testo: "Il Regolamento comunale disciplina l’accesso al centro." },
      { id: "2", nome: "guida.txt", testo: "L’approccio educativo valorizza il lavoro tra pari." },
    ],
  });
  expect(risultato.valori.titolo).toBe("Doposcuola");
  expect(risultato.valori.bisogni).toContain("difficoltà nei compiti");
  expect(risultato.valori.riferimenti_normativi).toContain("[Fonte: regolamento.txt]");
  expect(risultato.valori.riferimenti_educativi).toContain("[Fonte: guida.txt]");
  expect(risultato.azioni[0].proposta).toContain("laboratorio settimanale");
});
