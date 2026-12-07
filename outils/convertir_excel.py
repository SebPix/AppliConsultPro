#!/usr/bin/env python3
"""
Convertit la feuille « Patients » du classeur Excel en fichier JSON importable
dans AppliConsultPro (Préférences > Importer).

CONFIDENTIALITÉ
  - Ce script s'exécute uniquement sur votre ordinateur : rien n'est envoyé.
  - Il n'affiche JAMAIS de nom, d'adresse ni de montant : seulement des
    compteurs et des numéros de lignes Excel à vérifier.
  - Il refuse d'écrire le résultat dans un dossier suivi par git (risque de
    publication accidentelle sur GitHub).

UTILISATION
  python3 -m venv ~/outil-excel && ~/outil-excel/bin/pip install openpyxl   (une seule fois)
  ~/outil-excel/bin/python outils/convertir_excel.py "/chemin/vers/classeur.xlsx"
  options : -o sortie.json   --nom-projet "Patients 2026"   --apercu
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import time
from pathlib import Path

try:
    import openpyxl
except ImportError:
    sys.exit("Module manquant. Installez-le avec :\n  python3 -m venv ~/outil-excel && ~/outil-excel/bin/pip install openpyxl\npuis relancez avec ~/outil-excel/bin/python")

# ----------------------------------------------------------------------
# RÉGLAGES : emplacement des données dans le classeur
# ----------------------------------------------------------------------
FEUILLE = "Patients"
LIGNE_DEBUT = 4
LIGNE_FIN = 102
LIGNE_ENTETE = 3  # sert uniquement à vérifier visuellement les colonnes
COLONNES = {
    "nom": "B",            # Nom (et prénom)
    "naissance": "C",      # Né(e) le
    "tarif": "F",          # Tarif par séance (€)
    "premier_rdv": "H",    # Date du 1er rdv
    "notes": "K",          # Notes de suivi
    "adresse1": "M",       # Numéro et rue
    "adresse2": "N",       # Complément, CP, ville
    "email": "O",
    "telephone": "P",
    "somme_due": "S",      # Sommes dues
    "avance": "T",         # En avance sur paiement
}
TARIF_PAR_DEFAUT = 60.0
ANNEE_COURANTE = dt.date.today().year


# ----------------------------------------------------------------------
# Outils de nettoyage
# ----------------------------------------------------------------------
def texte(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r"\s+", " ", str(v)).strip()


def convertir_date(v, naissance=False):
    """Retourne (date ISO 'AAAA-MM-JJ' ou texte brut, drapeau ou None)."""
    if v is None or texte(v) == "":
        return "", None
    if isinstance(v, dt.datetime):
        return v.date().isoformat(), None
    if isinstance(v, dt.date):
        return v.isoformat(), None
    if isinstance(v, (int, float)):
        try:
            from openpyxl.utils.datetime import from_excel
            return from_excel(v).date().isoformat(), "nombre converti en date"
        except Exception:
            return texte(v), "date illisible"

    s = texte(v)
    m = re.fullmatch(r"(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})", s)
    if not m:
        return s, "date illisible (gardée telle quelle)"
    j, mo, a = int(m.group(1)), int(m.group(2)), m.group(3)
    drapeau = None
    if len(a) == 2:
        yy = int(a)
        if naissance:
            # 2 chiffres : 90 -> 1990 ; 05 -> 2005 (au-delà de l'année en cours, on recule d'un siècle)
            annee = 2000 + yy if yy <= ANNEE_COURANTE % 100 else 1900 + yy
        else:
            annee = 2000 + yy
        drapeau = "année abrégée interprétée"
    else:
        annee = int(a)
    try:
        d = dt.date(annee, mo, j)
    except ValueError:
        return s, "date invalide (gardée telle quelle)"
    if naissance and not (1900 <= d.year <= ANNEE_COURANTE):
        drapeau = drapeau or "année de naissance improbable"
    return d.isoformat(), drapeau


def convertir_montant(v):
    """Retourne (nombre ou None, drapeau ou None)."""
    if v is None or texte(v) == "":
        return None, None
    if isinstance(v, (int, float)):
        return round(float(v), 2), None
    s = texte(v).replace("€", "").replace(" ", "").replace("\xa0", "").replace(" ", "")
    s = s.replace(",", ".")
    try:
        return round(float(s), 2), None
    except ValueError:
        return None, "montant illisible"


def convertir_telephone(v):
    if v is None or texte(v) == "":
        return "", None
    if isinstance(v, (int, float)):
        chiffres = str(int(v))
        if len(chiffres) == 9:  # le 0 initial a été perdu par Excel
            return "0" + chiffres, "zéro initial rétabli"
        return chiffres, None
    return texte(v), None


def separer_nom_prenom(brut, ordre_ambigu):
    """Retourne (nom, prénom, drapeau ou None)."""
    jetons = brut.split()
    if not jetons:
        return "", "", None
    if len(jetons) == 1:
        return jetons[0], "", "prénom absent"
    majuscules = [t for t in jetons if len(re.sub(r"[^A-Za-zÀ-ÿ]", "", t)) > 1 and t.upper() == t]
    autres = [t for t in jetons if t not in majuscules]
    if majuscules and autres:
        return " ".join(majuscules), " ".join(autres), None
    # ambigu : tout en majuscules ou tout en minuscules
    if ordre_ambigu == "prenom-nom":
        return " ".join(jetons[1:]), jetons[0], "découpage nom/prénom à vérifier"
    return jetons[0], " ".join(jetons[1:]), "découpage nom/prénom à vérifier"


def dans_un_depot_git(dossier):
    p = Path(dossier).resolve()
    for parent in [p, *p.parents]:
        if (parent / ".git").exists():
            return True
    return False


def convertir_patients(ws, ordre_ambigu="nom-prenom"):
    """Convertit la feuille Patients. Retourne (patients, anomalies, lignes_vides).
    Réutilisée par convertir_seances.py : les identifiants (1, 2, 3…) restent ainsi identiques."""
    patients, anomalies = [], {}
    vides = 0

    def signaler(ligne, message):
        anomalies.setdefault(message, []).append(ligne)

    for ligne in range(LIGNE_DEBUT, LIGNE_FIN + 1):
        def cell(cle):
            return ws[f"{COLONNES[cle]}{ligne}"].value

        brut_nom = texte(cell("nom"))
        if not brut_nom:
            vides += 1
            continue

        nom, prenom, d = separer_nom_prenom(brut_nom, ordre_ambigu)
        if d:
            signaler(ligne, d)

        naissance, d = convertir_date(cell("naissance"), naissance=True)
        if d:
            signaler(ligne, f"naissance : {d}")
        if not naissance:
            signaler(ligne, "naissance : vide")

        rdv, d = convertir_date(cell("premier_rdv"))
        if d:
            signaler(ligne, f"1er rdv : {d}")
        if not rdv:
            signaler(ligne, "1er rdv : vide")

        tarif, d = convertir_montant(cell("tarif"))
        if d:
            signaler(ligne, f"tarif : {d}")
        if tarif is None:
            tarif = TARIF_PAR_DEFAUT
            signaler(ligne, f"tarif : vide, {TARIF_PAR_DEFAUT:g} € par défaut")

        tel, d = convertir_telephone(cell("telephone"))
        if d:
            signaler(ligne, f"téléphone : {d}")

        due, d = convertir_montant(cell("somme_due"))
        if d:
            signaler(ligne, f"somme due : {d}")
        avance, d = convertir_montant(cell("avance"))
        if d:
            signaler(ligne, f"avance : {d}")

        numero = len(patients) + 1
        fiche = {
            "id": numero,
            "numero": numero,
            "nom": nom,
            "prenom": prenom,
            "dateNaissance": naissance,
            "tarifParDefaut": tarif,
            "datePremierRdv": rdv,
            "adresseLigne1": texte(cell("adresse1")),
            "adresseLigne2": texte(cell("adresse2")),
            "email": texte(cell("email")),
            "telephone": tel,
            "notes": str(cell("notes")).strip() if cell("notes") is not None else "",
        }
        # Soldes de départ : l'appli n'a pas encore de champ dédié, on les conserve pour décision ultérieure
        if due:
            fiche["sommeDue"] = due
        if avance:
            fiche["avanceSurPaiement"] = avance
        patients.append(fiche)
    return patients, anomalies, vides


# ----------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Excel (feuille Patients) -> JSON importable dans AppliConsultPro")
    ap.add_argument("classeur", help="chemin du fichier .xlsx")
    ap.add_argument("-o", "--sortie", help="fichier JSON à créer (défaut : à côté du classeur)")
    ap.add_argument("--nom-projet", default="Patients 2026", help="nom du projet dans l'appli")
    ap.add_argument("--ordre-ambigu", choices=["nom-prenom", "prenom-nom"], default="nom-prenom",
                    help="ordre supposé quand la casse ne permet pas de distinguer nom et prénom")
    ap.add_argument("--apercu", action="store_true", help="vérifie seulement les colonnes, n'écrit rien")
    ap.add_argument("--force", action="store_true", help="autorise une sortie dans un dossier git (déconseillé)")
    args = ap.parse_args()

    chemin = Path(args.classeur).expanduser()
    if not chemin.is_file():
        sys.exit(f"Fichier introuvable : {chemin}")

    sortie = Path(args.sortie).expanduser() if args.sortie else chemin.with_name("patients_2026_import.json")
    if not args.apercu and dans_un_depot_git(sortie.parent) and not args.force:
        sys.exit("Refusé : le dossier de sortie est suivi par git (risque de publier des données de patients).\n"
                 "Choisissez un autre dossier avec -o.")

    wb = openpyxl.load_workbook(chemin, data_only=True)
    if FEUILLE not in wb.sheetnames:
        sys.exit(f"Feuille « {FEUILLE} » introuvable. Feuilles présentes : {', '.join(wb.sheetnames)}")
    ws = wb[FEUILLE]

    print(f"Feuille « {FEUILLE} » ouverte. Vérification des colonnes (ligne {LIGNE_ENTETE}) :")
    for cle, col in COLONNES.items():
        entete = texte(ws[f"{col}{LIGNE_ENTETE}"].value)
        print(f"  {col}{LIGNE_ENTETE:<2} ({cle:<11}) -> « {entete} »")
    if args.apercu:
        print("\nAperçu terminé : aucun fichier écrit.")
        return

    patients, anomalies, vides = convertir_patients(ws, args.ordre_ambigu)

    charge = {
        "version": 1,
        "id": int(time.time() * 1000),
        "nom": args.nom_projet,
        "exportedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "data": {"patients": patients, "seances": [], "factures": []},
    }

    sortie.parent.mkdir(parents=True, exist_ok=True)
    with open(sortie, "w", encoding="utf-8") as f:
        json.dump(charge, f, ensure_ascii=False, indent=2)
    os.chmod(sortie, 0o600)  # lisible par vous seul

    print("\n==== RÉSULTAT (aucune donnée personnelle affichée) ====")
    print(f"Lignes lues         : {LIGNE_FIN - LIGNE_DEBUT + 1}  (lignes {LIGNE_DEBUT} à {LIGNE_FIN})")
    print(f"Patients convertis  : {len(patients)}")
    print(f"Lignes vides        : {vides}")
    print(f"Avec somme due      : {sum(1 for p in patients if 'sommeDue' in p)}")
    print(f"Avec avance         : {sum(1 for p in patients if 'avanceSurPaiement' in p)}")
    if anomalies:
        print("\nÀ vérifier (numéros de lignes Excel) :")
        for message, lignes in sorted(anomalies.items()):
            affichees = ", ".join(map(str, lignes[:25])) + (f" … (+{len(lignes) - 25})" if len(lignes) > 25 else "")
            print(f"  - {message} ({len(lignes)}) : lignes {affichees}")
    else:
        print("\nAucune anomalie détectée.")
    print(f"\nFichier créé : {sortie}")
    print("⚠️  Il contient des données de patients : ne le publiez pas, ne le mettez pas dans le dépôt git.")


if __name__ == "__main__":
    main()
