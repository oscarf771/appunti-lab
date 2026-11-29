export type Incontro = { giorno: string; inizio: string; fine: string; luogo: string };
export type Proposta = {
  obiettivi: string[];
  attivita: string[];
  monitoraggio: string[];
  educatore?: string;
  incontri: Incontro[];
};

const ambiti = [
  {
    parole: /\b(scuol\w*|compit\w*|studi\w*|apprend\w*|materiale scolastico|lettur\w*)\b/g,
    obiettivo: "Avviare e portare a termine un compito concordato usando una breve sequenza di lavoro.",
    attivita: "Scegliere insieme un compito, dividerlo in passaggi visibili e alternare brevi sessioni di lavoro e pause.",
    monitoraggio: "A ogni incontro registrare i passaggi completati e il numero di sollecitazioni necessarie.",
  },
  {
    parole: /\b(autonomi\w*|routin\w*|organizz\w*|igien\w*|vestir\w*|prepar\w*)\b/g,
    obiettivo: "Completare una routine prioritaria con un livello di aiuto progressivamente minore.",
    attivita: "Costruire una sequenza visiva con pochi passaggi, provarla durante l’incontro e ridurre gradualmente i suggerimenti.",
    monitoraggio: "Usare una griglia per distinguere passaggi autonomi, con richiamo verbale e con aiuto diretto.",
  },
  {
    parole: /\b(pari|isol\w*|grupp\w*|relazion\w*|amic\w*|socializz\w*|cooper\w*)\b/g,
    obiettivo: "Partecipare a un’attività con i pari, assumendo un ruolo e rispettando almeno un turno concordato.",
    attivita: "Proporre un gioco cooperativo in coppia o in piccolo gruppo, con un ruolo concreto e una regola sui turni.",
    monitoraggio: "Annotare occasioni di partecipazione, turni rispettati e tipo di supporto ricevuto.",
  },
  {
    parole: /\b(emozi\w*|rabb\w*|ansi\w*|frustrazion\w*|agit\w*|conflitt\w*|crisi)\b/g,
    obiettivo: "Riconoscere un segnale di disagio e scegliere una strategia concordata per chiedere aiuto o una pausa.",
    attivita: "Provare in un momento tranquillo una scala delle emozioni e due opzioni concrete, come chiedere una pausa o scegliere un posto calmo.",
    monitoraggio: "Registrare situazione, strategia provata e livello di aiuto. Confrontare gli episodi senza attribuire intenzioni.",
  },
  {
    parole: /\b(comunic\w*|linguagg\w*|esprim\w*|verbal\w*|richiest\w*|chied\w*)\b/g,
    obiettivo: "Comunicare una scelta, una richiesta o un bisogno con il canale più accessibile durante le attività.",
    attivita: "Offrire due scelte concrete, modellare come chiedere aiuto e lasciare tempo per rispondere con parole, gesti o immagini.",
    monitoraggio: "Conteggiare le occasioni offerte e distinguere le richieste spontanee da quelle sostenute da un suggerimento.",
  },
  {
    parole: /\b(attenzion\w*|concentrazion\w*|distrazion\w*|distratt\w*|impuls\w*)\b/g,
    obiettivo: "Mantenere l’attenzione su un’attività breve per un tempo concordato a partire dall’osservazione iniziale.",
    attivita: "Preparare un ambiente con pochi stimoli, mostrare la sequenza dell’incontro e concordare un segnale di pausa.",
    monitoraggio: "Annotare durata della partecipazione, interruzioni e condizioni che facilitano il rientro nell’attività.",
  },
];

export function proponiPercorso(testo: string): Proposta {
  const logistica = proponiLogistica(testo);
  const normalizzato = testo.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu, "");
  const selezionati = ambiti
    .map((ambito) => ({ ambito, punti: new Set(normalizzato.match(ambito.parole)).size }))
    .filter(({ punti }) => punti > 0)
    .sort((a, b) => b.punti - a.punti)
    .slice(0, 2)
    .map(({ ambito }) => ambito);

  if (selezionati.length === 0) return {
    ...logistica,
    obiettivi: ["Concordare con la persona e la famiglia una priorità a partire dal bisogno descritto e tradurla in un comportamento osservabile."],
    attivita: ["Osservare con la persona una situazione in cui emerge il bisogno. Individuare un facilitatore già presente e provarlo in una breve attività concordata."],
    monitoraggio: ["Nei primi due incontri rilevare situazione, comportamento osservato e aiuto necessario. Rivedere con la persona e la famiglia se l’attività risponde alla priorità concordata."],
  };

  return {
    ...logistica,
    obiettivi: selezionati.map(({ obiettivo }) => obiettivo),
    attivita: selezionati.map(({ attivita }) => attivita),
    monitoraggio: [
      ...selezionati.map(({ monitoraggio }) => monitoraggio),
      "Raccogliere un dato iniziale nei primi due incontri e concordare una verifica a quattro settimane per confermare o rivedere il percorso.",
    ],
  };
}

const giorni = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const orario = /\b(?:dalle?|alle?|ore|h)\s*([01]?\d|2[0-3])(?:[:.]([0-5]\d))?(?:\s*(?:alle?|[-–])\s*([01]?\d|2[0-3])(?:[:.]([0-5]\d))?)?\b|\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:alle?|[-–])\s*([01]?\d|2[0-3])(?:[:.]([0-5]\d))?)?\b/i;

function hhmm(ore?: string, minuti = "00"): string {
  return ore ? `${ore.padStart(2, "0")}:${minuti}` : "";
}

function proponiLogistica(testo: string): Pick<Proposta, "educatore" | "incontri"> {
  const nome = "[\\p{Lu}][\\p{L}'’–-]+";
  const ruolo = /\b(?:educatore|educatrice)(?:(?:[ \t]*[:=][ \t]*)|(?:[ \t]+(?:(?:è|sarà|referente)[ \t]*:?[ \t]+)?))/giu;
  const nomeEducatore = new RegExp(`^(${nome}(?:[ \\t]+${nome}){0,3})(?=$|[\\s,.;])`, "u");
  const educatore = [...testo.matchAll(ruolo)]
    .map((m) => testo.slice(m.index + m[0].length).match(nomeEducatore)?.[1])
    .find(Boolean);
  const incontri: Incontro[] = [];

  for (const riga of testo.split(/[\n;!?]|\.(?!\d)/)) {
    if (!/\b(?:disponibil\w*|incontr\w*|attivit\w*|orari\w*)/i.test(riga) &&
        !/^\s*(?:(?:il|ogni)\s+)?(?:lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)/i.test(
          riga.normalize("NFD").replace(/\p{M}/gu, ""))) continue;
    if (/\b(?:non\s+(?:e\s+|è\s+)?disponibil\w*|indisponibil\w*)/i.test(riga)) continue;
    const riferimenti = [...riga.matchAll(/(?<![\p{L}])(luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)(?![\p{L}])/giu)];
    const giorniInAttesa: string[] = [];
    for (const [indice, m] of riferimenti.entries()) {
      const giorno = giorni.find((g) => g.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() ===
        m[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
      if (!giorno) continue;
      const dettagli = riga.slice(m.index + m[0].length, riferimenti[indice + 1]?.index).trim();
      if (indice < riferimenti.length - 1 && /^(?:,?\s*(?:e|o)?)$/i.test(dettagli)) {
        giorniInAttesa.push(giorno);
        continue;
      }
      const ore = dettagli.match(orario);
      const luogo = dettagli.match(/\b(?:presso|al luogo indicato:|luogo\s*:)\s*([^,;]+)/i)?.[1]?.trim() ?? "";
      for (const g of [...giorniInAttesa, giorno]) {
        incontri.push({ giorno: g, inizio: hhmm(ore?.[1] ?? ore?.[5], ore?.[2] ?? ore?.[6]),
          fine: hhmm(ore?.[3] ?? ore?.[7], ore?.[4] ?? ore?.[8]), luogo });
      }
      giorniInAttesa.length = 0;
    }
  }
  return { educatore, incontri: [...new Map(incontri.map((riga) => [JSON.stringify(riga), riga])).values()] };
}
