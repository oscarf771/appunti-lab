import io
import json

from fastapi.testclient import TestClient

from app.formati import proposta_comunita
from app.main import app


def test_proposta_usa_le_fonti_e_scarti_citazioni_inventate(monkeypatch):
    testo = "Il laboratorio usa lavoro tra pari e supervisione dell’educatore."
    uscita = {
        "titolo": "Doposcuola tra pari",
        "contesto": "Il progetto riguarda il doposcuola e propone uno spazio guidato per lavorare insieme con il supporto di un educatore.",
        "bisogni": "Il gruppo ha bisogno di organizzare i compiti e chiedere aiuto attraverso modalità condivise.",
        "finalita": "Sostenere l’autonomia nello studio e la collaborazione nel gruppo di riferimento.",
        "obiettivi": ["Osservare l’uso della scaletta", "Registrare gli scambi tra pari"],
        "attivita": [
            {"titolo": titolo, "proposta": "In piccoli gruppi, l’educatore mostra una scaletta e osserva i passaggi completati a fine incontro.",
             "beneficiari": "Studenti"} for titolo in ["Scaletta condivisa", "Tutoring in coppia"]
        ],
        "riferimenti_educativi": [{"fonte": 1, "estratto": testo}],
        "riferimenti_normativi": [{"fonte": 1, "estratto": "Un decreto qui mai presente"}],
    }

    class Modello:
        def open(self, richiesta, timeout):
            prompt = json.loads(json.loads(richiesta.data)["prompt"])
            assert prompt["fonti"][0]["passaggi"] == [testo]
            return io.BytesIO(json.dumps({"response": json.dumps(uscita)}).encode())

    monkeypatch.setattr(proposta_comunita, "build_opener", lambda *_: Modello())
    r = TestClient(app).post("/api/formati/progetto_comunita/proposta", json={
        "testo": "Un doposcuola tra pari", "fonti": [{"nome": "guida.txt", "testo": testo}],
    })
    assert r.status_code == 200
    assert r.json()["valori"]["riferimenti_educativi"] == f"- {testo} [Fonte: guida.txt]"
    assert r.json()["valori"]["riferimenti_normativi"] == ""
    assert len(r.json()["azioni"]) == 2
