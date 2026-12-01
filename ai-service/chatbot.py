# chatbot : on classe la question dans une intention puis on renvoie la reponse ecrite pour cette intention
# meme demarche que entrainement.py (tf-idf + comparaison de modeles)
# lancer : python chatbot.py
import json
import os
import warnings
from datetime import datetime, timezone

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import classification_report
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from pretraitement import nettoyer, racines

warnings.filterwarnings("ignore", category=FutureWarning)

DOSSIER = os.path.dirname(os.path.abspath(__file__))
FICHIER_QUESTIONS = os.path.join(DOSSIER, "data", "intentions.csv")
FICHIER_REPONSES = os.path.join(DOSSIER, "data", "reponses.json")
MODELES = os.path.join(DOSSIER, "modeles")

SEUIL = 0.25  # en dessous, le bot dit qu'il n'a pas compris


def candidats():
    # questions courtes : tf-idf sur des groupes de 3 a 5 lettres (marche mieux que les mots, et supporte les fautes)
    def pipeline(modele):
        tfidf = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), preprocessor=nettoyer, sublinear_tf=True)
        return Pipeline([("tfidf", tfidf), ("modele", modele)])
    return {
        "KNN (k=3, cosinus)": pipeline(KNeighborsClassifier(n_neighbors=3, metric="cosine", weights="distance")),
        "SVM (noyau linéaire)": pipeline(SVC(kernel="linear", probability=True, random_state=42)),
        "Arbre de décision": pipeline(DecisionTreeClassifier(random_state=42)),
        "Random Forest (200 arbres)": pipeline(RandomForestClassifier(n_estimators=200, random_state=42)),
    }


def entrainer(afficher=True):
    df = pd.read_csv(FICHIER_QUESTIONS)
    X, y = df["question"], df["intention"]
    if afficher:
        print(f"{len(df)} questions, {y.nunique()} intentions\n")

    plis = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    resultats = {}
    for nom, modele in candidats().items():
        resultats[nom] = round(100 * cross_val_score(modele, X, y, cv=plis).mean(), 1)
        if afficher:
            print(f"  {nom:<28} précision moyenne = {resultats[nom]:5.1f} %")
    meilleur = max(resultats, key=resultats.get)

    if afficher:
        print(f"\n=> meilleur : {meilleur}\n")
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
        y_pred = candidats()[meilleur].fit(X_train, y_train).predict(X_test)
        print(classification_report(y_test, y_pred, zero_division=0))

    os.makedirs(MODELES, exist_ok=True)
    joblib.dump(candidats()[meilleur].fit(X, y), os.path.join(MODELES, "modele_chatbot.joblib"))
    infos = {"nbQuestions": int(len(df)), "nbIntentions": int(y.nunique()), "meilleur": meilleur,
             "comparaison": resultats, "entraineLe": datetime.now(timezone.utc).isoformat()}
    with open(os.path.join(MODELES, "infos_chatbot.json"), "w", encoding="utf-8") as f:
        json.dump(infos, f, ensure_ascii=False, indent=1)
    return infos


class Chatbot:
    def __init__(self):
        if not os.path.exists(os.path.join(MODELES, "modele_chatbot.joblib")):
            entrainer(afficher=False)
        self.modele = joblib.load(os.path.join(MODELES, "modele_chatbot.joblib"))
        with open(FICHIER_REPONSES, encoding="utf-8") as f:
            self.reponses = json.load(f)
        with open(os.path.join(MODELES, "infos_chatbot.json"), encoding="utf-8") as f:
            self.infos = json.load(f)

    def repondre(self, message: str) -> dict:
        probas = self.modele.predict_proba([message])[0]
        i = probas.argmax()
        intention, confiance = self.modele.classes_[i], float(probas[i])
        if confiance < SEUIL or not racines(message):
            return {"reponse": "Je n'ai pas bien compris. Pouvez-vous reformuler ? Je peux vous aider à signaler "
                               "une panne, suivre une réclamation ou utiliser le site.",
                    "intention": None, "confiance": round(confiance, 2)}
        r = self.reponses[intention]
        return {"reponse": r["reponse"], "lien": r.get("lien"), "libelle": r.get("libelle"),
                "intention": intention, "confiance": round(confiance, 2)}


if __name__ == "__main__":
    entrainer(afficher=True)
    bot = Chatbot()
    for q in ["bonjour", "ma réclamation est où ?", "le datashow n'affiche rien", "ça sent le brulé dans le labo",
              "je veux changer de mot de passe", "quelle est la capitale de la France"]:
        r = bot.repondre(q)
        print(f"- {q}  ->  {r['intention']} ({r['confiance']})")
