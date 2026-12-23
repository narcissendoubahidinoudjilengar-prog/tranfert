import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  generateAccountNumber,
  generateIdempotencyKey,
  generateRecoveryKey,
  generateTransferRef,
  generateWithdrawalCode,
  maskEmail,
  maskPhone,
  normalizeIdentifier,
  sha256Hex,
} from '../lib/crypto';
import { BOOTSTRAP_ADMIN_EMAIL, INITIAL_AGENCIES_SEED, calculateTransferFee } from '../constants/chad';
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
  TransferStatus,
  UserProfile,
  UserRole,
} from '../types/models';

const DEFAULT_SETTINGS: Omit<PlatformSettings, 'updatedByUid' | 'updatedAt'> = {
  minTransfer: 500,
  maxTransfer: 5000000,
  approvalThreshold: 500000,
  codeValidityHours: 72,
  maxPayoutAttempts: 3,
  agentCommissionRate: 30,
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---- Audit helper ----
export async function logAudit(params: {
  action: string;
  entityType: string;
  entityId: string;
  actor: { uid: string; email: string; role: string; agencyId?: string };
  summary: string;
}): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      action: params.action.slice(0, 80),
      entityType: params.entityType.slice(0, 64),
      entityId: params.entityId.slice(0, 128),
      actorUid: params.actor.uid,
      actorEmail: params.actor.email.slice(0, 180),
      actorRole: params.actor.role.slice(0, 32),
      ...(params.actor.agencyId ? { agencyId: params.actor.agencyId.slice(0, 64) } : {}),
      summary: params.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log skipped:', err);
  }
}

// ---- Seed pilot agencies & settings once (Admin only) ----
export async function ensureSeedData(adminUser: { uid: string; email: string }): Promise<void> {
  if (adminUser.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) return;

  try {
    const existingAgencies = await getDocs(query(collection(db, 'agencies'), limit(1)));
    if (existingAgencies.empty) {
      const batch = writeBatch(db);
      for (const ag of INITIAL_AGENCIES_SEED) {
        const ref = doc(db, 'agencies', ag.id);
        batch.set(ref, {
          code: ag.code,
          name: ag.name,
          province: ag.province,
          city: ag.city,
          address: ag.address,
          managerName: ag.managerName,
          phone: ag.phone,
          status: ag.status,
          dailyLimit: ag.dailyLimit,
          cashBalance: ag.cashBalance,
          alertThreshold: ag.alertThreshold,
          openingHours: ag.openingHours,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'settings', 'global'), {
        ...DEFAULT_SETTINGS,
        updatedByUid: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
      if (!settingsSnap.exists()) {
        await setDoc(doc(db, 'settings', 'global'), {
          ...DEFAULT_SETTINGS,
          updatedByUid: adminUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    console.warn('Initial seed check skipped:', error);
  }
}

// ---- Auth Profile & Confirmed Account Creation / Recovery ----
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export interface RecoveryRecord {
  lookupKey: string;
  ownerUid: string;
  accountNumber: string;
  maskedEmail: string;
  maskedPhone: string;
  recoveryKeyHash: string;
  pinHash: string;
  securityQuestion?: string;
  securityAnswerHash?: string;
  targetRole: string;
  agencyId: string;
  province: string;
  fullName: string;
}

export async function lookupRecoveryAccount(identifier: string): Promise<RecoveryRecord | null> {
  const key = await sha256Hex(normalizeIdentifier(identifier));
  try {
    const snap = await getDoc(doc(db, 'accountDirectory', key));
    if (!snap.exists()) return null;
    return snap.data() as RecoveryRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accountDirectory/${key}`);
  }
}

export async function createVerifiedAccount(params: {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  province: string;
  city: string;
  agencyId: string;
  requestedRole: 'AGENT' | 'CLIENT';
  pin: string;
  securityQuestion: string;
  securityAnswer: string;
}): Promise<{ profile: UserProfile; recoveryKey: string }> {
  const isBootstrapAdmin = params.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const finalRole: UserRole = isBootstrapAdmin ? 'ADMIN' : params.requestedRole;
  const accountNumber = generateAccountNumber();
  const recoveryKey = generateRecoveryKey();
  const recoveryKeyHash = await sha256Hex(recoveryKey.toUpperCase());
  const pinHash = await sha256Hex(params.pin);
  const securityAnswerHash = await sha256Hex(normalizeIdentifier(params.securityAnswer));

  const emailKey = await sha256Hex(normalizeIdentifier(params.email));
  const phoneKey = await sha256Hex(normalizeIdentifier(params.phone));

  const userDoc = {
    uid: params.uid,
    accountNumber,
    fullName: params.fullName.trim().slice(0, 120),
    email: params.email.trim().slice(0, 180),
    phone: params.phone.trim().slice(0, 24),
    role: finalRole,
    status: 'ACTIVE' as const,
    agencyId: params.agencyId.slice(0, 64),
    province: params.province.slice(0, 80),
    city: params.city.trim().slice(0, 80),
    recoveryKeyHash,
    pinHash,
    securityQuestion: params.securityQuestion.slice(0, 200),
    securityAnswerHash,
    recoveryVerified: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const baseIndex = {
    ownerUid: params.uid,
    accountNumber,
    maskedEmail: maskEmail(params.email),
    maskedPhone: maskPhone(params.phone),
    recoveryKeyHash,
    pinHash,
    securityQuestion: params.securityQuestion.slice(0, 200),
    securityAnswerHash,
    targetRole: finalRole,
    agencyId: params.agencyId.slice(0, 64),
    province: params.province.slice(0, 80),
    fullName: params.fullName.trim().slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', params.uid), userDoc);
    batch.set(doc(db, 'accountDirectory', emailKey), { ...baseIndex, lookupKey: emailKey });
    if (phoneKey !== emailKey) {
      batch.set(doc(db, 'accountDirectory', phoneKey), { ...baseIndex, lookupKey: phoneKey });
    }
    await batch.commit();

    if (isBootstrapAdmin) {
      await ensureSeedData({ uid: params.uid, email: params.email });
    }

    await logAudit({
      action: 'COMPTE_CREE_VERIFIE',
      entityType: 'USER',
      entityId: params.uid,
      actor: { uid: params.uid, email: params.email, role: finalRole, agencyId: params.agencyId },
      summary: `Création et confirmation du compte ${accountNumber} (${finalRole})`,
    });

    await setDoc(doc(db, 'notifications', makeId('not')), {
      userId: params.uid,
      channel: 'IN_APP',
      recipient: params.email,
      title: 'Compte activé et vérifié',
      message: `Votre compte ${accountNumber} est actif. Conservez précieusement votre clé de récupération personnelle.`,
      category: 'COMPTE',
      read: false,
      createdAt: serverTimestamp(),
    });

    return {
      profile: {
        ...userDoc,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      recoveryKey,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function recoverAccountToCurrentAuth(params: {
  uid: string;
  email: string;
  recovery: RecoveryRecord;
  newPhone?: string;
}): Promise<UserProfile> {
  const isBootstrapAdmin = params.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const safeRole: UserRole = isBootstrapAdmin
    ? 'ADMIN'
    : params.recovery.targetRole === 'AGENT'
      ? 'AGENT'
      : 'CLIENT';

  const userDoc = {
    uid: params.uid,
    accountNumber: params.recovery.accountNumber,
    fullName: params.recovery.fullName,
    email: params.email,
    phone: (params.newPhone || params.recovery.maskedPhone).slice(0, 24),
    role: safeRole,
    status: 'ACTIVE' as const,
    agencyId: params.recovery.agencyId,
    province: params.recovery.province,
    recoveryKeyHash: params.recovery.recoveryKeyHash,
    pinHash: params.recovery.pinHash,
    ...(params.recovery.securityQuestion ? { securityQuestion: params.recovery.securityQuestion } : {}),
    ...(params.recovery.securityAnswerHash ? { securityAnswerHash: params.recovery.securityAnswerHash } : {}),
    recoveryVerified: true,
    recoveredFromUid: params.recovery.ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), userDoc);
    await logAudit({
      action: 'COMPTE_RECUPERE_CONFIRME',
      entityType: 'USER',
      entityId: params.uid,
      actor: { uid: params.uid, email: params.email, role: safeRole, agencyId: params.recovery.agencyId },
      summary: `Récupération confirmée du compte ${params.recovery.accountNumber} (ancien UID: ${params.recovery.ownerUid})`,
    });
    return {
      ...userDoc,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

// ---- Data loaders ----
export async function fetchAgencies(): Promise<Agency[]> {
  try {
    const snap = await getDocs(query(collection(db, 'agencies'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Agency, 'id'>) }));
  } catch (error) {
    console.warn('Could not fetch agencies:', error);
    return [];
  }
}

export async function fetchSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (snap.exists()) return snap.data() as PlatformSettings;
  } catch {
    // fallback default
  }
  return { ...DEFAULT_SETTINGS, updatedByUid: 'system' };
}

export async function fetchTransfers(user: UserProfile): Promise<TransferRecord[]> {
  try {
    const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
    const q = isStaffRole
      ? query(collection(db, 'transfers'), orderBy('createdAt', 'desc'), limit(120))
      : query(
          collection(db, 'transfers'),
          where('createdByUid', '==', user.uid),
          limit(60),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransferRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'transfers');
  }
}

export async function fetchClients(user: UserProfile): Promise<ClientRecord[]> {
  try {
    const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
    const q = isStaffRole
      ? query(collection(db, 'clients'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'clients'),
          where('createdByUid', '==', user.uid),
          limit(50),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clients');
  }
}

export async function fetchCashSessions(): Promise<CashSession[]> {
  try {
    const snap = await getDocs(query(collection(db, 'cashSessions'), orderBy('createdAt', 'desc'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CashSession, 'id'>) }));
  } catch (error) {
    console.warn('Could not load cashSessions:', error);
    return [];
  }
}

export async function fetchCashMovements(): Promise<CashMovement[]> {
  try {
    const snap = await getDocs(query(collection(db, 'cashMovements'), orderBy('createdAt', 'desc'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CashMovement, 'id'>) }));
  } catch (error) {
    console.warn('Could not load cashMovements:', error);
    return [];
  }
}

export async function fetchLedgerEntries(): Promise<LedgerEntry[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ledgerEntries'), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) }));
  } catch (error) {
    console.warn('Could not load ledgerEntries:', error);
    return [];
  }
}

export async function fetchNotifications(user: UserProfile): Promise<AppNotification[]> {
  try {
    const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
    const q = isStaffRole
      ? query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(60))
      : query(
          collection(db, 'notifications'),
          where('userId', '==', user.uid),
          limit(40),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }));
  } catch (error) {
    console.warn('Could not load notifications:', error);
    return [];
  }
}

export async function fetchIncidents(user: UserProfile): Promise<IncidentRecord[]> {
  try {
    const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
    const q = isStaffRole
      ? query(collection(db, 'incidents'), orderBy('createdAt', 'desc'), limit(60))
      : query(
          collection(db, 'incidents'),
          where('reportedByUid', '==', user.uid),
          limit(40),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IncidentRecord, 'id'>) }));
  } catch (error) {
    console.warn('Could not load incidents:', error);
    return [];
  }
}

export async function fetchUsersList(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    console.warn('Could not load users list:', error);
    return [];
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(120)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (error) {
    console.warn('Could not load auditLogs:', error);
    return [];
  }
}

// ---- Mutations: Clients / KYC ----
export async function createClientRecord(
  user: UserProfile,
  payload: Omit<ClientRecord, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt' | 'agencyId'>,
): Promise<string> {
  const id = makeId('cli');
  const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);
  try {
    await setDoc(doc(db, 'clients', id), {
      fullName: payload.fullName.trim().slice(0, 120),
      phone: payload.phone.trim().slice(0, 32),
      ...(payload.email ? { email: payload.email.trim().slice(0, 180) } : {}),
      idType: payload.idType,
      idNumber: payload.idNumber.trim().slice(0, 64),
      ...(payload.idExpiry ? { idExpiry: payload.idExpiry } : {}),
      province: payload.province,
      city: payload.city.trim().slice(0, 80),
      ...(payload.address ? { address: payload.address.trim().slice(0, 240) } : {}),
      kycStatus: isStaffRole ? payload.kycStatus : 'EN_ATTENTE',
      riskLevel: payload.riskLevel,
      agencyId: user.agencyId,
      createdByUid: user.uid,
      ...(payload.notes ? { notes: payload.notes.trim().slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'CLIENT_KYC_CREE',
      entityType: 'CLIENT',
      entityId: id,
      actor: user,
      summary: `Création fiche client KYC : ${payload.fullName} (${payload.idType})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clients/${id}`);
  }
}

export async function updateClientKycStatus(
  user: UserProfile,
  clientId: string,
  kycStatus: ClientRecord['kycStatus'],
  riskLevel: ClientRecord['riskLevel'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      kycStatus,
      riskLevel,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'KYC_STATUT_MODIFIE',
      entityType: 'CLIENT',
      entityId: clientId,
      actor: user,
      summary: `Statut KYC mis à jour : ${kycStatus} (Risque: ${riskLevel})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
  }
}

// ---- Mutations: Atomic Transfer Creation ----
export async function createTransferAtomic(params: {
  user: UserProfile;
  settings: PlatformSettings;
  originAgency: Agency;
  destinationAgencyId?: string;
  senderClientId?: string;
  senderName: string;
  senderPhone: string;
  senderIdNumber?: string;
  receiverName: string;
  receiverPhone: string;
  receiverCity: string;
  receiverProvince: string;
  amount: number;
  note?: string;
}): Promise<{ id: string; reference: string; withdrawalCode: string; status: TransferStatus; fee: number; totalCharged: number }> {
  const { user, settings, originAgency, amount } = params;
  if (amount < settings.minTransfer || amount > settings.maxTransfer) {
    throw new Error(`Le montant doit être compris entre ${settings.minTransfer.toLocaleString('fr-FR')} et ${settings.maxTransfer.toLocaleString('fr-FR')} FCFA.`);
  }

  const fee = calculateTransferFee(amount);
  const totalCharged = amount + fee;
  const reference = generateTransferRef();
  const idempotencyKey = generateIdempotencyKey();
  const withdrawalCode = generateWithdrawalCode();
  const payoutCodeHash = await sha256Hex(withdrawalCode);
  const payoutCodeHint = `••••${withdrawalCode.slice(-2)}`;
  const id = makeId('trf');
  const needsApproval = amount >= settings.approvalThreshold && !['ADMIN', 'FINANCE', 'BRANCH_MANAGER'].includes(user.role);
  const status: TransferStatus = needsApproval ? 'EN_ATTENTE_VALIDATION' : 'DISPONIBLE';
  const expiresAt = new Date(Date.now() + settings.codeValidityHours * 3600 * 1000).toISOString();
  const isStaffRole = ['ADMIN', 'FINANCE', 'PROVINCIAL', 'BRANCH_MANAGER', 'AGENT'].includes(user.role);

  try {
    await runTransaction(db, async (tx) => {
      let balanceAfter = originAgency.cashBalance;
      if (isStaffRole) {
        const agencyRef = doc(db, 'agencies', originAgency.id);
        const agencySnap = await tx.get(agencyRef);
        if (agencySnap.exists()) {
          const currentBal = Number(agencySnap.data().cashBalance || 0);
          balanceAfter = currentBal + totalCharged;
          tx.update(agencyRef, {
            cashBalance: balanceAfter,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(doc(db, 'transfers', id), {
        reference,
        idempotencyKey,
        ...(params.senderClientId ? { senderClientId: params.senderClientId } : {}),
        senderName: params.senderName.trim().slice(0, 120),
        senderPhone: params.senderPhone.trim().slice(0, 32),
        ...(params.senderIdNumber ? { senderIdNumber: params.senderIdNumber.trim().slice(0, 64) } : {}),
        receiverName: params.receiverName.trim().slice(0, 120),
        receiverPhone: params.receiverPhone.trim().slice(0, 32),
        receiverCity: params.receiverCity.trim().slice(0, 80),
        receiverProvince: params.receiverProvince.slice(0, 80),
        amount,
        fee,
        totalCharged,
        currency: 'XAF',
        originAgencyId: originAgency.id,
        originProvince: originAgency.province,
        ...(params.destinationAgencyId ? { destinationAgencyId: params.destinationAgencyId } : {}),
        payoutCodeHash,
        payoutCodeHint,
        payoutAttempts: 0,
        maxPayoutAttempts: settings.maxPayoutAttempts,
        status,
        createdByUid: user.uid,
        expiresAt,
        ...(params.note ? { note: params.note.trim().slice(0, 300) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (isStaffRole) {
        tx.set(doc(db, 'cashMovements', makeId('mov')), {
          agencyId: originAgency.id,
          type: 'ENCAISSEMENT',
          amount: totalCharged,
          balanceAfter,
          reference,
          reason: `Encaissement transfert ${reference} (${params.senderName})`,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'ledgerEntries', makeId('ldg')), {
        reference,
        entryType: 'EMISSION',
        debitAccount: `CAISSE-${originAgency.code}`,
        creditAccount: 'COMPTE-TRANSIT-NATIONAL',
        amount,
        feeAmount: fee,
        agencyId: originAgency.id,
        agentUid: user.uid,
        description: `Émission transfert ${reference} vers ${params.receiverProvince}`,
        createdAt: serverTimestamp(),
      });

      const commissionAmount = Math.round((fee * settings.agentCommissionRate) / 100);
      if (commissionAmount > 0) {
        tx.set(doc(db, 'ledgerEntries', makeId('com')), {
          reference,
          entryType: 'COMMISSION',
          debitAccount: 'PRODUITS-FRAIS-TRANSFERT',
          creditAccount: `COMMISSION-${originAgency.code}`,
          amount: commissionAmount,
          feeAmount: fee,
          agencyId: originAgency.id,
          agentUid: user.uid,
          description: `Commission agence (${settings.agentCommissionRate}%) sur ${reference}`,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'notifications', makeId('not')), {
        userId: user.uid,
        channel: 'SMS',
        recipient: params.receiverPhone.trim(),
        title: `Transfert ${reference} ${status === 'DISPONIBLE' ? 'disponible' : 'en attente'}`,
        message: `${params.senderName} vous a envoyé ${amount.toLocaleString('fr-FR')} FCFA. Référence : ${reference}. Code de retrait à usage unique communiqué en toute sécurité.`,
        transferRef: reference,
        category: 'TRANSFERT',
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    await logAudit({
      action: 'TRANSFERT_CREE',
      entityType: 'TRANSFER',
      entityId: id,
      actor: user,
      summary: `Transfert ${reference} de ${amount.toLocaleString('fr-FR')} FCFA (frais: ${fee} FCFA) · statut ${status}`,
    });

    return { id, reference, withdrawalCode, status, fee, totalCharged };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transfers/${id}`);
  }
}

// ---- Mutations: Atomic Payout (strict double-payment prevention!) ----
export async function executePayoutAtomic(params: {
  user: UserProfile;
  transferId: string;
  payoutAgencyId: string;
  enteredCode: string;
}): Promise<{ ok: boolean; message: string; reference?: string; amount?: number }> {
  const { user, transferId, payoutAgencyId, enteredCode } = params;
  const codeHash = await sha256Hex(enteredCode.trim());

  try {
    const result = await runTransaction(db, async (tx) => {
      const trRef = doc(db, 'transfers', transferId);
      const trSnap = await tx.get(trRef);
      if (!trSnap.exists()) {
        return { ok: false, message: 'Transfert introuvable.' };
      }
      const tr = trSnap.data() as TransferRecord;

      if (tr.status === 'PAYE') {
        return { ok: false, message: 'Refus de double paiement : ce transfert a déjà été payé.' };
      }
      if (tr.status !== 'DISPONIBLE') {
        return { ok: false, message: `Décaissement impossible : statut actuel « ${tr.status} ».` };
      }
      if (new Date(tr.expiresAt).getTime() < Date.now()) {
        tx.update(trRef, { status: 'EXPIRE', reason: 'Délai de validité dépassé', updatedAt: serverTimestamp() });
        return { ok: false, message: 'Ce transfert a expiré et ne peut plus être payé.' };
      }
      if (tr.payoutAttempts >= tr.maxPayoutAttempts) {
        tx.update(trRef, { status: 'BLOQUE', reason: 'Tentatives de code dépassées', updatedAt: serverTimestamp() });
        return { ok: false, message: 'Transfert bloqué suite à un trop grand nombre de tentatives erronées.' };
      }

      if (tr.payoutCodeHash !== codeHash) {
        const nextAttempts = tr.payoutAttempts + 1;
        const shouldBlock = nextAttempts >= tr.maxPayoutAttempts;
        tx.update(trRef, {
          payoutAttempts: nextAttempts,
          status: shouldBlock ? 'BLOQUE' : 'DISPONIBLE',
          ...(shouldBlock ? { reason: 'Tentatives maximales de code atteintes' } : {}),
          updatedAt: serverTimestamp(),
        });
        return {
          ok: false,
          message: shouldBlock
            ? 'Code incorrect. Le transfert a été bloqué par sécurité.'
            : `Code de retrait incorrect (${nextAttempts}/${tr.maxPayoutAttempts} tentatives).`,
        };
      }

      const agRef = doc(db, 'agencies', payoutAgencyId);
      const agSnap = await tx.get(agRef);
      if (!agSnap.exists()) {
        return { ok: false, message: 'Agence de paiement introuvable.' };
      }
      const agData = agSnap.data() as Agency;
      if (agData.cashBalance < tr.amount) {
        return {
          ok: false,
          message: `Liquidité insuffisante en caisse (${agData.cashBalance.toLocaleString('fr-FR')} FCFA disponibles pour ${tr.amount.toLocaleString('fr-FR')} FCFA requis).`,
        };
      }

      const balanceAfter = agData.cashBalance - tr.amount;
      tx.update(trRef, {
        status: 'PAYE',
        paidByUid: user.uid,
        paidAgencyId: payoutAgencyId,
        paidAt: new Date().toISOString(),
        payoutAttempts: tr.payoutAttempts + 1,
        updatedAt: serverTimestamp(),
      });
      tx.update(agRef, {
        cashBalance: balanceAfter,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'cashMovements', makeId('mov')), {
        agencyId: payoutAgencyId,
        type: 'DECAISSEMENT',
        amount: tr.amount,
        balanceAfter,
        reference: tr.reference,
        reason: `Paiement transfert ${tr.reference} à ${tr.receiverName}`,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'ledgerEntries', makeId('ldg')), {
        reference: tr.reference,
        entryType: 'PAIEMENT',
        debitAccount: 'COMPTE-TRANSIT-NATIONAL',
        creditAccount: `CAISSE-${agData.code}`,
        amount: tr.amount,
        feeAmount: 0,
        agencyId: payoutAgencyId,
        agentUid: user.uid,
        description: `Décaissement unique du transfert ${tr.reference}`,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'notifications', makeId('not')), {
        userId: tr.createdByUid,
        channel: 'SMS',
        recipient: tr.senderPhone,
        title: `Transfert ${tr.reference} payé`,
        message: `Votre transfert de ${tr.amount.toLocaleString('fr-FR')} FCFA a été retiré par ${tr.receiverName}.`,
        transferRef: tr.reference,
        category: 'TRANSFERT',
        read: false,
        createdAt: serverTimestamp(),
      });

      return {
        ok: true,
        message: `Paiement confirmé pour ${tr.receiverName}. Reçu généré.`,
        reference: tr.reference,
        amount: tr.amount,
      };
    });

    await logAudit({
      action: result.ok ? 'TRANSFERT_PAYE' : 'TENTATIVE_PAIEMENT_REFUSEE',
      entityType: 'TRANSFER',
      entityId: transferId,
      actor: user,
      summary: result.message,
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transfers/${transferId}`);
  }
}

export async function transitionTransferStatus(params: {
  user: UserProfile;
  transfer: TransferRecord;
  nextStatus: TransferStatus;
  reason: string;
}): Promise<void> {
  const { user, transfer, nextStatus, reason } = params;
  try {
    await runTransaction(db, async (tx) => {
      const trRef = doc(db, 'transfers', transfer.id);
      const trSnap = await tx.get(trRef);
      if (!trSnap.exists()) throw new Error('Transfert introuvable.');
      const current = trSnap.data() as TransferRecord;
      if (['PAYE', 'REMBOURSE'].includes(current.status)) {
        throw new Error('Opération impossible sur une transaction déjà clôturée.');
      }

      if (nextStatus === 'DISPONIBLE') {
        tx.update(trRef, {
          status: nextStatus,
          validatedByUid: user.uid,
          reason: reason.slice(0, 300),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(trRef, {
          status: nextStatus,
          reason: reason.slice(0, 300),
          updatedAt: serverTimestamp(),
        });
      }

      if (nextStatus === 'REMBOURSE') {
        const agRef = doc(db, 'agencies', current.originAgencyId);
        const agSnap = await tx.get(agRef);
        if (agSnap.exists()) {
          const ag = agSnap.data() as Agency;
          const balanceAfter = Math.max(0, ag.cashBalance - current.amount);
          tx.update(agRef, { cashBalance: balanceAfter, updatedAt: serverTimestamp() });
          tx.set(doc(db, 'cashMovements', makeId('mov')), {
            agencyId: current.originAgencyId,
            type: 'REMBOURSEMENT',
            amount: current.amount,
            balanceAfter,
            reference: current.reference,
            reason: `Remboursement ${current.reference} : ${reason}`.slice(0, 300),
            createdByUid: user.uid,
            createdAt: serverTimestamp(),
          });
        }
        tx.set(doc(db, 'ledgerEntries', makeId('ldg')), {
          reference: current.reference,
          entryType: 'REMBOURSEMENT',
          debitAccount: 'COMPTE-TRANSIT-NATIONAL',
          creditAccount: `CAISSE-${current.originAgencyId}`,
          amount: current.amount,
          feeAmount: 0,
          agencyId: current.originAgencyId,
          agentUid: user.uid,
          description: `Écriture compensatoire de remboursement ${current.reference}`,
          createdAt: serverTimestamp(),
        });
      }
    });

    await logAudit({
      action: `TRANSFERT_${nextStatus}`,
      entityType: 'TRANSFER',
      entityId: transfer.id,
      actor: user,
      summary: `Transfert ${transfer.reference} passé à ${nextStatus} (${reason})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transfers/${transfer.id}`);
  }
}

// ---- Mutations: Cash Register & Replenishment ----
export async function openCashSession(user: UserProfile, agency: Agency): Promise<void> {
  const id = makeId('cs');
  try {
    await setDoc(doc(db, 'cashSessions', id), {
      agencyId: agency.id,
      agentUid: user.uid,
      agentName: user.fullName,
      status: 'OPEN',
      openingBalance: agency.cashBalance,
      expectedClosingBalance: agency.cashBalance,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'CAISSE_OUVERTE',
      entityType: 'CASH_SESSION',
      entityId: id,
      actor: user,
      summary: `Ouverture caisse ${agency.code} à ${agency.cashBalance.toLocaleString('fr-FR')} FCFA`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `cashSessions/${id}`);
  }
}

export async function closeCashSession(
  user: UserProfile,
  session: CashSession,
  agency: Agency,
  actualClosingBalance: number,
  varianceReason: string,
): Promise<void> {
  const variance = actualClosingBalance - agency.cashBalance;
  try {
    await updateDoc(doc(db, 'cashSessions', session.id), {
      status: 'CLOSED',
      expectedClosingBalance: agency.cashBalance,
      actualClosingBalance,
      variance,
      varianceReason: (varianceReason || 'Rapprochement conforme').slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'CAISSE_CLOTUREE',
      entityType: 'CASH_SESSION',
      entityId: session.id,
      actor: user,
      summary: `Clôture caisse ${agency.code} · Réel: ${actualClosingBalance.toLocaleString('fr-FR')} FCFA · Écart: ${variance.toLocaleString('fr-FR')} FCFA`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cashSessions/${session.id}`);
  }
}

export async function recordCashReplenishment(
  user: UserProfile,
  agency: Agency,
  type: 'APPROVISIONNEMENT' | 'TRANSFERT_INTERNE',
  amount: number,
  reason: string,
): Promise<void> {
  const ref = `TR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  try {
    await runTransaction(db, async (tx) => {
      const agRef = doc(db, 'agencies', agency.id);
      const agSnap = await tx.get(agRef);
      if (!agSnap.exists()) throw new Error('Agence introuvable.');
      const cur = Number(agSnap.data().cashBalance || 0);
      const nextBal = type === 'APPROVISIONNEMENT' ? cur + amount : Math.max(0, cur - amount);
      tx.update(agRef, { cashBalance: nextBal, updatedAt: serverTimestamp() });
      tx.set(doc(db, 'cashMovements', makeId('mov')), {
        agencyId: agency.id,
        type,
        amount,
        balanceAfter: nextBal,
        reference: ref,
        reason: reason.slice(0, 300),
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'ledgerEntries', makeId('ldg')), {
        reference: ref,
        entryType: 'APPROVISIONNEMENT',
        debitAccount: type === 'APPROVISIONNEMENT' ? `CAISSE-${agency.code}` : 'TRESORERIE-CENTRALE',
        creditAccount: type === 'APPROVISIONNEMENT' ? 'TRESORERIE-CENTRALE' : `CAISSE-${agency.code}`,
        amount,
        feeAmount: 0,
        agencyId: agency.id,
        agentUid: user.uid,
        description: reason.slice(0, 300),
        createdAt: serverTimestamp(),
      });
    });
    await logAudit({
      action: type,
      entityType: 'AGENCY',
      entityId: agency.id,
      actor: user,
      summary: `${type} de ${amount.toLocaleString('fr-FR')} FCFA sur ${agency.code}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `agencies/${agency.id}`);
  }
}

// ---- Mutations: Agencies, Incidents, Users, Settings ----
export async function createAgency(
  user: UserProfile,
  payload: Omit<Agency, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = `ag-${payload.code.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Math.random().toString(36).slice(2, 5)}`;
  try {
    await setDoc(doc(db, 'agencies', id), {
      code: payload.code.trim().toUpperCase().slice(0, 32),
      name: payload.name.trim().slice(0, 120),
      province: payload.province,
      city: payload.city.trim().slice(0, 80),
      address: (payload.address || '').trim().slice(0, 240),
      managerName: (payload.managerName || '').trim().slice(0, 120),
      phone: (payload.phone || '').trim().slice(0, 32),
      status: payload.status,
      dailyLimit: payload.dailyLimit,
      cashBalance: payload.cashBalance,
      alertThreshold: payload.alertThreshold,
      openingHours: (payload.openingHours || '08h00 – 18h00').slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'AGENCE_CREEE',
      entityType: 'AGENCY',
      entityId: id,
      actor: user,
      summary: `Création agence ${payload.code} (${payload.name}) — ${payload.province}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `agencies/${id}`);
  }
}

export async function toggleAgencyStatus(user: UserProfile, agency: Agency): Promise<void> {
  const nextStatus = agency.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
  try {
    await updateDoc(doc(db, 'agencies', agency.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'AGENCE_STATUT_MODIFIE',
      entityType: 'AGENCY',
      entityId: agency.id,
      actor: user,
      summary: `Agence ${agency.code} passée au statut ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `agencies/${agency.id}`);
  }
}

export async function createIncident(
  user: UserProfile,
  payload: {
    type: IncidentRecord['type'];
    severity: IncidentRecord['severity'];
    transferRef?: string;
    agencyId: string;
    description: string;
  },
): Promise<void> {
  const id = makeId('inc');
  const reference = `INC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
  try {
    await setDoc(doc(db, 'incidents', id), {
      reference,
      type: payload.type,
      severity: payload.severity,
      status: 'OUVERT',
      ...(payload.transferRef ? { transferRef: payload.transferRef.trim().slice(0, 64) } : {}),
      agencyId: payload.agencyId,
      description: payload.description.trim().slice(0, 600),
      reportedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'INCIDENT_DECLARE',
      entityType: 'INCIDENT',
      entityId: id,
      actor: user,
      summary: `Incident ${reference} (${payload.type} · ${payload.severity})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `incidents/${id}`);
  }
}

export async function updateIncidentStatus(
  user: UserProfile,
  incidentId: string,
  status: IncidentRecord['status'],
  resolution: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'incidents', incidentId), {
      status,
      resolution: resolution.trim().slice(0, 600),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'INCIDENT_TRAITE',
      entityType: 'INCIDENT',
      entityId: incidentId,
      actor: user,
      summary: `Incident passé à ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `incidents/${incidentId}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch {
    // ignore read error
  }
}

export async function updateUserRoleOrStatus(
  actor: UserProfile,
  targetUid: string,
  role: UserRole,
  status: UserProfile['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'UTILISATEUR_MODIFIE',
      entityType: 'USER',
      entityId: targetUid,
      actor,
      summary: `Rôle/statut mis à jour : ${role} · ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function updatePlatformSettings(
  actor: UserProfile,
  settings: Omit<PlatformSettings, 'updatedByUid' | 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'global'), {
      ...settings,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'PARAMETRES_MODIFIES',
      entityType: 'SETTINGS',
      entityId: 'global',
      actor,
      summary: `Mise à jour plafonds (${settings.minTransfer} – ${settings.maxTransfer} FCFA) et validité code (${settings.codeValidityHours}h)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}
