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

export type LocaleCode = 'en' | 'ar' | 'fr';

export interface CreditBalance {
  availableCredits: number;
  reservedCredits: number;
  lifetimePurchased: number;
  lifetimeUsed: number;
}

export interface PricingPlan {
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

export interface SubscriptionInfo {
  id: string;
  planId: 'free' | 'starter' | 'pro' | 'business';
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  billingCycle: 'monthly' | 'yearly';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface StudioUser {
  id: string;
  email: string;
  fullName: string;
  company: string;
  avatarUrl: string | null;
  locale: LocaleCode;
  themePreference: 'light' | 'dark';
  status: 'active' | 'suspended' | 'deleted';
  role: 'user' | 'moderator' | 'admin' | 'super_admin';
  createdAt: string;
  credits: CreditBalance;
  subscription: SubscriptionInfo | null;
  plan: PricingPlan | null;
}

export interface CreditPack {
  id: string;
  name: string;
  credits: number;
  amountCents: number;
}

export interface AirforceCapabilitiesSummary {
  providerId: string;
  providerName: string;
  baseUrl: string;
  enabled: boolean;
  hasKey: boolean;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  discoveredCount: number;
  operationalCount: number;
  t2vSupported: boolean;
  i2vSupported: boolean;
  ttsSupported: boolean;
  musicSupported: boolean;
  supportedDurations: number[];
  activeVideoModels: Array<{
    id: string;
    status: string;
    modes: string[];
    aspectRatios: string[];
    minDuration: number;
    maxDuration: number;
  }>;
  activeTtsModels: string[];
}

export interface BootstrapConfig {
  siteName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  allowNewRegistrations: boolean;
  disabledTools: ToolId[];
  adminClaimed: boolean;
  plans: PricingPlan[];
  creditPacks: CreditPack[];
  airforceCapabilities: AirforceCapabilitiesSummary;
}

export interface AiProject {
  id: string;
  toolId: ToolId;
  title: string;
  language: string;
  outputContent: string;
  creditsSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedImageItem {
  id: string;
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

export interface VideoGenerationJob {
  id: string;
  mode: 'text_to_video' | 'image_to_video';
  category: string;
  prompt: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  requestedDurationSec: number;
  status: 'queued' | 'generating_script' | 'rendering_video' | 'generating_voiceover' | 'completed' | 'failed';
  progressPct: number;
  creditsReserved: number;
  providerId: string;
  modelName: string;
  remoteTaskId: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface GeneratedVideoItem {
  id: string;
  jobId: string;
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

export interface DiscoveredAirforceModelClient {
  id: string;
  ownedBy: string;
  status: string;
  tier: string;
  accessTiers: string[];
  maxTokens: number;
  mediaType: 'chat' | 'image' | 'video' | 'audio' | 'other';
  supportsChat: boolean;
  supportsImages: boolean;
  supportsVision: boolean;
  supportsDocuments: boolean;
  supportsReasoning: boolean;
  videoCaps: {
    modes: string[];
    aspect_ratios: string[];
    qualities: string[];
    min_duration_s: number;
    max_duration_s: number;
    allowed_durations_s: number[];
  } | null;
  pricePerMillionInput: number;
  pricePerMillionOutput: number;
}

export interface ToolModelAssignmentClient {
  primary: string;
  fallbacks: string[];
  autoSelect: boolean;
}

export interface AirforceConfigClient {
  providerId: string;
  name: string;
  baseUrl: string;
  hasKey: boolean;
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
  discoveredModels: DiscoveredAirforceModelClient[];
  toolModelAssignments: Record<ToolAssignmentKey, ToolModelAssignmentClient>;
  registeredAdapters: Array<{ id: string; name: string }>;
}

export interface ApiErrorLogClient {
  id: string;
  providerId: string;
  endpoint: string;
  toolId: string;
  modelName: string;
  statusCode: number | null;
  errorMessage: string;
  userId: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface ApiHealthSnapshot {
  providerId: string;
  providerName: string;
  baseUrl: string;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  enabled: boolean;
  hasKey: boolean;
  lastCheckedAt: string | null;
  lastDiscoveryAt: string | null;
  avgLatencyMs: number;
  totalRequests: number;
  failedRequests: number;
  failoverSuccessCount: number;
  successRatePct: number;
  catalogSummary: {
    total: number;
    operational: number;
    downOrOutage: number;
    chat: number;
    image: number;
    video: number;
    audioTts: number;
    musicOperational: boolean;
  };
  modelMetrics: Array<{
    model: string;
    requests: number;
    failures: number;
    avgLatencyMs: number;
    totalCostUsd: number;
  }>;
  recentErrors: ApiErrorLogClient[];
}
