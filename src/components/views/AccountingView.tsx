import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { exportRowsToCsv, formatDateTime, formatXAF } from '../../lib/crypto';
import type { AuditLog, LedgerEntry } from '../../types/models';

interface AccountingViewProps {
  ledgerEntries: LedgerEntry[];
  auditLogs: AuditLog[];
}

export function AccountingView({ ledgerEntries, auditLogs }: AccountingViewProps) {
  const [tab, setTab] = useState<'LEDGER' | 'AUDIT'>('LEDGER');

  const totalCommissions = ledgerEntries
    .filter((e) => e.entryType === 'COMMISSION')
    .reduce((acc, e) => acc + e.amount, 0);
  const totalEmissions = ledgerEntries
    .filter((e) => e.entryType === 'EMISSION')
    .reduce((acc, e) => acc + e.amount, 0);
  const totalPayments = ledgerEntries
    .filter((e) => e.entryType === 'PAIEMENT')
    .reduce((acc, e) => acc + e.amount, 0);

  function handleExportLedger() {
    exportRowsToCsv(
      `tchadtransfert-journal-comptable-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Référence', 'Type', 'Compte Débit', 'Compte Crédit', 'Montant XAF', 'Frais XAF', 'Description'],
      ledgerEntries.map((l) => [l.reference, l.entryType, l.debitAccount, l.creditAccount, l.amount, l.feeAmount, l.description]),
    );
  }

  function handleExportAudit() {
    exportRowsToCsv(
      `tchadtransfert-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Action', 'Entité', 'ID', 'Acteur', 'Rôle', 'Résumé'],
      auditLogs.map((a) => [a.action, a.entityType, a.entityId, a.actorEmail, a.actorRole, a.summary]),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Comptabilité &amp; piste d&apos;audit</h1>
          <p className="mt-1 text-sm text-slate-600">
            Grand livre en partie double, commissions agences et journal d&apos;audit append-only.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('LEDGER')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'LEDGER' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Écritures comptables
            </button>
            <button
              type="button"
              onClick={() => setTab('AUDIT')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'AUDIT' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Journal d&apos;audit
            </button>
          </div>
          <button
            type="button"
            onClick={tab === 'LEDGER' ? handleExportLedger : handleExportAudit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total émissions comptabilisées</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">{formatXAF(totalEmissions)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total décaissements</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">{formatXAF(totalPayments)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Commissions agences dues</p>
          <p className="mt-2 font-mono text-xl font-semibold text-emerald-700 tabular-nums">{formatXAF(totalCommissions)}</p>
        </div>
      </div>

      {tab === 'LEDGER' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Référence</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Débit</th>
                  <th className="py-3 px-4">Crédit</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      Aucune écriture comptable enregistrée.
                    </td>
                  </tr>
                ) : (
                  ledgerEntries.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono text-xs text-slate-900 whitespace-nowrap">{l.reference}</td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">{l.entryType}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{l.debitAccount}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{l.creditAccount}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatXAF(l.amount)}
                      </td>
                      <td className="py-3 px-5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(l.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Action</th>
                  <th className="py-3 px-4">Acteur</th>
                  <th className="py-3 px-4">Détail</th>
                  <th className="py-3 px-5">Horodatage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
                      Aucune entrée d&apos;audit disponible pour ce profil.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">{a.action}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {a.actorEmail} · {a.actorRole}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{a.summary}</td>
                      <td className="py-3 px-5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(a.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
