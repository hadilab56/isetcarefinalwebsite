# api flask du modele (local ou replit)
# routes : /health, /modele, /predire, /entrainer, /chat
import csv
import json
import os
import threading

import joblib
import pandas as pd
from flask import Flask, jsonify, request

import entrainement
from chatbot import Chatbot
from pretraitement import texte_complet

app = Flask(__name__)
app.json.ensure_ascii = False

CATEGORIES = ["Réseau", "Informatique", "Audiovisuel", "Impression", "Climatisation", "Électricité", "Autre"]
PRIORITES = ["BASSE", "MOYENNE", "HAUTE", "URGENTE"]
TRAIN_TOKEN = os.environ.get("TRAIN_TOKEN", "")
verrou = threading.Lock()
modeles = {}


def charger():
    # si les modeles n'existent pas encore on les entraine
    dossier = entrainement.MODELES
    if not os.path.exists(os.path.join(dossier, "infos.json")):
        entrainement.entrainer(afficher=False)
    modeles["categorie"] = joblib.load(os.path.join(dossier, "modele_categorie.joblib"))
    modeles["priorite"] = joblib.load(os.path.join(dossier, "modele_priorite.joblib"))
    modeles["cause"] = joblib.load(os.path.join(dossier, "modele_cause.joblib"))
    with open(os.path.join(dossier, "infos.json"), encoding="utf-8") as f:
        modeles["infos"] = json.load(f)


def cause_probable(description: str, categorie: str):
    # panne connue la plus proche dans la meme categorie
    c = modeles["cause"]
    distances, indices = c["voisins"].kneighbors(c["tfidf"].transform([description]))
    for d, i in zip(distances[0], indices[0]):
        panne = c["pannes"].iloc[i]
        similarite = 1 - d
        if panne["categorie"] == categorie and similarite >= 0.2:
            return panne["type_panne"], {"description": panne["description"], "similarite": round(float(similarite), 2)}
    return "Non déterminé", None


@app.get("/")
@app.get("/health")
def health():
    return jsonify(service="isetcare-ai", status="ok", nbExemples=modeles["infos"]["nbExemples"])


@app.post("/chat")
def chat():
    message = str((request.get_json(silent=True) or {}).get("message") or "").strip()
    if not message:
        return jsonify(message="Message vide."), 400
    return jsonify(bot.repondre(message[:500]))


@app.get("/chatbot")
def chatbot_infos():
    return jsonify(bot.infos)


@app.get("/modele")
def modele():
    return jsonify(modeles["infos"])


@app.post("/predire")
def predire():
    corps = request.get_json(silent=True) or {}
    description = str(corps.get("description") or "").strip()
    if len(description) < 3:
        return jsonify(message="Description manquante."), 400
    texte = texte_complet(description, str(corps.get("typeEquipement") or ""))

    with verrou:
        mc, mp = modeles["categorie"], modeles["priorite"]
        probas = dict(zip(mc.classes_, mc.predict_proba([texte])[0]))
        prio = dict(zip(mp.classes_, mp.predict_proba([texte])[0]))
        categorie = mc.predict([texte])[0]
        priorite = mp.predict([texte])[0]
        cause, proche = cause_probable(description, categorie)

    return jsonify(
        categorie=categorie,
        priorite=priorite,
        typePanne=cause,
        confiance=round(float(probas[categorie]), 2),
        confiancePriorite=round(float(prio[priorite]), 2),
        probabilitesCategorie={k: round(float(v), 2) for k, v in sorted(probas.items(), key=lambda x: -x[1])},
        exempleLePlusProche=proche,
    )


@app.post("/entrainer")
def entrainer():
    if TRAIN_TOKEN and request.headers.get("X-Train-Token") != TRAIN_TOKEN:
        return jsonify(message="Jeton d'entraînement invalide."), 401
    exemples = (request.get_json(silent=True) or {}).get("exemples") or []

    with verrou:
        connues = set(entrainement.charger_donnees()["description"].str.strip().str.lower())
        nouveaux = []
        for e in exemples:
            description = str(e.get("description") or "").strip()
            if (len(description) < 10 or e.get("categorie") not in CATEGORIES
                    or e.get("priorite") not in PRIORITES or description.lower() in connues):
                continue
            connues.add(description.lower())
            nouveaux.append([description[:1000], str(e.get("typeEquipement") or "")[:100],
                             e["categorie"], e["priorite"], str(e.get("typePanne") or "")[:200]])
        if nouveaux:
            existe = os.path.exists(entrainement.FICHIER_APPRIS)
            with open(entrainement.FICHIER_APPRIS, "a", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                if not existe:
                    w.writerow(["description", "type_equipement", "categorie", "priorite", "type_panne"])
                w.writerows(nouveaux)
        entrainement.entrainer(afficher=False)
        charger()
    return jsonify(ajoutes=len(nouveaux), **modeles["infos"])


charger()
bot = Chatbot()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
