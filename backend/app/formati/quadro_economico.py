"""Calcolo del quadro economico: i conti li fa il programma, mai l'AI.

Regole (le stesse del progetto «Educativo Limited Edition 2026»):

1. ogni voce a ore vale ``ore × tariffa``; le quote forfettarie valgono il loro importo;
2. ogni importo è arrotondato al centesimo (metà per eccesso) prima di essere sommato;
3. costi diretti = somma delle voci; gestione = percentuale sui costi diretti;
4. subtotale = costi diretti + gestione; IVA = percentuale sull'intero subtotale;
5. totale = subtotale + IVA; disponibilità = massimale − totale.

Si usa ``Decimal`` in tutti i passaggi, così i centesimi tornano sempre.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from pydantic import BaseModel

from .modello import DatiQuadro, QuadroEconomico, Voce

CENTESIMO = Decimal("0.01")
ZERO = Decimal("0.00")


def arrotonda(valore: Decimal) -> Decimal:
    return valore.quantize(CENTESIMO, rounding=ROUND_HALF_UP)


def _numero_italiano(valore: Decimal, decimali: int) -> str:
    testo = f"{valore:,.{decimali}f}"  # 1,234.56
    return testo.replace(",", "_").replace(".", ",").replace("_", ".")


def formatta_euro(valore: Decimal) -> str:
    """€4.200,00 (segno meno davanti al simbolo per i valori negativi)."""
    segno = "-" if valore < 0 else ""
    return f"{segno}€{_numero_italiano(abs(arrotonda(valore)), 2)}"


def formatta_numero(valore: Decimal) -> str:
    """25 → "25", 12.5 → "12,5", 1500 → "1.500"."""
    normalizzato = valore.normalize()
    decimali = max(0, -normalizzato.as_tuple().exponent)
    return _numero_italiano(valore, decimali)


def formatta_percentuale(valore: Decimal) -> str:
    return formatta_numero(valore)


class RigaCalcolata(BaseModel):
    gruppo: str
    azione: str
    risorsa: str
    criterio: str
    importo: Decimal


class TotaleAzione(BaseModel):
    gruppo: str
    etichetta: str
    totale: Decimal


class RisultatoQuadro(BaseModel):
    righe: list[RigaCalcolata]
    totali_azione: list[TotaleAzione]
    ore_frontali: Decimal
    ore_back_office: Decimal
    ore_non_classificate: Decimal
    ore_educative: Decimal
    ore_specialistiche: Decimal
    descrizione_costi_diretti: str
    totale_costi_diretti: Decimal
    percentuale_gestione: Decimal
    descrizione_gestione: str
    gestione: Decimal
    subtotale: Decimal
    percentuale_iva: Decimal
    descrizione_iva: str
    iva: Decimal
    totale: Decimal
    massimale: Decimal | None
    disponibilita: Decimal | None
    supera_massimale: bool
    avvisi: list[str]


def _criterio(voce: Voce) -> str:
    if voce.ore is not None and voce.tariffa is not None:
        calcolo = f"{formatta_numero(voce.ore)} ore × €{formatta_numero(voce.tariffa)}"
        if voce.numero_educatori:
            calcolo = f"{voce.numero_educatori} × {calcolo}"
        etichetta = {"frontali": "Frontali", "back_office": "Back office"}.get(voce.tipo_ore)
        return f"{etichetta}: {calcolo}" if etichetta else calcolo
    return voce.criterio or "Quota proposta"


def _importo(voce: Voce) -> Decimal:
    if voce.ore is not None and voce.tariffa is not None:
        return arrotonda(voce.ore * voce.tariffa * (voce.numero_educatori or 1))
    assert voce.importo is not None  # garantito dalla validazione di Voce
    return arrotonda(voce.importo)


def _descrizione_ore(educative: Decimal, specialistiche: Decimal) -> str:
    parti = []
    if educative:
        parti.append(f"{formatta_numero(educative)} ore educative")
    if specialistiche:
        parti.append(f"{formatta_numero(specialistiche)} ore specialistiche")
    return " + ".join(parti) + " stimate" if parti else ""


def calcola(dati: DatiQuadro, parametri: QuadroEconomico | None = None) -> RisultatoQuadro:
    parametri = parametri or QuadroEconomico(id="quadro_economico")
    pct_gestione = dati.percentuale_gestione if dati.percentuale_gestione is not None else parametri.percentuale_gestione
    pct_iva = dati.percentuale_iva if dati.percentuale_iva is not None else parametri.percentuale_iva

    righe: list[RigaCalcolata] = []
    per_gruppo: dict[str, Decimal] = {}
    ore = {"educative": Decimal(0), "specialistiche": Decimal(0)}
    ore_per_tipo = dict.fromkeys(("frontali", "back_office", None), Decimal(0))
    for voce in dati.voci:
        importo = _importo(voce)
        righe.append(
            RigaCalcolata(
                gruppo=voce.gruppo,
                azione=voce.azione,
                risorsa=voce.risorsa,
                criterio=_criterio(voce),
                importo=importo,
            )
        )
        per_gruppo[voce.gruppo] = per_gruppo.get(voce.gruppo, ZERO) + importo
        if voce.ore is not None:
            ore_persona = voce.ore * (voce.numero_educatori or 1)
            ore_per_tipo[voce.tipo_ore] += ore_persona
            if voce.categoria_ore:
                ore[voce.categoria_ore] += ore_persona

    diretti = sum(per_gruppo.values(), ZERO)
    gestione = arrotonda(diretti * pct_gestione / 100)
    subtotale = diretti + gestione
    iva = arrotonda(subtotale * pct_iva / 100)
    totale = subtotale + iva

    avvisi: list[str] = []
    disponibilita = None
    supera = False
    if dati.massimale is not None:
        massimale = arrotonda(dati.massimale)
        disponibilita = massimale - totale
        supera = disponibilita < 0
        if supera:
            avvisi.append(f"Il totale supera il massimale di {formatta_euro(-disponibilita)}.")
    if not dati.voci:
        avvisi.append("Il quadro economico non ha ancora voci.")

    descrizione = _descrizione_ore(ore["educative"], ore["specialistiche"])
    if ore_per_tipo["frontali"] or ore_per_tipo["back_office"]:
        ripartizione = (
            f"Ore frontali: {formatta_numero(ore_per_tipo['frontali'])}; "
            f"back office: {formatta_numero(ore_per_tipo['back_office'])}"
        )
        if ore_per_tipo[None]:
            ripartizione += f"; non classificate: {formatta_numero(ore_per_tipo[None])}"
        descrizione = f"{descrizione}. {ripartizione}" if descrizione else ripartizione
    if dati.nota_costi_diretti:
        descrizione = f"{descrizione}; {dati.nota_costi_diretti}" if descrizione else dati.nota_costi_diretti

    return RisultatoQuadro(
        righe=righe,
        totali_azione=[TotaleAzione(gruppo=g, etichetta=f"Totale azione {g}", totale=t) for g, t in per_gruppo.items()],
        ore_frontali=ore_per_tipo["frontali"],
        ore_back_office=ore_per_tipo["back_office"],
        ore_non_classificate=ore_per_tipo[None],
        ore_educative=ore["educative"],
        ore_specialistiche=ore["specialistiche"],
        descrizione_costi_diretti=descrizione,
        totale_costi_diretti=diretti,
        percentuale_gestione=pct_gestione,
        descrizione_gestione=parametri.descrizione_gestione.format(percentuale=formatta_percentuale(pct_gestione)),
        gestione=gestione,
        subtotale=subtotale,
        percentuale_iva=pct_iva,
        descrizione_iva=parametri.descrizione_iva.format(percentuale=formatta_percentuale(pct_iva)),
        iva=iva,
        totale=totale,
        massimale=arrotonda(dati.massimale) if dati.massimale is not None else None,
        disponibilita=disponibilita,
        supera_massimale=supera,
        avvisi=avvisi,
    )
