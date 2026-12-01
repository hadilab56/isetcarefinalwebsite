# entrainement du modele (demarche CRISP-DM vue en cours)
# lancer : python entrainement.py
import json
import os
import warnings
from datetime import datetime, timezone

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier, NearestNeighbors
from sklearn.pipeline import Pipeline
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from pretraitement import racines, texte_complet

warnings.filterwarnings("ignore", category=FutureWarning)

DOSSIER = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DOSSIER, "data")
MODELES = os.path.join(DOSSIER, "modeles")
FICHIER_BASE = os.path.join(DATA, "reclamations.csv")
FICHIER_APPRIS = os.path.join(DATA, "reclamations_apprises.csv")  # ajoutees par le bouton re-entrainer


# etapes 1-2 : donnees
def charger_donnees() -> pd.DataFrame:
    df = pd.read_csv(FICHIER_BASE, sep=",", keep_default_na=False)
    if os.path.exists(FICHIER_APPRIS):
        df = pd.concat([df, pd.read_csv(FICHIER_APPRIS, sep=",", keep_default_na=False)], ignore_index=True)
    df = df.drop_duplicates(subset="description")
    df = df[df["description"].str.len() >= 10]
    return df.reset_index(drop=True)


# etapes 3-4 : preparation + modeles
def candidats() -> dict:
    def pipeline(modele):
        return Pipeline([
            ("tfidf", TfidfVectorizer(analyzer=racines)),
            ("modele", modele),
        ])
    return {
        "KNN (k=5, cosinus)": pipeline(KNeighborsClassifier(n_neighbors=5, metric="cosine", weights="distance")),
        "KNN (k=5, euclidienne)": pipeline(KNeighborsClassifier(n_neighbors=5, metric="euclidean")),
        "SVM (noyau linéaire)": pipeline(SVC(kernel="linear", probability=True, random_state=42)),
        "Arbre de décision": pipeline(DecisionTreeClassifier(random_state=42)),
        "Random Forest (200 arbres)": pipeline(RandomForestClassifier(n_estimators=200, random_state=42)),
    }


def choisir_meilleur(X, y, cible: str, afficher: bool):
    # validation croisee 5 plis, on garde le meilleur
    plis = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    resultats = {}
    for nom, modele in candidats().items():
        scores = cross_val_score(modele, X, y, cv=plis, scoring="accuracy")
        resultats[nom] = round(100 * scores.mean(), 1)
        if afficher:
            print(f"  {nom:<28} précision moyenne = {resultats[nom]:5.1f} %")
    meilleur = max(resultats, key=resultats.get)
    if afficher:
        print(f"  => meilleur modèle pour « {cible} » : {meilleur}")
    return meilleur, resultats


def evaluer_sur_test(nom: str, X, y, afficher: bool) -> float:
    # etape 5 : 80% train / 20% test
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, shuffle=True, random_state=42, stratify=y)
    modele = candidats()[nom]
    modele.fit(X_train, y_train)
    y_pred = modele.predict(X_test)
    if afficher:
        print(classification_report(y_test, y_pred, zero_division=0))
        print("**Matrice de Confusion**")
        print(confusion_matrix(y_test, y_pred, labels=sorted(y.unique())))
        print("(lignes = vraie classe, colonnes = classe prédite, ordre :", ", ".join(sorted(y.unique())), ")")
    return round(100 * accuracy_score(y_test, y_pred), 1)


# etape 6 : sauvegarde des modeles
def entrainer(afficher: bool = True) -> dict:
    df = charger_donnees()
    X = df.apply(lambda l: texte_complet(l["description"], l["type_equipement"]), axis=1)

    if afficher:
        print(f"Base : {len(df)} réclamations étiquetées")
        print(df["categorie"].value_counts().to_string(), "\n")
        print(df["priorite"].value_counts().to_string(), "\n")

    infos = {"comparaison": {}, "test": {}, "meilleur": {}}
    os.makedirs(MODELES, exist_ok=True)
    for cible in ("categorie", "priorite"):
        if afficher:
            print(f"===== Cible : {cible} =====")
        nom, resultats = choisir_meilleur(X, df[cible], cible, afficher)
        infos["comparaison"][cible] = resultats
        infos["meilleur"][cible] = nom
        if afficher:
            print(f"\n----- Évaluation de « {nom} » sur le jeu de test (20 %) -----")
        infos["test"][cible] = evaluer_sur_test(nom, X, df[cible], afficher)
        # modele final sur toutes les donnees
        final = candidats()[nom].fit(X, df[cible])
        joblib.dump(final, os.path.join(MODELES, f"modele_{cible}.joblib"))

    # cause probable : plus proche voisin (knn cosinus)
    connues = df[df["type_panne"].str.len() > 0].reset_index(drop=True)
    tfidf = TfidfVectorizer(analyzer=racines).fit(connues["description"])
    voisins = NearestNeighbors(n_neighbors=min(5, len(connues)), metric="cosine")
    voisins.fit(tfidf.transform(connues["description"]))
    joblib.dump({"tfidf": tfidf, "voisins": voisins,
                 "pannes": connues[["description", "categorie", "type_panne"]]},
                os.path.join(MODELES, "modele_cause.joblib"))

    infos.update({
        "nbExemples": int(len(df)),
        "entraineLe": datetime.now(timezone.utc).isoformat(),
        "categories": sorted(df["categorie"].unique().tolist()),
        "evaluation": {
            "precisionCategorie": infos["comparaison"]["categorie"][infos["meilleur"]["categorie"]],
            "precisionPriorite": infos["comparaison"]["priorite"][infos["meilleur"]["priorite"]],
            "plis": 5,
        },
        "algorithme": f"TF-IDF + {infos['meilleur']['categorie']}",
    })
    with open(os.path.join(MODELES, "infos.json"), "w", encoding="utf-8") as f:
        json.dump(infos, f, ensure_ascii=False, indent=1)
    if afficher:
        print("\nModèles enregistrés dans", MODELES)
    return infos


if __name__ == "__main__":
    entrainer(afficher=True)
