import { useEffect, useState, useMemo, type FormEvent } from 'react';
import {
  CalendarClock,
  PlusCircle,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ChevronLeft,
  ChevronRight,
  X } from 'lucide-react';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import {
  STATUT_MAINT_LABELS,
  STATUTS_MAINT,
  type Maintenance,
  type StatutMaintenance,
  type Equipement,
  type User,
} from '../api/types';
import { formatDate } from '../utils/format';
import MaintenanceCalendar from '../components/MaintenanceCalendar';
import Drawer from '../components/Drawer';

export default function MaintenancesPage() {
  const { user } = useAuth();
  const [maintenances, setMaintenances] = useState<Maintenance[]>([]);
  const [equipements, setEquipements] = useState<Equipement[]>([]);
  const [techniciens, setTechniciens] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatut, setSelectedStatut] = useState('');
  const [calMonth, setCalMonth] = useState(() => new Date());
  const [selectedMaint, setSelectedMaint] = useState<Maintenance | null>(null);

  // Formulaire de planification rapide (Admin)
  const [showForm, setShowForm] = useState(false);
  const [equipementId, setEquipementId] = useState('');
  const [technicienId, setTechnicienId] = useState('');
  const [datePlanifiee, setDatePlanifiee] = useState('');
  const [saving, setSaving] = useState(false);

  const isAdmin = user?.role === 'ADMINISTRATEUR';
  const isTechOrAdmin = user?.role === 'TECHNICIEN' || isAdmin;

  const fetchData = () => {
    setLoading(true);
    Promise.all([
      api.get<Maintenance[]>('/maintenances'),
      isAdmin ? api.get<Equipement[]>('/equipements').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      isAdmin ? api.get<User[]>('/utilisateurs').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
    ])
      .then(([mRes, eRes, uRes]) => {
        setMaintenances(mRes.data);
        setEquipements(eRes.data);
        setTechniciens(uRes.data.filter((u) => u.role === 'TECHNICIEN' && u.actif));
      })
      .catch((err) => setError(errorMessage(err, 'Impossible de charger les maintenances.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handlePlanifier = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post('/maintenances', {
        equipementId: Number(equipementId),
        technicienId: Number(technicienId),
        datePlanifiee,
      });
      setShowForm(false);
      setEquipementId('');
      setTechnicienId('');
      setDatePlanifiee('');
      fetchData();
    } catch (err) {
      setError(errorMessage(err, 'Erreur lors de la planification.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRealiser = async (id: number) => {
    const rapport = window.prompt('Saisissez un bref rapport de contrôle préventif :');
    if (rapport === null) return;
    try {
      await api.patch(`/maintenances/${id}/realiser`, { rapport });
      setSelectedMaint(null);
      fetchData();
    } catch (err) {
      setError(errorMessage(err, 'Impossible de valider la maintenance.'));
    }
  };

  const getBadgeClass = (statut: StatutMaintenance) => {
    switch (statut) {
      case 'PLANIFIEE':
        return 'badge badge-blue';
      case 'EN_RETARD':
        return 'badge badge-red';
      case 'REALISEE':
        return 'badge badge-green';
      default:
        return 'badge';
    }
  };

  const filtered = useMemo(() => {
    return maintenances.filter((m) => {
      const matchSearch =
        m.equipementReference.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.equipementLibelle.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.salleNom && m.salleNom.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.technicienNom && m.technicienNom.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchStatut = selectedStatut ? m.statut === selectedStatut : true;
      return matchSearch && matchStatut;
    });
  }, [maintenances, searchTerm, selectedStatut]);

  const nbRetard = maintenances.filter((m) => m.statut === 'EN_RETARD').length;
  const nbPlanifiees = maintenances.filter((m) => m.statut === 'PLANIFIEE').length;

  const monthLabel = calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const shiftMonth = (delta: number) =>
    setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + delta, 1));

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div>
          <h1 className="dashboard-title">Maintenance préventive</h1>
          <p className="dashboard-subtitle">
            Planification périodique et contrôle préventif du parc matériel.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            className="btn-primary-pro"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? <X size={18} /> : <PlusCircle size={18} />}
            <span>{showForm ? 'Fermer le formulaire' : 'Planifier une maintenance'}</span>
          </button>
        )}
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* Formulaire de planification rapide */}
      {showForm && isAdmin && (
        <form onSubmit={handlePlanifier} className="card" style={{ borderLeft: '4px solid var(--primary)' }}>
          <h3 style={{ marginBottom: '1rem' }}>Nouvelle maintenance préventive</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Équipement</label>
              <select value={equipementId} onChange={(e) => setEquipementId(e.target.value)} required>
                <option value="">-- Choisir un équipement --</option>
                {equipements.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.reference} - {eq.marque} {eq.modele} ({eq.salleNom ?? 'Sans salle'})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Technicien affecté</label>
              <select value={technicienId} onChange={(e) => setTechnicienId(e.target.value)} required>
                <option value="">-- Choisir un technicien --</option>
                {techniciens.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.prenom} {t.nom} {t.specialite ? `(${t.specialite})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Date prévue</label>
              <input
                type="date"
                value={datePlanifiee}
                onChange={(e) => setDatePlanifiee(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="primary" disabled={saving}>
              {saving ? 'Planification...' : 'Confirmer la planification'}
            </button>
          </div>
        </form>
      )}

      {/* KPIs rapides */}
      <div className="kpi-grid">
        <div className="kpi-card kpi-blue" onClick={() => setSelectedStatut('PLANIFIEE')}>
          <div className="kpi-icon-wrapper blue"><Clock size={22} /></div>
          <div className="kpi-content">
            <span className="kpi-value">{nbPlanifiees}</span>
            <span className="kpi-label">Maintenances planifiées</span>
          </div>
        </div>
        <div className="kpi-card kpi-amber" onClick={() => setSelectedStatut('EN_RETARD')}>
          <div className="kpi-icon-wrapper amber"><AlertTriangle size={22} /></div>
          <div className="kpi-content">
            <span className="kpi-value">{nbRetard}</span>
            <span className="kpi-label">En retard</span>
          </div>
        </div>
      </div>

      {/* Filtres + Calendrier interactif */}
      <div className="panel-card">
        <div className="panel-header">
          <div>
            <h2>Calendrier des opérations</h2>
            <p className="panel-sub">{filtered.length} opération(s) - cliquez sur une date pour le détail</p>
          </div>
          <div className="panel-actions">
            <div className="search-box">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Équipement, salle, technicien..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <select
              value={selectedStatut}
              onChange={(e) => setSelectedStatut(e.target.value)}
              style={{ width: 'auto' }}
            >
              <option value="">Tous les statuts</option>
              {STATUTS_MAINT.map((st) => (
                <option key={st} value={st}>{STATUT_MAINT_LABELS[st]}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="cal-toolbar">
          <div className="cal-nav">
            <button type="button" className="cal-nav-btn" onClick={() => shiftMonth(-1)} aria-label="Mois précédent">
              <ChevronLeft size={18} />
            </button>
            <span className="cal-month">{monthLabel}</span>
            <button type="button" className="cal-today" onClick={() => setCalMonth(new Date())}>Aujourd'hui</button>
            <button type="button" className="cal-nav-btn" onClick={() => shiftMonth(1)} aria-label="Mois suivant">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="cal-legend">
            {STATUTS_MAINT.map((st) => (
              <span key={st}><i className={`maint-${st}`} /> {STATUT_MAINT_LABELS[st]}</span>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Chargement...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <CalendarClock size={36} className="empty-icon" />
            <h3>Aucune maintenance trouvée</h3>
            <p>Modifiez vos filtres ou changez de mois.</p>
          </div>
        ) : (
          <MaintenanceCalendar items={filtered} month={calMonth} onSelect={setSelectedMaint} />
        )}
      </div>

      {/* Détail compact au clic */}
      <Drawer
        open={selectedMaint !== null}
        title={selectedMaint?.equipementReference ?? ''}
        subtitle={selectedMaint ? formatDate(selectedMaint.datePlanifiee) : undefined}
        onClose={() => setSelectedMaint(null)}
      >
        {selectedMaint && (
          <>
            <div className="maint-detail-status">
              <span className={getBadgeClass(selectedMaint.statut)}>
                {STATUT_MAINT_LABELS[selectedMaint.statut]}
              </span>
            </div>
            <dl className="drawer-dl">
              <dt>Équipement</dt><dd>{selectedMaint.equipementLibelle}</dd>
              <dt>Salle</dt><dd>{selectedMaint.salleNom ?? '—'}</dd>
              <dt>Technicien</dt><dd>{selectedMaint.technicienNom ?? 'Non assigné'}</dd>
            </dl>
            {selectedMaint.rapport && (
              <p className="maint-rapport">{selectedMaint.rapport}</p>
            )}
            {isTechOrAdmin && (selectedMaint.statut === 'PLANIFIEE' || selectedMaint.statut === 'EN_RETARD') && (
              <div className="maint-detail-action">
                <button type="button" className="btn" onClick={() => handleRealiser(selectedMaint.id)}>
                  <CheckCircle2 size={16} /> Clôturer la maintenance
                </button>
              </div>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}