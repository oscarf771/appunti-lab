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
    assert bozza["valori"]["premessa"] == idea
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
