export interface ProvinceInfo {
  code: string;
  name: string;
  capital: string;
  pilot: boolean;
}

export const CHAD_PROVINCES: ProvinceInfo[] = [
  { code: 'NDJ', name: "N'Djaména", capital: "N'Djaména", pilot: true },
  { code: 'LGO', name: 'Logone Occidental', capital: 'Moundou', pilot: true },
  { code: 'OUA', name: 'Ouaddaï', capital: 'Abéché', pilot: true },
  { code: 'MCH', name: 'Moyen-Chari', capital: 'Sarh', pilot: false },
  { code: 'BOR', name: 'Borkou', capital: 'Faya-Largeau', pilot: false },
  { code: 'GUE', name: 'Guéra', capital: 'Mongo', pilot: false },
  { code: 'MKE', name: 'Mayo-Kebbi Est', capital: 'Bongor', pilot: false },
  { code: 'MKO', name: 'Mayo-Kebbi Ouest', capital: 'Pala', pilot: false },
  { code: 'LGE', name: 'Logone Oriental', capital: 'Doba', pilot: false },
  { code: 'TAN', name: 'Tandjilé', capital: 'Laï', pilot: false },
  { code: 'MAN', name: 'Mandoul', capital: 'Koumra', pilot: false },
  { code: 'CBG', name: 'Chari-Baguirmi', capital: 'Massenya', pilot: false },
  { code: 'HAD', name: 'Hadjer-Lamis', capital: 'Massakory', pilot: false },
  { code: 'LAC', name: 'Lac', capital: 'Bol', pilot: false },
  { code: 'KAN', name: 'Kanem', capital: 'Mao', pilot: false },
  { code: 'BEG', name: 'Barh el Gazel', capital: 'Moussoro', pilot: false },
  { code: 'BAT', name: 'Batha', capital: 'Ati', pilot: false },
  { code: 'SAL', name: 'Salamat', capital: 'Am Timan', pilot: false },
  { code: 'SIL', name: 'Sila', capital: 'Goz Beïda', pilot: false },
  { code: 'WAD', name: 'Wadi Fira', capital: 'Biltine', pilot: false },
  { code: 'ENO', name: 'Ennedi-Ouest', capital: 'Fada', pilot: false },
  { code: 'ENE', name: 'Ennedi-Est', capital: 'Amdjarass', pilot: false },
  { code: 'TIB', name: 'Tibesti', capital: 'Bardaï', pilot: false },
];

export const TRANSFER_FEE_BRACKETS = [
  { min: 500, max: 10000, fee: 500, label: '500 – 10 000 FCFA' },
  { min: 10001, max: 25000, fee: 1000, label: '10 001 – 25 000 FCFA' },
  { min: 25001, max: 50000, fee: 1500, label: '25 001 – 50 000 FCFA' },
  { min: 50001, max: 100000, fee: 2500, label: '50 001 – 100 000 FCFA' },
  { min: 100001, max: 250000, fee: 4500, label: '100 001 – 250 000 FCFA' },
  { min: 250001, max: 500000, fee: 7500, label: '250 001 – 500 000 FCFA' },
  { min: 500001, max: 1000000, fee: 12000, label: '500 001 – 1 000 000 FCFA' },
  { min: 1000001, max: 50000000, fee: 0, rate: 0.015, label: 'Plus de 1 000 000 FCFA (1,5 %)' },
];

export function calculateTransferFee(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  for (const bracket of TRANSFER_FEE_BRACKETS) {
    if (amount >= bracket.min && amount <= bracket.max) {
      if ('rate' in bracket && typeof bracket.rate === 'number') {
        return Math.round(amount * bracket.rate);
      }
      return bracket.fee;
    }
  }
  return Math.max(500, Math.round(amount * 0.015));
}

export const INITIAL_AGENCIES_SEED = [
  {
    id: 'ag-ndj-central',
    code: 'NDJ-001',
    name: "Agence Centrale N'Djaména",
    province: "N'Djaména",
    city: "N'Djaména",
    address: 'Avenue Charles de Gaulle, 1er Arrondissement',
    managerName: 'Mahamat Saleh Idriss',
    phone: '+235 66 20 10 01',
    status: 'PILOT' as const,
    dailyLimit: 25000000,
    cashBalance: 14500000,
    alertThreshold: 2500000,
    openingHours: '07h30 – 18h30',
  },
  {
    id: 'ag-ndj-demb',
    code: 'NDJ-002',
    name: 'Point de Service Dembé',
    province: "N'Djaména",
    city: "N'Djaména",
    address: 'Carrefour Marché de Dembé',
    managerName: 'Amina Brahim Oumar',
    phone: '+235 66 20 10 02',
    status: 'PILOT' as const,
    dailyLimit: 12000000,
    cashBalance: 6200000,
    alertThreshold: 1500000,
    openingHours: '08h00 – 19h00',
  },
  {
    id: 'ag-mnd-001',
    code: 'MND-001',
    name: 'Agence Régionale Moundou',
    province: 'Logone Occidental',
    city: 'Moundou',
    address: 'Boulevard de la République, Quartier Dombao',
    managerName: 'Ndjerassem Alladoum',
    phone: '+235 66 30 20 01',
    status: 'PILOT' as const,
    dailyLimit: 18000000,
    cashBalance: 9800000,
    alertThreshold: 2000000,
    openingHours: '07h30 – 18h00',
  },
  {
    id: 'ag-abe-001',
    code: 'ABE-001',
    name: 'Agence Régionale Abéché',
    province: 'Ouaddaï',
    city: 'Abéché',
    address: 'Place du Marché Central, Abéché',
    managerName: 'Abdelkerim Moussa',
    phone: '+235 66 40 30 01',
    status: 'PILOT' as const,
    dailyLimit: 15000000,
    cashBalance: 7400000,
    alertThreshold: 1800000,
    openingHours: '07h30 – 18h00',
  },
  {
    id: 'ag-srh-001',
    code: 'SRH-001',
    name: 'Agence Sarh',
    province: 'Moyen-Chari',
    city: 'Sarh',
    address: 'Avenue Félix Éboué, Sarh',
    managerName: 'Kaltouma Djibrine',
    phone: '+235 66 50 40 01',
    status: 'ACTIVE' as const,
    dailyLimit: 10000000,
    cashBalance: 4100000,
    alertThreshold: 1200000,
    openingHours: '08h00 – 17h30',
  },
  {
    id: 'ag-mng-001',
    code: 'MNG-001',
    name: 'Point de Service Mongo',
    province: 'Guéra',
    city: 'Mongo',
    address: 'Quartier Administratif, Mongo',
    managerName: 'Youssouf Adoum',
    phone: '+235 66 60 50 01',
    status: 'ACTIVE' as const,
    dailyLimit: 6000000,
    cashBalance: 920000,
    alertThreshold: 1000000,
    openingHours: '08h00 – 17h00',
  },
];

export const SECURITY_QUESTIONS = [
  'Quelle est votre ville de naissance au Tchad ?',
  'Quel était le nom de votre première école ?',
  'Quel est le nom de votre quartier de résidence principal ?',
  'Quel est le prénom de votre grand-parent maternel ?',
];

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Super Administrateur',
  FINANCE: 'Responsable Financier',
  PROVINCIAL: 'Responsable Provincial',
  BRANCH_MANAGER: "Chef d'Agence",
  AGENT: 'Agent de Guichet',
  CLIENT: 'Client',
};

export const TRANSFER_STATUS_LABELS: Record<string, string> = {
  BROUILLON: 'Brouillon',
  EN_ATTENTE_VALIDATION: 'En attente de validation',
  DISPONIBLE: 'Disponible',
  PAYE: 'Payé',
  ANNULE: 'Annulé',
  EXPIRE: 'Expiré',
  BLOQUE: 'Bloqué',
  REMBOURSE: 'Remboursé',
};

export const BOOTSTRAP_ADMIN_EMAIL = 'narcissendoubahidinoudjilengar@gmail.com';
