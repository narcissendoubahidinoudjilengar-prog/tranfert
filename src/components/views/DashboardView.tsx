import React from 'react';
import { ArrowDownLeft, ArrowUpRight, AlertTriangle, Landmark, Plus } from 'lucide-react';
import { formatDateTime, formatXAF } from '../../lib/crypto';
import { TRANSFER_STATUS_LABELS } from '../../constants/chad';
import type { Agency, IncidentRecord, TransferRecord, UserProfile } from '../../types/models';

interface DashboardViewProps {
  user: UserProfile;
  agencies: Agency[];
  transfers: TransferRecord[];
  incidents: IncidentRecord[];
  onNavigate: (tab: string, subAction?: string) => void;
}

const STATUS_TEXT_CLASS: Record<string, string> = {
  DISPONIBLE: 'text-blue-700',
  PAYE: 'text-emerald-700',
  EN_ATTENTE_VALIDATION: 'text-amber-700',
  BLOQUE: 'text-red-700',
  ANNULE: 'text-slate-500',
  EXPIRE: 'text-slate-500',
  REMBOURSE: 'text-purple-700',
  BROUILLON: 'text-slate-600',
};

export function DashboardView({ user, agencies, transfers, incidents, onNavigate }: DashboardViewProps) {
  const isStaff = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
  const totalVolume = transfers
    .filter((t) => !['ANNULE', 'REMBOURSE'].includes(t.status))
    .reduce((acc, t) => acc + t.amount, 0);
  const totalFees = transfers
    .filter((t) => !['ANNULE', 'REMBOURSE'].includes(t.status))
    .reduce((acc, t) => acc + t.fee, 0);
  const availableCount = transfers.filter((t) => t.status === 'DISPONIBLE').length;
  const pendingCount = transfers.filter((t) => t.status === 'EN_ATTENTE_VALIDATION').length;
  const totalLiquidity = agencies.reduce((acc, a) => acc + a.cashBalance, 0);
  const lowLiquidityAgencies = agencies.filter((a) => a.cashBalance <= a.alertThreshold);
  const openIncidents = incidents.filter((i) => i.status === 'OUVERT' || i.status === 'EN_COURS').length;

  const myAgency = agencies.find((a) => a.id === user.agencyId);

  return (
    <div className="space-y-8">
      {/* Header row with focal visual context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {myAgency ? `${myAgency.code} · ${myAgency.name}` : user.province}
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight text-balance">
              Bonjour, {user.fullName}
            </h1>
            <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
              Supervisez vos envois et retraits nationaux en francs CFA (XAF), suivez la
              trésorerie des agences et contrôlez chaque opération avec une traçabilité intégrale.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('transfers', 'SEND')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#0c2340] hover:bg-[#133159] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
              Nouvel envoi
            </button>
            {isStaff && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('transfers', 'PAYOUT')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  Retrait sécurisé
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('cash')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Landmark className="w-4 h-4" />
                  Gérer la caisse
                </button>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 relative rounded-xl overflow-hidden border border-slate-200 min-h-[180px]">
          <img
            src="/src/assets/images/chad_agency_desk_1798040899099.jpg"
            alt="Guichet moderne d'agence de transfert au Tchad"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08172b]/85 via-[#08172b]/30 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-5 text-white">
            <p className="text-xs text-slate-200">Compte vérifié</p>
            <p className="font-mono text-sm font-semibold mt-0.5">{user.accountNumber}</p>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Volume des transferts</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatXAF(totalVolume)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">{transfers.length} opérations enregistrées</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Commissions / Frais bruts</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatXAF(totalFees)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Barème national XAF</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">En attente de retrait</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {availableCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {pendingCount > 0 ? `${pendingCount} à valider` : 'Aucune validation bloquante'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {isStaff ? 'Liquidité totale réseau' : 'Incidents ouverts'}
          </p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {isStaff ? formatXAF(totalLiquidity) : openIncidents}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {isStaff
              ? `${agencies.length} agences · ${lowLiquidityAgencies.length} alerte${lowLiquidityAgencies.length > 1 ? 's' : ''}`
              : 'Suivi réclamations'}
          </p>
        </div>
      </div>

      {/* Operational Alerts (if any) */}
      {isStaff && (lowLiquidityAgencies.length > 0 || openIncidents > 0 || pendingCount > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-950 space-y-1">
              <p className="font-semibold">Points de vigilance opérationnels</p>
              <p className="text-xs text-amber-900">
                {lowLiquidityAgencies.length > 0 &&
                  `Liquidité basse : ${lowLiquidityAgencies.map((a) => `${a.name} (${formatXAF(a.cashBalance)})`).join(', ')}. `}
                {pendingCount > 0 && `${pendingCount} transfert(s) nécessitent une validation hiérarchique. `}
                {openIncidents > 0 && `${openIncidents} incident(s) / alerte(s) en cours de traitement.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(lowLiquidityAgencies.length > 0 ? 'cash' : 'incidents')}
            className="text-xs font-semibold text-amber-900 underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Examiner
          </button>
        </div>
      )}

      {/* Recent Transfers Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Derniers transferts</h2>
          <button
            type="button"
            onClick={() => onNavigate('transfers', 'LIST')}
            className="text-xs font-medium text-[#0f4c81] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Voir tout l&apos;historique
          </button>
        </div>

        {transfers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">Aucun transfert enregistré pour le moment.</p>
            <button
              type="button"
              onClick={() => onNavigate('transfers', 'SEND')}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0c2340] text-white rounded-lg hover:bg-[#133159] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Effectuer un premier transfert
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Référence</th>
                  <th className="py-3 px-4">Expéditeur</th>
                  <th className="py-3 px-4">Bénéficiaire</th>
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-6">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.slice(0, 8).map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {t.reference}
                    </td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{t.senderName}</td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{t.receiverName}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {t.receiverCity} · {t.receiverProvince}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {formatXAF(t.amount)}
                    </td>
                    <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${STATUS_TEXT_CLASS[t.status] || 'text-slate-700'}`}>
                      {TRANSFER_STATUS_LABELS[t.status] || t.status}
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
