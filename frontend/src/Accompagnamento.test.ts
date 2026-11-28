import { expect, it } from "vitest";
import { valoriPerWord } from "./Accompagnamento";
import { proponiPercorso } from "./propostaEducativa";

it("produce proposte diverse in base al bisogno e include azioni di monitoraggio", () => {
  const scuola = proponiPercorso("Difficoltà ad avviare i compiti dopo scuola");
  const pari = proponiPercorso("Si isola e partecipa poco ai giochi con i pari");
  expect(scuola.obiettivi[0]).toContain("compito");
  expect(pari.attivita[0]).toContain("cooperativo");
  expect(pari.monitoraggio[0]).toContain("turni");
  expect(proponiPercorso("Da approfondire").monitoraggio[0]).toContain("primi due incontri");
});

it("ricompone i campi per il Word e conserva i dati salvati con il vecchio modulo", () => {
  const risultato = valoriPerWord({ genitori: "Contatto già inserito" }, {
    anamnesi: "Appunto riservato",
    campi: {
      nome_cognome: { nome: "Ada", cognome: "Rossi" },
      nascita: { data: "2014-09-03", luogo: "Verona" },
      residenza: { via: "Via Roma", civico: "5/A", cap: "37029", paese: "San Pietro in Cariano", provincia: "vr" },
      genitori: { nome_madre: "Maria", cognome_madre: "Verdi", nome_padre: "Paolo", cognome_padre: "Rossi" },
      telefono: { numero: "+39 045 1234567", telefono_madre: "320 1234567", telefono_padre: "333 1234567" },
    },
    incontri: [{ giorno: "Lunedì", inizio: "15:00", fine: "16:30", luogo: "Biblioteca" }],
  });
  expect(risultato).toEqual({
    nome_cognome: "Ada Rossi",
    nascita: "03/09/2014 · Verona",
    residenza: "Via Roma 5/A, 37029 San Pietro in Cariano VR",
    genitori: "Contatto già inserito\nMadre: Maria Verdi\nPadre: Paolo Rossi",
    telefono: "+39 045 1234567\nMadre: 320 1234567\nPadre: 333 1234567",
    giorni_ora_luogo: "Lunedì · 15:00–16:30 · Biblioteca",
  });
});


it("ricava educatore, giorni, orari e luogo dalle disponibilità esplicite", () => {
  const proposta = proponiPercorso(
    "Serve aiuto nei compiti. Educatrice:Anna Rossi. Disponibilità lunedì e mercoledì dalle 15 alle 16:30 presso Biblioteca. Non disponibile venerdì.",
  );
  expect(proposta.educatore).toBe("Anna Rossi");
  expect(proposta.incontri).toEqual(["Lunedì", "Mercoledì"].map((giorno) =>
    ({ giorno, inizio: "15:00", fine: "16:30", luogo: "Biblioteca" })));
  expect(proponiPercorso("Disponibile il sabato. Educatore da individuare.")).toMatchObject({
    educatore: undefined,
    incontri: [{ giorno: "Sabato", inizio: "", fine: "", luogo: "" }],
  });
});
