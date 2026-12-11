import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateAirforceBaseUrl } from './providers/airforceAdapter';
import type {
  AirforceConfigRecord,
  CreditBalanceRecord,
  CreditTransactionRecord,
  NotificationRecord,
  PricingPlanRecord,
  StudioDatabase,
  SystemSettingsRecord,
  ToolAssignmentKey,
  ToolModelAssignment,
} from './types';

export function sanitizeProviderBaseUrl(raw?: string | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return 'https://api.airforce/v1';
  try {
    return validateAirforceBaseUrl(trimmed);
  } catch {
    return 'https://api.airforce/v1';
  }
}

function resolveWritableDataDir(): string {
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'ai-digital-studio-data');
  }
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    return path.join(os.tmpdir(), 'ai-digital-studio-data');
  }
}

const DATA_DIR = resolveWritableDataDir();
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
const DB_FILE = path.join(DATA_DIR, 'studio-db.json');

function ensureDirs() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  } catch {
    // Fallback to memory-only if filesystem is completely locked
  }
}

function defaultPricingPlans(): PricingPlanRecord[] {
  return [
    {
      id: 'free',
      name: 'Free Plan',
      tagline: 'For evaluating tools and test projects',
      priceMonthlyCents: 0,
      priceYearlyCents: 0,
      monthlyCredits: 50,
      dailyRequestLimit: 25,
      maxVideoDurationSec: 5,
      monthlyImageLimit: 10,
      monthlyDocumentLimit: 5,
      maxFileSizeMb: 10,
      allowedTools: ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'],
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'starter',
      name: 'Starter',
      tagline: 'For solo creators and freelancers',
      priceMonthlyCents: 999,
      priceYearlyCents: 9590,
      monthlyCredits: 500,
      dailyRequestLimit: 150,
      maxVideoDurationSec: 10,
      monthlyImageLimit: 100,
      monthlyDocumentLimit: 50,
      maxFileSizeMb: 25,
      allowedTools: ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'],
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'pro',
      name: 'Pro',
      tagline: 'For marketing teams and active studios',
      priceMonthlyCents: 1999,
      priceYearlyCents: 19190,
      monthlyCredits: 1500,
      dailyRequestLimit: 500,
      maxVideoDurationSec: 15,
      monthlyImageLimit: 400,
      monthlyDocumentLimit: 200,
      maxFileSizeMb: 50,
      allowedTools: ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'],
      isActive: true,
      sortOrder: 3,
    },
    {
      id: 'business',
      name: 'Business',
      tagline: 'For high-volume agencies and enterprises',
      priceMonthlyCents: 4999,
      priceYearlyCents: 47990,
      monthlyCredits: 5000,
      dailyRequestLimit: 2500,
      maxVideoDurationSec: 16,
      monthlyImageLimit: 1500,
      monthlyDocumentLimit: 1000,
      maxFileSizeMb: 100,
      allowedTools: ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'],
      isActive: true,
      sortOrder: 4,
    },
  ];
}

export function defaultToolModelAssignments(): Record<ToolAssignmentKey, ToolModelAssignment> {
  return {
    writer: {
      primary: 'gpt-4o-mini',
      fallbacks: ['claude-sonnet-4.5', 'gemini-3.6-flash', 'mistral-large-4'],
      autoSelect: true,
    },
    translator: {
      primary: 'gemini-3.6-flash',
      fallbacks: ['gpt-4o-mini', 'qwen3.8-27b', 'claude-sonnet-4.5'],
      autoSelect: true,
    },
    cv: {
      primary: 'claude-sonnet-4.5',
      fallbacks: ['gpt-4o-mini', 'gemini-3.6-flash'],
      autoSelect: true,
    },
    document: {
      primary: 'gemini-3.6-flash',
      fallbacks: ['gpt-4o-mini', 'claude-sonnet-4.5'],
      autoSelect: true,
    },
    social: {
      primary: 'gpt-4o-mini',
      fallbacks: ['glm-5.3-flash', 'gemini-3.5-flash-lite'],
      autoSelect: true,
    },
    email: {
      primary: 'gpt-4o-mini',
      fallbacks: ['kimi-k3', 'claude-sonnet-4.5'],
      autoSelect: true,
    },
    image: {
      primary: 'flux-1.1-pro',
      fallbacks: ['image-1', 'nano-banana-flash', 'qwen-image-2.0'],
      autoSelect: true,
    },
    video: {
      primary: 'wan2.6-t2v',
      fallbacks: ['viduq3', 'wan2.2-t2v', 'wanx2.1-t2v'],
      autoSelect: true,
    },
    video_i2v: {
      primary: 'wan2.2-i2v',
      fallbacks: ['wan2.5-i2v', 'seedance-2.5'],
      autoSelect: true,
    },
    tts: {
      primary: 'tts-1',
      fallbacks: ['gpt-4o-mini-tts', 'tts-1-hd'],
      autoSelect: true,
    },
  };
}

export function defaultAirforceConfig(): AirforceConfigRecord {
  const now = new Date().toISOString();
  const hasEnvKey = Boolean(process.env.AIRFORCE_API_KEY);
  return {
    providerId: 'airforce',
    name: 'Api.Airforce',
    baseUrl: sanitizeProviderBaseUrl(process.env.AIRFORCE_BASE_URL),
    encryptedApiKey: null,
    keyHint: hasEnvKey ? 'Server Env (AIRFORCE_API_KEY)' : null,
    envKeyName: 'AIRFORCE_API_KEY',
    enabled: true,
    status: hasEnvKey ? 'healthy' : 'unconfigured',
    timeoutMs: 60_000,
    maxRetries: 2,
    rateLimitRpm: 120,
    costPer1kTokensUsd: 0.0004,
    totalRequests: 0,
    failedRequests: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastCheckedAt: null,
    lastDiscoveryAt: null,
    discoveredModels: [],
    toolModelAssignments: defaultToolModelAssignments(),
    updatedAt: now,
  };
}

function defaultSystemSettings(): SystemSettingsRecord {
  return {
    siteName: 'AI Digital Studio',
    supportEmail: 'support@aidigitalstudio.com',
    defaultLanguage: 'en',
    maintenanceMode: false,
    allowNewRegistrations: true,
    disabledTools: [],
    paymentProviderConfig: {
      stripeEnabled: true,
      paddleEnabled: false,
      currency: 'USD',
    },
    adminClaimed: false,
    adminCredentialHash: null,
  };
}

function createInitialDb(): StudioDatabase {
  return {
    profiles: [],
    pricingPlans: defaultPricingPlans(),
    subscriptions: [],
    creditBalances: [],
    creditTransactions: [],
    airforceConfig: defaultAirforceConfig(),
    aiUsageLogs: [],
    apiErrorLogs: [],
    aiProjects: [],
    generatedImages: [],
    videoJobs: [],
    generatedVideos: [],
    documents: [],
    paymentTransactions: [],
    paymentWebhooks: [],
    systemSettings: defaultSystemSettings(),
    adminLogs: [],
    supportTickets: [],
    notifications: [],
  };
}

class StudioStore {
  private data: StudioDatabase;
  onCreditChange?: (userId: string, balance: CreditBalanceRecord, tx: CreditTransactionRecord) => void;
  onNotification?: (notification: NotificationRecord) => void;

  constructor() {
    ensureDirs();
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StudioDatabase>;
        const defaults = createInitialDb();
        this.data = {
          ...defaults,
          ...parsed,
          pricingPlans: parsed.pricingPlans?.length ? parsed.pricingPlans : defaults.pricingPlans,
          airforceConfig: parsed.airforceConfig
            ? {
                ...defaults.airforceConfig,
                ...parsed.airforceConfig,
                baseUrl: sanitizeProviderBaseUrl(parsed.airforceConfig.baseUrl),
                toolModelAssignments: {
                  ...defaultToolModelAssignments(),
                  ...(parsed.airforceConfig.toolModelAssignments || {}),
                },
              }
            : defaults.airforceConfig,
          apiErrorLogs: Array.isArray(parsed.apiErrorLogs) ? parsed.apiErrorLogs : [],
          systemSettings: { ...defaults.systemSettings, ...(parsed.systemSettings || {}) },
        };
      } catch {
        this.data = createInitialDb();
        this.save();
      }
    } else {
      this.data = createInitialDb();
      this.save();
    }
  }

  get db(): StudioDatabase {
    return this.data;
  }

  save(): void {
    try {
      ensureDirs();
      const tmp = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch {
      // Keep running in-memory if ephemeral disk write fails
    }
  }

  reserveCredits(
    userId: string,
    amount: number,
    referenceId: string,
    idempotencyKey: string,
    description: string
  ): boolean {
    if (amount <= 0) return true;
    if (this.data.creditTransactions.some((t) => t.idempotencyKey === idempotencyKey)) {
      return true;
    }
    const bal = this.data.creditBalances.find((b) => b.userId === userId);
    if (!bal || bal.availableCredits < amount) return false;

    bal.availableCredits -= amount;
    bal.reservedCredits += amount;
    bal.updatedAt = new Date().toISOString();

    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId,
      type: 'reserve',
      amount: -amount,
      balanceAfter: bal.availableCredits,
      referenceId,
      idempotencyKey,
      description,
      createdAt: new Date().toISOString(),
    };
    this.data.creditTransactions.unshift(tx);
    this.save();
    this.onCreditChange?.(userId, bal, tx);
    return true;
  }

  finalizeCredits(
    userId: string,
    amount: number,
    referenceId: string,
    idempotencyKey: string,
    description: string
  ): void {
    if (amount <= 0) return;
    if (this.data.creditTransactions.some((t) => t.idempotencyKey === idempotencyKey)) return;

    const bal = this.data.creditBalances.find((b) => b.userId === userId);
    if (!bal) return;
    bal.reservedCredits = Math.max(0, bal.reservedCredits - amount);
    bal.lifetimeUsed += amount;
    bal.updatedAt = new Date().toISOString();

    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId,
      type: 'debit',
      amount: 0,
      balanceAfter: bal.availableCredits,
      referenceId,
      idempotencyKey,
      description,
      createdAt: new Date().toISOString(),
    };
    this.data.creditTransactions.unshift(tx);
    this.save();
    this.onCreditChange?.(userId, bal, tx);
  }

  refundCredits(
    userId: string,
    amount: number,
    referenceId: string,
    idempotencyKey: string,
    description: string
  ): void {
    if (amount <= 0) return;
    if (this.data.creditTransactions.some((t) => t.idempotencyKey === idempotencyKey)) return;

    const bal = this.data.creditBalances.find((b) => b.userId === userId);
    if (!bal) return;
    bal.availableCredits += amount;
    bal.reservedCredits = Math.max(0, bal.reservedCredits - amount);
    bal.updatedAt = new Date().toISOString();

    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId,
      type: 'refund',
      amount,
      balanceAfter: bal.availableCredits,
      referenceId,
      idempotencyKey,
      description,
      createdAt: new Date().toISOString(),
    };
    this.data.creditTransactions.unshift(tx);
    this.save();
    this.onCreditChange?.(userId, bal, tx);
  }

  grantCredits(
    userId: string,
    amount: number,
    type: 'grant' | 'purchase' | 'admin_adjustment',
    referenceId: string | null,
    idempotencyKey: string | null,
    description: string
  ): number {
    if (idempotencyKey && this.data.creditTransactions.some((t) => t.idempotencyKey === idempotencyKey)) {
      return this.data.creditBalances.find((b) => b.userId === userId)?.availableCredits ?? 0;
    }
    const bal = this.data.creditBalances.find((b) => b.userId === userId);
    if (!bal) return 0;

    const next = Math.max(0, bal.availableCredits + amount);
    const actualDelta = next - bal.availableCredits;
    bal.availableCredits = next;
    if (type === 'purchase' && actualDelta > 0) {
      bal.lifetimePurchased += actualDelta;
    }
    bal.updatedAt = new Date().toISOString();

    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId,
      type,
      amount: actualDelta,
      balanceAfter: bal.availableCredits,
      referenceId,
      idempotencyKey,
      description,
      createdAt: new Date().toISOString(),
    };
    this.data.creditTransactions.unshift(tx);
    this.save();
    this.onCreditChange?.(userId, bal, tx);
    return bal.availableCredits;
  }

  pushNotification(
    userId: string,
    title: string,
    message: string,
    kind: 'info' | 'success' | 'warning' | 'error' = 'info'
  ) {
    const notif: NotificationRecord = {
      id: crypto.randomUUID(),
      userId,
      title,
      message,
      kind,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(notif);
    if (this.data.notifications.length > 500) {
      this.data.notifications = this.data.notifications.slice(0, 500);
    }
    this.save();
    this.onNotification?.(notif);
  }

  logAdminAction(
    adminUserId: string | null,
    adminEmail: string,
    action: string,
    targetType: string,
    targetId: string | null,
    details: Record<string, unknown> = {}
  ) {
    this.data.adminLogs.unshift({
      id: crypto.randomUUID(),
      adminUserId,
      adminEmail,
      action,
      targetType,
      targetId,
      details,
      createdAt: new Date().toISOString(),
    });
    if (this.data.adminLogs.length > 500) {
      this.data.adminLogs = this.data.adminLogs.slice(0, 500);
    }
    this.save();
  }
}

export const store = new StudioStore();
