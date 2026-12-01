import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Gauge,
  AlertCircle,
  CalendarClock,
  Printer,
  Projector,
  Monitor,
  Wind,
  Wifi,
  Zap,
  RefreshCw,
  Download,
  Lightbulb,
  ChevronRight,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { listEquipements } from '../api/materiel';
import { listMaintenances } from '../api/maintenances';
import { listReclamations } from '../api/reclamations';
import type { Equipement, Maintenance, Reclamation, StatutReclamation } from '../api/types';


type StatusKey = 'NOUVEAU' | 'EN_COURS' | 'RESOLU';

const STATUS_LABELS: Record<StatusKey, string> = {
  NOUVEAU: 'Nouveau',
  EN_COURS: 'En cours',
  RESOLU: 'Résolu',
};

const versStatus = (s: StatutReclamation): StatusKey =>
  s === 'NOUVEAU' ? 'NOUVEAU' : s === 'RESOLU' || s === 'CLOTURE' ? 'RESOLU' : 'EN_COURS';

const iconeCategorie = (categorie: string | null): LucideIcon => {
  switch (categorie) {
    case 'Impression': return Printer;
    case 'Audiovisuel': return Projector;
    case 'Climatisation': return Wind;
    case 'Réseau': return Wifi;
    case 'Électricité': return Zap;
    default: return Monitor;
  }
};

const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];

const ESPACES: Record<string, string> = {
  ADMINISTRATEUR: 'ESPACE ADMINISTRATEUR',
  TECHNICIEN: 'ESPACE TECHNICIEN',
  DECLARANT: 'ESPACE DÉCLARANT',
};

// ex : Hier · 15:42
function quand(iso: string): string {
  const d = new Date(iso);
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const jour = new Date(); jour.setHours(0, 0, 0, 0);
  const diff = Math.round((jour.getTime() - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (diff === 0) return `Aujourd’hui · ${heure}`;
  if (diff === 1) return `Hier · ${heure}`;
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${heure}`;
}

interface Attention {
  title: string;
  detail: string;
  action: string;
  to: string;
  icon: LucideIcon;
  tone: 'amber' | 'red' | 'blue';
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [exported, setExported] = useState(false);
  const [equipements, setEquipements] = useState<Equipement[]>([]);
  const [reclamations, setReclamations] = useState<Reclamation[]>([]);
  const [maintenances, setMaintenances] = useState<Maintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const voitMaintenances = user?.role === 'ADMINISTRATEUR' || user?.role === 'TECHNICIEN';

  useEffect(() => {
    setLoading(true);
    Promise.all([
      listEquipements(),
      listReclamations(),
      voitMaintenances ? listMaintenances() : Promise.resolve([] as Maintenance[]),
    ])
      .then(([eqs, recs, mps]) => {
        setEquipements(eqs);
        setReclamations(recs);
        setMaintenances(mps);
      })
      .catch((err) => setError(errorMessage(err, 'Impossible de charger le tableau de bord.')))
      .finally(() => setLoading(false));
  }, [voitMaintenances]);

  const today = useMemo(
    () => new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    [],
  );

  const parc = useMemo(() => {
    const total = equipements.length;
    const operational = equipements.filter((e) => e.etat === 'EN_SERVICE').length;
    const maintenance = equipements.filter((e) => e.etat === 'EN_MAINTENANCE').length;
    const faulty = total - operational - maintenance; // en panne + hors service
    const p = (n: number) => (total ? (n / total) * 100 : 0);
    return { total, operational, maintenance, faulty,
      parts: { operational: p(operational), maintenance: p(maintenance), faulty: p(faulty) } };
  }, [equipements]);

  const mensuel = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      const duMois = reclamations.filter((r) => {
        const c = new Date(r.dateCreation);
        return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth();
      });
      return {
        month: MOIS[d.getMonth()],
        reported: duMois.length,
        resolved: duMois.filter((r) => r.statut === 'RESOLU' || r.statut === 'CLOTURE').length,
      };
    });
  }, [reclamations]);

  const ceMois = mensuel[5];
  const moisPrecedent = mensuel[4];
  const enRetard = maintenances.filter((m) => m.statut === 'EN_RETARD').length;
  const maintenancesUtiles = maintenances.filter((m) => m.statut !== 'ANNULEE');
  const preventiveProgress = maintenancesUtiles.length
    ? Math.round((100 * maintenancesUtiles.filter((m) => m.statut === 'REALISEE').length) / maintenancesUtiles.length)
    : 0;
  const disponibilite = parc.total ? Math.round((1000 * parc.operational) / parc.total) / 10 : 0;
  const ecart = ceMois.reported - moisPrecedent.reported;

  const summaryCards = [
    { key: 'equipements', label: 'Équipements inventoriés', value: String(parc.total),
      hint: `${new Set(equipements.map((e) => e.typeLibelle)).size} type(s) d'équipement`, icon: Boxes, tone: 'blue', to: '/equipements' },
    { key: 'disponibilite', label: 'Disponibilité du parc', value: `${disponibilite.toLocaleString('fr-FR')} %`,
      hint: `${parc.operational} équipement(s) opérationnel(s)`, icon: Gauge, tone: 'cyan', to: '/equipements' },
    { key: 'incidents', label: 'Incidents ce mois', value: String(ceMois.reported),
      hint: `${ecart >= 0 ? '+' : ''}${ecart} par rapport au mois dernier`, icon: AlertCircle, tone: 'amber', to: '/reclamations' },
    ...(voitMaintenances ? [{ key: 'maintenances', label: 'Maintenances en retard', value: String(enRetard),
      hint: enRetard > 0 ? 'Action requise' : 'Aucun retard', icon: CalendarClock, tone: 'red', to: '/maintenances' }] : []),
  ];

  const recentes = useMemo(
    () => [...reclamations].sort((a, b) => b.dateCreation.localeCompare(a.dateCreation)).slice(0, 4),
    [reclamations],
  );

  const attention = useMemo(() => {
    const items: Attention[] = [];
    // 3 reclamations ou plus en 90 jours
    const limite = Date.now() - 90 * 86_400_000;
    const parEquipement = new Map<string, { id: number; n: number }>();
    for (const r of reclamations) {
      if (new Date(r.dateCreation).getTime() < limite) continue;
      const e = parEquipement.get(r.equipementReference) ?? { id: r.equipementId, n: 0 };
      e.n++;
      parEquipement.set(r.equipementReference, e);
    }
    for (const [ref, { id, n }] of parEquipement) {
      if (n >= 3) items.push({ title: 'Pannes fréquentes', detail: `${ref} : ${n} réclamations sur les 90 derniers jours.`,
        action: 'Voir l’équipement', to: `/equipements/${id}`, icon: RefreshCw, tone: 'amber' });
    }
    if (user?.role === 'ADMINISTRATEUR') {
      const nonAffectees = reclamations.filter((r) => r.statut === 'NOUVEAU').length;
      if (nonAffectees > 0) items.push({ title: 'Réclamations à affecter', detail: `${nonAffectees} réclamation(s) attendent un technicien.`,
        action: 'Voir les réclamations', to: '/reclamations', icon: UserPlus, tone: 'blue' });
    }
    if (user?.role === 'TECHNICIEN') {
      const aTraiter = reclamations.filter((r) => r.statut === 'AFFECTEE').length;
      if (aTraiter > 0) items.push({ title: 'Missions à prendre en charge', detail: `${aTraiter} réclamation(s) vous sont affectées.`,
        action: 'Voir mes missions', to: '/reclamations', icon: UserPlus, tone: 'blue' });
    }
    if (enRetard > 0) items.push({ title: 'Maintenances en retard', detail: `${enRetard} maintenance(s) préventive(s) ont dépassé leur date.`,
      action: 'Voir le planning', to: '/maintenances', icon: CalendarClock, tone: 'red' });
    return items;
  }, [reclamations, enRetard, user?.role]);

  const exportBilan = () => {
    const lignes = [
      ['Indicateur', 'Valeur'],
      ['Équipements inventoriés', String(parc.total)],
      ['Équipements opérationnels', String(parc.operational)],
      ['En maintenance', String(parc.maintenance)],
      ['En panne / hors service', String(parc.faulty)],
      ['Disponibilité du parc', `${disponibilite} %`],
      ['Incidents ce mois', String(ceMois.reported)],
      ...(voitMaintenances ? [['Maintenances en retard', String(enRetard)]] : []),
      [],
      ['Mois', 'Déclarés', 'Résolus'],
      ...mensuel.map((m) => [m.month, String(m.reported), String(m.resolved)]),
    ];
    const csv = '﻿' + lignes.map((l) => l.join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `isetCare-bilan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExported(true);
    window.setTimeout(() => setExported(false), 2500);
  };

  const maxIncidents = Math.max(1, ...mensuel.map((m) => m.reported));

  if (loading) {
    return <div className="center-screen"><div className="spinner" /></div>;
  }

  return (
    <div className="overview">
      <header className="overview-head">
        <div>
          <p className="eyebrow">{ESPACES[user?.role ?? 'DECLARANT']}</p>
          <h1>Vue d’ensemble</h1>
          <p className="overview-intro">
            Bonjour {user?.prenom}, bienvenue sur votre tableau de bord. ISET Radès · {today}.
          </p>
        </div>
        <button type="button" className="btn export-btn" onClick={exportBilan}>
          <Download size={16} /> {exported ? 'Bilan exporté' : 'Exporter le bilan'}
        </button>
      </header>

      {error && <div className="alert-error">{error}</div>}

      <section className="summary-grid" aria-label="Indicateurs du parc">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button key={card.key} type="button" className={`summary-card tone-${card.tone}`} onClick={() => navigate(card.to)}>
              <span className="summary-icon"><Icon size={18} strokeWidth={1.9} /></span>
              <span className="summary-label">{card.label}</span>
              <span className="summary-value">{card.value}</span>
              <span className="summary-hint">{card.hint}</span>
            </button>
          );
        })}
      </section>

      <section className="overview-grid">
        <article className="panel-card incidents-panel">
          <div className="panel-head">
            <div>
              <h2>Incidents &amp; résolution</h2>
              <p>Déclarés et résolus sur les six derniers mois</p>
            </div>
            <div className="chart-legend">
              <span><i className="legend-blue" /> Déclarés</span>
              <span><i className="legend-cyan" /> Résolus</span>
            </div>
          </div>
          <div className="grouped-bars" role="img" aria-label="Comparaison mensuelle des incidents déclarés et résolus">
            {mensuel.map((m) => (
              <div className="bar-group" key={m.month}>
                <div className="bar-pair">
                  <span className="bar blue" style={{ height: `${(m.reported / maxIncidents) * 100}%` }} title={`${m.reported} déclarés`} />
                  <span className="bar cyan" style={{ height: `${(m.resolved / maxIncidents) * 100}%` }} title={`${m.resolved} résolus`} />
                </div>
                <span className="bar-label">{m.month}</span>
              </div>
            ))}
          </div>
          <div className="panel-foot-note">
            {ceMois.reported} incident(s) déclaré(s) ce mois · {ceMois.resolved} résolu(s) · {ceMois.reported - ceMois.resolved} en cours de traitement.
          </div>
        </article>

        <article className="panel-card parc-panel">
          <div className="panel-head">
            <div>
              <h2>État du parc</h2>
              <p>Répartition des {parc.total} équipements</p>
            </div>
          </div>
          <div className="donut-wrap">
            <div
              className="donut"
              role="img"
              aria-label={`${parc.operational} opérationnels, ${parc.maintenance} en maintenance, ${parc.faulty} en panne`}
              style={{
                background: `conic-gradient(var(--primary) 0 ${parc.parts.operational}%, var(--accent) ${parc.parts.operational}% ${parc.parts.operational + parc.parts.maintenance}%, #f0b429 ${parc.parts.operational + parc.parts.maintenance}% 100%)`,
              }}
            >
              <div className="donut-center">
                <strong>{parc.total}</strong>
                <span>équipements</span>
              </div>
            </div>
            <ul className="donut-legend">
              <li><i className="dot-blue" /><span>Opérationnels</span><strong>{parc.operational}</strong><small>{parc.parts.operational.toFixed(1)} %</small></li>
              <li><i className="dot-cyan" /><span>En maintenance</span><strong>{parc.maintenance}</strong><small>{parc.parts.maintenance.toFixed(1)} %</small></li>
              <li><i className="dot-amber" /><span>En panne / hors service</span><strong>{parc.faulty}</strong><small>{parc.parts.faulty.toFixed(1)} %</small></li>
            </ul>
          </div>
          {voitMaintenances && (
            <div className="progress-block">
              <div className="progress-head"><span>Maintenance préventive réalisée</span><strong>{preventiveProgress} %</strong></div>
              <div className="progress-track"><i style={{ width: `${preventiveProgress}%` }} /></div>
              <p>Part des maintenances planifiées déjà réalisées (hors annulées).</p>
            </div>
          )}
        </article>

        <article className="panel-card recent-panel">
          <div className="panel-head">
            <div>
              <h2>Incidents récents</h2>
              <p>{user?.role === 'DECLARANT' ? 'Vos derniers signalements' : 'Derniers signalements enregistrés'}</p>
            </div>
            <Link to="/reclamations" className="panel-link">Tout voir <ChevronRight size={15} /></Link>
          </div>
          <div className="incident-list">
            {recentes.length === 0 && <p className="muted">Aucune réclamation pour le moment.</p>}
            {recentes.map((r) => {
              const Icon = iconeCategorie(r.categorie);
              const statut = versStatus(r.statut);
              return (
                <button key={r.id} type="button" className="incident-row" onClick={() => navigate(`/reclamations/${r.id}`)}>
                  <span className="incident-icon"><Icon size={18} strokeWidth={1.8} /></span>
                  <span className="incident-main">
                    <strong>{r.equipementLibelle || r.equipementReference}</strong>
                    <span className="incident-desc">{r.description}</span>
                  </span>
                  <span className="incident-meta">
                    <span className="incident-ref">{r.equipementReference}</span>
                    <span>{r.salleNom ?? 'Salle ?'} · {quand(r.dateCreation)}</span>
                  </span>
                  <span className={`status-pill status-${statut.toLowerCase()}`}>{STATUS_LABELS[statut]}</span>
                </button>
              );
            })}
          </div>
        </article>

        <aside className="panel-card attention-panel">
          <div className="panel-head">
            <div>
              <h2>À votre attention</h2>
              <p>Actions recommandées</p>
            </div>
          </div>
          <ul className="attention-list">
            {attention.length === 0 && <li className="muted">Rien à signaler pour le moment.</li>}
            {attention.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title + item.detail} className={`attention-item tone-${item.tone}`}>
                  <span className="attention-icon"><Icon size={16} strokeWidth={1.9} /></span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                    <Link to={item.to}>{item.action} <ArrowRight size={13} /></Link>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="ai-advisory">
            <Lightbulb size={16} />
            <div>
              <strong>Suggestions automatiques</strong>
              <p>La catégorie et la priorité proposées sont à vérifier par le technicien.</p>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
