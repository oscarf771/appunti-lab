# Appunti Lab

Ambiente web per la **progettazione educativa** a partire dal materiale prodotto o archiviato con l'app **Appunti**: progetti individualizzati (ad esempio PEI), attività di gruppo (Grest, doposcuola), progetti per la comunità e brevi percorsi educativi.

Appunti Lab è un'applicazione **separata** da Appunti. Legge le cartelle create da Appunti **solo in lettura**: non scrive, non sposta e non cancella mai i file originali. Un'eventuale integrazione fra le due app sarà valutata più avanti.

> Stato: **scheletro iniziale (v0.1.0)**. Per ora l'app permette di sfogliare le cartelle di Appunti, vedere in anteprima file di testo, documenti Word (DOCX) e PDF, e compilare un format di progettazione, calcolare il quadro economico e scaricare il DOCX dalla sezione **Progettazione**. Ricerca e AI arriveranno nelle fasi successive (vedi [Prossimi passi](#prossimi-passi)).

## Cosa c'è in questo scheletro

| Parte | Tecnologia | Dove |
|---|---|---|
| Interfaccia | React 18 + TypeScript, Vite | `frontend/` |
| Backend | Python 3.12, FastAPI | `backend/` |
| Lettore dell'archivio di Appunti (sola lettura) | modulo Python | `backend/app/archivio.py` |
| Estrazione del testo da DOCX e PDF | `zipfile` + `defusedxml`, `pypdf` | `backend/app/estrazione.py` |
| Format di progettazione, quadro economico, generazione DOCX | Pydantic, `python-docx` | `backend/app/formati/` |
| Container | Dockerfile multi-fase + Docker Compose | `Dockerfile`, `docker-compose.yml` |
| Dati di prova (fittizi) | cartelle Markdown/testo, un DOCX e un PDF | `esempi/archivio-demo/` |
| Test | pytest, Vitest + Testing Library | `backend/tests/`, `frontend/src/*.test.tsx` |
| Integrazione continua | GitHub Actions | `.github/workflows/ci.yml` |

## Come funziona l'accesso in sola lettura

La protezione è su tre livelli, così che un errore in uno non basti a modificare i file di Appunti:

1. **Docker**: la cartella di Appunti è montata con `:ro` (`/data/appunti`), il filesystem del container è `read_only` e l'app gira con un utente senza privilegi.
2. **Backend**: le API dell’archivio espongono solo richieste `GET`. Il modulo `archivio.py` apre i file con `O_RDONLY` e non contiene nessuna operazione di scrittura. L'estrazione di DOCX e PDF (`estrazione.py`) lavora solo sui byte già letti in memoria: non riceve percorsi e non apre file.
3. **Percorsi**: ogni percorso richiesto viene risolto e verificato. Sono bloccati `..`, percorsi assoluti, file e cartelle nascosti e collegamenti simbolici che puntano fuori dalla radice.

### Sorgenti dell'archivio

Il backend non dipende da un modo specifico di raggiungere i file: le API usano l'interfaccia `SorgenteArchivio` (`backend/app/archivio.py`). Oggi è disponibile `ArchivioLocale`, che legge una cartella montata in sola lettura. Una sorgente Nextcloud (WebDAV) potrà essere aggiunta implementando la stessa interfaccia, senza cambiare API e interfaccia grafica.

## Anteprima di DOCX e PDF

Quando si apre un documento Word o PDF, il backend lo legge in memoria (in sola lettura) e ne estrae il testo **in locale**, senza servizi esterni e senza AI: il file originale non viene mai modificato e non viene creata nessuna copia su disco.

- **DOCX**: paragrafi, titoli (mostrati come `#`, `##`…), elenchi puntati e tabelle (celle separate da `|`). Intestazioni, piè di pagina, note e immagini per ora non vengono estratti.
- **PDF**: testo pagina per pagina; nell'anteprima ogni pagina ha la sua sezione. Un PDF senza testo selezionabile (per esempio una scansione) viene segnalato con un avviso: il riconoscimento del testo (OCR) arriverà più avanti. I PDF protetti da password non vengono aperti.
- **Limiti di sicurezza**: documenti fino a 25 MB (`APPUNTI_MAX_BYTE_DOCUMENTO`), al massimo 500 pagine di PDF, protezione da file XML malevoli e da archivi compressi anomali. Oltre 2 milioni di caratteri il testo viene troncato con un avviso.
- I formati `.doc`, `.odt` e `.rtf` sono elencati ma non ancora estratti (risposta `415`).

## Format di progettazione

Un **format** è la struttura di un documento da produrre (un progetto individualizzato, un progetto per la comunità, una scheda Grest...). È un file JSON in `backend/app/formati/predefiniti/`, validato all'avvio. Sono disponibili tre format:

| Format | Tipo | Riservatezza | Struttura |
|---|---|---|---|
| `accompagnamento_educativo` | individuale (simile a un PEI) | caso / minori | intestazione del Comune, dati del minore e dei genitori, Obiettivi, Attività, Monitoraggio, Educatore, Giorni ora e luogo, consensi, firme. Ogni campo è un'etichetta con una tabella a una cella, come nel modulo del Comune |
| `progetto_aperto` | libero | interno | titolo, testo libero e sezioni aggiuntive con titolo e testo |
| `progetto_comunita` | per la comunità | generale | fonti e appunti, titolo, contesto, bisogni, finalità, obiettivi, riferimenti, attività numerate e quadro economico |

Ogni elemento di un format ha una di **tre nature**:

- **campi anagrafici** (`"natura": "anagrafico"`): nome, nascita, residenza, genitori, telefoni, educatore, giorni e luoghi, luogo e data, firmatari. Li compila Oscar a mano e **non vengono mai inviati a un'AI**: la funzione `contenuto_per_ai()` li toglie sempre, ed è l'unica strada prevista per il futuro invio;
- **campi di contenuto** (`"natura": "contenuto"`): obiettivi, attività, monitoraggio, azioni. Sono la parte che in futuro potrà proporre l'AI;
- **parti fisse** (`"tipo": "fisso"` e `"tipo": "firme"`): intestazione, consensi, spazi per le firme. I testi fissi si personalizzano dalla scheda **Testi fissi** del format e si salvano nel browser. I file del format e gli spazi per le firme restano quelli predefiniti.

Una **compilazione** contiene i valori dati a un format (`valori`, `azioni`, `quadro_economico`) e non modifica mai il format. I campi obbligatori lasciati vuoti diventano `[DA DEFINIRE]` nel documento; quelli facoltativi restano righe vuote da completare a mano.

### Fonti del progetto per la comunità

Il format propone una prima compilazione a partire dagli appunti e dalle fonti scelte nell’Archivio Appunti o caricate dal computer. Appunti Lab estrae il testo da PDF con testo selezionabile, DOCX, TXT, Markdown e CSV. La prima bozza si genera tramite Infomaniak AI Services. Quando premi **Proponi prima compilazione**, il server invia a Infomaniak il testo dell’idea, i nomi delle fonti selezionate e alcuni estratti. Il modulo riporta il nome delle fonti citate. Per le prove usa dati fittizi. Le bozze conservano il testo estratto nella scheda del browser. Configura `APPUNTI_CARTELLA` con la cartella dell’archivio sul NAS per usare le fonti reali.

### Quadro economico

Ore, tariffe e quote sono dati; **tutti i totali li calcola il programma** (`backend/app/formati/quadro_economico.py`), con `Decimal` e arrotondamento al centesimo:

1. ogni voce vale `ore × tariffa` oppure il suo importo forfettario. Per il personale puoi indicare anche quanti educatori svolgono quelle ore;
2. totali per azione e costi diretti; ore educative e specialistiche sommate a parte;
3. gestione = 5% dei costi diretti, subtotale, IVA = 5% del subtotale (percentuali modificabili per format o per singolo progetto);
4. totale, disponibilità rispetto al massimale e avviso se il massimale è superato.

I test riproducono al centesimo il quadro di «Educativo Limited Edition 2026» (costi diretti €13.756,41, gestione €687,82, IVA €722,21, totale €15.166,44, disponibilità €0,00).

### Generazione del DOCX

`genera_docx()` costruisce il documento **in memoria** e restituisce i byte: non scrive su disco e non tocca l'archivio di Appunti. Nelle proprietà del file finiscono solo il nome del format e "Appunti Lab", mai nomi di persone. Una parte fissa può avere un'immagine (campo `immagine`, file PNG o JPG in `backend/app/formati/immagini/`): l'intestazione del format di accompagnamento mostra lo stemma del Comune.

Da riga di comando (dalla cartella `backend/`), senza avviare il server:

```bash
.venv/bin/python -m app.formati ../esempi/formati/educativo-limited-edition-2026.json progetto.docx
.venv/bin/python -m app.formati ../esempi/formati/accompagnamento-dati-inventati.json scheda.docx
```

Il comando non sovrascrive mai un file esistente. Le due compilazioni di esempio sono in `esempi/formati/`: quella individuale contiene **solo dati inventati**.

## Avvio rapido con Docker

```bash
cp .env.example .env
# Modifica APPUNTI_CARTELLA in .env con il percorso reale della cartella di Appunti sul NAS.
docker compose up --build
```

Poi apri <http://localhost:8000>. Senza modificare `.env` l'app usa i dati fittizi di `esempi/archivio-demo`.

## Configurare Infomaniak

Imposta sul server `INFOMANIAK_API_TOKEN` e `INFOMANIAK_PRODUCT_ID`. Il modello predefinito è `mistralai/Mistral-Small-4-119B-2603`; puoi scegliere un altro modello di chat disponibile sul prodotto con `INFOMANIAK_MODELLO`. Per Docker Compose usa il file locale `.env`, escluso da Git. Senza credenziali puoi compilare e usare il resto dell’app. Proteggi l’accesso all’istanza prima di attivare il token su una rete condivisa.

## Sviluppo in locale

Per l’anteprima e il PDF servono LibreOffice Writer e Poppler, con i comandi `soffice` e `pdftoppm` nel PATH del server. L’immagine Docker li include.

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

I test usano solo documenti DOCX e PDF fittizi, generati al momento da `backend/tests/documenti_finti.py`. I test del backend verificano, tra l'altro, che nessun file dell'archivio venga modificato durante elenco, lettura ed estrazione, che non si possa uscire dalla radice e che le API dell'archivio rifiutino `POST`, `PUT`, `PATCH` e `DELETE`. I test dei format (`backend/tests/test_formati.py`) usano solo dati inventati.

## API disponibili

| Metodo | Percorso | Descrizione |
|---|---|---|
| GET | `/api/salute` | Stato dell'app e disponibilità della cartella di Appunti |
| GET | `/api/archivio?percorso=…` | Elenco di una cartella (prima le cartelle, poi i file) |
| GET | `/api/archivio/file?percorso=…` | Testo di un file: file di testo (`.md`, `.txt`, `.json`, `.csv`, `.srt`, …) o testo estratto da DOCX e PDF |
| GET | `/api/formati` | Elenco dei format disponibili |
| GET | `/api/formati/{id}` | Struttura completa di un format |
| POST | `/api/formati/progetto_comunita/proposta` | Genera una bozza tramite Infomaniak |
| POST | `/api/formati/fonti/estrai?nome=…` | Estrae il testo da un file ricevuto nel corpo della richiesta |
| POST | `/api/formati/{id}/quadro-economico` | Calcola i totali del quadro economico dalle voci inviate |
| POST | `/api/formati/{id}/verifica` | Controlla una compilazione e restituisce i campi da completare |
| POST | `/api/formati/{id}/anteprima` | Restituisce le pagine dell’anteprima e il PDF da scaricare |
| POST | `/api/formati/{id}/docx` | Restituisce il DOCX generato dalla compilazione (nessun salvataggio su disco) |

Le richieste `POST` dei format non modificano l’archivio. La conversione PDF usa una cartella temporanea rimossa al termine della richiesta. Una compilazione non valida (campo sconosciuto, parte fissa modificata, format sbagliato) riceve `422`.

I percorsi sono sempre relativi alla radice di Appunti. La risposta di `/api/archivio/file` contiene `testo`, `formato` (`testo`, `docx` o `pdf`), `pagine` (solo PDF; nel testo le pagine sono separate dal carattere `\f`) e `avvisi` (ad esempio PDF scansionato o testo troncato). Codici di errore: `400` percorso non ammesso, `404` non trovato, `413` file troppo grande, `415` formato senza anteprima, `422` documento danneggiato o protetto da password. La documentazione interattiva è su <http://localhost:8000/docs>.

Il contratto delle API è salvato anche nel repository, in [`docs/api/openapi.json`](docs/api/openapi.json), con risposte di esempio calcolate su dati inventati in [`docs/api/esempi/`](docs/api/esempi/). Dopo una modifica alle API si rigenera con `cd backend && .venv/bin/python -m app.esporta_openapi`; un test della CI segnala se il file non è aggiornato.

## Costruire l'interfaccia con un'altra AI

[`docs/handoff-interfaccia.md`](docs/handoff-interfaccia.md) è il passaggio di consegne per far costruire l'interfaccia dei format da un altro strumento (Cursor, Claude Code, Lovable, v0...): schermate, contratto delle API, token di stile, regole di privacy, avvio in locale e un prompt pronto da incollare.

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
2. ~~Modello dati dei format, quadro economico calcolato e generazione DOCX~~ (fatti, con interfaccia di compilazione). Restano: **Aggiungi format** con import di un DOCX vuoto (riconoscendo lo schema "etichetta + tabella a una cella"), salvataggio in AppuntiLab/<anno>, nuovo lavoro con scheda Idea e scelta automatica del format.
3. ~~Prima bozza via Infomaniak per il progetto per la comunità~~ (fatto); altri adattatori e ricerca web separata.
4. Editor della bozza con revisione, versioni ed esportazione DOCX su comando esplicito.
5. Indicizzazione dell'archivio (PostgreSQL + pgvector) con filtri di autorizzazione per caso.
