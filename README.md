# Appunti Lab

Ambiente web per la **progettazione educativa** a partire dal materiale prodotto o archiviato con l'app **Appunti**: progetti individualizzati (ad esempio PEI), attività di gruppo (Grest, doposcuola), progetti per la comunità e brevi percorsi educativi.

Appunti Lab è un'applicazione **separata** da Appunti. Legge le cartelle create da Appunti **solo in lettura**: non scrive, non sposta e non cancella mai i file originali. Un'eventuale integrazione fra le due app sarà valutata più avanti.

> Stato: **scheletro iniziale (v0.1.0)**. Per ora l'app permette di sfogliare le cartelle di Appunti e vedere in anteprima file di testo, documenti Word (DOCX) e PDF. Progettazioni, ricerca, format personalizzati e AI arriveranno nelle fasi successive (vedi [Prossimi passi](#prossimi-passi)).

## Cosa c'è in questo scheletro

| Parte | Tecnologia | Dove |
|---|---|---|
| Interfaccia | React 18 + TypeScript, Vite | `frontend/` |
| Backend | Python 3.12, FastAPI | `backend/` |
| Lettore dell'archivio di Appunti (sola lettura) | modulo Python | `backend/app/archivio.py` |
| Estrazione del testo da DOCX e PDF | `zipfile` + `defusedxml`, `pypdf` | `backend/app/estrazione.py` |
| Container | Dockerfile multi-fase + Docker Compose | `Dockerfile`, `docker-compose.yml` |
| Dati di prova (fittizi) | cartelle Markdown/testo, un DOCX e un PDF | `esempi/archivio-demo/` |
| Test | pytest, Vitest + Testing Library | `backend/tests/`, `frontend/src/*.test.tsx` |
| Integrazione continua | GitHub Actions | `.github/workflows/ci.yml` |

## Come funziona l'accesso in sola lettura

La protezione è su tre livelli, così che un errore in uno non basti a modificare i file di Appunti:

1. **Docker**: la cartella di Appunti è montata con `:ro` (`/data/appunti`), il filesystem del container è `read_only` e l'app gira con un utente senza privilegi.
2. **Backend**: le API espongono solo richieste `GET`. Il modulo `archivio.py` apre i file con `O_RDONLY` e non contiene nessuna operazione di scrittura. L'estrazione di DOCX e PDF (`estrazione.py`) lavora solo sui byte già letti in memoria: non riceve percorsi e non apre file.
3. **Percorsi**: ogni percorso richiesto viene risolto e verificato. Sono bloccati `..`, percorsi assoluti, file e cartelle nascosti e collegamenti simbolici che puntano fuori dalla radice.

### Sorgenti dell'archivio

Il backend non dipende da un modo specifico di raggiungere i file: le API usano l'interfaccia `SorgenteArchivio` (`backend/app/archivio.py`). Oggi è disponibile `ArchivioLocale`, che legge una cartella montata in sola lettura. Una sorgente Nextcloud (WebDAV) potrà essere aggiunta implementando la stessa interfaccia, senza cambiare API e interfaccia grafica.

## Anteprima di DOCX e PDF

Quando si apre un documento Word o PDF, il backend lo legge in memoria (in sola lettura) e ne estrae il testo **in locale**, senza servizi esterni e senza AI: il file originale non viene mai modificato e non viene creata nessuna copia su disco.

- **DOCX**: paragrafi, titoli (mostrati come `#`, `##`…), elenchi puntati e tabelle (celle separate da `|`). Intestazioni, piè di pagina, note e immagini per ora non vengono estratti.
- **PDF**: testo pagina per pagina; nell'anteprima ogni pagina ha la sua sezione. Un PDF senza testo selezionabile (per esempio una scansione) viene segnalato con un avviso: il riconoscimento del testo (OCR) arriverà più avanti. I PDF protetti da password non vengono aperti.
- **Limiti di sicurezza**: documenti fino a 25 MB (`APPUNTI_MAX_BYTE_DOCUMENTO`), al massimo 500 pagine di PDF, protezione da file XML malevoli e da archivi compressi anomali. Oltre 2 milioni di caratteri il testo viene troncato con un avviso.
- I formati `.doc`, `.odt` e `.rtf` sono elencati ma non ancora estratti (risposta `415`).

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

I test usano solo documenti DOCX e PDF fittizi, generati al momento da `backend/tests/documenti_finti.py`. I test del backend verificano, tra l'altro, che nessun file dell'archivio venga modificato durante elenco, lettura ed estrazione, che non si possa uscire dalla radice e che le API rifiutino `POST`, `PUT`, `PATCH` e `DELETE`.

## API disponibili

| Metodo | Percorso | Descrizione |
|---|---|---|
| GET | `/api/salute` | Stato dell'app e disponibilità della cartella di Appunti |
| GET | `/api/archivio?percorso=…` | Elenco di una cartella (prima le cartelle, poi i file) |
| GET | `/api/archivio/file?percorso=…` | Testo di un file: file di testo (`.md`, `.txt`, `.json`, `.csv`, `.srt`, …) o testo estratto da DOCX e PDF |

I percorsi sono sempre relativi alla radice di Appunti. La risposta di `/api/archivio/file` contiene `testo`, `formato` (`testo`, `docx` o `pdf`), `pagine` (solo PDF; nel testo le pagine sono separate dal carattere `\f`) e `avvisi` (ad esempio PDF scansionato o testo troncato). Codici di errore: `400` percorso non ammesso, `404` non trovato, `413` file troppo grande, `415` formato senza anteprima, `422` documento danneggiato o protetto da password. La documentazione interattiva è su <http://localhost:8000/docs>.

## Variabili d'ambiente

| Variabile | Predefinito | Significato |
|---|---|---|
| `APPUNTI_ROOT` | `/data/appunti` | Radice dell'archivio di Appunti dentro il container |
| `APPUNTI_MAX_BYTE_LETTURA` | `2097152` | Dimensione massima di un file di testo restituito |
| `APPUNTI_MAX_BYTE_DOCUMENTO` | `26214400` | Dimensione massima di un DOCX o PDF da cui estrarre il testo |
| `APPUNTI_LAB_FRONTEND` | `/app/frontend` (nel container) | Cartella del frontend compilato servito dal backend |
| `APPUNTI_CARTELLA` | `./esempi/archivio-demo` | Solo per Docker Compose: cartella dell'host da montare in sola lettura |

## Privacy

Usa solo dati fittizi o anonimizzati per le prove. Non caricare nel repository materiale reale di casi o minori. Le chiavi delle API (Infomaniak, Mistral) non devono mai finire nel repository, nel frontend o nei log.

## Prossimi passi

Secondo la proposta funzionale v0.1 (Notion):

1. ~~Estrazione del testo da DOCX e PDF~~ (fatto); inventario con hash e metadati, OCR per i PDF scansionati.
2. Nuovo lavoro con scheda Idea, scelta del format (incluso **Aggiungi format** per PEI e altri modelli) o selezione automatica.
3. Gateway AI con adattatori Infomaniak e Mistral, ricerca web separata dalla generazione.
4. Editor della bozza con revisione, versioni ed esportazione DOCX su comando esplicito.
5. Indicizzazione dell'archivio (PostgreSQL + pgvector) con filtri di autorizzazione per caso.
