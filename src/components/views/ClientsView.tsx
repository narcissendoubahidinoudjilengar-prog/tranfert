import React, { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { CHAD_PROVINCES } from '../../constants/chad';
import { createClientRecord, updateClientKycStatus } from '../../services/firestoreService';
import type { ClientRecord, KycIdType, KycStatus, RiskLevel, UserProfile } from '../../types/models';

interface ClientsViewProps {
  user: UserProfile;
  clients: ClientRecord[];
  onRefresh: () => Promise<void>;
}

const KYC_STATUS_STYLE: Record<KycStatus, string> = {
  VERIFIE: 'text-emerald-700',
  EN_ATTENTE: 'text-amber-700',
  ALERTE: 'text-red-700',
  REJETE: 'text-slate-500',
};

const KYC_LABELS: Record<KycStatus, string> = {
  VERIFIE: 'Vérifié',
  EN_ATTENTE: 'En attente',
  ALERTE: 'Alerte conformité',
  REJETE: 'Rejeté',
};

export function ClientsView({ user, clients, onRefresh }: ClientsViewProps) {
  const isStaff = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+235 66 ');
  const [email, setEmail] = useState('');
  const [idType, setIdType] = useState<KycIdType>('CNI');
  const [idNumber, setIdNumber] = useState('');
  const [idExpiry, setIdExpiry] = useState('');
  const [province, setProvince] = useState("N'Djaména");
  const [city, setCity] = useState("N'Djaména");
  const [address, setAddress] = useState('');
  const [kycStatus, setKycStatus] = useState<KycStatus>(isStaff ? 'VERIFIE' : 'EN_ATTENTE');
  const [riskLevel, setRiskLevel] = useState<RiskLevel>('FAIBLE');
  const [notes, setNotes] = useState('');

  const filtered = clients.filter((c) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      c.fullName.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.idNumber.toLowerCase().includes(q) ||
      c.province.toLowerCase().includes(q)
    );
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setBusy(true);
    try {
      await createClientRecord(user, {
        fullName,
        phone,
        email,
        idType,
        idNumber,
        idExpiry,
        province,
        city,
        address,
        kycStatus,
        riskLevel,
        notes,
      });
      setMsg(`Fiche KYC de ${fullName} enregistrée.`);
      setShowForm(false);
      setFullName('');
      setIdNumber('');
      setEmail('');
      setAddress('');
      setNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création de la fiche client.');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickStatus(c: ClientRecord, nextStatus: KycStatus, nextRisk: RiskLevel) {
    setBusy(true);
    try {
      await updateClientKycStatus(user, c.id, nextStatus, nextRisk);
      setMsg(`Statut KYC mis à jour pour ${c.fullName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Clients &amp; KYC</h1>
          <p className="mt-1 text-sm text-slate-600">
            Collecte des pièces justificatives, contrôle d&apos;identité et suivi du niveau de risque LBC/FT.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0c2340] hover:bg-[#133159] text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nouvelle fiche KYC
        </button>
      </div>

      {error && <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
      {msg && <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{msg}</div>}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Créer une fiche client</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nom complet</label>
              <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
              <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">E-mail (optionnel)</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Type de pièce</label>
              <select value={idType} onChange={(e) => setIdType(e.target.value as KycIdType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="CNI">Carte Nationale d&apos;Identité</option>
                <option value="PASSEPORT">Passeport</option>
                <option value="PERMIS">Permis de conduire</option>
                <option value="CARTE_CONSULAIRE">Carte consulaire</option>
                <option value="ATTESTATION">Attestation d&apos;identité</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Numéro de pièce</label>
              <input type="text" required value={idNumber} onChange={(e) => setIdNumber(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date d&apos;expiration</label>
              <input type="date" value={idExpiry} onChange={(e) => setIdExpiry(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Province</label>
              <select value={province} onChange={(e) => setProvince(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {CHAD_PROVINCES.map((p) => (
                  <option key={p.code} value={p.name}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ville</label>
              <input type="text" required value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Statut KYC</label>
              <select disabled={!isStaff} value={kycStatus} onChange={(e) => setKycStatus(e.target.value as KycStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100">
                <option value="VERIFIE">Vérifié</option>
                <option value="EN_ATTENTE">En attente</option>
                <option value="ALERTE">Alerte conformité</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Niveau de risque</label>
              <select value={riskLevel} onChange={(e) => setRiskLevel(e.target.value as RiskLevel)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="FAIBLE">Faible</option>
                <option value="MOYEN">Moyen</option>
                <option value="ELEVE">Élevé</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
              Annuler
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#0c2340] text-white rounded-lg hover:bg-[#133159] cursor-pointer">
              {busy ? 'Enregistrement…' : 'Enregistrer la fiche KYC'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, téléphone, n° pièce ou province…"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Client</th>
                <th className="py-3 px-4">Pièce d&apos;identité</th>
                <th className="py-3 px-4">Localisation</th>
                <th className="py-3 px-4">Statut KYC</th>
                <th className="py-3 px-4">Risque</th>
                {isStaff && <th className="py-3 px-5">Contrôle</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    Aucune fiche client enregistrée.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{c.fullName}</p>
                      <p className="text-xs font-mono text-slate-500">{c.phone}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-800">{c.idType}</p>
                      <p className="text-xs font-mono text-slate-500">{c.idNumber}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {c.city} · {c.province}
                    </td>
                    <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${KYC_STATUS_STYLE[c.kycStatus]}`}>
                      {KYC_LABELS[c.kycStatus]}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">{c.riskLevel}</td>
                    {isStaff && (
                      <td className="py-3 px-5 whitespace-nowrap space-x-3">
                        {c.kycStatus !== 'VERIFIE' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickStatus(c, 'VERIFIE', 'FAIBLE')}
                            className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                          >
                            Vérifier
                          </button>
                        )}
                        {c.kycStatus !== 'ALERTE' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickStatus(c, 'ALERTE', 'ELEVE')}
                            className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                          >
                            Signaler
                          </button>
                        )}
                      </td>
                    )}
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
