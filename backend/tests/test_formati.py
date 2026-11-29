"""Test dei format: modello dati, quadro economico, generazione DOCX e API.

Tutti i dati personali usati qui sono inventati.
"""

from __future__ import annotations

import io
import json
from decimal import Decimal
from pathlib import Path

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Impostazioni
from app.estrazione import estrai_docx
from app.formati.__main__ import main as cli
from app.formati.generazione_docx import genera_docx
from app.formati.libreria import carica_cartella, libreria_predefinita
from app.formati.modello import (
    SEGNAPOSTO_DA_DEFINIRE,
    Compilazione,
    CompilazioneNonValida,
    DatiQuadro,
    Formato,
    ParteFissa,
    Voce,
    contenuto_per_ai,
    verifica,
)
from app.formati.quadro_economico import calcola, formatta_euro, formatta_numero
from app.main import crea_app

ESEMPI = Path(__file__).resolve().parents[2] / "esempi" / "formati"

ANAGRAFICI_INVENTATI = {
    "nome_cognome": "Zeno Inventato",
    "nascita": "03/03/2016 a Paese Immaginario",
    "residenza": "Via delle Prove 7, Borgo Finto",
    "genitori": "Ada Inventata – Ugo Inventato",
    "telefono": "000 1112223",
    "educatore": "Educatrice di Fantasia",
    "giorni_ora_luogo": "Martedì 15-17, centro aperto immaginario",
}


def _accompagnamento(**contenuto: str) -> Compilazione:
    valori = dict(ANAGRAFICI_INVENTATI)
    valori.update(
        {
            "obiettivi": "- Migliorare l'organizzazione dei compiti\n- Partecipare alle attività di gruppo",
            "attivita": "Accompagnamento allo studio due volte a settimana.",
            "monitoraggio": "Semestrale",
        }
    )
    valori.update(contenuto)
    return Compilazione(formato_id="accompagnamento_educativo", valori=valori)


def _limited_edition() -> Compilazione:
    return Compilazione.model_validate(
        json.loads((ESEMPI / "educativo-limited-edition-2026.json").read_text(encoding="utf-8"))
    )


def _testo_docx(dati: bytes) -> str:
    return estrai_docx(dati).testo


# --- libreria e modello ------------------------------------------------------------


def test_libreria_contiene_i_due_format() -> None:
    lib = libreria_predefinita()
    assert set(lib) == {"accompagnamento_educativo", "progetto_aperto", "progetto_comunita"}
    assert lib["accompagnamento_educativo"].riservatezza == "caso"
    assert lib["progetto_comunita"].riservatezza == "generale"
    assert lib["progetto_comunita"].quadro() is not None


def test_tre_nature_nel_format_individuale() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    anagrafici = {c.id for c in f.campi() if c.natura == "anagrafico"}
    contenuto = {c.id for c in f.campi() if c.natura == "contenuto"}
    assert anagrafici == set(ANAGRAFICI_INVENTATI)
    assert contenuto == {"obiettivi", "attivita", "monitoraggio"}
    assert {"intestazione", "consenso_scuola", "consenso_privacy", "firme_famiglia"} <= f.id_fissi()


def _formato_minimo(elementi: list[dict]) -> dict:
    return {"id": "prova", "nome": "Prova", "tipologia": "gruppo", "riservatezza": "generale", "elementi": elementi}


def test_format_rifiuta_id_duplicati() -> None:
    campo = {"tipo": "campo", "id": "a", "etichetta": "A", "natura": "contenuto"}
    with pytest.raises(ValidationError, match="duplicato"):
        Formato.model_validate(_formato_minimo([campo, campo]))


def test_format_rifiuta_due_quadri_economici() -> None:
    with pytest.raises(ValidationError, match="al massimo un quadro"):
        Formato.model_validate(
            _formato_minimo([{"tipo": "quadro_economico", "id": "q1"}, {"tipo": "quadro_economico", "id": "q2"}])
        )


def test_azioni_richiedono_un_campo_titolo_esistente() -> None:
    with pytest.raises(ValidationError, match="campo_titolo"):
        Formato.model_validate(
            _formato_minimo(
                [
                    {
                        "tipo": "azioni",
                        "id": "azioni",
                        "etichetta": "Azioni",
                        "campo_titolo": "manca",
                        "campi": [{"tipo": "campo", "id": "testo", "etichetta": "T", "natura": "contenuto"}],
                    }
                ]
            )
        )


def test_natura_sconosciuta_rifiutata() -> None:
    with pytest.raises(ValidationError):
        Formato.model_validate(_formato_minimo([{"tipo": "campo", "id": "a", "etichetta": "A", "natura": "altro"}]))


# --- compilazione e privacy ----------------------------------------------------------


def test_parte_fissa_non_compilabile() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    comp = _accompagnamento(consenso_privacy="testo modificato")
    with pytest.raises(CompilazioneNonValida, match="parte fissa"):
        verifica(f, comp)


def test_campo_sconosciuto_rifiutato() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    with pytest.raises(CompilazioneNonValida, match="sconosciuto"):
        verifica(f, _accompagnamento(diagnosi="non previsto"))


def test_avvisi_per_campi_obbligatori_vuoti() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    avvisi = verifica(f, Compilazione(formato_id=f.id, valori={"monitoraggio": "Semestrale"}))
    assert "campo da completare: OBIETTIVI" in avvisi
    assert "campo da completare: NOME E COGNOME" in avvisi
    assert not any("EDUCATORE" in a for a in avvisi)  # facoltativo


def test_contenuto_per_ai_esclude_gli_anagrafici() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    uscita = contenuto_per_ai(f, _accompagnamento())
    testo = json.dumps(uscita, ensure_ascii=False)
    for valore in ANAGRAFICI_INVENTATI.values():
        assert valore not in testo
    assert set(uscita["valori"]) == {"obiettivi", "attivita", "monitoraggio"}
    assert "consenso" not in testo


def test_contenuto_per_ai_esclude_firmatari_e_cifre() -> None:
    f = libreria_predefinita()["progetto_comunita"]
    comp = _limited_edition()
    comp.valori["firmatari"] = "Firmatario Inventato"
    uscita = contenuto_per_ai(f, comp)
    testo = json.dumps(uscita, ensure_ascii=False)
    assert "Firmatario Inventato" not in testo
    assert "luogo_data" not in uscita["valori"]
    assert "quadro_economico" not in uscita
    assert len(uscita["azioni"]["azioni"]) == 4


# --- quadro economico ---------------------------------------------------------------


def test_quadro_riproduce_educativo_limited_edition() -> None:
    f = libreria_predefinita()["progetto_comunita"]
    comp = _limited_edition()
    r = calcola(comp.quadro_economico, f.quadro())
    assert [(t.gruppo, t.totale) for t in r.totali_azione] == [
        ("1", Decimal("4722.10")),
        ("2", Decimal("1170.00")),
        ("3", Decimal("3403.25")),
        ("4", Decimal("4461.06")),
    ]
    assert r.totale_costi_diretti == Decimal("13756.41")
    assert r.gestione == Decimal("687.82")
    assert r.subtotale == Decimal("14444.23")
    assert r.iva == Decimal("722.21")
    assert r.totale == Decimal("15166.44")
    assert r.disponibilita == Decimal("0.00")
    assert not r.supera_massimale
    assert (r.ore_educative, r.ore_specialistiche) == (Decimal(341), Decimal(21))
    assert r.descrizione_costi_diretti.startswith("341 ore educative + 21 ore specialistiche stimate")
    assert r.descrizione_iva == "Simulazione del 5% sull'intero subtotale"
    assert r.righe[0].criterio == "168 ore × €25"


def test_quadro_segnala_superamento_del_massimale() -> None:
    dati = DatiQuadro(
        voci=[Voce(gruppo="1", azione="1) Laboratorio", risorsa="Educatore", ore=Decimal(40), tariffa=Decimal(25))],
        massimale=Decimal(1000),
    )
    r = calcola(dati)
    # 1000 + 5% = 1050; IVA 5% = 52,50; totale 1102,50
    assert r.totale == Decimal("1102.50")
    assert r.disponibilita == Decimal("-102.50")
    assert r.supera_massimale
    assert r.avvisi == ["Il totale supera il massimale di €102,50."]


def test_quadro_percentuali_personalizzate_e_arrotondamento() -> None:
    dati = DatiQuadro(
        voci=[Voce(gruppo="1", azione="1) Uscita", risorsa="Trasporto", importo=Decimal("10.10"))],
        percentuale_gestione=Decimal(0),
        percentuale_iva=Decimal(22),
    )
    r = calcola(dati)
    assert r.gestione == Decimal("0.00")
    assert r.iva == Decimal("2.22")  # 2,222 → 2,22
    voce = Voce(gruppo="1", azione="A", risorsa="R", ore=Decimal("1.5"), tariffa=Decimal("0.33"))
    assert calcola(DatiQuadro(voci=[voce])).righe[0].importo == Decimal("0.50")  # 0,495 → 0,50
    assert calcola(DatiQuadro(voci=[voce])).righe[0].criterio == "1,5 ore × €0,33"


@pytest.mark.parametrize(
    "voce",
    [
        {"ore": 10, "tariffa": 25, "importo": 250},
        {"ore": 10},
        {"tariffa": 25},
        {},
        {"importo": 100, "categoria_ore": "educative"},
        {"importo": -1},
    ],
)
def test_voce_non_valida(voce: dict) -> None:
    with pytest.raises(ValidationError):
        Voce.model_validate({"gruppo": "1", "azione": "A", "risorsa": "R", **voce})


def test_formati_numerici_italiani() -> None:
    assert formatta_euro(Decimal("15166.44")) == "€15.166,44"
    assert formatta_euro(Decimal("0")) == "€0,00"
    assert formatta_euro(Decimal("-102.5")) == "-€102,50"
    assert formatta_numero(Decimal("1500")) == "1.500"
    assert formatta_numero(Decimal("12.50")) == "12,5"


# --- generazione DOCX ---------------------------------------------------------------


def test_docx_accompagnamento_con_dati_inventati() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    dati = genera_docx(f, _accompagnamento())
    testo = _testo_docx(dati)
    assert "PROGETTO DI ACCOMPAGNAMENTO EDUCATIVO" in testo
    assert "Zeno Inventato" in testo
    assert "Migliorare l'organizzazione dei compiti" in testo
    assert "La famiglia autorizza i servizi socio-educativi" in testo
    assert "Firma dei genitori" in testo
    assert SEGNAPOSTO_DA_DEFINIRE not in testo

    doc = Document(io.BytesIO(dati))
    # Schema "etichetta + tabella a una cella": una tabella per ogni campo, più le firme.
    celle_singole = [t for t in doc.tables if len(t.rows) == 1 and len(t.columns) == 1]
    assert len(celle_singole) == len(list(f.campi()))
    # Metadati neutri: il nome del minore non finisce nelle proprietà del file.
    assert doc.core_properties.title == f.nome
    assert doc.core_properties.author == "Appunti Lab"
    stili = [p.style.name for t in celle_singole for p in t.rows[0].cells[0].paragraphs]
    assert stili.count("List Bullet") == 2


def test_docx_segna_i_campi_da_definire() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    comp = _accompagnamento(obiettivi="")
    comp.valori.pop("educatore")
    testo = _testo_docx(genera_docx(f, comp))
    assert testo.count(SEGNAPOSTO_DA_DEFINIRE) == 1  # solo OBIETTIVI; EDUCATORE è facoltativo


def test_docx_progetto_comunita_con_quadro() -> None:
    f = libreria_predefinita()["progetto_comunita"]
    testo = _testo_docx(genera_docx(f, _limited_edition()))
    assert "Progetto «Educativo Limited Edition 2026»" in testo
    assert "1. Potenziamento Centri Aperti 2026" in testo
    assert "4. Supporto minori e famiglie" in testo
    assert "Beneficeranno direttamente di questa azione:" in testo
    for importo in ("€4.200,00", "€13.756,41", "€687,82", "€14.444,23", "€722,21", "€15.166,44", "€0,00"):
        assert importo in testo
    assert "Totale azione 3" in testo
    assert "Servizio Educativo Territoriale" in testo


def test_docx_senza_quadro_economico_compilato() -> None:
    f = libreria_predefinita()["progetto_comunita"]
    comp = Compilazione(formato_id=f.id, valori={"titolo": "Grest di prova"})
    testo = _testo_docx(genera_docx(f, comp))
    assert "Quadro economico di dettaglio" in testo
    assert SEGNAPOSTO_DA_DEFINIRE in testo


def test_docx_rifiuta_compilazione_non_valida() -> None:
    f = libreria_predefinita()["accompagnamento_educativo"]
    with pytest.raises(CompilazioneNonValida):
        genera_docx(f, Compilazione(formato_id="progetto_comunita"))


# --- API e riga di comando ------------------------------------------------------------


def _client(tmp_path: Path) -> TestClient:
    return TestClient(crea_app(Impostazioni(radice_appunti=tmp_path, max_byte_lettura=1024, cartella_frontend=None)))


def test_api_elenco_e_dettaglio(tmp_path: Path) -> None:
    c = _client(tmp_path)
    ids = {f["id"] for f in c.get("/api/formati").json()["formati"]}
    assert ids == {"accompagnamento_educativo", "progetto_aperto", "progetto_comunita"}
    assert c.get("/api/formati/progetto_comunita").json()["elementi"][0]["id"] == "titolo"
    assert c.get("/api/formati/inesistente").status_code == 404


def test_api_quadro_economico(tmp_path: Path) -> None:
    c = _client(tmp_path)
    dati = _limited_edition().quadro_economico.model_dump(mode="json")
    r = c.post("/api/formati/progetto_comunita/quadro-economico", json=dati)
    assert r.status_code == 200
    assert r.json()["totale"] == "15166.44"
    assert c.post("/api/formati/accompagnamento_educativo/quadro-economico", json=dati).status_code == 422


def test_api_docx(tmp_path: Path) -> None:
    c = _client(tmp_path)
    r = c.post("/api/formati/accompagnamento_educativo/docx", json=_accompagnamento().model_dump(mode="json"))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert r.headers["content-disposition"] == 'attachment; filename="accompagnamento_educativo.docx"'
    assert "Zeno Inventato" in _testo_docx(r.content)
    vuota = c.post("/api/formati/accompagnamento_educativo/docx", json={"formato_id": "accompagnamento_educativo"})
    assert vuota.status_code == 200  # i campi mancanti diventano [DA DEFINIRE]
    errata = c.post(
        "/api/formati/accompagnamento_educativo/docx",
        json={"formato_id": "accompagnamento_educativo", "valori": {"intestazione": "x"}},
    )
    assert errata.status_code == 422


def test_api_anteprima(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from base64 import b64decode

    def renderizza(docx: bytes) -> tuple[bytes, list[bytes]]:
        assert "Zeno Inventato" in _testo_docx(docx)
        return b"%PDF-prova", [b"pagina 1", b"pagina 2"]

    monkeypatch.setattr("app.formati.api.crea_anteprima", renderizza)
    risposta = _client(tmp_path).post(
        "/api/formati/accompagnamento_educativo/anteprima",
        json=_accompagnamento().model_dump(mode="json"),
    )
    assert risposta.status_code == 200
    assert risposta.headers["cache-control"] == "no-store"
    anteprima = risposta.json()
    assert b64decode(anteprima["pdf"]) == b"%PDF-prova"
    assert [b64decode(p) for p in anteprima["pagine"]] == [b"pagina 1", b"pagina 2"]


def test_api_verifica(tmp_path: Path) -> None:
    c = _client(tmp_path)
    r = c.post("/api/formati/accompagnamento_educativo/verifica", json={"formato_id": "accompagnamento_educativo"})
    assert "campo da completare: OBIETTIVI" in r.json()["avvisi"]


def test_riga_di_comando_non_sovrascrive(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    sorgente = ESEMPI / "accompagnamento-dati-inventati.json"
    uscita = tmp_path / "prova.docx"
    assert cli([str(sorgente), str(uscita)]) == 0
    prima = uscita.read_bytes()
    assert cli([str(sorgente), str(uscita)]) == 1
    assert uscita.read_bytes() == prima
    assert "esiste già" in capsys.readouterr().err


def test_esempi_sono_validi() -> None:
    lib = libreria_predefinita()
    for file in ESEMPI.glob("*.json"):
        comp = Compilazione.model_validate(json.loads(file.read_text(encoding="utf-8")))
        verifica(lib[comp.formato_id], comp)


# --- stemma nell'intestazione -----------------------------------------------------------


def test_docx_accompagnamento_ha_lo_stemma() -> None:
    lib = libreria_predefinita()
    doc = Document(io.BytesIO(genera_docx(lib["accompagnamento_educativo"], _accompagnamento())))
    assert len(doc.inline_shapes) == 1
    assert doc.inline_shapes[0].height > 0
    altro = Document(io.BytesIO(genera_docx(lib["progetto_comunita"], _limited_edition())))
    assert len(altro.inline_shapes) == 0


@pytest.mark.parametrize("nome", ["../segreto.png", "/etc/logo.png", "logo.svg", "Logo.PNG"])
def test_nome_immagine_non_ammesso(nome: str) -> None:
    with pytest.raises(ValidationError):
        ParteFissa(id="intestazione", testo="Ente", immagine=nome)


def test_immagine_mancante_rifiutata(tmp_path: Path) -> None:
    formato = _formato_minimo([{"tipo": "fisso", "id": "logo", "testo": "Ente", "immagine": "non-esiste.png"}])
    (tmp_path / "prova.json").write_text(json.dumps(formato), encoding="utf-8")
    with pytest.raises(ValueError, match="immagine mancante"):
        carica_cartella(tmp_path)


def test_testi_fissi_personalizzati_e_allineamento_celle() -> None:
    formato = libreria_predefinita()["accompagnamento_educativo"]
    dati = _accompagnamento()
    dati.testi_fissi = {"contatti_ente": "Recapito di prova"}
    documento = Document(io.BytesIO(genera_docx(formato, dati)))
    paragrafi = [p.text for p in documento.paragraphs]
    assert "Recapito di prova" in paragrafi
    assert not any("V. Chopin" in p for p in paragrafi)
    assert next(el for el in formato.elementi if el.id == "contatti_ente").testo.startswith("V. Chopin")
    cella = documento.tables[0].cell(0, 0)
    assert cella.vertical_alignment.name == "CENTER"
    assert cella.paragraphs[0].alignment.name == "LEFT"
    assert cella.paragraphs[0].paragraph_format.space_after.pt == 0
    dati.testi_fissi = {"obiettivi": "Non è una parte fissa"}
    with pytest.raises(CompilazioneNonValida):
        genera_docx(formato, dati)


def test_progetto_aperto_con_sezioni_facoltative() -> None:
    formato = libreria_predefinita()["progetto_aperto"]
    dati = Compilazione(formato_id=formato.id, valori={"titolo": "Progetto di prova", "testo": "Contesto iniziale"})
    testo = _testo_docx(genera_docx(formato, dati))
    assert "Contesto iniziale" in testo and SEGNAPOSTO_DA_DEFINIRE not in testo
    dati.azioni = {"sezioni": [{"titolo": "Risorse", "testo": "Biblioteca e materiali"}]}
    testo = _testo_docx(genera_docx(formato, dati))
    assert "Risorse" in testo and "Biblioteca e materiali" in testo


def test_fonti_caricate_e_personale_comunita(tmp_path: Path) -> None:
    c = _client(tmp_path)
    fonte = c.post("/api/formati/fonti/estrai?nome=linee-guida.txt", content="Linee guida educative".encode())
    assert fonte.json()["testo"] == "Linee guida educative"
    assert c.post("/api/formati/fonti/estrai?nome=esempio.zip", content=b"zip").status_code == 415

    risposta = c.post("/api/formati/progetto_comunita/quadro-economico", json={
        "percentuale_gestione": 0, "percentuale_iva": 0,
        "voci": [
            {"gruppo": "personale", "azione": "Personale", "risorsa": "Educatori", "numero_educatori": 2,
             "ore": 10, "tariffa": 25, "categoria_ore": "educative"},
            {"gruppo": "gestione", "azione": "Gestione", "risorsa": "Spese di gestione", "importo": 45},
        ],
    })
    assert risposta.status_code == 200
    assert risposta.json()["ore_educative"] == "20"
    assert risposta.json()["righe"][0]["importo"] == "500.00"
    assert risposta.json()["totale"] == "545.00"
