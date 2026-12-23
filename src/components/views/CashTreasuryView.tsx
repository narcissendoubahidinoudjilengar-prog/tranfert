import React, { useState } from 'react';
import { formatDateTime, formatXAF } from '../../lib/crypto';
import {
  closeCashSession,
  openCashSession,
  recordCashReplenishment,
} from '../../services/firestoreService';
import type { Agency, CashMovement, CashSession, UserProfile } from '../../types/models';

interface CashTreasuryViewProps {
  user: UserProfile;
  agencies: Agency[];
  cashSessions: CashSession[];
  cashMovements: CashMovement[];
  onRefresh: () => Promise<void>;
}

export function CashTreasuryView({
  user,
  agencies,
  cashSessions,
  cashMovements,
  onRefresh,
}: CashTreasuryViewProps) {
  const [selectedAgencyId, setSelectedAgencyId] = useState(user.agencyId || agencies[0]?.id || '');
  const [actualCount, setActualCount] = useState('');
  const [varianceReason, setVarianceReason] = useState('');
  const [repType, setRepType] = useState<'APPROVISIONNEMENT' | 'TRANSFERT_INTERNE'>('APPROVISIONNEMENT');
  const [repAmount, setRepAmount] = useState('');
  const [repReason, setRepReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const agency = agencies.find((a) => a.id === selectedAgencyId) || agencies[0];
  const openSession = cashSessions.find((s) => s.agencyId === agency?.id && s.status === 'OPEN');
  const agencyMovements = agency ? cashMovements.filter((m) => m.agencyId === agency.id) : cashMovements;

  async function handleOpenSession() {
    if (!agency) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await openCashSession(user, agency);
      setMsg(`Caisse ouverte pour ${agency.code} (${formatXAF(agency.cashBalance)}).`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ouverture impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseSession(e: React.FormEvent) {
    e.preventDefault();
    if (!agency || !openSession) return;
    const counted = Number(actualCount);
    if (!Number.isFinite(counted) || counted < 0) {
      setError('Veuillez saisir un montant compté valide.');
      return;
    }
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await closeCashSession(user, openSession, agency, counted, varianceReason);
      const diff = counted - agency.cashBalance;
      setMsg(`Caisse clôturée. Écart constaté : ${formatXAF(diff)}.`);
      setActualCount('');
      setVarianceReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clôture impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReplenishment(e: React.FormEvent) {
    e.preventDefault();
    if (!agency) return;
    const amt = Number(repAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Montant invalide.');
      return;
    }
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await recordCashReplenishment(user, agency, repType, amt, repReason || repType);
      setMsg(`${repType === 'APPROVISIONNEMENT' ? 'Approvisionnement' : 'Transfert interne'} de ${formatXAF(amt)} validé.`);
      setRepAmount('');
      setRepReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Caisse &amp; trésorerie</h1>
          <p className="mt-1 text-sm text-slate-600">
            Ouverture et clôture journalières, rapprochement d&apos;espèces, écarts et approvisionnements.
          </p>
        </div>

        <select
          value={selectedAgencyId}
          onChange={(e) => setSelectedAgencyId(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          {agencies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} — {a.name}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
      {msg && <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{msg}</div>}

      {agency && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">{agency.province} · {agency.city}</p>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{agency.name}</h2>
              </div>
              <span className={`text-xs font-medium ${openSession ? 'text-emerald-700' : 'text-slate-500'}`}>
                {openSession ? 'Caisse ouverte' : 'Caisse fermée'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Solde disponible</p>
                <p className={`mt-1 font-mono text-xl font-semibold tabular-nums ${agency.cashBalance <= agency.alertThreshold ? 'text-red-700' : 'text-slate-900'}`}>
                  {formatXAF(agency.cashBalance)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Seuil d&apos;alerte minimal</p>
                <p className="mt-1 font-mono text-xl font-semibold text-slate-700 tabular-nums">
                  {formatXAF(agency.alertThreshold)}
                </p>
              </div>
            </div>

            {!openSession ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleOpenSession}
                className="w-full py-2.5 px-4 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                Ouvrir la session de caisse
              </button>
            ) : (
              <form onSubmit={handleCloseSession} className="pt-4 border-t border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-900">
                  Clôture &amp; rapprochement (ouverte par {openSession.agentName})
                </p>
                <input
                  type="number"
                  required
                  min={0}
                  value={actualCount}
                  onChange={(e) => setActualCount(e.target.value)}
                  placeholder="Espèces physiquement comptées (FCFA)"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={varianceReason}
                  onChange={(e) => setVarianceReason(e.target.value)}
                  placeholder="Observation / justification d’écart éventuel"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  Clôturer la caisse et enregistrer le rapprochement
                </button>
              </form>
            )}
          </div>

          <form onSubmit={handleReplenishment} className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Mouvement de trésorerie</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type d&apos;opération</label>
                <select
                  value={repType}
                  onChange={(e) => setRepType(e.target.value as 'APPROVISIONNEMENT' | 'TRANSFERT_INTERNE')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="APPROVISIONNEMENT">Approvisionnement (+) </option>
                  <option value="TRANSFERT_INTERNE">Remise / Transfert interne (−)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Montant (FCFA)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={repAmount}
                  onChange={(e) => setRepAmount(e.target.value)}
                  placeholder="Ex. 2000000"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Motif et référence de bordereau</label>
              <input
                type="text"
                required
                value={repReason}
                onChange={(e) => setRepReason(e.target.value)}
                placeholder="Ex. Réapprovisionnement trésorerie centrale bordereau #412"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 bg-[#0f4c81] hover:bg-[#0c2340] text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              Valider le mouvement de trésorerie
            </button>
          </form>
        </div>
      )}

      {/* Append-only Cash Movements */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Journal des mouvements de caisse (immuable)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Référence</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Motif</th>
                <th className="py-3 px-4 text-right">Montant</th>
                <th className="py-3 px-4 text-right">Solde après</th>
                <th className="py-3 px-5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agencyMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    Aucun mouvement enregistré sur cette agence.
                  </td>
                </tr>
              ) : (
                agencyMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-mono text-xs text-slate-900 whitespace-nowrap">{m.reference}</td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">{m.type}</td>
                    <td className="py-3 px-4 text-slate-600">{m.reason}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-900">
                      {formatXAF(m.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-600">
                      {formatXAF(m.balanceAfter)}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(m.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
