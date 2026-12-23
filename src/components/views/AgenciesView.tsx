import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { CHAD_PROVINCES } from '../../constants/chad';
import { formatXAF } from '../../lib/crypto';
import { createAgency, toggleAgencyStatus } from '../../services/firestoreService';
import type { Agency, UserProfile } from '../../types/models';

interface AgenciesViewProps {
  user: UserProfile;
  agencies: Agency[];
  onRefresh: () => Promise<void>;
}

export function AgenciesView({ user, agencies, onRefresh }: AgenciesViewProps) {
  const isAdmin = user.role === 'ADMIN';
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [province, setProvince] = useState('Moyen-Chari');
  const [city, setCity] = useState('Sarh');
  const [address, setAddress] = useState('');
  const [managerName, setManagerName] = useState('');
  const [phone, setPhone] = useState('+235 66 ');
  const [dailyLimit, setDailyLimit] = useState('10000000');
  const [cashBalance, setCashBalance] = useState('3000000');
  const [alertThreshold, setAlertThreshold] = useState('1000000');
  const [openingHours, setOpeningHours] = useState('08h00 – 18h00');

  const coveredProvinces = new Set(agencies.map((a) => a.province));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await createAgency(user, {
        code,
        name,
        province,
        city,
        address,
        managerName,
        phone,
        status: 'ACTIVE',
        dailyLimit: Number(dailyLimit) || 0,
        cashBalance: Number(cashBalance) || 0,
        alertThreshold: Number(alertThreshold) || 0,
        openingHours,
      });
      setMsg(`Agence ${code.toUpperCase()} ajoutée au réseau national.`);
      setShowForm(false);
      setCode('');
      setName('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création d’agence refusée.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(a: Agency) {
    setBusy(true);
    setError('');
    try {
      await toggleAgencyStatus(user, a);
      setMsg(`Statut de ${a.code} mis à jour.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Agences &amp; 23 provinces</h1>
          <p className="mt-1 text-sm text-slate-600">
            Réseau pilote (N&apos;Djaména, Moundou, Abéché) et déploiement progressif sur l&apos;ensemble du territoire.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0c2340] hover:bg-[#133159] text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouvelle agence
          </button>
        )}
      </div>

      {error && <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
      {msg && <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{msg}</div>}

      {showForm && isAdmin && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Créer une agence ou point de service</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code agence</label>
              <input type="text" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex. FAY-001" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nom de l&apos;agence</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Agence Régionale Faya-Largeau" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Province</label>
              <select
                value={province}
                onChange={(e) => {
                  setProvince(e.target.value);
                  const found = CHAD_PROVINCES.find((p) => p.name === e.target.value);
                  if (found) setCity(found.capital);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Responsable</label>
              <input type="text" value={managerName} onChange={(e) => setManagerName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Solde initial (FCFA)</label>
              <input type="number" required min={0} value={cashBalance} onChange={(e) => setCashBalance(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plafond journalier (FCFA)</label>
              <input type="number" required min={0} value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Seuil alerte (FCFA)</label>
              <input type="number" required min={0} value={alertThreshold} onChange={(e) => setAlertThreshold(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Adresse</label>
              <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Horaires</label>
              <input type="text" value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">
              Annuler
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#0c2340] text-white rounded-lg cursor-pointer">
              Enregistrer l&apos;agence
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Code</th>
                <th className="py-3 px-4">Agence</th>
                <th className="py-3 px-4">Province / Ville</th>
                <th className="py-3 px-4">Responsable</th>
                <th className="py-3 px-4 text-right">Solde caisse</th>
                <th className="py-3 px-4 text-right">Plafond / jour</th>
                <th className="py-3 px-4">Statut</th>
                {isAdmin && <th className="py-3 px-5">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agencies.map((a) => {
                const isLow = a.cashBalance <= a.alertThreshold;
                return (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">{a.code}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500">{a.openingHours || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{a.province} · {a.city}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{a.managerName || '—'}</td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${isLow ? 'text-red-700 font-semibold' : 'text-slate-900'}`}>
                      {formatXAF(a.cashBalance)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatXAF(a.dailyLimit)}
                    </td>
                    <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${a.status === 'SUSPENDED' ? 'text-red-700' : a.status === 'PILOT' ? 'text-blue-700' : 'text-emerald-700'}`}>
                      {a.status === 'PILOT' ? 'Pilote' : a.status === 'ACTIVE' ? 'Active' : 'Suspendue'}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-5 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggle(a)}
                          className="text-xs font-medium text-[#0f4c81] hover:underline cursor-pointer"
                        >
                          {a.status === 'SUSPENDED' ? 'Réactiver' : 'Suspendre'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Coverage overview across all 23 provinces */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Couverture territoriale ({coveredProvinces.size} / 23 provinces actives)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2.5 text-xs">
          {CHAD_PROVINCES.map((p) => {
            const active = coveredProvinces.has(p.name);
            return (
              <div key={p.code} className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-800 font-medium">{p.name}</span>
                <span className={active ? (p.pilot ? 'text-blue-700 font-medium' : 'text-emerald-700 font-medium') : 'text-slate-400'}>
                  {active ? (p.pilot ? 'Pilote' : 'Active') : p.capital}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
