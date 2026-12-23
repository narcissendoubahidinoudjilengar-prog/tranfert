import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  Building2,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { BOOTSTRAP_ADMIN_EMAIL, INITIAL_AGENCIES_SEED, ROLE_LABELS } from './constants/chad';
import {
  ensureSeedData,
  fetchAgencies,
  fetchAuditLogs,
  fetchCashMovements,
  fetchCashSessions,
  fetchClients,
  fetchIncidents,
  fetchLedgerEntries,
  fetchNotifications,
  fetchSettings,
  fetchTransfers,
  fetchUsersList,
  getUserProfile,
} from './services/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/views/DashboardView';
import { TransfersView } from './components/views/TransfersView';
import { ClientsView } from './components/views/ClientsView';
import { CashTreasuryView } from './components/views/CashTreasuryView';
import { AgenciesView } from './components/views/AgenciesView';
import { AccountingView } from './components/views/AccountingView';
import { IncidentsNotificationsView } from './components/views/IncidentsNotificationsView';
import { AdminSettingsView } from './components/views/AdminSettingsView';
import type {
  Agency,
  AppNotification,
  AuditLog,
  CashMovement,
  CashSession,
  ClientRecord,
  IncidentRecord,
  LedgerEntry,
  PlatformSettings,
  TransferRecord,
  UserProfile,
} from './types/models';

type NavTab = 'dashboard' | 'transfers' | 'clients' | 'cash' | 'agencies' | 'accounting' | 'incidents' | 'admin';

const FALLBACK_AGENCIES: Agency[] = INITIAL_AGENCIES_SEED.map((a) => ({ ...a }));

const DEFAULT_SETTINGS: PlatformSettings = {
  minTransfer: 500,
  maxTransfer: 5000000,
  approvalThreshold: 500000,
  codeValidityHours: 72,
  maxPayoutAttempts: 3,
  agentCommissionRate: 30,
  updatedByUid: 'system',
};

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [transferSubTab, setTransferSubTab] = useState<string>('LIST');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);

  const loadWorkspaceData = useCallback(async (activeProfile: UserProfile) => {
    const isStaff = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(activeProfile.role);
    const isManager = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER'].includes(activeProfile.role);

    if (activeProfile.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      await ensureSeedData({ uid: activeProfile.uid, email: activeProfile.email });
    }

    const [ag, st, tr, cl, nt, inc] = await Promise.all([
      fetchAgencies(),
      fetchSettings(),
      fetchTransfers(activeProfile),
      fetchClients(activeProfile),
      fetchNotifications(activeProfile),
      fetchIncidents(activeProfile),
    ]);

    setAgencies(ag.length > 0 ? ag : FALLBACK_AGENCIES);
    setSettings(st);
    setTransfers(tr);
    setClients(cl);
    setNotifications(nt);
    setIncidents(inc);

    if (isStaff) {
      const [cs, cm, lg] = await Promise.all([
        fetchCashSessions(),
        fetchCashMovements(),
        fetchLedgerEntries(),
      ]);
      setCashSessions(cs);
      setCashMovements(cm);
      setLedgerEntries(lg);
    }

    if (isManager) {
      const [ul, al] = await Promise.all([fetchUsersList(), fetchAuditLogs()]);
      setUsersList(ul);
      setAuditLogs(al);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
      if (!u) {
        setProfile(null);
        return;
      }
      setLoadingProfile(true);
      try {
        const ag = await fetchAgencies();
        setAgencies(ag.length > 0 ? ag : FALLBACK_AGENCIES);
        const existing = await getUserProfile(u.uid);
        if (existing) {
          setProfile(existing);
          await loadWorkspaceData(existing);
        } else {
          setProfile(null);
        }
      } finally {
        setLoadingProfile(false);
      }
    });
    return unsub;
  }, [loadWorkspaceData]);

  async function handleAuthenticated(newProfile: UserProfile) {
    setProfile(newProfile);
    await loadWorkspaceData(newProfile);
  }

  function handleNavigate(tab: string, subAction?: string) {
    setActiveTab(tab as NavTab);
    if (tab === 'transfers' && subAction) setTransferSubTab(subAction);
    setMobileMenuOpen(false);
  }

  if (!authReady || loadingProfile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-600">Chargement de TchadTransfert…</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        agencies={agencies}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isStaff = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(profile.role);
  const isManager = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER'].includes(profile.role);
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; show: boolean }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, show: true },
    { id: 'transfers', label: 'Transferts', icon: ArrowLeftRight, show: true },
    { id: 'clients', label: 'Clients & KYC', icon: Users, show: true },
    { id: 'cash', label: 'Caisse & trésorerie', icon: Landmark, show: isStaff },
    { id: 'agencies', label: 'Agences & provinces', icon: Building2, show: true },
    { id: 'accounting', label: 'Comptabilité & audit', icon: BookOpen, show: isStaff },
    { id: 'incidents', label: `Alertes${unreadNotifs > 0 ? ` (${unreadNotifs})` : ''}`, icon: Bell, show: true },
    { id: 'admin', label: 'Administration', icon: Settings, show: isManager },
  ];

  const visibleNav = navItems.filter((i) => i.show);
  const activeLabel = visibleNav.find((i) => i.id === activeTab)?.label || 'Tableau de bord';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0c2340] text-white border-r border-slate-800 no-print">
        <div className="h-16 px-6 flex items-center border-b border-white/10">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap">TchadTransfert</span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{profile.fullName}</p>
            <p className="text-slate-300 truncate">{ROLE_LABELS[profile.role] || profile.role}</p>
            <p className="font-mono text-slate-400 mt-0.5">{profile.accountNumber}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-[#0c2340] text-white flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
              <span className="text-lg font-bold tracking-tight">TchadTransfert</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Fermer le menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-white/15 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-white/10 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-500 truncate">
              TchadTransfert <span className="mx-1.5 text-slate-300">/</span>{' '}
              <span className="text-slate-900 font-semibold">{activeLabel}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleNavigate('transfers', 'SEND')}
            className="px-4 py-2 text-xs font-medium bg-[#0c2340] hover:bg-[#133159] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Nouveau transfert
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              user={profile}
              agencies={agencies}
              transfers={transfers}
              incidents={incidents}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === 'transfers' && (
            <TransfersView
              user={profile}
              agencies={agencies}
              clients={clients}
              transfers={transfers}
              settings={settings}
              initialSubTab={transferSubTab}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
          {activeTab === 'clients' && (
            <ClientsView
              user={profile}
              clients={clients}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
          {activeTab === 'cash' && isStaff && (
            <CashTreasuryView
              user={profile}
              agencies={agencies}
              cashSessions={cashSessions}
              cashMovements={cashMovements}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
          {activeTab === 'agencies' && (
            <AgenciesView
              user={profile}
              agencies={agencies}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
          {activeTab === 'accounting' && isStaff && (
            <AccountingView ledgerEntries={ledgerEntries} auditLogs={auditLogs} />
          )}
          {activeTab === 'incidents' && (
            <IncidentsNotificationsView
              user={profile}
              agencies={agencies}
              incidents={incidents}
              notifications={notifications}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
          {activeTab === 'admin' && isManager && (
            <AdminSettingsView
              user={profile}
              usersList={usersList}
              settings={settings}
              onRefresh={() => loadWorkspaceData(profile)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
