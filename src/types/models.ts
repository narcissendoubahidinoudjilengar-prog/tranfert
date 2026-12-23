export type UserRole = 'ADMIN' | 'FINANCE' | 'PROVINCIAL' | 'BRANCH_MANAGER' | 'AGENT' | 'CLIENT';
export type UserStatus = 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED';

export interface UserProfile {
  uid: string;
  accountNumber: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  agencyId: string;
  province: string;
  city?: string;
  recoveryKeyHash: string;
  pinHash: string;
  securityQuestion?: string;
  securityAnswerHash?: string;
  recoveryVerified: boolean;
  recoveredFromUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Agency {
  id: string;
  code: string;
  name: string;
  province: string;
  city: string;
  address?: string;
  managerName?: string;
  phone?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'PILOT';
  dailyLimit: number;
  cashBalance: number;
  alertThreshold: number;
  openingHours?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KycIdType = 'CNI' | 'PASSEPORT' | 'PERMIS' | 'CARTE_CONSULAIRE' | 'ATTESTATION';
export type KycStatus = 'VERIFIE' | 'EN_ATTENTE' | 'ALERTE' | 'REJETE';
export type RiskLevel = 'FAIBLE' | 'MOYEN' | 'ELEVE';

export interface ClientRecord {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  idType: KycIdType;
  idNumber: string;
  idExpiry?: string;
  province: string;
  city: string;
  address?: string;
  kycStatus: KycStatus;
  riskLevel: RiskLevel;
  agencyId: string;
  createdByUid: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TransferStatus =
  | 'BROUILLON'
  | 'EN_ATTENTE_VALIDATION'
  | 'DISPONIBLE'
  | 'PAYE'
  | 'ANNULE'
  | 'EXPIRE'
  | 'BLOQUE'
  | 'REMBOURSE';

export interface TransferRecord {
  id: string;
  reference: string;
  idempotencyKey: string;
  senderClientId?: string;
  senderName: string;
  senderPhone: string;
  senderIdNumber?: string;
  receiverName: string;
  receiverPhone: string;
  receiverCity: string;
  receiverProvince: string;
  amount: number;
  fee: number;
  totalCharged: number;
  currency: 'XAF';
  originAgencyId: string;
  originProvince: string;
  destinationAgencyId?: string;
  payoutCodeHash: string;
  payoutCodeHint: string;
  payoutAttempts: number;
  maxPayoutAttempts: number;
  status: TransferStatus;
  createdByUid: string;
  validatedByUid?: string;
  paidByUid?: string;
  paidAgencyId?: string;
  expiresAt: string;
  paidAt?: string;
  reason?: string;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashSession {
  id: string;
  agencyId: string;
  agentUid: string;
  agentName: string;
  status: 'OPEN' | 'CLOSED';
  openingBalance: number;
  expectedClosingBalance: number;
  actualClosingBalance?: number;
  variance?: number;
  varianceReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashMovement {
  id: string;
  agencyId: string;
  sessionId?: string;
  type: 'ENCAISSEMENT' | 'DECAISSEMENT' | 'APPROVISIONNEMENT' | 'TRANSFERT_INTERNE' | 'REMBOURSEMENT';
  amount: number;
  balanceAfter: number;
  reference: string;
  reason: string;
  createdByUid: string;
  createdAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  reference: string;
  entryType: 'EMISSION' | 'PAIEMENT' | 'ANNULATION' | 'REMBOURSEMENT' | 'COMMISSION' | 'APPROVISIONNEMENT';
  debitAccount: string;
  creditAccount: string;
  amount: number;
  feeAmount: number;
  agencyId: string;
  agentUid: string;
  description: string;
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  channel: 'SMS' | 'EMAIL' | 'IN_APP';
  recipient: string;
  title: string;
  message: string;
  transferRef?: string;
  category: 'TRANSFERT' | 'SECURITE' | 'LIQUIDITE' | 'KYC' | 'COMPTE';
  read: boolean;
  createdAt?: unknown;
}

export interface IncidentRecord {
  id: string;
  reference: string;
  type: 'RECLAMATION' | 'FRAUDE' | 'LIQUIDITE' | 'DOUBLON' | 'TECHNIQUE';
  severity: 'FAIBLE' | 'MOYENNE' | 'CRITIQUE';
  status: 'OUVERT' | 'EN_COURS' | 'RESOLU' | 'CLOTURE';
  transferRef?: string;
  agencyId: string;
  description: string;
  resolution?: string;
  reportedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformSettings {
  minTransfer: number;
  maxTransfer: number;
  approvalThreshold: number;
  codeValidityHours: number;
  maxPayoutAttempts: number;
  agentCommissionRate: number;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  agencyId?: string;
  summary: string;
  createdAt?: unknown;
}
