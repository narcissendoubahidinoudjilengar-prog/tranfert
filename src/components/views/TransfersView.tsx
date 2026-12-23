import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, Printer, Search, ShieldAlert } from 'lucide-react';
import { CHAD_PROVINCES, TRANSFER_FEE_BRACKETS, TRANSFER_STATUS_LABELS, calculateTransferFee } from '../../constants/chad';
import { exportRowsToCsv, formatDateTime, formatXAF } from '../../lib/crypto';
import {
  createTransferAtomic,
  executePayoutAtomic,
  transitionTransferStatus,
} from '../../services/firestoreService';
import type {
  Agency,
  ClientRecord,
  PlatformSettings,
  TransferRecord,
  TransferStatus,
  UserProfile,
} from '../../types/models';

interface TransfersViewProps {
  user: UserProfile;
  agencies: Agency[];
  clients: ClientRecord[];
  transfers: TransferRecord[];
  settings: PlatformSettings;
  initialSubTab?: string;
  onRefresh: () => Promise<void>;
}

type SubTab = 'LIST' | 'SEND' | 'PAYOUT';

const STATUS_STYLE: Record<string, string> = {
  DISPONIBLE: 'text-blue-700',
  PAYE: 'text-emerald-700',
  EN_ATTENTE_VALIDATION: 'text-amber-700',
  BLOQUE: 'text-red-700',
  ANNULE: 'text-slate-500',
  EXPIRE: 'text-slate-500',
  REMBOURSE: 'text-purple-700',
  BROUILLON: 'text-slate-600',
};

export function TransfersView({
  user,
  agencies,
  clients,
  transfers,
  settings,
  initialSubTab,
  onRefresh,
}: TransfersViewProps) {
  const isStaff = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
  const isManager = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER'].includes(user.role);

  const [subTab, setSubTab] = useState<SubTab>(
    initialSubTab === 'SEND' || initialSubTab === 'PAYOUT' ? initialSubTab : 'LIST',
  );
  useEffect(() => {
    if (initialSubTab === 'SEND' || initialSubTab === 'PAYOUT' || initialSubTab === 'LIST') {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TransferStatus>('ALL');

  // Send form state
  const [selectedClientId, setSelectedClientId] = useState('');
  const [senderName, setSenderName] = useState(user.role === 'CLIENT' ? user.fullName : '');
  const [senderPhone, setSenderPhone] = useState(user.role === 'CLIENT' ? user.phone : '+235 66 ');
  const [senderIdNumber, setSenderIdNumber] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('+235 66 ');
  const [receiverProvince, setReceiverProvince] = useState('Logone Occidental');
  const [receiverCity, setReceiverCity] = useState('Moundou');
  const [originAgencyId, setOriginAgencyId] = useState(user.agencyId || agencies[0]?.id || '');
  const [destinationAgencyId, setDestinationAgencyId] = useState('');
  const [amountInput, setAmountInput] = useState('50000');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [receipt, setReceipt] = useState<{
    reference: string;
    withdrawalCode: string;
    senderName: string;
    receiverName: string;
    receiverPhone: string;
    receiverProvince: string;
    receiverCity: string;
    amount: number;
    fee: number;
    totalCharged: number;
    status: TransferStatus;
  } | null>(null);

  // Payout state
  const [payoutSearch, setPayoutSearch] = useState('');
  const [payoutAgencyId, setPayoutAgencyId] = useState(user.agencyId || agencies[0]?.id || '');
  const [payoutCode, setPayoutCode] = useState('');
  const [payoutTarget, setPayoutTarget] = useState<TransferRecord | null>(null);
  const [payoutFeedback, setPayoutFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Selected transfer action modal / inline panel
  const [actionTransfer, setActionTransfer] = useState<TransferRecord | null>(null);
  const [actionReason, setActionReason] = useState('');

  const amountNum = Number(amountInput) || 0;
  const computedFee = calculateTransferFee(amountNum);
  const totalCharged = amountNum + computedFee;

  const filteredTransfers = transfers.filter((t) => {
    const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      t.reference.toLowerCase().includes(q) ||
      t.senderName.toLowerCase().includes(q) ||
      t.receiverName.toLowerCase().includes(q) ||
      t.receiverPhone.toLowerCase().includes(q) ||
      t.receiverProvince.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  function handleSelectClient(clientId: string) {
    setSelectedClientId(clientId);
    const c = clients.find((x) => x.id === clientId);
    if (c) {
      setSenderName(c.fullName);
      setSenderPhone(c.phone);
      setSenderIdNumber(c.idNumber);
    }
  }

  async function handleSendSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const origin = agencies.find((a) => a.id === originAgencyId) || agencies[0];
    if (!origin) {
      setError('Aucune agence active disponible. Veuillez d’abord configurer une agence.');
      return;
    }
    if (amountNum < settings.minTransfer || amountNum > settings.maxTransfer) {
      setError(`Montant hors limites (${formatXAF(settings.minTransfer)} – ${formatXAF(settings.maxTransfer)}).`);
      return;
    }

    setBusy(true);
    try {
      const res = await createTransferAtomic({
        user,
        settings,
        originAgency: origin,
        destinationAgencyId: destinationAgencyId || undefined,
        senderClientId: selectedClientId || undefined,
        senderName,
        senderPhone,
        senderIdNumber,
        receiverName,
        receiverPhone,
        receiverCity,
        receiverProvince,
        amount: amountNum,
        note,
      });
      setReceipt({
        reference: res.reference,
        withdrawalCode: res.withdrawalCode,
        senderName,
        receiverName,
        receiverPhone,
        receiverProvince,
        receiverCity,
        amount: amountNum,
        fee: res.fee,
        totalCharged: res.totalCharged,
        status: res.status,
      });
      setSuccessMsg(`Transfert ${res.reference} enregistré avec succès.`);
      setReceiverName('');
      setNote('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création du transfert.');
    } finally {
      setBusy(false);
    }
  }

  function handleFindForPayout(e: React.FormEvent) {
    e.preventDefault();
    setPayoutFeedback(null);
    const ref = payoutSearch.trim().toUpperCase();
    const found = transfers.find((t) => t.reference.toUpperCase() === ref || t.receiverPhone.replace(/\s+/g, '') === ref.replace(/\s+/g, ''));
    if (!found) {
      setPayoutTarget(null);
      setPayoutFeedback({ ok: false, msg: 'Aucun transfert correspondant à cette référence ou ce numéro.' });
      return;
    }
    setPayoutTarget(found);
  }

  async function handleConfirmPayout(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutTarget) return;
    setBusy(true);
    setPayoutFeedback(null);
    try {
      const res = await executePayoutAtomic({
        user,
        transferId: payoutTarget.id,
        payoutAgencyId,
        enteredCode: payoutCode,
      });
      setPayoutFeedback({ ok: res.ok, msg: res.message });
      if (res.ok) {
        setPayoutCode('');
      }
      await onRefresh();
      const updated = transfers.find((t) => t.id === payoutTarget.id);
      if (updated) setPayoutTarget({ ...updated, status: res.ok ? 'PAYE' : updated.status });
    } catch (err) {
      setPayoutFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Échec du contrôle de paiement.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusAction(nextStatus: TransferStatus) {
    if (!actionTransfer) return;
    setBusy(true);
    setError('');
    try {
      await transitionTransferStatus({
        user,
        transfer: actionTransfer,
        nextStatus,
        reason: actionReason.trim() || `Transition vers ${nextStatus}`,
      });
      setSuccessMsg(`Transfert ${actionTransfer.reference} mis à jour : ${TRANSFER_STATUS_LABELS[nextStatus]}.`);
      setActionTransfer(null);
      setActionReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    } finally {
      setBusy(false);
    }
  }

  function handleExportCsv() {
    exportRowsToCsv(
      `tchadtransfert-operations-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Référence', 'Expéditeur', 'Tél. Exp.', 'Bénéficiaire', 'Tél. Bén.', 'Province', 'Montant XAF', 'Frais XAF', 'Total XAF', 'Statut'],
      filteredTransfers.map((t) => [
        t.reference,
        t.senderName,
        t.senderPhone,
        t.receiverName,
        t.receiverPhone,
        t.receiverProvince,
        t.amount,
        t.fee,
        t.totalCharged,
        TRANSFER_STATUS_LABELS[t.status] || t.status,
      ]),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Transferts nationaux</h1>
          <p className="mt-1 text-sm text-slate-600">
            Envoi, contrôle de code unique, prévention des doubles paiements et reçus en XAF.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('LIST')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              subTab === 'LIST' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Historique
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('SEND');
              setReceipt(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              subTab === 'SEND' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Nouvel envoi
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setSubTab('PAYOUT')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                subTab === 'PAYOUT' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Retrait sécurisé
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      )}
      {successMsg && (
        <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {successMsg}
        </div>
      )}

      {/* LIST SUBTAB */}
      {subTab === 'LIST' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par référence, nom, téléphone ou province…"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TransferStatus)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Tous les statuts</option>
                {Object.entries(TRANSFER_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Référence</th>
                  <th className="py-3 px-4">Expéditeur</th>
                  <th className="py-3 px-4">Bénéficiaire</th>
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-4 text-right">Frais</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      Aucun transfert ne correspond à vos critères.
                    </td>
                  </tr>
                ) : (
                  filteredTransfers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {t.reference}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-900">{t.senderName}</p>
                        <p className="text-xs text-slate-500 font-mono">{t.senderPhone}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-900">{t.receiverName}</p>
                        <p className="text-xs text-slate-500 font-mono">{t.receiverPhone}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {t.receiverCity} · {t.receiverProvince}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatXAF(t.amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatXAF(t.fee)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[t.status] || ''}`}>
                        {TRANSFER_STATUS_LABELS[t.status] || t.status}
                      </td>
                      <td className="py-3 px-5 whitespace-nowrap">
                        {isStaff && t.status === 'DISPONIBLE' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutTarget(t);
                              setPayoutSearch(t.reference);
                              setPayoutFeedback(null);
                              setSubTab('PAYOUT');
                            }}
                            className="text-xs font-medium text-[#0f4c81] hover:underline mr-3 cursor-pointer"
                          >
                            Payer
                          </button>
                        )}
                        {isManager && !['PAYE', 'REMBOURSE'].includes(t.status) && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTransfer(t);
                              setActionReason('');
                            }}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                          >
                            Gérer
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {actionTransfer && (
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">
                  Gestion du transfert <span className="font-mono">{actionTransfer.reference}</span> (
                  {TRANSFER_STATUS_LABELS[actionTransfer.status]})
                </p>
                <button
                  type="button"
                  onClick={() => setActionTransfer(null)}
                  className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Fermer
                </button>
              </div>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Motif / justification obligatoire pour la piste d’audit…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
              <div className="flex flex-wrap gap-2">
                {['EN_ATTENTE_VALIDATION', 'BLOQUE', 'BROUILLON'].includes(actionTransfer.status) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStatusAction('DISPONIBLE')}
                    className="px-3.5 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                  >
                    Valider &amp; Rendre disponible
                  </button>
                )}
                {actionTransfer.status === 'DISPONIBLE' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStatusAction('BLOQUE')}
                    className="px-3.5 py-2 text-xs font-medium bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
                  >
                    Bloquer par précaution
                  </button>
                )}
                {['DISPONIBLE', 'EN_ATTENTE_VALIDATION', 'BLOQUE'].includes(actionTransfer.status) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStatusAction('ANNULE')}
                    className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Annuler
                  </button>
                )}
                {['ANNULE', 'EXPIRE', 'BLOQUE'].includes(actionTransfer.status) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStatusAction('REMBOURSE')}
                    className="px-3.5 py-2 text-xs font-medium bg-[#0c2340] text-white rounded-lg hover:bg-[#133159] cursor-pointer"
                  >
                    Rembourser l&apos;expéditeur
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SEND SUBTAB */}
      {subTab === 'SEND' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            {receipt ? (
              <div className="space-y-6">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">Reçu officiel d&apos;émission</h2>
                    <p className="text-sm text-slate-600">
                      Statut : <span className="font-medium text-slate-900">{TRANSFER_STATUS_LABELS[receipt.status]}</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-5">
                  <div>
                    <p className="text-xs text-slate-500">Référence publique unique</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 mt-1">{receipt.reference}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Code de retrait à usage unique</p>
                    <div className="flex items-center gap-3 mt-1">
                      <p className="font-mono text-xl font-semibold text-[#0c2340] tracking-widest">
                        {receipt.withdrawalCode}
                      </p>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(receipt.withdrawalCode)}
                        className="text-xs font-medium text-[#0f4c81] hover:underline inline-flex items-center gap-1 cursor-pointer no-print"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copier
                      </button>
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-y-3 gap-x-6 text-sm border-t border-slate-200 pt-5">
                  <dt className="text-slate-500">Expéditeur</dt>
                  <dd className="font-medium text-slate-900 text-right">{receipt.senderName}</dd>
                  <dt className="text-slate-500">Bénéficiaire</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {receipt.receiverName} ({receipt.receiverPhone})
                  </dd>
                  <dt className="text-slate-500">Destination</dt>
                  <dd className="text-slate-900 text-right">
                    {receipt.receiverCity} · {receipt.receiverProvince}
                  </dd>
                  <dt className="text-slate-500">Montant envoyé</dt>
                  <dd className="font-mono font-medium text-slate-900 text-right tabular-nums">
                    {formatXAF(receipt.amount)}
                  </dd>
                  <dt className="text-slate-500">Frais appliqués</dt>
                  <dd className="font-mono text-slate-700 text-right tabular-nums">
                    {formatXAF(receipt.fee)}
                  </dd>
                  <dt className="font-semibold text-slate-900 pt-2 border-t border-slate-200">Total encaissé</dt>
                  <dd className="font-mono font-semibold text-slate-900 text-right tabular-nums pt-2 border-t border-slate-200">
                    {formatXAF(receipt.totalCharged)}
                  </dd>
                </dl>

                <div className="flex flex-wrap gap-3 pt-2 no-print">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" /> Imprimer le reçu
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="px-4 py-2 text-sm font-medium bg-[#0c2340] text-white rounded-lg hover:bg-[#133159] cursor-pointer"
                  >
                    Nouvel envoi
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendSubmit} className="space-y-5">
                <h2 className="text-lg font-semibold text-slate-900">Émettre un transfert national</h2>

                {clients.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Sélectionner un expéditeur KYC existant (optionnel)
                    </label>
                    <select
                      value={selectedClientId}
                      onChange={(e) => handleSelectClient(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Saisie manuelle</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} — {c.phone} ({c.kycStatus})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nom de l&apos;expéditeur</label>
                    <input
                      type="text"
                      required
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone expéditeur</label>
                    <input
                      type="tel"
                      required
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Pièce d&apos;identité expéditeur</label>
                    <input
                      type="text"
                      value={senderIdNumber}
                      onChange={(e) => setSenderIdNumber(e.target.value)}
                      placeholder="Ex. CNI / Passeport"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Agence d&apos;envoi</label>
                    <select
                      value={originAgencyId}
                      onChange={(e) => setOriginAgencyId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {agencies.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nom du bénéficiaire</label>
                    <input
                      type="text"
                      required
                      value={receiverName}
                      onChange={(e) => setReceiverName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone bénéficiaire (+235)</label>
                    <input
                      type="tel"
                      required
                      value={receiverPhone}
                      onChange={(e) => setReceiverPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Province de destination</label>
                    <select
                      value={receiverProvince}
                      onChange={(e) => {
                        setReceiverProvince(e.target.value);
                        const found = CHAD_PROVINCES.find((p) => p.name === e.target.value);
                        if (found) setReceiverCity(found.capital);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {CHAD_PROVINCES.map((p) => (
                        <option key={p.code} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Ville / Localité</label>
                    <input
                      type="text"
                      required
                      value={receiverCity}
                      onChange={(e) => setReceiverCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Agence cible (optionnel)</label>
                    <select
                      value={destinationAgencyId}
                      onChange={(e) => setDestinationAgencyId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Tout point autorisé</option>
                      {agencies.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} — {a.city}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Montant à envoyer (FCFA)</label>
                    <input
                      type="number"
                      min={settings.minTransfer}
                      max={settings.maxTransfer}
                      required
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full px-3 py-2 text-base font-mono font-semibold border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Motif (optionnel)</label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ex. Soutien familial, commerce…"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 px-4 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Enregistrement atomique…' : `Confirmer et émettre (${formatXAF(totalCharged)})`}
                </button>
              </form>
            )}
          </div>

          {/* Right Tarification Summary */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Récapitulatif transparent</h3>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Montant principal</dt>
                  <dd className="font-mono font-medium tabular-nums">{formatXAF(amountNum)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Frais de service</dt>
                  <dd className="font-mono tabular-nums">{formatXAF(computedFee)}</dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-900">
                  <dt>Total à encaisser</dt>
                  <dd className="font-mono tabular-nums">{formatXAF(totalCharged)}</dd>
                </div>
              </dl>
              {amountNum >= settings.approvalThreshold && !['ADMIN', 'FINANCE', 'BRANCH_MANAGER'].includes(user.role) && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Ce montant dépasse le seuil d&apos;habilitation ({formatXAF(settings.approvalThreshold)}). Il
                  sera placé en attente de validation hiérarchique.
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-xs font-semibold text-slate-900 mb-3">Grille tarifaire (XAF)</h3>
              <div className="space-y-1.5 text-xs">
                {TRANSFER_FEE_BRACKETS.map((b) => (
                  <div key={b.label} className="flex justify-between gap-2 text-slate-600">
                    <span>{b.label}</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {'rate' in b && b.rate ? `${(b.rate * 100).toFixed(1)} %` : formatXAF(b.fee)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* PAYOUT SUBTAB (anti-double-pay enforced atomically) */}
      {subTab === 'PAYOUT' && isStaff && (
        <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Retrait sécurisé à code unique</h2>
            <p className="mt-1 text-sm text-slate-600">
              Règle impérative : une transaction ne peut être payée qu&apos;une seule fois. Le contrôle
              de liquidité et de statut est exécuté de manière atomique.
            </p>
          </div>

          <form onSubmit={handleFindForPayout} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={payoutSearch}
              onChange={(e) => setPayoutSearch(e.target.value)}
              placeholder="Référence (ex. TT-2026-A1B2C3) ou tél. bénéficiaire"
              className="flex-1 px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rechercher
            </button>
          </form>

          {payoutFeedback && (
            <div
              className={`p-3.5 text-sm border rounded-lg flex items-start gap-2.5 ${
                payoutFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {payoutFeedback.ok ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <span>{payoutFeedback.msg}</span>
            </div>
          )}

          {payoutTarget && (
            <form onSubmit={handleConfirmPayout} className="pt-5 border-t border-slate-200 space-y-5">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Référence</p>
                  <p className="font-mono font-semibold text-slate-900">{payoutTarget.reference}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Statut actuel</p>
                  <p className={`font-semibold ${STATUS_STYLE[payoutTarget.status] || 'text-slate-900'}`}>
                    {TRANSFER_STATUS_LABELS[payoutTarget.status] || payoutTarget.status}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Bénéficiaire</p>
                  <p className="font-medium text-slate-900">{payoutTarget.receiverName}</p>
                  <p className="text-xs font-mono text-slate-600">{payoutTarget.receiverPhone}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Montant à décaisser</p>
                  <p className="font-mono text-lg font-semibold text-[#0c2340] tabular-nums">
                    {formatXAF(payoutTarget.amount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Tentatives de code</p>
                  <p className="font-mono text-slate-800 tabular-nums">
                    {payoutTarget.payoutAttempts} / {payoutTarget.maxPayoutAttempts}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Expire le</p>
                  <p className="text-xs text-slate-800 tabular-nums">{formatDateTime(payoutTarget.expiresAt)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Agence de paiement</label>
                  <select
                    value={payoutAgencyId}
                    onChange={(e) => setPayoutAgencyId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — Caisse : {formatXAF(a.cashBalance)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Code de retrait (indice : {payoutTarget.payoutCodeHint})
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={payoutCode}
                    onChange={(e) => setPayoutCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 chiffres"
                    className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || payoutTarget.status !== 'DISPONIBLE' || payoutCode.length !== 6}
                className="w-full py-3 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
              >
                {busy
                  ? 'Contrôle atomique en cours…'
                  : payoutTarget.status === 'PAYE'
                    ? 'Déjà payé — décaissement verrouillé'
                    : `Valider et décaisser ${formatXAF(payoutTarget.amount)}`}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
