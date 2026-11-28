# Appunti Lab

Ambiente web per la **progettazione educativa** a partire dal materiale prodotto o archiviato con l'app **Appunti**: progetti individualizzati (ad esempio PEI), attività di gruppo (Grest, doposcuola), progetti per la comunità e brevi percorsi educativi.

Appunti Lab è un'applicazione **separata** da Appunti. Legge le cartelle create da Appunti **solo in lettura**: non scrive, non sposta e non cancella mai i file originali. Un'eventuale integrazione fra le due app sarà valutata più avanti.

> Stato: **scheletro iniziale (v0.1.0)**. Per ora l'app permette di sfogliare le cartelle di Appunti e leggere i file di testo. Progettazioni, ricerca, format personalizzati e AI arriveranno nelle fasi successive (vedi [Prossimi passi](#prossimi-passi)).

## Cosa c'è in questo scheletro

| Parte | Tecnologia | Dove |
|---|---|---|
| Interfaccia | React 18 + TypeScript, Vite | `frontend/` |
| Backend | Python 3.12, FastAPI | `backend/` |
| Lettore dell'archivio di Appunti (sola lettura) | modulo Python | `backend/app/archivio.py` |
| Container | Dockerfile multi-fase + Docker Compose | `Dockerfile`, `docker-compose.yml` |
| Dati di prova (fittizi) | cartelle Markdown/testo | `esempi/archivio-demo/` |
| Test | pytest, Vitest + Testing Library | `backend/tests/`, `frontend/src/*.test.tsx` |
| Integrazione continua | GitHub Actions | `.github/workflows/ci.yml` |

## Come funziona l'accesso in sola lettura

La protezione è su tre livelli, così che un errore in uno non basti a modificare i file di Appunti:

1. **Docker**: la cartella di Appunti è montata con `:ro` (`/data/appunti`), il filesystem del container è `read_only` e l'app gira con un utente senza privilegi.
2. **Backend**: le API espongono solo richieste `GET`. Il modulo `archivio.py` apre i file con `O_RDONLY` e non contiene nessuna operazione di scrittura.
3. **Percorsi**: ogni percorso richiesto viene risolto e verificato. Sono bloccati `..`, percorsi assoluti, file e cartelle nascosti e collegamenti simbolici che puntano fuori dalla radice.

### Sorgenti dell'archivio

Il backend non dipende da un modo specifico di raggiungere i file: le API usano l'interfaccia `SorgenteArchivio` (`backend/app/archivio.py`). Oggi è disponibile `ArchivioLocale`, che legge una cartella montata in sola lettura. Una sorgente Nextcloud (WebDAV) potrà essere aggiunta implementando la stessa interfaccia, senza cambiare API e interfaccia grafica.

## Avvio rapido con Docker

```bash
cp .env.example .env
# Modifica APPUNTI_CARTELLA in .env con il percorso reale della cartella di Appunti sul NAS.
docker compose up --build
```

Poi apri <http://localhost:8000>. Senza modificare `.env` l'app usa i dati fittizi di `esempi/archivio-demo`.

## Sviluppo in locale

Backend (dalla cartella `backend/`):

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
APPUNTI_ROOT=../esempi/archivio-demo .venv/bin/uvicorn app.main:app --reload
```

Frontend (dalla cartella `frontend/`, in un altro terminale):

```bash
npm install
npm run dev
```

Il frontend di sviluppo gira su <http://localhost:5173> e inoltra le chiamate `/api` al backend sulla porta 8000.

## Test

```bash
cd backend && .venv/bin/pytest          # lettore sola lettura e API
cd frontend && npm test                  # interfaccia
cd frontend && npm run build             # controllo dei tipi e compilazione
```

I test del backend verificano, tra l'altro, che nessun file dell'archivio venga modificato durante elenco e lettura, che non si possa uscire dalla radice e che le API rifiutino `POST`, `PUT`, `PATCH` e `DELETE`.

## API disponibili

| Metodo | Percorso | Descrizione |
|---|---|---|
| GET | `/api/salute` | Stato dell'app e disponibilità della cartella di Appunti |
| GET | `/api/archivio?percorso=…` | Elenco di una cartella (prima le cartelle, poi i file) |
| GET | `/api/archivio/file?percorso=…` | Contenuto di un file di testo (`.md`, `.txt`, `.json`, `.csv`, `.srt`, …) |

I percorsi sono sempre relativi alla radice di Appunti. I file DOCX e PDF sono riconosciuti ed elencati, ma il loro contenuto verrà estratto in una fase successiva (risposta `415` per ora). La documentazione interattiva è su <http://localhost:8000/docs>.

## Variabili d'ambiente

| Variabile | Predefinito | Significato |
|---|---|---|
| `APPUNTI_ROOT` | `/data/appunti` | Radice dell'archivio di Appunti dentro il container |
| `APPUNTI_MAX_BYTE_LETTURA` | `2097152` | Dimensione massima di un file restituito come testo |
| `APPUNTI_LAB_FRONTEND` | `/app/frontend` (nel container) | Cartella del frontend compilato servito dal backend |
| `APPUNTI_CARTELLA` | `./esempi/archivio-demo` | Solo per Docker Compose: cartella dell'host da montare in sola lettura |

## Privacy

Usa solo dati fittizi o anonimizzati per le prove. Non caricare nel repository materiale reale di casi o minori. Le chiavi delle API (Infomaniak, Mistral) non devono mai finire nel repository, nel frontend o nei log.

## Prossimi passi

Secondo la proposta funzionale v0.1 (Notion):

1. Estrazione del testo da DOCX e PDF, inventario con hash e metadati.
2. Nuovo lavoro con scheda Idea, scelta del format (incluso **Aggiungi format** per PEI e altri modelli) o selezione automatica.
3. Gateway AI con adattatori Infomaniak e Mistral, ricerca web separata dalla generazione.
4. Editor della bozza con revisione, versioni ed esportazione DOCX su comando esplicito.
5. Indicizzazione dell'archivio (PostgreSQL + pgvector) con filtri di autorizzazione per caso.
