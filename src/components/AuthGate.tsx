import React, { useState } from 'react';
import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Copy, KeyRound, Lock, RefreshCw, ShieldCheck, Smartphone, Mail } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { normalizeIdentifier, sha256Hex } from '../lib/crypto';
import { CHAD_PROVINCES, INITIAL_AGENCIES_SEED, SECURITY_QUESTIONS } from '../constants/chad';
import {
  createVerifiedAccount,
  lookupRecoveryAccount,
  recoverAccountToCurrentAuth,
  type RecoveryRecord,
} from '../services/firestoreService';
import type { Agency, UserProfile } from '../types/models';

interface AuthGateProps {
  firebaseUser: FirebaseUser | null;
  agencies: Agency[];
  onAuthenticated: (profile: UserProfile) => void;
}

type AuthMode = 'CREATE' | 'RECOVER';
type RecoveryMethod = 'OTP_PIN' | 'RECOVERY_KEY_QA';

export function AuthGate({ firebaseUser, agencies, onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>('CREATE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Account Creation state
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [phone, setPhone] = useState('+235 66 ');
  const [province, setProvince] = useState("N'Djaména");
  const [city, setCity] = useState("N'Djaména");
  const [agencyId, setAgencyId] = useState(agencies[0]?.id || INITIAL_AGENCIES_SEED[0].id);
  const [requestedRole, setRequestedRole] = useState<'AGENT' | 'CLIENT'>('AGENT');
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');

  // OTP confirmation state (shared via Express /api/v1/auth/otp/*)
  const [otpChannel, setOtpChannel] = useState<'SMS' | 'EMAIL'>('SMS');
  const [challengeId, setChallengeId] = useState('');
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [issuedCodePreview, setIssuedCodePreview] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);

  // Recovery key reveal after account creation
  const [createdProfile, setCreatedProfile] = useState<UserProfile | null>(null);
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState('');
  const [keySavedAck, setKeySavedAck] = useState(false);

  // Account Recovery state
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [foundRecovery, setFoundRecovery] = useState<RecoveryRecord | null>(null);
  const [recoveryMethod, setRecoveryMethod] = useState<RecoveryMethod>('OTP_PIN');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [recoveryAnswerInput, setRecoveryAnswerInput] = useState('');

  const agencyOptions = agencies.length > 0 ? agencies : INITIAL_AGENCIES_SEED;

  async function handleGoogleSignIn() {
    setError('');
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion interrompue.';
      if (msg.includes('popup-closed-by-user')) {
        setError('La fenêtre de connexion a été fermée avant validation.');
      } else {
        setError(`Impossible de se connecter : ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(purpose: 'CREATE_ACCOUNT' | 'RECOVER_ACCOUNT', targetOverride?: string) {
    setError('');
    setInfo('');
    const target =
      targetOverride ||
      (otpChannel === 'EMAIL' ? firebaseUser?.email || '' : phone.trim());
    if (target.length < 5) {
      setError('Veuillez renseigner un numéro de téléphone tchadien ou une adresse e-mail valide.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: target,
          channel: otpChannel,
          purpose,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Envoi du code impossible.');
      setChallengeId(data.challengeId);
      setIssuedCodePreview(data.confirmationCode || '');
      setOtpCodeInput('');
      setOtpVerified(false);
      setInfo(`Code de confirmation à 6 chiffres envoyé par ${otpChannel} vers ${data.maskedTarget}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la demande de code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(): Promise<boolean> {
    if (!challengeId) {
      setError('Veuillez d’abord demander un code de confirmation.');
      return false;
    }
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, code: otpCodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Code de confirmation incorrect.');
      setOtpVerified(true);
      setInfo('Identité confirmée avec succès.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vérification impossible.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    setError('');

    if (fullName.trim().length < 2) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    if (phone.replace(/\s+/g, '').length < 8) {
      setError('Veuillez saisir un numéro de téléphone valide (ex. +235 66 12 34 56).');
      return;
    }
    if (!/^\d{6}$/.test(pin)) {
      setError('Le code PIN de sécurité doit comporter exactement 6 chiffres.');
      return;
    }
    if (pin !== pinConfirm) {
      setError('Les deux codes PIN ne correspondent pas.');
      return;
    }
    if (securityAnswer.trim().length < 2) {
      setError('Veuillez répondre à la question secrète de récupération.');
      return;
    }
    if (!otpVerified) {
      setError('Veuillez confirmer votre code de vérification à 6 chiffres avant d’activer votre compte.');
      return;
    }

    setBusy(true);
    try {
      const result = await createVerifiedAccount({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        fullName,
        phone,
        province,
        city,
        agencyId,
        requestedRole,
        pin,
        securityQuestion,
        securityAnswer,
      });
      setCreatedProfile(result.profile);
      setGeneratedRecoveryKey(result.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création du compte impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSearchOldAccount(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setFoundRecovery(null);
    setOtpVerified(false);
    setChallengeId('');
    setIssuedCodePreview('');

    if (recoveryIdentifier.trim().length < 5) {
      setError('Saisissez l’adresse e-mail ou le numéro de téléphone de votre ancien compte.');
      return;
    }

    setBusy(true);
    try {
      const rec = await lookupRecoveryAccount(recoveryIdentifier);
      if (!rec) {
        setError('Aucun ancien compte trouvé avec cet identifiant. Vérifiez la saisie ou créez un nouveau compte.');
        return;
      }
      setFoundRecovery(rec);
      setInfo(`Compte retrouvé : ${rec.accountNumber}. Veuillez confirmer votre identité ci-dessous.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recherche impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmRecovery(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email || !foundRecovery) return;
    setError('');

    setBusy(true);
    try {
      if (recoveryMethod === 'OTP_PIN') {
        if (!otpVerified) {
          throw new Error('Veuillez d’abord valider le code de confirmation à 6 chiffres.');
        }
        const pinHash = await sha256Hex(recoveryPin);
        if (pinHash !== foundRecovery.pinHash) {
          throw new Error('Code PIN de sécurité incorrect pour cet ancien compte.');
        }
      } else {
        const keyHash = await sha256Hex(recoveryKeyInput.trim().toUpperCase());
        if (keyHash !== foundRecovery.recoveryKeyHash) {
          throw new Error('Clé de récupération personnelle invalide.');
        }
        if (foundRecovery.securityAnswerHash) {
          const answerHash = await sha256Hex(normalizeIdentifier(recoveryAnswerInput));
          if (answerHash !== foundRecovery.securityAnswerHash) {
            throw new Error('Réponse à la question secrète incorrecte.');
          }
        }
      }

      const restored = await recoverAccountToCurrentAuth({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        recovery: foundRecovery,
      });
      onAuthenticated(restored);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Récupération impossible.');
    } finally {
      setBusy(false);
    }
  }

  function copyRecoveryKey() {
    navigator.clipboard?.writeText(generatedRecoveryKey).catch(() => undefined);
    setInfo('Clé de récupération copiée dans le presse-papiers.');
  }

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Institutional Visual Column */}
      <aside className="relative lg:col-span-5 bg-[#0c2340] text-white overflow-hidden min-h-[280px] lg:min-h-screen flex flex-col justify-between">
        <img
          src="/src/assets/images/chad_finance_auth_hero_1798040898612.jpg"
          alt="Siège moderne de services financiers à N'Djaména, Tchad"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08172b] via-[#0c2340]/75 to-[#0c2340]/60" />

        <div className="relative z-10 p-8 lg:p-12">
          <p className="text-xl font-bold tracking-tight">TchadTransfert</p>
        </div>

        <div className="relative z-10 p-8 lg:p-12 space-y-6">
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight leading-tight text-balance">
            Transferts nationaux sécurisés à travers les 23 provinces du Tchad
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed max-w-md">
            Envoi et retrait en francs CFA (XAF) avec frais transparents avant confirmation,
            code de retrait à usage unique, prévention atomique des doubles paiements et
            journal d&apos;audit intégral.
          </p>
          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-4 text-xs">
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">23</p>
              <p className="text-slate-300 mt-0.5">Provinces couvertes</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">XAF</p>
              <p className="text-slate-300 mt-0.5">Franc CFA garanti</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">100%</p>
              <p className="text-slate-300 mt-0.5">Opérations tracées</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication & Recovery Flow Column */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-xl">
          {/* Step 1: Not yet signed in */}
          {!firebaseUser && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10">
              <p className="text-xs font-medium text-slate-500">Accès sécurisé · République du Tchad</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900 tracking-tight">
                Ouvrir ou récupérer votre compte
              </h2>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Avant d&apos;utiliser la plateforme, chaque utilisateur doit créer un compte vérifié
                ou récupérer son ancien compte via une méthode de confirmation (code OTP SMS/e-mail,
                code PIN ou clé de récupération personnelle).
              </p>

              {error && (
                <div className="mt-5 p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="mt-7 w-full flex items-center justify-center gap-3 px-5 py-3 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{busy ? 'Connexion en cours…' : 'Continuer avec Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs text-slate-600">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">Nouveau compte</p>
                  <p className="leading-relaxed">
                    Inscription guidée avec confirmation par code 6 chiffres, code PIN et clé de récupération unique.
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">Ancien compte</p>
                  <p className="leading-relaxed">
                    Récupération confirmée par code OTP + PIN ou par clé de récupération personnelle + question secrète.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Recovery Key Reveal after successful account creation */}
          {firebaseUser && createdProfile && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 space-y-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">Compte créé et confirmé</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Numéro de compte :{' '}
                    <span className="font-mono font-semibold text-slate-900">{createdProfile.accountNumber}</span>
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3">
                <p className="text-xs font-medium text-slate-600">
                  Clé de récupération personnelle (à conserver hors ligne)
                </p>
                <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3">
                  <span className="font-mono text-base font-semibold text-[#0c2340] tracking-wider">
                    {generatedRecoveryKey}
                  </span>
                  <button
                    type="button"
                    onClick={copyRecoveryKey}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copier
                  </button>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Cette clé ne sera plus affichée. Elle vous permettra de récupérer votre ancien compte
                  en cas de changement d&apos;appareil ou d&apos;adresse e-mail.
                </p>
              </div>

              {info && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  {info}
                </p>
              )}

              <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keySavedAck}
                  onChange={(e) => setKeySavedAck(e.target.checked)}
                  className="mt-1 rounded border-slate-300"
                />
                <span>
                  Je confirme avoir sauvegardé ma clé de récupération personnelle et mon code PIN.
                </span>
              </label>

              <button
                type="button"
                disabled={!keySavedAck}
                onClick={() => onAuthenticated(createdProfile)}
                className="w-full py-3 px-5 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
              >
                Accéder à mon espace TchadTransfert
              </button>
            </div>
          )}

          {/* Step 2: Mandatory Onboarding Tabs (Create vs Recover) */}
          {firebaseUser && !createdProfile && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Session vérifiée</p>
                  <p className="text-sm font-medium text-slate-900 truncate">{firebaseUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Changer de compte
                </button>
              </div>

              {/* Segmented interactive mode switch */}
              <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('CREATE');
                    setError('');
                    setInfo('');
                    setOtpVerified(false);
                    setChallengeId('');
                    setIssuedCodePreview('');
                  }}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'CREATE'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Créer un nouveau compte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('RECOVER');
                    setError('');
                    setInfo('');
                    setOtpVerified(false);
                    setChallengeId('');
                    setIssuedCodePreview('');
                  }}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'RECOVER'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Récupérer un ancien compte
                </button>
              </div>

              {error && (
                <div className="mt-4 p-3 text-xs sm:text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}
              {info && (
                <div className="mt-4 p-3 text-xs sm:text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                  {info}
                </div>
              )}

              {mode === 'CREATE' ? (
                <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Nom complet</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ex. Moussa Abdoulaye"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c81]/30"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone (+235)</label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+235 66 12 34 56"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c81]/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Province</label>
                      <select
                        value={province}
                        onChange={(e) => {
                          const p = e.target.value;
                          setProvince(p);
                          const infoProv = CHAD_PROVINCES.find((x) => x.name === p);
                          if (infoProv) setCity(infoProv.capital);
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {CHAD_PROVINCES.map((p) => (
                          <option key={p.code} value={p.name}>
                            {p.name} ({p.capital})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Profil de compte</label>
                      <select
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as 'AGENT' | 'CLIENT')}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="AGENT">Agent de guichet / Point de service</option>
                        <option value="CLIENT">Client (envoi & suivi)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Agence de rattachement</label>
                      <select
                        value={agencyId}
                        onChange={(e) => setAgencyId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {agencyOptions.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Ville</label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Code PIN (6 chiffres)</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Confirmer le PIN</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={pinConfirm}
                        onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Question secrète</label>
                      <select
                        value={securityQuestion}
                        onChange={(e) => setSecurityQuestion(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {SECURITY_QUESTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Réponse secrète</label>
                      <input
                        type="text"
                        required
                        value={securityAnswer}
                        onChange={(e) => setSecurityAnswer(e.target.value)}
                        placeholder="Votre réponse confidentielle"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Confirmation code step */}
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">Méthode de confirmation obligatoire</p>
                      <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                        <button
                          type="button"
                          onClick={() => setOtpChannel('SMS')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                            otpChannel === 'SMS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          <Smartphone className="w-3 h-3" /> SMS
                        </button>
                        <button
                          type="button"
                          onClick={() => setOtpChannel('EMAIL')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                            otpChannel === 'EMAIL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          <Mail className="w-3 h-3" /> E-mail
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRequestOtp('CREATE_ACCOUNT')}
                        className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {challengeId ? 'Renvoyer un code' : 'Envoyer le code de confirmation'}
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCodeInput}
                        onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Code 6 chiffres"
                        className="flex-1 px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={busy || otpCodeInput.length !== 6 || otpVerified}
                        onClick={handleVerifyOtp}
                        className="px-3.5 py-2 text-xs font-medium bg-[#0f4c81] text-white rounded-lg hover:bg-[#0c2340] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {otpVerified ? 'Confirmé' : 'Confirmer'}
                      </button>
                    </div>

                    {issuedCodePreview && !otpVerified && (
                      <p className="text-xs text-slate-600">
                        Code transmis via {otpChannel} (prévisualisation passerelle) :{' '}
                        <span className="font-mono font-semibold text-[#0c2340]">{issuedCodePreview}</span>
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !otpVerified}
                    className="w-full py-3 px-4 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    {busy ? 'Création et chiffrement…' : 'Activer mon compte TchadTransfert'}
                  </button>
                </form>
              ) : (
                <div className="mt-5 space-y-5">
                  <form onSubmit={handleSearchOldAccount} className="space-y-3">
                    <label className="block text-xs font-medium text-slate-700">
                      Identifiant de votre ancien compte (e-mail ou numéro +235)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={recoveryIdentifier}
                        onChange={(e) => setRecoveryIdentifier(e.target.value)}
                        placeholder="Ex. +235 66 12 34 56 ou nom@domaine.td"
                        className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Rechercher
                      </button>
                    </div>
                  </form>

                  {foundRecovery && (
                    <form onSubmit={handleConfirmRecovery} className="pt-4 border-t border-slate-200 space-y-4">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1">
                        <p className="font-semibold text-slate-900">
                          {foundRecovery.fullName} · <span className="font-mono">{foundRecovery.accountNumber}</span>
                        </p>
                        <p className="text-slate-600">
                          {foundRecovery.maskedEmail} · {foundRecovery.maskedPhone} · {foundRecovery.province}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setRecoveryMethod('OTP_PIN')}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
                            recoveryMethod === 'OTP_PIN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" /> Code OTP + PIN
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecoveryMethod('RECOVERY_KEY_QA')}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
                            recoveryMethod === 'RECOVERY_KEY_QA' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Clé personnelle
                        </button>
                      </div>

                      {recoveryMethod === 'OTP_PIN' ? (
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRequestOtp('RECOVER_ACCOUNT', recoveryIdentifier)}
                              className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Envoyer le code OTP
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={otpCodeInput}
                              onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="Code 6 chiffres"
                              className="flex-1 px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                            />
                            <button
                              type="button"
                              disabled={busy || otpCodeInput.length !== 6 || otpVerified}
                              onClick={handleVerifyOtp}
                              className="px-3.5 py-2 text-xs font-medium bg-[#0f4c81] text-white rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {otpVerified ? 'Confirmé' : 'Confirmer'}
                            </button>
                          </div>
                          {issuedCodePreview && !otpVerified && (
                            <p className="text-xs text-slate-600">
                              Code de confirmation transmis (prévisualisation passerelle) :{' '}
                              <span className="font-mono font-semibold text-[#0c2340]">{issuedCodePreview}</span>
                            </p>
                          )}
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Code PIN de sécurité de l&apos;ancien compte
                            </label>
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={6}
                              required
                              value={recoveryPin}
                              onChange={(e) => setRecoveryPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="••••••"
                              className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Clé de récupération personnelle (RC-XXXX-XXXX-XXXX)
                            </label>
                            <input
                              type="text"
                              required
                              value={recoveryKeyInput}
                              onChange={(e) => setRecoveryKeyInput(e.target.value.toUpperCase())}
                              placeholder="RC-XXXX-XXXX-XXXX"
                              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                            />
                          </div>
                          {foundRecovery.securityQuestion && (
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                {foundRecovery.securityQuestion}
                              </label>
                              <input
                                type="text"
                                required
                                value={recoveryAnswerInput}
                                onChange={(e) => setRecoveryAnswerInput(e.target.value)}
                                placeholder="Votre réponse secrète"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy || (recoveryMethod === 'OTP_PIN' && !otpVerified)}
                        className="w-full py-3 px-4 bg-[#0c2340] hover:bg-[#133159] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        {busy ? 'Vérification et liaison…' : 'Confirmer et récupérer mon compte'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
