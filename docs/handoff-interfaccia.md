# Passaggio di consegne: interfaccia per compilare i format

Questo documento serve a far costruire l'interfaccia grafica di Appunti Lab da un altro strumento di AI (Cursor, Claude Code, Lovable, v0 o simili) o da una persona. Contiene tutto quello che serve: obiettivo, schermate, contratto delle API, stile, regole di privacy, come avviare l'app in locale e, in fondo, un **prompt pronto da incollare**.

Il backend è già fatto e testato: l'interfaccia deve solo usarlo. **Non serve, e non si deve, modificare il backend.**

## 1. Il prodotto in breve

Appunti Lab è un'app web per la **progettazione educativa** (progetti individualizzati simili al PEI, attività di gruppo come Grest e doposcuola, progetti per la comunità, brevi percorsi). È separata dall'app **Appunti**: ne legge le cartelle **solo in lettura** e non modifica mai il materiale di Appunti.

Gli utenti sono educatori del servizio educativo territoriale. L'app gira su un server della rete locale, in italiano, senza account esterni.

Oggi l'interfaccia (`frontend/`) ha una sola schermata: **Archivio di Appunti**, per sfogliare le cartelle e vedere l'anteprima di file di testo, DOCX e PDF (`frontend/src/ArchivioAppunti.tsx`). Va aggiunta la parte più importante: **compilare un format e scaricare il documento Word**.

### Cos'è un format

Un format è la struttura di un documento da produrre, descritta in JSON dal backend (`GET /api/formati/{id}`). È un elenco **ordinato** di elementi, di cinque tipi:

| `tipo` | Cos'è | Nell'interfaccia |
|---|---|---|
| `fisso` | Testo del modello (intestazione del Comune, consensi privacy...) | Mostrato in sola lettura, non modificabile |
| `firme` | Spazi per le firme affiancati (`colonne`) | Mostrato in sola lettura |
| `campo` | Un campo da compilare | Casella di testo |
| `azioni` | Blocco ripetibile: ogni azione ha gli stessi `campi` | Elenco con "Aggiungi azione" / "Rimuovi" |
| `quadro_economico` | Tabella dei costi | Editor delle voci + totali calcolati dal backend |

Ogni `campo` ha una **natura**:

- `anagrafico`: nome, nascita, residenza, genitori, telefono, educatore, luogo e data, firmatari. **Dati personali, spesso di minori.** Li compila Oscar a mano; nell'interfaccia vanno segnalati chiaramente (vedi le regole al punto 5);
- `contenuto`: obiettivi, attività, monitoraggio, premessa, azioni. In futuro (non ora) potranno essere proposti dall'AI.

Altre proprietà utili del campo: `etichetta`, `obbligatorio` (predefinito `true`), `suggerimento` (testo di aiuto), `righe_vuote` (quanto è lungo nel documento: usalo per l'altezza della casella), `resa` (`titolo`, `in_linea`, `paragrafo`, `cella`: come appare nel DOCX; `titolo` può essere una riga singola, il resto multilinea).

Oggi esistono due format (esempi completi in `docs/api/esempi/`):

- `accompagnamento_educativo`: scheda individuale del Comune, riservatezza `caso` (dati di minori);
- `progetto_comunita`: progetto per la comunità con azioni numerate e quadro economico, riservatezza `generale`.

L'interfaccia deve funzionare con **qualsiasi** format che rispetti lo schema, non solo con questi due: niente campi scritti a mano nel codice.

## 2. Schermate da costruire

### 2.1 Struttura dell'app

- Testata con il nome "Appunti Lab" e una navigazione a due voci: **Archivio di Appunti** (la schermata che c'è già, da mantenere funzionante) e **Compila un format**.
- Larghezza massima 1200 px, centrata; su telefono una colonna sola, senza scorrimento orizzontale.

### 2.2 Scelta del format

- Elenco da `GET /api/formati`: per ciascuno nome, descrizione, tipologia, ente (se c'è) e un'etichetta di riservatezza (`generale` = "Generale", `interno` = "Interno", `caso` = "Dati di un caso / minori", quest'ultima ben visibile).
- Cliccando si apre la compilazione (`GET /api/formati/{id}`).

### 2.3 Compilazione

Una pagina che segue **l'ordine degli elementi** del format, così Oscar vede il documento come sarà stampato:

- parti fisse e firme in un riquadro grigio, con la scritta piccola "Parte fissa del modello". Il testo può contenere `\n` (vanno a capo). Se la parte fissa ha `immagine` basta una nota "con stemma" (l'immagine non è esposta dalle API);
- ogni campo con etichetta, asterisco se obbligatorio, `suggerimento` sotto in grigio;
- i campi `anagrafico` hanno un'etichetta "Dato anagrafico · resta solo qui" con un'icona a lucchetto; i campi `contenuto` un'etichetta discreta "Contenuto";
- blocchi `azioni`: card numerate (1, 2, 3...) se `numerate` è `true`, ognuna con i suoi campi; pulsanti "Aggiungi azione" e "Rimuovi". All'apertura crea `minimo` azioni vuote;
- in fondo (o in una barra fissa) i pulsanti **Controlla** e **Scarica DOCX**.

I valori si tengono **solo in memoria** (stato React). Se l'utente chiude la pagina con dati inseriti, chiedi conferma (`beforeunload`).

### 2.4 Quadro economico (solo se il format ha l'elemento `quadro_economico`)

- Tabella di voci modificabile. Ogni voce ha: azione di riferimento (`gruppo`, es. "1", scelto tra i numeri delle azioni o scritto a mano), nome mostrato in tabella (`azione`, es. "1) Centri aperti", proposto in automatico da numero e titolo dell'azione ma modificabile), `risorsa`, e **a scelta**:
  - **a ore**: `ore`, `tariffa` (€/ora) e `categoria_ore` (`educative` o `specialistiche`), oppure
  - **importo forfettario**: `importo` e un `criterio` facoltativo (es. "Preventivo del 01/07/2026").
  Mai entrambi: è un interruttore "A ore / Importo".
- Campi generali: massimale (facoltativo), percentuale di gestione e di IVA (predefinite dal format: `percentuale_gestione`, `percentuale_iva`), nota sui costi diretti (facoltativa).
- **Totali**: li calcola sempre il backend con `POST /api/formati/{id}/quadro-economico` (ricalcolo automatico qualche centinaio di millisecondi dopo l'ultima modifica, oppure con un pulsante "Ricalcola"). Mostrare: importo di ogni riga e criterio, totale per azione, costi diretti con la loro descrizione, gestione, subtotale, IVA, **totale**, massimale e disponibilità; se `supera_massimale` è `true` la disponibilità in rosso; gli `avvisi` sopra la tabella.
- **Il frontend non fa nessun conto sui soldi**, nemmeno un'anteprima: mostra solo quello che risponde il backend. Le voci incomplete (es. ore senza tariffa) non si inviano: si segnalano sulla riga.

### 2.5 Controlla e scarica

- **Controlla** → `POST /api/formati/{id}/verifica`: mostra gli `avvisi` (campi obbligatori vuoti) come elenco; cliccando un avviso, se possibile, si va al campo.
- **Scarica DOCX** → `POST /api/formati/{id}/docx` con la compilazione: il browser scarica il file. Gli avvisi non bloccano il download (i campi obbligatori vuoti diventano `[DA DEFINIRE]` nel documento), ma vanno mostrati prima.
- Il nome del file lo decide il backend (`Content-Disposition`, es. `progetto_comunita.docx`): **non costruire nomi di file con valori dei campi** (potrebbero contenere il nome di un minore).
- Sotto il pulsante una nota: "Il documento viene generato dal server di Appunti Lab, senza AI. Salvalo nella cartella AppuntiLab/<anno>, mai nelle cartelle di Appunti."
- Un errore `422` restituisce `detail.errori` (elenco di testi): mostrarli in un avviso rosso.

## 3. Contratto delle API

Schema completo (OpenAPI 3.1): [`docs/api/openapi.json`](api/openapi.json). Risposte di esempio prodotte dal backend vero con dati inventati: [`docs/api/esempi/`](api/esempi/). Il test `backend/tests/test_openapi.py` garantisce che questi file restino allineati al codice; se il backend cambia, si rigenerano con `cd backend && .venv/bin/python -m app.esporta_openapi`.

| Metodo | Percorso | Corpo | Risposta |
|---|---|---|---|
| GET | `/api/salute` | | `{stato, versione, archivio_disponibile}` |
| GET | `/api/archivio?percorso=` | | elenco di una cartella di Appunti (già usato) |
| GET | `/api/archivio/file?percorso=` | | testo di un file (già usato) |
| GET | `/api/formati` | | `{formati: [{id, nome, descrizione, tipologia, riservatezza, ente, versione}]}` |
| GET | `/api/formati/{id}` | | il format completo (`Formato`) |
| POST | `/api/formati/{id}/quadro-economico` | `DatiQuadro` | `RisultatoQuadro` (totali) |
| POST | `/api/formati/{id}/verifica` | `Compilazione` | `{avvisi: string[]}` |
| POST | `/api/formati/{id}/docx` | `Compilazione` | byte del file DOCX |

La compilazione da inviare (`Compilazione`):

```json
{
  "formato_id": "progetto_comunita",
  "versione_formato": 1,
  "valori": { "titolo": "Progetto di prova", "luogo_data": "Paese Inventato, 1 dicembre 2026" },
  "azioni": { "azioni": [ { "titolo": "Laboratorio di prova", "proposta": "…", "beneficiari": "…" } ] },
  "quadro_economico": {
    "voci": [
      { "gruppo": "1", "azione": "1) Laboratorio di prova", "risorsa": "Personale educativo", "ore": "10", "tariffa": "25", "categoria_ore": "educative" },
      { "gruppo": "1", "azione": "1) Laboratorio di prova", "risorsa": "Materiali", "importo": "120.50" }
    ],
    "massimale": "500"
  }
}
```

Regole del contratto:

- `valori` contiene **solo** i campi di primo livello del format, per `id`; `azioni` è un oggetto `{id del blocco: [ {id campo: valore} ]}`. Le parti fisse non si inviano mai: il backend rifiuta la compilazione con `422`.
- `quadro_economico` si invia solo se il format ce l'ha; altrimenti si omette.
- I valori vuoti si possono omettere o inviare come stringa vuota.
- **Numeri e importi**: in ingresso numero o stringa (meglio stringa con il punto decimale, es. `"120.50"`); in uscita sono **sempre stringhe** con il punto (`"15166.44"`). Per mostrarli in italiano usare `Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" })` sul valore convertito, ma senza mai sommare o moltiplicare.
- Errori: `{detail: string}` per 404/503 ecc.; `{detail: {errori: string[]}}` per una compilazione non valida; `{detail: [...]}` (formato standard FastAPI) per un corpo che non rispetta lo schema, ad esempio una voce con ore e importo insieme.
- Le chiamate sono sempre verso lo stesso server (percorsi relativi `/api/...`); in sviluppo Vite le inoltra alla porta 8000 (`frontend/vite.config.ts`).

Esempio di risposta del quadro (estratto di `docs/api/esempi/POST-formati-progetto_comunita-quadro-economico.json`): `totale_costi_diretti "13756.41"`, `gestione "687.82"`, `subtotale "14444.23"`, `iva "722.21"`, `totale "15166.44"`, `disponibilita "0.00"`.

## 4. Stack e convenzioni

- **React 18.3.1 + TypeScript (strict) + Vite 6**, già configurati in `frontend/`. Nessun router obbligatorio: due viste con uno stato basta.
- **Tailwind CSS 3.4 + shadcn/ui** (componenti copiati in `frontend/src/components/ui/`: Button, Input, Textarea, Label, Card, Badge, Select o RadioGroup, Alert, Tabs, Table). Icone `lucide-react`. Versioni fissate in `package.json` (niente `^`), come le altre dipendenze.
- Nessuna libreria che faccia chiamate di rete per conto suo (font da CDN, analytics, telemetria, servizi di AI). I font sono quelli di sistema.
- Il client delle API in un file a parte (estendere `frontend/src/api.ts`) con tipi TypeScript ricavati da `docs/api/openapi.json`.
- Tutto il testo visibile in **italiano**, compresi messaggi d'errore, `aria-label` e commenti nel codice.
- Accessibilità: ogni campo ha la sua `<label>`, errori con `role="alert"`, si usa anche solo con la tastiera.
- **Test**: Vitest + Testing Library (vedi `frontend/src/ArchivioAppunti.test.tsx` per lo stile, con `fetch` simulato). Devono passare `npm test` e `npm run build` (la CI su GitHub li esegue a ogni pull request, insieme ai test del backend e alla build Docker).
- Non modificare `backend/`, `Dockerfile`, `docker-compose.yml`, né i file in `docs/api/`.

### Stile (token di design)

Colori, caratteri e spaziature devono restare coerenti con Appunti. Sono già definiti in `frontend/src/stile.css`: vanno spostati in un file di variabili condiviso (es. `frontend/src/token.css`) e collegati a Tailwind/shadcn, così l'archivio e le nuove schermate usano gli stessi valori.

> Nota: questi valori vengono dallo scheletro attuale di Appunti Lab. Quando sarà disponibile il CSS di Appunti si aggiorna solo il file dei token, senza toccare i componenti.

| Token | Chiaro | Scuro | Uso |
|---|---|---|---|
| `--sfondo` | `#f7f6f3` (45 20% 96%) | `#16181b` (216 10% 10%) | sfondo della pagina |
| `--superficie` | `#ffffff` (0 0% 100%) | `#1f2226` (214 10% 14%) | card e pannelli |
| `--testo` | `#1f2328` (213 13% 14%) | `#e8e6e3` (36 10% 90%) | testo principale |
| `--tenue` | `#6b7280` (220 9% 46%) | `#9aa0a6` (210 6% 63%) | testo secondario, suggerimenti |
| `--bordo` | `#e5e3de` (43 12% 88%) | `#33373c` (213 8% 22%) | bordi e separatori |
| `--accento` | `#2f6f5e` (164 41% 31%) | `#6fc2a8` (161 40% 60%) | titolo, pulsante principale, link |
| `--errore` | `#b42318` (4 76% 40%) | `#f97066` (4 92% 69%) | errori, massimale superato |

Tra parentesi i valori HSL nel formato delle variabili di shadcn/ui. Corrispondenza suggerita: `--background` = sfondo, `--card`/`--popover` = superficie, `--foreground` = testo, `--muted-foreground` = tenue, `--border`/`--input` = bordo, `--primary` e `--ring` = accento (testo sul primario: bianco in chiaro, `--sfondo` scuro in scuro), `--destructive` = errore, `--muted`/`--secondary` = sfondo.

- **Tema scuro** automatico con `prefers-color-scheme: dark` (come oggi), quindi in Tailwind `darkMode: "media"`.
- **Caratteri**: `system-ui, -apple-system, "Segoe UI", sans-serif`; dimensione base 16 px; titoli di pannello circa 1,15 rem; testo secondario 0,85–0,9 rem.
- **Spaziature**: margini della pagina e spazio tra pannelli 16 px; padding dei pannelli 12 px; righe degli elenchi 8 px.
- **Raggi**: pannelli e card 10 px (`--radius: 10px`), pulsanti e caselle 6 px.
- **Punto di rottura**: sotto 760 px una colonna sola.
- Stile sobrio, da documento di lavoro: niente gradienti, ombre leggere o nessuna, molto spazio bianco.

## 5. Regole di privacy e sicurezza (non negoziabili)

1. **Nessuna chiamata a servizi di AI** dall'interfaccia, in questa fase. Il frontend parla solo con il proprio backend (`/api/...`).
2. **I campi `anagrafico` non escono mai**: non vanno in log, console, telemetria, URL, titolo della pagina, nomi di file, né in `localStorage`/`sessionStorage`/IndexedDB. Lo stesso vale per tutta la compilazione: resta in memoria finché la pagina è aperta.
3. **Mai scrivere nelle cartelle di Appunti.** L'archivio è in sola lettura; le API dell'archivio accettano solo `GET`. I documenti prodotti vanno solo nella cartella **AppuntiLab/<anno>**: per ora il DOCX si scarica dal browser e Oscar lo salva lì; un salvataggio diretto arriverà dal backend, e il frontend non sceglierà mai percorsi di destinazione.
4. **Solo dati inventati** in test, esempi, schermate e demo (es. "NOME DI FANTASIA", "Paese Inventato"). Mai materiale reale di casi o di minori.
5. **Non incollare dati reali nello strumento di AI** che costruisce l'interfaccia: per provarla usa i file in `esempi/` e `docs/api/esempi/`.
6. Nessuna chiave, password o indirizzo interno nel codice del frontend.

## 6. Avviare l'app in locale con dati inventati

Serve Python 3.12 e Node 22.

```bash
# Backend, dalla cartella backend/
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
APPUNTI_ROOT=../esempi/archivio-demo .venv/bin/uvicorn app.main:app --reload

# Frontend, dalla cartella frontend/, in un altro terminale
npm install
npm run dev      # http://localhost:5173, inoltra /api alla porta 8000
```

Dati per provare (tutti inventati):

- `esempi/archivio-demo/`: cartelle finte di Appunti (Grest 2026, Doposcuola 2025);
- `esempi/formati/educativo-limited-edition-2026.json`: una compilazione completa del format `progetto_comunita`, con 21 voci del quadro economico (totale atteso €15.166,44);
- `esempi/formati/accompagnamento-dati-inventati.json`: una compilazione del format individuale con dati di fantasia.

Si possono inviare così come sono, ad esempio:

```bash
curl -s -X POST localhost:8000/api/formati/progetto_comunita/docx \
  -H 'Content-Type: application/json' \
  --data @../esempi/formati/educativo-limited-edition-2026.json -o prova.docx
```

Documentazione interattiva delle API: <http://localhost:8000/docs>. In alternativa: `docker compose up --build` e <http://localhost:8000>.

## 7. Criteri di accettazione

- [ ] Si sceglie un format dall'elenco e la pagina mostra tutti gli elementi nell'ordine del format, con le parti fisse non modificabili.
- [ ] I campi anagrafici sono riconoscibili a colpo d'occhio.
- [ ] Le azioni si aggiungono e si rimuovono; partono dal `minimo` del format.
- [ ] Il quadro economico mostra i totali restituiti dal backend, compreso l'avviso di massimale superato; nessun calcolo nel frontend.
- [ ] Caricando i valori di `esempi/formati/educativo-limited-edition-2026.json` il totale mostrato è €15.166,44 e la disponibilità €0,00.
- [ ] "Controlla" mostra gli avvisi; "Scarica DOCX" scarica il file con il nome dato dal backend.
- [ ] La schermata Archivio funziona come prima.
- [ ] Nessuna richiesta di rete diversa da `/api/...`; niente dati nel browser storage (con un test che lo verifica).
- [ ] Test con dati inventati per: scelta del format, compilazione, azioni, quadro (con `fetch` simulato), download, errori 422.
- [ ] `npm test` e `npm run build` passano; la pull request su GitHub ha i controlli verdi.
- [ ] Funziona su telefono (una colonna, nessuno scorrimento orizzontale) e con il tema scuro.

## 8. Come passare il lavoro a un'altra AI

Non serve un plug-in: il ponte è il **repository GitHub** `oscarf771/appunti-lab`, che contiene il codice, questo documento e il contratto delle API.

- **Cursor, Claude Code, Windsurf, GitHub Copilot (agente)**: aprono direttamente il repository. È la strada consigliata, perché possono avviare backend e test, e aprire una pull request che poi si controlla e si unisce come le altre. Basta incollare il prompt qui sotto.
- **Lovable, v0, Bolt**: lavorano in un loro ambiente e non avviano il backend Python. Incolla il prompt e allega (o incolla) `docs/api/openapi.json` e i file di `docs/api/esempi/`, chiedendo di simulare le risposte con quei file. Poi il codice va portato nel repository (sincronizzazione GitHub dello strumento, se c'è, oppure copiando i componenti) con una pull request, così la CI controlla che tutto passi.

In ogni caso: lavorare su un branch, mai direttamente su `main`, e unire solo dopo che i controlli sono verdi.

## 9. Prompt pronto da incollare

```text
Lavori sul repository GitHub oscarf771/appunti-lab (app web "Appunti Lab", in italiano).
Leggi per primo docs/handoff-interfaccia.md: contiene obiettivo, schermate, contratto delle API
(docs/api/openapi.json e risposte di esempio in docs/api/esempi/), stile e regole di privacy.
Segui quel documento: dove questo prompt e il documento sembrano diversi, vale il documento.

Compito: nel frontend (frontend/, React 18 + TypeScript + Vite) aggiungi la sezione
"Compila un format", mantenendo funzionante la schermata esistente "Archivio di Appunti".
1. Scelta del format da GET /api/formati.
2. Compilazione generata dalla struttura del format (GET /api/formati/{id}), nell'ordine degli
   elementi: parti fisse e firme in sola lettura; campi con etichetta, obbligatorietà e suggerimento;
   campi "anagrafico" segnalati con l'etichetta "Dato anagrafico · resta solo qui"; blocchi di azioni
   ripetibili.
3. Editor del quadro economico (voci a ore oppure a importo) con i totali calcolati SOLO dal backend
   (POST /api/formati/{id}/quadro-economico); nel frontend nessun calcolo sugli importi.
4. Pulsanti "Controlla" (POST .../verifica, mostra gli avvisi) e "Scarica DOCX" (POST .../docx,
   nome del file dato dal backend).

Stack: Tailwind CSS 3.4 + shadcn/ui + lucide-react, versioni fissate. Colori, caratteri, spaziature e
raggi: usa i token della sezione "Stile" del documento (oggi in frontend/src/stile.css), spostati in
un file di variabili condiviso e collegati a Tailwind/shadcn; tema scuro con prefers-color-scheme.

Regole non negoziabili:
- nessuna chiamata a servizi di AI o ad altri servizi esterni: solo richieste a /api/...;
- i dati inseriti restano in memoria: niente localStorage/sessionStorage/IndexedDB, log o URL;
- i valori dei campi non finiscono mai nei nomi dei file;
- non modificare backend/, Dockerfile, docker-compose.yml né docs/api/;
- solo dati inventati in test ed esempi (usa esempi/formati/*.json).

Test con Vitest + Testing Library e fetch simulato, sullo stile di
frontend/src/ArchivioAppunti.test.tsx. Prima di finire devono passare `npm test` e `npm run build`
(dalla cartella frontend/). Lavora su un branch e apri una pull request con la descrizione in italiano
e la lista dei criteri di accettazione della sezione 7 spuntati.
```
