import { ArchivioAppunti } from "./ArchivioAppunti";

export default function App() {
  return (
    <div className="app">
      <header className="testata">
        <h1>Appunti Lab</h1>
        <p>Progettazione educativa a partire dal materiale di Appunti (accesso in sola lettura).</p>
      </header>
      <main>
        <ArchivioAppunti />
      </main>
    </div>
  );
}
