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
