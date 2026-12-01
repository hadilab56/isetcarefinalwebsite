import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Laptop,
  AlertCircle,
  PlusCircle,
  Wrench,
  CalendarClock,
  Building2,
  Tags,
  Users,
  BarChart3,
  Menu,
  X,
  ShieldCheck,
  Search,
  Bell,
  LogOut,
  ChevronRight,
  BrainCircuit,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import api from '../api/client';
import ChatWidget from './ChatWidget';
import { ROLE_LABELS, type AppNotification } from '../api/types';

type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: string[];
  group: 'PILOTAGE' | 'EXPLOITATION' | 'ADMINISTRATION';
  end?: boolean;
  badge?: number;
};

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Vue d’ensemble', icon: LayoutDashboard, roles: ['DECLARANT', 'TECHNICIEN', 'ADMINISTRATEUR'], group: 'PILOTAGE', end: true },
  { to: '/statistiques', label: 'Statistiques', icon: BarChart3, roles: ['ADMINISTRATEUR'], group: 'PILOTAGE' },
  { to: '/modele-ia', label: 'Modèle IA', icon: BrainCircuit, roles: ['ADMINISTRATEUR'], group: 'PILOTAGE' },
  { to: '/equipements', label: 'Parc matériel', icon: Laptop, roles: ['DECLARANT', 'TECHNICIEN', 'ADMINISTRATEUR'], group: 'EXPLOITATION' },
  { to: '/reclamations', label: 'Réclamations', icon: AlertCircle, roles: ['DECLARANT', 'TECHNICIEN', 'ADMINISTRATEUR'], group: 'EXPLOITATION' },
  { to: '/reclamations/nouvelle', label: 'Signaler une panne', icon: PlusCircle, roles: ['DECLARANT'], group: 'EXPLOITATION' },
  { to: '/interventions', label: 'Interventions', icon: Wrench, roles: ['TECHNICIEN', 'ADMINISTRATEUR'], group: 'EXPLOITATION' },
  { to: '/maintenances', label: 'Maintenance préventive', icon: CalendarClock, roles: ['TECHNICIEN', 'ADMINISTRATEUR'], group: 'EXPLOITATION' },
  { to: '/salles', label: 'Salles & bâtiments', icon: Building2, roles: ['ADMINISTRATEUR'], group: 'ADMINISTRATION' },
  { to: '/types', label: 'Types d’équipement', icon: Tags, roles: ['ADMINISTRATEUR'], group: 'ADMINISTRATION' },
  { to: '/utilisateurs', label: 'Utilisateurs', icon: Users, roles: ['ADMINISTRATEUR'], group: 'ADMINISTRATION' },
];

const GROUPS: NavItem['group'][] = ['PILOTAGE', 'EXPLOITATION', 'ADMINISTRATION'];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let mounted = true;
    api
      .get<AppNotification[]>('/notifications')
      .then((res) => {
        if (mounted) setUnreadCount(res.data.filter((n) => !n.lue).length);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!user) return null;

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const initials = `${user.prenom.charAt(0)}${user.nom.charAt(0)}`.toUpperCase();
  const currentLabel =
    NAV_ITEMS.find((item) => item.to === location.pathname)?.label ??
    (location.pathname.startsWith('/reclamations/') ? 'Détail de la réclamation'
      : location.pathname.startsWith('/equipements/') ? 'Fiche équipement'
        : location.pathname === '/profil' ? 'Mon profil'
          : location.pathname === '/notifications' ? 'Notifications'
            : 'Vue d’ensemble');

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    const q = search.trim();
    navigate(q ? `/equipements?q=${encodeURIComponent(q)}` : '/equipements');
  };

  return (
    <div className="app-shell">
      {mobileMenuOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Fermer le menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark"><ShieldCheck size={20} strokeWidth={2} /></div>
          <div className="brand-copy">
            <strong>ISET<span>Care</span></strong>
            <small>GESTION DU PARC · ISET RADÈS</small>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Navigation principale">
          {GROUPS.map((group) => {
            const items = allowedNav.filter((item) => item.group === group);
            if (items.length === 0) return null;
            return (
              <div className="nav-group" key={group}>
                <p className="nav-group-label">{group}</p>
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                    >
                      <Icon size={17} strokeWidth={1.9} className="nav-icon" />
                      <span className="nav-label">{item.label}</span>
                      {item.badge !== undefined && <span className="nav-badge">{item.badge}</span>}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="side-status"><span className="status-dot" /> Système opérationnel</div>
          <div className="side-status-sub">Données synchronisées · {new Date().toLocaleDateString('fr-FR')}</div>
          <button type="button" className="sidebar-logout" onClick={handleLogout}>
            <LogOut size={15} /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="app-body">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label="Ouvrir le menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <nav className="breadcrumbs" aria-label="Fil d’Ariane">
              <Link to="/">ISETcare</Link>
              <ChevronRight size={14} />
              <span>{currentLabel}</span>
            </nav>
          </div>

          <div className="topbar-right">
            <form className="global-search" onSubmit={onSearch} role="search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un équipement, une référence…"
                aria-label="Recherche globale"
              />
              <kbd>↵</kbd>
            </form>

            <NavLink to="/notifications" className="top-icon" title="Notifications" aria-label="Notifications">
              <Bell size={19} strokeWidth={1.9} />
              {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
            </NavLink>

            <span className="top-divider" aria-hidden="true" />

            <NavLink to="/profil" className="user-pill" title="Mon profil">
              <span className="user-avatar">{initials}</span>
              <span className="user-meta">
                <span className="user-fullname">{user.prenom} {user.nom}</span>
                <span className="user-role-tag">{ROLE_LABELS[user.role]}</span>
              </span>
            </NavLink>
          </div>
        </header>

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      <ChatWidget />
    </div>
  );
}
