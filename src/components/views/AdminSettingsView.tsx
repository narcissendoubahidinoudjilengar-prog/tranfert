import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ROLE_LABELS } from '../../constants/chad';
import { updatePlatformSettings, updateUserRoleOrStatus } from '../../services/firestoreService';
import type { PlatformSettings, UserProfile, UserRole } from '../../types/models';

interface AdminSettingsViewProps {
  user: UserProfile;
  usersList: UserProfile[];
  settings: PlatformSettings;
  onRefresh: () => Promise<void>;
}

export function AdminSettingsView({ user, usersList, settings, onRefresh }: AdminSettingsViewProps) {
  const isAdmin = user.role === 'ADMIN';
  const isFinanceOrAdmin = ['ADMIN', 'FINANCE'].includes(user.role);

  const [minTransfer, setMinTransfer] = useState(String(settings.minTransfer));
  const [maxTransfer, setMaxTransfer] = useState(String(settings.maxTransfer));
  const [approvalThreshold, setApprovalThreshold] = useState(String(settings.approvalThreshold));
  const [codeValidityHours, setCodeValidityHours] = useState(String(settings.codeValidityHours));
  const [maxPayoutAttempts, setMaxPayoutAttempts] = useState(String(settings.maxPayoutAttempts));
  const [agentCommissionRate, setAgentCommissionRate] = useState(String(settings.agentCommissionRate));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setError('');
    try {
      await updatePlatformSettings(user, {
        minTransfer: Number(minTransfer),
        maxTransfer: Number(maxTransfer),
        approvalThreshold: Number(approvalThreshold),
        codeValidityHours: Number(codeValidityHours),
        maxPayoutAttempts: Number(maxPayoutAttempts),
        agentCommissionRate: Number(agentCommissionRate),
      });
      setMsg('Paramètres nationaux enregistrés et journalisés.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sauvegarde impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(target: UserProfile, role: UserRole, status: UserProfile['status']) {
    setBusy(true);
    setError('');
    try {
      await updateUserRoleOrStatus(user, target.uid, role, status);
      setMsg(`Profil de ${target.fullName} mis à jour.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification non autorisée.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Administration &amp; paramètres</h1>
          <p className="mt-1 text-sm text-slate-600">
            Gestion des rôles (RBAC), plafonds XAF, sécurité du code de retrait et documentation API v1.
          </p>
        </div>
        <a
          href="/api/v1/openapi.json"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Spécification OpenAPI v1
        </a>
      </div>

      {error && <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
      {msg && <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{msg}</div>}

      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-900">Plafonds, validité du code et commissions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Montant minimal (FCFA)</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={minTransfer} onChange={(e) => setMinTransfer(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Montant maximal (FCFA)</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={maxTransfer} onChange={(e) => setMaxTransfer(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Seuil de double validation (FCFA)</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={approvalThreshold} onChange={(e) => setApprovalThreshold(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Validité du code de retrait (heures)</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={codeValidityHours} onChange={(e) => setCodeValidityHours(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tentatives max code retrait</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={maxPayoutAttempts} onChange={(e) => setMaxPayoutAttempts(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Part commission agence (%)</label>
            <input type="number" disabled={!isFinanceOrAdmin} value={agentCommissionRate} onChange={(e) => setAgentCommissionRate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
          </div>
        </div>
        {isFinanceOrAdmin && (
          <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#0c2340] text-white rounded-lg hover:bg-[#133159] cursor-pointer">
            Enregistrer les paramètres
          </button>
        )}
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Comptes utilisateurs &amp; habilitations</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Compte</th>
                <th className="py-3 px-4">Nom / E-mail</th>
                <th className="py-3 px-4">Province</th>
                <th className="py-3 px-4">Rôle</th>
                <th className="py-3 px-5">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersList.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5 font-mono text-xs text-slate-900 whitespace-nowrap">{u.accountNumber}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p className="font-medium text-slate-900">{u.fullName}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{u.province}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {isAdmin && u.uid !== user.uid ? (
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole, u.status)}
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-medium text-slate-800">{ROLE_LABELS[u.role] || u.role}</span>
                    )}
                  </td>
                  <td className="py-3 px-5 whitespace-nowrap">
                    {isAdmin && u.uid !== user.uid ? (
                      <button
                        type="button"
                        onClick={() => handleRoleChange(u, u.role, u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
                        className={`text-xs font-medium hover:underline cursor-pointer ${u.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-700'}`}
                      >
                        {u.status === 'ACTIVE' ? 'Actif (suspendre)' : 'Suspendu (activer)'}
                      </button>
                    ) : (
                      <span className={`text-xs font-medium ${u.status === 'ACTIVE' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {u.status === 'ACTIVE' ? 'Actif' : u.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
