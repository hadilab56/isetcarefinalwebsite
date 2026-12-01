# nettoyage du texte avant le TF-IDF
import re
import unicodedata

MOTS_VIDES = set("""
le la les un une des de du d l au aux et ou a en dans sur sous pour par avec sans ne pas plus
est sont il elle on ce cet cette ces se sa son ses qui que quoi tout tous toute toutes tres
y ete fait fais etre avoir mon ma mes notre nos votre vos leur leurs depuis quand alors
""".split())


def nettoyer(texte: str) -> str:
    # minuscules, sans accents ni ponctuation
    texte = unicodedata.normalize("NFD", str(texte or "").lower())
    texte = "".join(c for c in texte if unicodedata.category(c) != "Mn")
    texte = texte.replace("’", " ").replace("'", " ")
    return re.sub(r"[^a-z0-9 ]+", " ", texte)


def racines(texte: str) -> list[str]:
    # on garde les 5 premieres lettres de chaque mot (imprimante / impression -> impri)
    return [m[:5] for m in nettoyer(texte).split() if len(m) > 1 and m not in MOTS_VIDES]


def texte_complet(description: str, type_equipement: str = "") -> str:
    return f"{description} {type_equipement or ''}".strip()
