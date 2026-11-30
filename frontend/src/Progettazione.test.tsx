import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Progettazione } from "./Progettazione";

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

it("compila un format e invia al backend voci e azioni del progetto", async () => {
  const titolo = {
    tipo: "campo", id: "titolo", etichetta: "Titolo", natura: "contenuto",
    resa: "titolo", obbligatorio: true, suggerimento: null,
  };
  const scheda = { id: "progetto_comunita", nome: "Progetto per la comunità", descrizione: "", versione: 1 };
  const endpoint = "/api/formati/progetto_comunita";
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    switch (String(input)) {
      case "/api/formati":
        return Response.json({ formati: [scheda] });
      case endpoint:
        return Response.json({ ...scheda, elementi: [
          titolo,
          { tipo: "azioni", id: "azioni", etichetta: "Azioni", minimo: 1,
            campi: [{ ...titolo, etichetta: "Titolo azione" }] },
          { tipo: "quadro_economico", id: "quadro", etichetta: "Quadro economico",
            percentuale_gestione: "5", percentuale_iva: "5" },
        ] });
      case `${endpoint}/quadro-economico`:
        return Response.json({
          totale_costi_diretti: "100", percentuale_gestione: "5", gestione: "5",
          subtotale: "105", percentuale_iva: "5", iva: "5.25", totale: "110.25",
          massimale: null, disponibilita: null, avvisi: [], totali_azione: [],
        });
      case `${endpoint}/verifica`:
        return Response.json({ avvisi: ["campo da completare: Luogo e data"] });
      default:
        throw new Error(`Chiamata inattesa: ${String(input)}`);
    }
  });

  const primaApertura = render(<Progettazione />);
  fireEvent.change(await screen.findByLabelText("Format di progettazione"), { target: { value: scheda.id } });
  fireEvent.change(await screen.findByRole("textbox", { name: /^Titolo ·/ }), { target: { value: "Doposcuola" } });
  fireEvent.click(screen.getByRole("button", { name: "Aggiungi azione" }));
  fireEvent.change(screen.getByRole("textbox", { name: /^Titolo azione/ }), { target: { value: "Laboratorio" } });
  fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce di costo" }));
  for (const [nome, valore] of [["Gruppo (es. 1)", "1"], ["Nome dell’azione", "Laboratorio"], ["Risorsa", "Materiali"], ["Importo (€)", "100"]]) {
    fireEvent.change(screen.getByLabelText(nome), { target: { value: valore } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Calcola budget" }));
  expect(await screen.findByText(/110,25/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Verifica compilazione" }));
  expect(await screen.findByText("campo da completare: Luogo e data")).toBeInTheDocument();

  const verifica = fetchMock.mock.calls.find(([input]) => input === `${endpoint}/verifica`);
  expect(verifica?.[1]?.method).toBe("POST");
  expect(JSON.parse(String(verifica?.[1]?.body))).toMatchObject({
    formato_id: scheda.id,
    versione_formato: 1,
    valori: { titolo: "Doposcuola" },
    azioni: { azioni: [{ titolo: "Laboratorio" }] },
    quadro_economico: { voci: [{ gruppo: "1", azione: "Laboratorio", risorsa: "Materiali", importo: "100" }] },
  });

  primaApertura.unmount();
  const secondaApertura = render(<Progettazione />);
  expect(await screen.findByLabelText("Format di progettazione")).toHaveValue(scheda.id);
  expect(await screen.findByRole("textbox", { name: /^Titolo ·/ })).toHaveValue("Doposcuola");
  expect(screen.getByRole("textbox", { name: /^Titolo azione/ })).toHaveValue("Laboratorio");
  expect(screen.getByLabelText("Importo (€)")).toHaveValue(100);

  const conferma = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(screen.getByRole("button", { name: "Ricomincia da zero" }));
  expect(screen.getByRole("textbox", { name: /^Titolo ·/ })).toHaveValue("Doposcuola");

  fireEvent.click(screen.getByRole("button", { name: "Ricomincia da zero" }));
  expect(conferma).toHaveBeenLastCalledWith(expect.stringContaining("Perderai tutti i dati"));
  expect(screen.getByRole("textbox", { name: /^Titolo ·/ })).toHaveValue("");
  expect(screen.queryByRole("textbox", { name: /^Titolo azione/ })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Importo (€)")).not.toBeInTheDocument();
  expect(JSON.parse(window.sessionStorage.getItem("appunti-lab:bozza:progetto_comunita:1") ?? "{}"))
    .toMatchObject({ valori: {}, azioni: {} });

  fireEvent.change(screen.getByRole("textbox", { name: /^Titolo ·/ }), { target: { value: "Progetto da riprendere" } });
  fireEvent.click(screen.getByRole("button", { name: "Salva in archivio" }));
  expect(screen.getByRole("textbox", { name: /^Titolo ·/ })).toHaveValue("");
  secondaApertura.unmount();
  window.sessionStorage.clear();
  render(<Progettazione formatIniziale={scheda.id} />);
  fireEvent.click(await screen.findByRole("button", { name: "Archivio bozze" }));
  fireEvent.click(screen.getByRole("button", { name: "Riprendi Progetto da riprendere" }));
  expect(screen.getByRole("textbox", { name: /^Titolo ·/ })).toHaveValue("Progetto da riprendere");
  fireEvent.change(screen.getByRole("textbox", { name: /^Titolo ·/ }), { target: { value: "Progetto aggiornato" } });
  fireEvent.click(screen.getByRole("button", { name: "Salva in archivio" }));
  expect(screen.getByRole("button", { name: "Riprendi Progetto aggiornato" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Riprendi Progetto da riprendere" })).not.toBeInTheDocument();
});
