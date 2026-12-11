import type { DiscoveredAirforceModel } from './providers/types.ts';

export type UserRole = 'user' | 'moderator' | 'admin' | 'super_admin';
export type ToolId =
  | 'writer'
  | 'translator'
  | 'cv'
  | 'document'
  | 'image'
  | 'video'
  | 'social'
  | 'email';

export type ToolAssignmentKey = ToolId | 'video_i2v' | 'tts';

export interface ToolModelAssignment {
  primary: string;
  fallbacks: string[];
  autoSelect: boolean;
}

export interface AirforceConfigRecord {
  providerId: string;
  name: string;
  baseUrl: string;
  encryptedApiKey: string | null;
  keyHint: string | null;
  envKeyName: string;
  enabled: boolean;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  timeoutMs: number;
  maxRetries: number;
  rateLimitRpm: number;
  costPer1kTokensUsd: number;
  totalRequests: number;
  failedRequests: number;
  avgLatencyMs: number;
  lastError: string | null;
  lastCheckedAt: string | null;
  lastDiscoveryAt: string | null;
  discoveredModels: DiscoveredAirforceModel[];
  toolModelAssignments: Record<ToolAssignmentKey, ToolModelAssignment>;
  updatedAt: string;
}

export interface ApiErrorLogRecord {
  id: string;
  providerId: string;
  endpoint: string;
  toolId: ToolAssignmentKey | 'discovery' | 'health_check';
  modelName: string;
  statusCode: number | null;
  errorMessage: string;
  userId: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface ProfileRecord {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  company: string;
  avatarUrl: string | null;
  locale: 'en' | 'ar' | 'fr';
  themePreference: 'light' | 'dark';
  status: 'active' | 'suspended' | 'deleted';
  role: UserRole;
  resetToken: string | null;
  resetTokenExpiresAt: string | null;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PricingPlanRecord {
  id: 'free' | 'starter' | 'pro' | 'business';
  name: string;
  tagline: string;
  priceMonthlyCents: number;
  priceYearlyCents: number;
  monthlyCredits: number;
  dailyRequestLimit: number;
  maxVideoDurationSec: number;
  monthlyImageLimit: number;
  monthlyDocumentLimit: number;
  maxFileSizeMb: number;
  allowedTools: ToolId[];
  isActive: boolean;
  sortOrder: number;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planId: 'free' | 'starter' | 'pro' | 'business';
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  billingCycle: 'monthly' | 'yearly';
  provider: 'stripe' | 'paddle' | 'manual';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}

export interface CreditBalanceRecord {
  userId: string;
  availableCredits: number;
  reservedCredits: number;
  lifetimePurchased: number;
  lifetimeUsed: number;
  updatedAt: string;
}

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  type: 'grant' | 'purchase' | 'reserve' | 'debit' | 'refund' | 'admin_adjustment' | 'expiry';
  amount: number;
  balanceAfter: number;
  referenceId: string | null;
  idempotencyKey: string | null;
  description: string;
  createdAt: string;
}

export interface AiUsageLogRecord {
  id: string;
  userId: string;
  toolId: ToolId;
  providerId: string;
  providerName: string;
  modelName: string;
  attemptCount: number;
  fallbackUsed: boolean;
  tokensIn: number;
  tokensOut: number;
  creditsCharged: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'success' | 'failed' | 'failover_success';
  errorMessage: string | null;
  createdAt: string;
}

export interface AiProjectRecord {
  id: string;
  userId: string;
  toolId: ToolId;
  title: string;
  language: string;
  inputPayload: Record<string, unknown>;
  outputContent: string;
  metadata: Record<string, unknown>;
  creditsSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedImageRecord {
  id: string;
  userId: string;
  prompt: string;
  aspectRatio: string;
  style: string;
  providerName: string;
  modelName: string;
  fileName: string;
  mimeType: string;
  creditsSpent: number;
  createdAt: string;
}

export interface VideoGenerationJobRecord {
  id: string;
  userId: string;
  mode: 'text_to_video' | 'image_to_video';
  category: string;
  prompt: string;
  sourceImageFileName: string | null;
  aspectRatio: '9:16' | '1:1' | '16:9';
  requestedDurationSec: number;
  includeScript: boolean;
  includeVoiceover: boolean;
  includeSubtitles: boolean;
  includeMusic: boolean;
  voiceName: string;
  language: string;
  status:
    | 'queued'
    | 'generating_script'
    | 'rendering_video'
    | 'generating_voiceover'
    | 'completed'
    | 'failed';
  progressPct: number;
  creditsReserved: number;
  providerId: string;
  modelName: string;
  remoteTaskId: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface GeneratedVideoRecord {
  id: string;
  jobId: string;
  userId: string;
  title: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  actualDurationSec: number;
  videoFileName: string;
  voiceoverFileName: string | null;
  musicFileName: string | null;
  scriptText: string | null;
  subtitlesSrt: string | null;
  providerName: string;
  modelName: string;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  userId: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  extractedText: string;
  wordCount: number;
  lastSummary: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface PaymentTransactionRecord {
  id: string;
  userId: string;
  provider: 'stripe' | 'paddle' | 'manual';
  checkoutSessionId: string;
  paymentIntentId: string | null;
  kind: 'subscription' | 'credit_pack';
  planId: 'free' | 'starter' | 'pro' | 'business' | null;
  billingCycle: 'monthly' | 'yearly' | null;
  creditsGranted: number;
  amountCents: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  createdAt: string;
  updatedAt: string;
}

export interface PaymentWebhookRecord {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  processed: boolean;
  processingError: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface SystemSettingsRecord {
  siteName: string;
  supportEmail: string;
  defaultLanguage: 'en' | 'ar' | 'fr';
  maintenanceMode: boolean;
  allowNewRegistrations: boolean;
  disabledTools: ToolId[];
  paymentProviderConfig: {
    stripeEnabled: boolean;
    paddleEnabled: boolean;
    currency: string;
  };
  adminClaimed: boolean;
  adminCredentialHash: string | null;
}

export interface AdminLogRecord {
  id: string;
  adminUserId: string | null;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  createdAt: string;
}

export interface StudioDatabase {
  profiles: ProfileRecord[];
  pricingPlans: PricingPlanRecord[];
  subscriptions: SubscriptionRecord[];
  creditBalances: CreditBalanceRecord[];
  creditTransactions: CreditTransactionRecord[];
  airforceConfig: AirforceConfigRecord;
  aiUsageLogs: AiUsageLogRecord[];
  apiErrorLogs: ApiErrorLogRecord[];
  aiProjects: AiProjectRecord[];
  generatedImages: GeneratedImageRecord[];
  videoJobs: VideoGenerationJobRecord[];
  generatedVideos: GeneratedVideoRecord[];
  documents: DocumentRecord[];
  paymentTransactions: PaymentTransactionRecord[];
  paymentWebhooks: PaymentWebhookRecord[];
  systemSettings: SystemSettingsRecord;
  adminLogs: AdminLogRecord[];
  supportTickets: SupportTicketRecord[];
  notifications: NotificationRecord[];
}
