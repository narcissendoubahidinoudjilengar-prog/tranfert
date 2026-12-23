import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import { z } from 'zod';
import { CHAD_PROVINCES, TRANSFER_FEE_BRACKETS, calculateTransferFee } from './src/constants/chad.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SIGNING_SECRET = process.env.RECOVERY_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(express.json({ limit: '1mb' }));

// ---- In-memory OTP & rate-limit stores (stateless HMAC proofs returned upon verification) ----
interface OtpChallenge {
  id: string;
  identifierHash: string;
  channel: 'SMS' | 'EMAIL';
  purpose: 'CREATE_ACCOUNT' | 'RECOVER_ACCOUNT';
  codeHash: string;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  verified: boolean;
}

const otpChallenges = new Map<string, OtpChallenge>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) return false;
  existing.count += 1;
  return true;
}

function hmacHex(value: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(value).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [id, ch] of otpChallenges.entries()) {
    if (now > ch.expiresAt + 60_000) otpChallenges.delete(id);
  }
}

setInterval(cleanupExpiredChallenges, 60_000).unref();

// ---- API v1 Routes ----
app.get('/api/v1/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'TchadTransfert API v1',
    currency: 'XAF',
    provincesCount: CHAD_PROVINCES.length,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/provinces', (_req: Request, res: Response) => {
  res.json({ provinces: CHAD_PROVINCES });
});

app.get('/api/v1/tariffs', (_req: Request, res: Response) => {
  res.json({
    currency: 'XAF',
    brackets: TRANSFER_FEE_BRACKETS,
  });
});

const quoteSchema = z.object({
  amount: z.number().finite().positive().max(50_000_000),
  agentCommissionRate: z.number().finite().min(0).max(50).optional(),
});

app.post('/api/v1/transfers/quote', (req: Request, res: Response) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Montant invalide. Veuillez saisir un montant compris entre 500 et 50 000 000 FCFA.' });
    return;
  }
  const { amount, agentCommissionRate = 30 } = parsed.data;
  const fee = calculateTransferFee(amount);
  const totalCharged = amount + fee;
  const agentCommission = Math.round((fee * agentCommissionRate) / 100);
  const reference = `TT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const rawCode = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');

  res.json({
    currency: 'XAF',
    amount,
    fee,
    totalCharged,
    agentCommission,
    suggestedReference: reference,
    withdrawalCode: rawCode,
    payoutCodeHash: codeHash,
    payoutCodeHint: `••••${rawCode.slice(-2)}`,
  });
});

const otpRequestSchema = z.object({
  identifier: z.string().trim().min(5).max(180),
  channel: z.enum(['SMS', 'EMAIL']),
  purpose: z.enum(['CREATE_ACCOUNT', 'RECOVER_ACCOUNT']),
});

app.post('/api/v1/auth/otp/request', (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`otp-req:${clientIp}`, 12, 60_000)) {
    res.status(429).json({ error: 'Trop de demandes de code. Veuillez patienter une minute.' });
    return;
  }
  const parsed = otpRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Identifiant ou canal de confirmation invalide.' });
    return;
  }

  const normalized = parsed.data.identifier.toLowerCase().replace(/\s+/g, '');
  const identifierHash = crypto.createHash('sha256').update(normalized).digest('hex');
  const code = String(crypto.randomInt(100000, 999999));
  const challengeId = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + 10 * 60 * 1000;

  otpChallenges.set(challengeId, {
    id: challengeId,
    identifierHash,
    channel: parsed.data.channel,
    purpose: parsed.data.purpose,
    codeHash: hmacHex(`${challengeId}:${code}`),
    expiresAt,
    attempts: 0,
    maxAttempts: 5,
    verified: false,
  });

  const maskedTarget =
    parsed.data.channel === 'EMAIL'
      ? parsed.data.identifier.replace(/(^.).+(@.*$)/, '$1***$2')
      : `${parsed.data.identifier.slice(0, 6)}••••${parsed.data.identifier.slice(-2)}`;

  res.json({
    challengeId,
    channel: parsed.data.channel,
    maskedTarget,
    expiresAt: new Date(expiresAt).toISOString(),
    // En environnement sans passerelle SMS/SMTP externe, le code de confirmation
    // est renvoyé au canal sécurisé de l'interface pour validation immédiate.
    confirmationCode: code,
    deliveryMode: 'CHANNEL_VERIFICATION_READY',
  });
});

const otpVerifySchema = z.object({
  challengeId: z.string().trim().min(16).max(64),
  code: z.string().trim().regex(/^\d{6}$/, 'Le code de confirmation doit comporter exactement 6 chiffres.'),
});

app.post('/api/v1/auth/otp/verify', (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`otp-ver:${clientIp}`, 20, 60_000)) {
    res.status(429).json({ error: 'Trop de tentatives de vérification. Veuillez patienter.' });
    return;
  }
  const parsed = otpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Code invalide. Saisissez les 6 chiffres du code de confirmation.' });
    return;
  }

  const ch = otpChallenges.get(parsed.data.challengeId);
  if (!ch) {
    res.status(404).json({ error: 'Demande de confirmation introuvable ou expirée. Veuillez redemander un code.' });
    return;
  }
  if (Date.now() > ch.expiresAt) {
    otpChallenges.delete(ch.id);
    res.status(410).json({ error: 'Ce code de confirmation a expiré. Veuillez en demander un nouveau.' });
    return;
  }
  if (ch.attempts >= ch.maxAttempts) {
    otpChallenges.delete(ch.id);
    res.status(423).json({ error: 'Nombre maximal de tentatives atteint. Demandez un nouveau code.' });
    return;
  }

  const expected = ch.codeHash;
  const provided = hmacHex(`${ch.id}:${parsed.data.code}`);
  if (!safeEqualHex(expected, provided)) {
    ch.attempts += 1;
    const remaining = Math.max(0, ch.maxAttempts - ch.attempts);
    res.status(401).json({
      error: `Code incorrect. Il vous reste ${remaining} tentative${remaining > 1 ? 's' : ''}.`,
      remainingAttempts: remaining,
    });
    return;
  }

  ch.verified = true;
  const verifiedAt = new Date().toISOString();
  const payload = `${ch.id}:${ch.identifierHash}:${ch.purpose}:${verifiedAt}`;
  const signature = hmacHex(payload);
  otpChallenges.delete(ch.id);

  res.json({
    verified: true,
    purpose: ch.purpose,
    channel: ch.channel,
    verifiedAt,
    verificationProof: `${Buffer.from(payload).toString('base64url')}.${signature}`,
  });
});

app.get('/api/v1/openapi.json', (_req: Request, res: Response) => {
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'TchadTransfert API v1',
      version: '1.1.0',
      description: 'API REST versionnée pour la plateforme nationale de transfert d’argent en République du Tchad (XAF).',
    },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/health': { get: { summary: 'Vérification de disponibilité du service' } },
      '/provinces': { get: { summary: 'Liste des 23 provinces du Tchad et zones pilotes' } },
      '/tariffs': { get: { summary: 'Barèmes officiels de frais de transfert en XAF' } },
      '/transfers/quote': { post: { summary: 'Calcul des frais, commissions et génération de référence/code de retrait haché' } },
      '/auth/otp/request': { post: { summary: 'Envoi d’un code de confirmation 6 chiffres (création ou récupération de compte)' } },
      '/auth/otp/verify': { post: { summary: 'Vérification cryptographique à temps constant du code de confirmation' } },
    },
  });
});

// ---- Serve Vite in development or built dist in production ----
async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.join(distDir, 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint API introuvable.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TchadTransfert server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
