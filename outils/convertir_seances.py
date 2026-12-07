#!/usr/bin/env python3
"""
Convertit la feuille « Séances » du classeur Excel (séances de l'année en cours,
jusqu'à aujourd'hui) en fichier JSON importable dans AppliConsultPro
(Préférences > Importer), avec les patients de la feuille « Patients ».

Le fichier produit contient les patients ET leurs séances : l'appli relie ainsi
chaque séance à la bonne fiche à l'import (importez-le comme un nouveau projet).
Les patients sont convertis par le même code que convertir_excel.py : leurs numéros
sont donc identiques à ceux du JSON des patients déjà créé.

CONFIDENTIALITÉ
  - Ce script s'exécute uniquement sur votre ordinateur : rien n'est envoyé.
  - Il n'affiche JAMAIS de nom, de date, de montant ni de note : seulement des
    compteurs et des numéros de lignes Excel à vérifier.
  - Il refuse d'écrire le résultat dans un dossier suivi par git (risque de
    publication accidentelle sur GitHub). Le fichier créé n'est lisible que par vous.

CORRECTIONS PONCTUELLES (noms de patients, montants imposés…)
  Elles se placent dans un fichier « corrections_seances.json » à côté du classeur (jamais dans le
  dépôt : elles contiennent des noms). Format, par numéro de ligne Excel :
    { "111": {"tarif": 60, "due": 0},
      "276": {"patient": "Nom Prénom", "tarif": 60, "paye": 80, "ajout_note": "VIGILANCE", "creer_fiche": true} }
  patient      : nom à utiliser à la place de celui de la cellule
  date         : date imposée, au format AAAA-MM-JJ (cellule date vide ou illisible)
  tarif / paye / due : valeur imposée (remplace la cellule)
  ajout_note   : texte ajouté à la fin de la note existante (sur une nouvelle ligne)
  creer_fiche  : crée la fiche patient si elle n'existe pas dans la feuille Patients

UTILISATION
  ~/outil-excel/bin/python outils/convertir_seances.py "/chemin/vers/classeur.xlsx" --apercu
  ~/outil-excel/bin/python outils/convertir_seances.py "/chemin/vers/classeur.xlsx"
  options : -o sortie.json   --nom-projet "Patients 2026"   --annee 2026
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

sys.dont_write_bytecode = True  # pas de dossier __pycache__ dans le dépôt
sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    import openpyxl
except ImportError:
    sys.exit("Module manquant : lancez ce script avec ~/outil-excel/bin/python (voir convertir_excel.py)")

import convertir_excel as base  # même conversion des patients, mêmes numéros

# ----------------------------------------------------------------------
# RÉGLAGES : emplacement des données dans la feuille « Séances »
# ----------------------------------------------------------------------
FEUILLE = "Séances"
LIGNE_DEBUT = 4    # les lignes 1 à 3 sont des en-têtes
LIGNE_FIN = 374
COLONNES = {
    "patient": "B",   # Nom / prénom du patient
    "date": "C",      # Date de la séance
    "tarif": "G",     # Tarif de la séance (alors actif)
    "paye": "H",      # Somme payée
    "mode": "I",      # Mode de règlement (recopié tel quel)
    "due": "J",       # Somme due (calculée dans Excel)
    "notes": "L",     # Notes de la séance (recopiées au caractère près)
}


# ----------------------------------------------------------------------
def erreur_sans_donnees(type_erreur, erreur, trace):
    """Un message d'erreur Python peut contenir la valeur d'une cellule : on n'affiche que le type
    de l'erreur et l'endroit du script, jamais son message."""
    endroits = []
    while trace is not None:
        endroits.append(f"{Path(trace.tb_frame.f_code.co_filename).name}, ligne {trace.tb_lineno}")
        trace = trace.tb_next
    print(f"\nErreur inattendue : {type_erreur.__name__} (message masqué par confidentialité)", file=sys.stderr)
    print("  à : " + " > ".join(endroits[-3:]), file=sys.stderr)


sys.excepthook = erreur_sans_donnees


def normaliser(s):
    """Minuscules, sans accents ni ponctuation : pour comparer des noms."""
    s = unicodedata.normalize("NFKD", str(s))
    s = "".join(c for c in s if not unicodedata.combining(c)).casefold()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def cle_nom(*morceaux):
    """Clé indépendante de l'ordre des mots : « Dupont Marie » == « marie DUPONT »."""
    return " ".join(sorted(normaliser(" ".join(morceaux)).split()))


def trouver_feuille(wb, nom):
    cible = unicodedata.normalize("NFC", nom).casefold()
    for n in wb.sheetnames:
        if unicodedata.normalize("NFC", n).casefold() == cible:
            return wb[n]
    return None


def texte_brut(v):
    """Recopie sans aucun nettoyage (emojis, retours à la ligne, espaces conservés)."""
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v)


def notes_brutes(v):
    t = texte_brut(v)
    return "" if t.strip() == "" else t  # cellule vide ou blanche -> vide ; sinon au caractère près


# Colonnes calculées par des formules (tarif, somme due) : elles se remplissent même sur les lignes
# vides, on ne s'en sert donc pas pour décider qu'une ligne est vide.
COLONNES_SAISIES = ("patient", "date", "paye", "mode", "notes")


def ligne_vide(ws, ligne):
    for cle in COLONNES_SAISIES:
        v = ws[f"{COLONNES[cle]}{ligne}"].value
        if v is not None and str(v).strip() != "":
            return False
    return True


# ----------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Excel (feuilles Patients + Séances) -> JSON importable dans AppliConsultPro")
    ap.add_argument("classeur", help="chemin du fichier .xlsx")
    ap.add_argument("-o", "--sortie", help="fichier JSON à créer (défaut : à côté du classeur)")
    ap.add_argument("--nom-projet", default="Patients 2026", help="nom du projet dans l'appli")
    ap.add_argument("--annee", type=int, default=dt.date.today().year, help="année à reprendre (défaut : année en cours)")
    ap.add_argument("--ordre-ambigu", choices=["nom-prenom", "prenom-nom"], default="nom-prenom",
                    help="ordre supposé pour séparer nom et prénom des fiches patients (comme convertir_excel.py)")
    ap.add_argument("--corrections", help="fichier JSON de corrections (défaut : corrections_seances.json à côté du classeur)")
    ap.add_argument("--apercu", action="store_true", help="vérifie la structure (compteurs seulement), n'écrit rien")
    ap.add_argument("--force", action="store_true", help="autorise une sortie dans un dossier git (déconseillé)")
    args = ap.parse_args()

    chemin = Path(args.classeur).expanduser()
    if not chemin.is_file():
        sys.exit(f"Fichier introuvable : {chemin}")

    sortie = Path(args.sortie).expanduser() if args.sortie else chemin.with_name(f"seances_{args.annee}_import.json")
    if not args.apercu and base.dans_un_depot_git(sortie.parent) and not args.force:
        sys.exit("Refusé : le dossier de sortie est suivi par git (risque de publier des données de patients).\n"
                 "Choisissez un autre dossier avec -o.")

    wb = openpyxl.load_workbook(chemin, data_only=True)
    ws_seances = trouver_feuille(wb, FEUILLE)
    if ws_seances is None:
        sys.exit(f"Feuille « {FEUILLE} » introuvable. Feuilles présentes : {', '.join(wb.sheetnames)}")
    ws_patients = trouver_feuille(wb, base.FEUILLE)
    if ws_patients is None:
        sys.exit(f"Feuille « {base.FEUILLE} » introuvable. Feuilles présentes : {', '.join(wb.sheetnames)}")

    aujourdhui = dt.date.today()
    debut_annee = dt.date(args.annee, 1, 1)
    fin = min(aujourdhui, dt.date(args.annee, 12, 31))

    # Sécurité : des données au-delà de la plage prévue ?
    lignes_au_dela = [l for l in range(LIGNE_FIN + 1, ws_seances.max_row + 1)
                      if not ligne_vide(ws_seances, l)]
    au_dela = len(lignes_au_dela)

    if args.apercu:
        lignes = range(LIGNE_DEBUT, LIGNE_FIN + 1)
        non_vides = [l for l in lignes if not ligne_vide(ws_seances, l)]
        print(f"Feuille « {FEUILLE} » ouverte (lignes {LIGNE_DEBUT} à {LIGNE_FIN}).")
        print(f"Lignes non vides     : {len(non_vides)}   (vides ignorées : {len(lignes) - len(non_vides)})")
        for cle, col in COLONNES.items():
            valeurs = [ws_seances[f'{col}{l}'].value for l in non_vides]
            remplis = [v for v in valeurs if v not in (None, "")]
            types = {}
            for v in remplis:
                types[type(v).__name__] = types.get(type(v).__name__, 0) + 1
            detail = ", ".join(f"{n} {t}" for t, n in sorted(types.items())) or "—"
            print(f"  colonne {col} ({cle:<7}) : {len(remplis):>4} remplies  [{detail}]")
        if au_dela:
            print(f"\n⚠️  {au_dela} ligne(s) avec du contenu APRÈS la ligne {LIGNE_FIN} (non lues) : lignes "
                  + ", ".join(map(str, lignes_au_dela[:25])) + " — vérifiez-les dans Excel.")
        print("\nAperçu terminé : aucun fichier écrit, aucune donnée affichée.")
        return

    # --- Patients (même code que convertir_excel.py : mêmes numéros) ---
    patients, _, _ = base.convertir_patients(ws_patients, args.ordre_ambigu)
    # Ligne Excel (feuille Patients) et nom brut de chaque fiche : le n-ième nom non vide de la plage = fiche n° n
    lignes_fiches = [l for l in range(base.LIGNE_DEBUT, base.LIGNE_FIN + 1)
                     if base.texte(ws_patients[f"{base.COLONNES['nom']}{l}"].value)]
    noms_bruts = {i + 1: base.texte(ws_patients[f"{base.COLONNES['nom']}{l}"].value)
                  for i, l in enumerate(lignes_fiches)}

    # Fiches en double (mêmes mots, même en ordre ou casse différents) : les suivantes reçoivent « BIS »
    groupes = {}
    for p in patients:
        groupes.setdefault(cle_nom(p["nom"], p["prenom"]), []).append(p)
    nb_bis = 0
    lignes_bis = []
    for fiches in groupes.values():
        for rang, p in enumerate(fiches[1:], start=1):
            p["nom"] = f"{p['nom']} BIS" if rang == 1 else f"{p['nom']} BIS {rang}"
            nb_bis += 1
            lignes_bis.append(lignes_fiches[p["id"] - 1])

    def candidats(nom):
        """Fiches correspondant au nom d'une séance, du plus strict au plus souple.
        Retourne (liste d'identifiants, niveau) : on s'arrête au premier niveau qui trouve quelqu'un."""
        n = base.texte(nom)
        niveaux = (
            lambda b: b == n,                                  # texte identique
            lambda b: b.casefold() == n.casefold(),            # à la casse près
            lambda b: normaliser(b) == normaliser(n),          # sans accents ni ponctuation
            lambda b: cle_nom(b) == cle_nom(n),                # mots dans un autre ordre
        )
        for niveau, test in enumerate(niveaux, start=1):
            trouves = [i for i, b in noms_bruts.items() if test(b)]
            if trouves:
                return trouves, niveau
        return [], 0

    # Corrections ponctuelles (fichier local, hors dépôt git)
    chemin_corr = Path(args.corrections).expanduser() if args.corrections else chemin.with_name("corrections_seances.json")
    corrections = {}
    if chemin_corr.is_file():
        with open(chemin_corr, encoding="utf-8") as f:
            corrections = {int(k): v for k, v in json.load(f).items()}
    corrections_utilisees = set()
    fiches_creees = {}  # nom normalisé -> identifiant de la fiche créée par le script

    # --- Séances ---
    seances = []
    anomalies = {}
    vides = 0
    hors_periode = {"autre_annee": 0, "futures": 0}
    non_reprises = 0
    sans_seance = 0
    payes_vides = 0
    rattachements_ambigus = []

    def signaler(ligne, message):
        anomalies.setdefault(message, []).append(ligne)

    for ligne in range(LIGNE_DEBUT, LIGNE_FIN + 1):
        if ligne_vide(ws_seances, ligne):
            vides += 1
            continue

        def cell(cle):
            return ws_seances[f"{COLONNES[cle]}{ligne}"].value

        corr = corrections.get(ligne, {})
        if corr:
            corrections_utilisees.add(ligne)
        nom_brut = base.texte(corr.get("patient") or cell("patient"))
        if corr.get("date"):
            date_iso, d = corr["date"], None   # date imposée (AAAA-MM-JJ)
        else:
            date_iso, d = base.convertir_date(cell("date"))
        if not date_iso and not nom_brut:
            signaler(ligne, "ni nom ni date (note ou formule seulement) : ligne ignorée, aucune séance")
            sans_seance += 1
            continue
        if not date_iso or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_iso):
            signaler(ligne, "date absente ou illisible (ligne ignorée)")
            non_reprises += 1
            continue
        try:
            date_seance = dt.date.fromisoformat(date_iso)
        except ValueError:
            signaler(ligne, "date invalide (ligne ignorée)")
            non_reprises += 1
            continue
        if d:
            signaler(ligne, f"date : {d}")
        if date_seance < debut_annee or date_seance.year != args.annee:
            hors_periode["autre_annee"] += 1
            continue
        if date_seance > fin:
            hors_periode["futures"] += 1
            continue

        if not nom_brut:
            signaler(ligne, "nom du patient absent (ligne ignorée)")
            non_reprises += 1
            continue
        ids, niveau = candidats(nom_brut)
        if not ids and corr.get("creer_fiche"):
            cle = normaliser(nom_brut)
            if cle not in fiches_creees:
                nom_f, prenom_f, _ = base.separer_nom_prenom(nom_brut, args.ordre_ambigu)
                numero = len(patients) + 1
                patients.append({
                    "id": numero, "numero": numero, "nom": nom_f, "prenom": prenom_f,
                    "dateNaissance": "", "tarifParDefaut": float(corr.get("tarif", base.TARIF_PAR_DEFAUT)),
                    "datePremierRdv": "", "adresseLigne1": "", "adresseLigne2": "",
                    "email": "", "telephone": "", "notes": "",
                })
                fiches_creees[cle] = numero
            ids, niveau = [fiches_creees[cle]], 0
        if len(ids) == 0:
            signaler(ligne, "patient introuvable dans la feuille Patients (ligne ignorée)")
            non_reprises += 1
            continue
        if len(ids) > 1:
            # Textes strictement identiques : on rattache à la 1re fiche, à vérifier
            rattachements_ambigus.append(ligne)
            ids = ids[:1]

        if "tarif" in corr:
            tarif, d = float(corr["tarif"]), None
        else:
            tarif, d = base.convertir_montant(cell("tarif"))
        if d:
            signaler(ligne, f"tarif : {d} (ligne ignorée)")
            non_reprises += 1
            continue
        if tarif is None:
            signaler(ligne, "tarif vide (ligne ignorée)")
            non_reprises += 1
            continue

        if "paye" in corr:
            paye, d = float(corr["paye"]), None
            lu, _ = base.convertir_montant(cell("paye"))
            if lu is not None and abs(lu - paye) > 0.005:
                signaler(ligne, "somme payée de la cellule différente de la correction (correction utilisée)")
        else:
            paye, d = base.convertir_montant(cell("paye"))
        if d:
            signaler(ligne, f"somme payée : {d} (ligne ignorée)")
            non_reprises += 1
            continue
        if paye is None:
            paye = 0.0  # somme payée vide = 0 €
            payes_vides += 1

        due_calculee = round(tarif - paye, 2)
        if "due" in corr:
            due_excel, d = float(corr["due"]), None
            if abs(due_excel - due_calculee) > 0.005:
                signaler(ligne, "somme due imposée différente de tarif − payé (valeur imposée conservée)")
        else:
            due_excel, d = base.convertir_montant(cell("due"))
        if d:
            signaler(ligne, f"somme due : {d} (recalculée)")
            due_excel = None
        if due_excel is not None and abs(due_excel - due_calculee) > 0.005:
            signaler(ligne, "somme due Excel différente de tarif − payé (valeur Excel conservée)")
        somme_due = due_excel if due_excel is not None else due_calculee

        note = notes_brutes(cell("notes"))
        if corr.get("ajout_note"):
            note = f"{note}\n{corr['ajout_note']}" if note else corr["ajout_note"]

        # Recopie « telle quelle » : on signale seulement ce qui n'est pas du texte (nombre, date…)
        if cell("mode") is not None and not isinstance(cell("mode"), str):
            signaler(ligne, "mode de règlement : cellule non texte, recopiée telle quelle")
        if cell("notes") is not None and not isinstance(cell("notes"), str):
            signaler(ligne, "notes : cellule non texte, recopiée telle quelle")

        seances.append({
            "patientId": ids[0],
            "date": date_iso,
            "tarif": tarif,
            "montant": paye,                        # somme payée
            "moyenPaiement": texte_brut(cell("mode")),  # tel quel (vide si absent)
            "notes": note,                          # au caractère près (+ ajout éventuel)
            "sommeDue": somme_due,                  # tarif − payé (informatif : l'appli le recalcule)
        })

    seances.sort(key=lambda s: s["date"])
    for i, s in enumerate(seances, start=1):
        s["id"] = i

    charge = {
        "version": 1,
        "id": int(time.time() * 1000),
        "nom": args.nom_projet,
        "exportedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "data": {"patients": patients, "seances": seances, "factures": []},
    }

    sortie.parent.mkdir(parents=True, exist_ok=True)
    with open(sortie, "w", encoding="utf-8") as f:
        json.dump(charge, f, ensure_ascii=False, indent=2)
    os.chmod(sortie, 0o600)  # lisible par vous seul

    print("\n==== RÉSULTAT (aucune donnée personnelle affichée) ====")
    print(f"Période reprise       : 1er janvier {args.annee} -> {fin.strftime('%d/%m/%Y')}")
    print(f"Lignes lues           : {LIGNE_FIN - LIGNE_DEBUT + 1}  (lignes {LIGNE_DEBUT} à {LIGNE_FIN})")
    print(f"Lignes vides ignorées : {vides}")
    print(f"Patients inclus       : {len(patients)}")
    print(f"Séances converties    : {len(seances)}")
    print(f"Hors période          : {hors_periode['autre_annee']} d'une autre année, "
          f"{hors_periode['futures']} postérieures à aujourd'hui")
    print(f"Séances NON reprises  : {non_reprises}")
    print(f"Lignes sans séance    : {sans_seance}  (ni nom ni date)")
    print(f"Somme payée vide → 0 €: {payes_vides} séance(s)")
    print(f"Fiches marquées BIS   : {nb_bis}  (lignes Patients {', '.join(map(str, sorted(lignes_bis))) or '—'})")
    if fiches_creees:
        print(f"Fiches créées         : {len(fiches_creees)}  (absentes de la feuille Patients, créées d'après les corrections)")
    if rattachements_ambigus:
        print(f"Rattachées à la 1re de plusieurs fiches identiques (à vérifier) : lignes "
              + ", ".join(map(str, rattachements_ambigus)))
    inutilisees = sorted(set(corrections) - corrections_utilisees)
    if corrections:
        print(f"Corrections           : {len(corrections_utilisees)} appliquée(s)"
              + (f", lignes SANS effet : {', '.join(map(str, inutilisees))}" if inutilisees else ""))
    if au_dela:
        print(f"⚠️  {au_dela} ligne(s) avec du contenu après la ligne {LIGNE_FIN}, NON lues : lignes "
              + ", ".join(map(str, lignes_au_dela[:25])) + " — vérifiez-les dans Excel.")
    if anomalies:
        print("\nÀ vérifier (numéros de lignes Excel) :")
        for message, lignes in sorted(anomalies.items()):
            affichees = ", ".join(map(str, lignes[:25])) + (f" … (+{len(lignes) - 25})" if len(lignes) > 25 else "")
            print(f"  - {message} ({len(lignes)}) : lignes {affichees}")
    else:
        print("\nAucune anomalie détectée.")
    if non_reprises:
        print(f"\n⚠️  {non_reprises} séance(s) ne sont PAS dans le fichier : corrigez-les dans Excel puis relancez.")
    print(f"\nFichier créé : {sortie}")
    print("⚠️  Il contient des données de patients : ne le publiez pas, ne le mettez pas dans le dépôt git.")


if __name__ == "__main__":
    main()
