import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { formatDateTime } from '../../lib/crypto';
import {
  createIncident,
  markNotificationRead,
  updateIncidentStatus,
} from '../../services/firestoreService';
import type { Agency, AppNotification, IncidentRecord, UserProfile } from '../../types/models';

interface IncidentsNotificationsViewProps {
  user: UserProfile;
  agencies: Agency[];
  incidents: IncidentRecord[];
  notifications: AppNotification[];
  onRefresh: () => Promise<void>;
}

export function IncidentsNotificationsView({
  user,
  agencies,
  incidents,
  notifications,
  onRefresh,
}: IncidentsNotificationsViewProps) {
  const isManager = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER'].includes(user.role);
  const [tab, setTab] = useState<'NOTIFS' | 'INCIDENTS'>('INCIDENTS');
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState<IncidentRecord['type']>('RECLAMATION');
  const [severity, setSeverity] = useState<IncidentRecord['severity']>('MOYENNE');
  const [transferRef, setTransferRef] = useState('');
  const [agencyId, setAgencyId] = useState(user.agencyId || agencies[0]?.id || '');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function handleSubmitIncident(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await createIncident(user, { type, severity, transferRef, agencyId, description });
      setMsg('Incident déclaré et transmis à la supervision.');
      setShowForm(false);
      setTransferRef('');
      setDescription('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleResolve(inc: IncidentRecord) {
    setBusy(true);
    try {
      await updateIncidentStatus(user, inc.id, 'RESOLU', 'Traité et clôturé par la supervision.');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Notifications &amp; incidents</h1>
          <p className="mt-1 text-sm text-slate-600">
            Alertes SMS/opérationnelles, réclamations clients et signalements fraude ou liquidité.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('INCIDENTS')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'INCIDENTS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Incidents ({incidents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('NOTIFS')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'NOTIFS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Notifications ({notifications.length})
            </button>
          </div>

          {tab === 'INCIDENTS' && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0c2340] text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Déclarer
            </button>
          )}
        </div>
      </div>

      {msg && <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{msg}</div>}

      {tab === 'INCIDENTS' && showForm && (
        <form onSubmit={handleSubmitIncident} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Déclarer un incident ou une réclamation</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <select value={type} onChange={(e) => setType(e.target.value as IncidentRecord['type'])} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="RECLAMATION">Réclamation client</option>
              <option value="FRAUDE">Alerte fraude</option>
              <option value="LIQUIDITE">Rupture liquidité</option>
              <option value="DOUBLON">Suspicion doublon</option>
              <option value="TECHNIQUE">Incident technique</option>
            </select>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as IncidentRecord['severity'])} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="FAIBLE">Gravité faible</option>
              <option value="MOYENNE">Gravité moyenne</option>
              <option value="CRITIQUE">Gravité critique</option>
            </select>
            <select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {agencies.map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.city}</option>
              ))}
            </select>
            <input type="text" value={transferRef} onChange={(e) => setTransferRef(e.target.value)} placeholder="Réf. transfert (opt.)" className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
          </div>
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Décrivez précisément les faits constatés…"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Annuler</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#0c2340] text-white rounded-lg cursor-pointer">Enregistrer</button>
          </div>
        </form>
      )}

      {tab === 'INCIDENTS' ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {incidents.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">Aucun incident ou réclamation enregistré.</p>
          ) : (
            incidents.map((inc) => (
              <div key={inc.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{inc.reference}</span> · {inc.type} · Gravité {inc.severity} · {formatDateTime(inc.createdAt)}
                  </p>
                  <p className="text-sm text-slate-800">{inc.description}</p>
                  {inc.transferRef && <p className="text-xs font-mono text-slate-500">Transfert lié : {inc.transferRef}</p>}
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className={`text-xs font-medium ${inc.status === 'RESOLU' ? 'text-emerald-700' : inc.severity === 'CRITIQUE' ? 'text-red-700' : 'text-amber-700'}`}>
                    {inc.status}
                  </span>
                  {isManager && inc.status !== 'RESOLU' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResolve(inc)}
                      className="text-xs font-medium text-[#0f4c81] hover:underline cursor-pointer"
                    >
                      Marquer résolu
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">Aucune notification pour le moment.</p>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${n.read ? 'bg-white' : 'bg-blue-50/40'}`}>
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {n.channel} · {n.category} · {n.recipient} · {formatDateTime(n.createdAt)}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-sm text-slate-600">{n.message}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markNotificationRead(n.id);
                      await onRefresh();
                    }}
                    className="text-xs font-medium text-[#0f4c81] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Marquer lu
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
