import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchivioAppunti } from "./ArchivioAppunti";
import { formattaDimensione } from "./api";

function risposta(corpo: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } }));
}

afterEach(() => vi.restoreAllMocks());

describe("ArchivioAppunti", () => {
  it("elenca le cartelle e apre un file in anteprima", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/api/archivio/file")) {
        return risposta({ percorso: "note.md", nome: "note.md", dimensione: 14, modificato: "", testo: "Nota in radice" });
      }
      return risposta({
        percorso: "",
        voci: [
          { nome: "Grest 2026", percorso: "Grest 2026", tipo: "cartella", categoria: null, dimensione: null, modificato: "" },
          { nome: "note.md", percorso: "note.md", tipo: "file", categoria: "testo", dimensione: 14, modificato: "" },
        ],
      });
    });

    render(<ArchivioAppunti />);
    expect(await screen.findByText("Grest 2026")).toBeInTheDocument();
    fireEvent.click(screen.getByText("note.md"));
    expect(await screen.findByText("Nota in radice")).toBeInTheDocument();
    // Solo richieste GET: l'interfaccia non scrive mai nell'archivio.
    for (const chiamata of fetchMock.mock.calls) expect(chiamata[1]?.method ?? "GET").toBe("GET");
  });

  it("mostra il testo estratto da un PDF diviso per pagine, con gli avvisi", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/api/archivio/file")) {
        return risposta({
          percorso: "programma.pdf",
          nome: "programma.pdf",
          dimensione: 2048,
          modificato: "",
          testo: "Programma del Grest\fUscita al parco\f",
          formato: "pdf",
          pagine: 3,
          avvisi: ["Non è stato possibile leggere il testo della pagina 3."],
        });
      }
      return risposta({
        percorso: "",
        voci: [{ nome: "programma.pdf", percorso: "programma.pdf", tipo: "file", categoria: "documento", dimensione: 2048, modificato: "" }],
      });
    });

    render(<ArchivioAppunti />);
    fireEvent.click(await screen.findByText("programma.pdf", { selector: ".nome" }));
    expect(await screen.findByText("Programma del Grest")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pagina 2" })).toHaveTextContent("Uscita al parco");
    expect(screen.getByRole("region", { name: "Pagina 3" })).toHaveTextContent("Nessun testo in questa pagina.");
    expect(screen.getByText(/PDF · 3 pagine · 2,0 KB/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("pagina 3");
  });

  it("mostra il testo estratto da un documento Word", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/api/archivio/file")) {
        return risposta({
          percorso: "verbale.docx",
          nome: "verbale.docx",
          dimensione: 900,
          modificato: "",
          testo: "# Verbale\nAttività | Responsabile",
          formato: "docx",
          pagine: null,
          avvisi: [],
        });
      }
      return risposta({
        percorso: "",
        voci: [{ nome: "verbale.docx", percorso: "verbale.docx", tipo: "file", categoria: "documento", dimensione: 900, modificato: "" }],
      });
    });

    render(<ArchivioAppunti />);
    fireEvent.click(await screen.findByText("verbale.docx", { selector: ".nome" }));
    expect(await screen.findByText(/Attività \| Responsabile/)).toBeInTheDocument();
    expect(screen.getByText(/Documento Word · 900 B/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("mostra il messaggio di errore del backend", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => risposta({ detail: "La cartella di Appunti non è montata." }, 503));
    render(<ArchivioAppunti />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("non è montata"));
  });
});

describe("formattaDimensione", () => {
  it("usa la virgola decimale", () => {
    expect(formattaDimensione(512)).toBe("512 B");
    expect(formattaDimensione(1536)).toBe("1,5 KB");
    expect(formattaDimensione(null)).toBe("");
  });
});
