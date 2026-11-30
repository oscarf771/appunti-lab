from app.formati.proposta_comunita import MaterialeProgetto, RispostaModello, _prepara_bozza


def test_rimuove_orari_inventati_e_recupera_riferimenti_dalla_fonte():
    idea = "Doposcuola con due educatori. Incontri il martedì pomeriggio alle 15:00."
    guida = "Nel lavoro tra pari gli studenti alternano chi spiega e chi chiede aiuto."
    materiale = MaterialeProgetto(testo=idea, fonti=[{"nome": "guida.txt", "testo": guida}])
    proposta = RispostaModello(
        titolo="Doposcuola", contesto="Orari: 14:30–17:00, per un totale di 8 ore su 8 incontri.",
        bisogni="Organizzare lo studio.", finalita="Sviluppare autonomia.",
        obiettivi=["Pianificare un compito"], attivita=[
            {"titolo": "Incontro iniziale", "proposta": "Alle 15:00 attività guidata. Ipotesi 14:30–17:00, per un totale di 8 ore su 8 incontri."}
        ], riferimenti_normativi=[], riferimenti_educativi=[],
    )
    bozza = _prepara_bozza(proposta, materiale)
    assert "orario da confermare" in bozza["valori"]["premessa"]
    assert guida in bozza["valori"]["riferimenti_educativi"]
    assert "[Fonte: guida.txt]" in bozza["valori"]["riferimenti_educativi"]
    assert not bozza["valori"]["riferimenti_normativi"]
    testo = bozza["azioni"][0]["proposta"]
    assert "15:00" in testo and "orario da confermare" in testo
    assert all(x not in testo for x in ("14:30", "17:00", "8 ore"))


def test_recupera_bisogno_esplicito_e_non_conferma_durate_proposte():
    materiale = MaterialeProgetto(testo="Doposcuola. Faticano a organizzare i compiti. Otto incontri.", fonti=[])
    proposta = RispostaModello(titolo="Doposcuola", finalita="Autonomia.", obiettivi=["Pianificare"],
        bisogni="Bisogno inferito non dichiarato.",
        attivita=[{"titolo": "Studio", "proposta": "Tempi: Ufficali: 8 incontri da 1 ora ciascuno."}],
        riferimenti_normativi=[], riferimenti_educativi=[])
    risultato = _prepara_bozza(proposta, materiale)
    assert risultato["valori"]["bisogni"] == "Faticano a organizzare i compiti."
    assert "da confermare" in risultato["azioni"][0]["proposta"]


def test_spazio_del_venerdi_conserva_orari_e_personale_dichiarati():
    materiale = MaterialeProgetto(
        testo="Ragazzi delle medie. Il venerdì dalle 19 alle 21. Presenza di due educatori.",
        fonti=[],
    )
    proposta = RispostaModello(
        titolo="Spazio del venerdì", titoli_alternativi=["Venerdì insieme"],
        contesto="Uno spazio aperto dalle 19:00 alle 21:00.", finalita="Socializzare.",
        obiettivi=["Collaborare durante il gioco"],
        attivita=[{"titolo": "Giochi", "proposta": "Scegliere un gioco cooperativo a rotazione."}],
        domande=["Quanti venerdì prevedi?"],
        piano_ore=[{"voce": "Presenza", "tipo": "frontali", "educatori": 1,
                    "ore_per_occorrenza": 3, "criterio": "Presenza settimanale"},
                   {"voce": "Verifica", "tipo": "back_office", "educatori": 2,
                    "ore_per_occorrenza": 1.5, "criterio": "Ipotesi mensile"}],
        riferimenti_normativi=[], riferimenti_educativi=[],
    )
    bozza = _prepara_bozza(proposta, materiale)
    assert "19:00 alle 21:00" in bozza["valori"]["premessa"]
    assert bozza["titoli_alternativi"] == ["Venerdì insieme"]
    assert bozza["domande"] == ["Quanti incontri prevedi complessivamente?"]
    presenza, verifica = bozza["piano_ore"]
    assert presenza["educatori"] * presenza["ore_per_occorrenza"] == 4
    assert presenza["occorrenze"] is None
    assert verifica["tipo"] == "back_office"


def test_rivede_solo_le_attivita_incomplete(monkeypatch):
    import json
    from io import StringIO
    from app.formati import proposta_comunita as modulo

    risposte = iter([
        {"titolo": "Venerdì insieme", "finalita": "Favorire la socializzazione.",
         "obiettivi": ["Collaborare con i pari"], "titoli_alternativi": ["Venerdì aperto", "Ci vediamo venerdì"],
         "monitoraggio": "Registro delle presenze a ogni incontro.",
         "attivita": [{"titolo": "Attività 1", "proposta": "Film."}]},
        {"titolo": "Titolo da ignorare", "attivita": [
            {"titolo": "Cinema e cene condivise",
             "proposta": "I ragazzi scelgono il film e preparano la cena con il sostegno degli educatori."}]},
    ])
    richieste = []

    class Servizio:
        def open(self, richiesta, timeout):
            richieste.append(json.loads(richiesta.data))
            return StringIO(json.dumps({"choices": [{"message": {"content": json.dumps(next(risposte))}}]}))

    monkeypatch.setenv("INFOMANIAK_API_TOKEN", "fittizio")
    monkeypatch.setenv("INFOMANIAK_PRODUCT_ID", "123")
    monkeypatch.setattr(modulo, "build_opener", lambda *_: Servizio())
    bozza = modulo.proponi_comunita(MaterialeProgetto(
        testo="Il venerdì dalle 19 alle 21 con due educatori. Film e cene.", fonti=[]))
    assert len(richieste) == 2
    correzione = json.loads(richieste[1]["messages"][1]["content"])
    assert list(correzione["correzioni_mirate"]) == ["attivita"]
    assert bozza["valori"]["titolo"] == "Venerdì insieme"
    assert bozza["azioni"][0]["titolo"] == "Cinema e cene condivise"
    assert bozza["domande"] == ["Quanti incontri prevedi complessivamente?"]
