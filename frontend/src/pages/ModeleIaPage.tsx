import { useEffect, useState, type FormEvent } from 'react';
import { BrainCircuit, RefreshCw, FlaskConical } from 'lucide-react';
import { errorMessage } from '../api/client';
import { analyzeDescription, entrainerModele, getModeleInfo, type ModeleInfo } from '../api/ai';
import type { AiAnalysis } from '../api/types';

export default function ModeleIaPage() {
  const [info, setInfo] = useState<ModeleInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState('');
  const [entrainement, setEntrainement] = useState(false);
  const [texte, setTexte] = useState('Le vidéoprojecteur de la salle B204 ne s’allume plus, le voyant clignote en rouge');
  const [essai, setEssai] = useState<AiAnalysis | null>(null);
  const [analyse, setAnalyse] = useState(false);

  const charger = () => {
    setError(null);
    getModeleInfo().then(setInfo).catch((err) => setError(errorMessage(err, 'Le service d’IA ne répond pas.')));
  };

  useEffect(charger, []);

  const entrainer = async () => {
    setEntrainement(true); setError(null); setOk('');
    try {
      const r = await entrainerModele();
      setInfo(r);
      setOk(`Modèle ré-entraîné : ${r.ajoutes ?? 0} nouvelle(s) réclamation(s) apprise(s), ${r.nbExemples} exemples au total.`);
    } catch (err) {
      setError(errorMessage(err, 'Ré-entraînement impossible.'));
    } finally {
      setEntrainement(false);
    }
  };

  const tester = async (e: FormEvent) => {
    e.preventDefault();
    setAnalyse(true); setError(null);
    try {
      setEssai(await analyzeDescription(texte.trim()));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAnalyse(false);
    }
  };

  const dateFr = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div>
          <h1 className="dashboard-title">Modèle IA</h1>
          <p className="dashboard-subtitle">
            Catégorie, priorité et cause probable des pannes.
          </p>
        </div>
        <button type="button" className="btn-primary-pro" onClick={entrainer} disabled={entrainement}>
          <RefreshCw size={16} /> {entrainement ? 'Entraînement…' : 'Ré-entraîner avec la base'}
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {ok && <div className="alert-success">{ok}</div>}

      {info && (
        <div className="kpi-grid">
          <div className="kpi-card kpi-blue">
            <div className="kpi-content">
              <span className="kpi-value">{info.nbExemples}</span>
              <span className="kpi-label">Exemples d’entraînement</span>
              <span className="kpi-hint">Entraîné le {dateFr(info.entraineLe)}</span>
            </div>
          </div>
          <div className="kpi-card kpi-green">
            <div className="kpi-content">
              <span className="kpi-value">{info.evaluation ? `${info.evaluation.precisionCategorie} %` : '—'}</span>
              <span className="kpi-label">Précision : catégorie</span>
              <span className="kpi-hint">Validation croisée ({info.evaluation?.plis ?? 5} plis)</span>
            </div>
          </div>
          <div className="kpi-card kpi-amber">
            <div className="kpi-content">
              <span className="kpi-value">{info.evaluation ? `${info.evaluation.precisionPriorite} %` : '—'}</span>
              <span className="kpi-label">Précision : priorité</span>
              <span className="kpi-hint">Validation croisée (5 plis)</span>
            </div>
          </div>
        </div>
      )}

      {info && (
        <div className="panel-card">
          <div className="card-header-pro"><BrainCircuit size={20} className="text-primary" /><h2>Fonctionnement</h2></div>
          <p>{info.algorithme}.</p>
          <p className="sub-text">
            Catégories : {info.categories.join(', ')}.
          </p>
        </div>
      )}

      {info?.comparaison && (
        <div className="panel-card">
          <div className="card-header-pro"><BrainCircuit size={20} className="text-primary" /><h2>Comparaison des algorithmes</h2></div>
          <p className="sub-text">Précision moyenne (validation croisée, 5 plis).</p>
          <div className="table-responsive">
            <table className="pro-table">
              <thead>
                <tr><th>Algorithme</th><th>Catégorie</th><th>Priorité</th></tr>
              </thead>
              <tbody>
                {Object.keys(info.comparaison.categorie).map((nom) => (
                  <tr key={nom}>
                    <td>{nom}</td>
                    <td style={{ fontWeight: info.meilleur?.categorie === nom ? 700 : 400 }}>
                      {info.comparaison!.categorie[nom]} %{info.meilleur?.categorie === nom ? ' ✓' : ''}
                    </td>
                    <td style={{ fontWeight: info.meilleur?.priorite === nom ? 700 : 400 }}>
                      {info.comparaison!.priorite[nom]} %{info.meilleur?.priorite === nom ? ' ✓' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <form className="panel-card" onSubmit={tester}>
        <div className="card-header-pro"><FlaskConical size={20} className="text-primary" /><h2>Tester le modèle</h2></div>
        <label htmlFor="essai">Description d’une panne</label>
        <textarea id="essai" rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} />
        <div className="form-actions">
          <button type="submit" className="primary" disabled={analyse || texte.trim().length < 5}>
            {analyse ? 'Analyse…' : 'Analyser'}
          </button>
        </div>
        {essai && (
          <div className="ai-advisory" style={{ marginTop: '1rem' }}>
            <div>
              <strong>
                {essai.categorieSuggeree} · priorité {essai.prioriteSuggeree} · confiance {Math.round(essai.scoreConfiance * 100)} %
              </strong>
              <p>Cause probable : {essai.typePanneProbable}</p>
              {essai.explication && <p>{essai.explication}</p>}
              <p className="sub-text">Source : {essai.source === 'modele' ? 'modèle IA entraîné' : 'mots-clés (modèle indisponible)'}</p>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
