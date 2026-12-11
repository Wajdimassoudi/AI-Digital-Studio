import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decryptSecret } from './cryptoVault';
import { MEDIA_DIR, store } from './db';
import { validateAirforceBaseUrl } from './providers/airforceAdapter';
import { getProviderAdapter } from './providers/registry';
import type { DiscoveredAirforceModel, ModelCapability } from './providers/types';
import {
  syncAirforceConfigToSupabase,
  syncApiErrorToSupabase,
  syncUsageLogToSupabase,
} from './supabaseSync';
import type { ToolAssignmentKey, ToolId } from './types';

const userRateMap = new Map<string, number[]>();
const providerRateMap = new Map<string, number[]>();

export function checkSlidingRateLimit(key: string, maxRequests: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const timestamps = (userRateMap.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    userRateMap.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  userRateMap.set(key, timestamps);
  return true;
}

function checkProviderRateLimit(providerId: string, maxRpm: number): boolean {
  const now = Date.now();
  const timestamps = (providerRateMap.get(providerId) || []).filter((t) => now - t < 60_000);
  if (timestamps.length >= maxRpm) {
    providerRateMap.set(providerId, timestamps);
    return false;
  }
  timestamps.push(now);
  providerRateMap.set(providerId, timestamps);
  return true;
}

export function validateExternalProviderUrl(rawUrl: string): boolean {
  try {
    validateAirforceBaseUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

export function resolveAirforceApiKey(): string | null {
  const cfg = store.db.airforceConfig;
  if (cfg.encryptedApiKey) {
    const decrypted = decryptSecret(cfg.encryptedApiKey);
    if (decrypted) return decrypted;
  }
  if (cfg.envKeyName && process.env[cfg.envKeyName]) {
    return process.env[cfg.envKeyName] || null;
  }
  if (process.env.AIRFORCE_API_KEY) {
    return process.env.AIRFORCE_API_KEY;
  }
  return null;
}

export function recordApiError(params: {
  endpoint: string;
  toolId: ToolAssignmentKey | 'discovery' | 'health_check';
  modelName: string;
  statusCode?: number | null;
  errorMessage: string;
  userId?: string | null;
  latencyMs?: number;
}) {
  const errEntry = {
    id: crypto.randomUUID(),
    providerId: store.db.airforceConfig.providerId,
    endpoint: params.endpoint,
    toolId: params.toolId,
    modelName: params.modelName,
    statusCode: params.statusCode ?? extractStatusCode(params.errorMessage),
    errorMessage: params.errorMessage.slice(0, 500),
    userId: params.userId ?? null,
    latencyMs: params.latencyMs ?? 0,
    createdAt: new Date().toISOString(),
  };
  store.db.apiErrorLogs.unshift(errEntry);
  if (store.db.apiErrorLogs.length > 500) {
    store.db.apiErrorLogs = store.db.apiErrorLogs.slice(0, 500);
  }
  store.save();
  void syncApiErrorToSupabase(errEntry);
}

function extractStatusCode(msg: string): number | null {
  const m = msg.match(/\b(400|401|403|404|408|422|429|500|502|503|504)\b/);
  return m ? Number(m[1]) : null;
}

export function updateAirforceMetrics(success: boolean, latencyMs: number, errorMsg: string | null) {
  const cfg = store.db.airforceConfig;
  cfg.totalRequests += 1;
  if (!success) {
    cfg.failedRequests += 1;
    cfg.lastError = errorMsg;
    const errorRatio = cfg.totalRequests > 0 ? cfg.failedRequests / cfg.totalRequests : 0;
    cfg.status = cfg.failedRequests > 5 && errorRatio > 0.6 ? 'offline' : 'degraded';
  } else {
    cfg.lastError = null;
    cfg.status = 'healthy';
    cfg.avgLatencyMs = cfg.avgLatencyMs === 0 ? latencyMs : Math.round(cfg.avgLatencyMs * 0.7 + latencyMs * 0.3);
  }
  cfg.lastCheckedAt = new Date().toISOString();
  cfg.updatedAt = new Date().toISOString();
  store.save();
  void syncAirforceConfigToSupabase(cfg);
}

function modelMatchesCapability(model: DiscoveredAirforceModel, cap: ModelCapability): boolean {
  if (model.status === 'down' || model.status === 'major_outage') return false;
  switch (cap) {
    case 'chat':
      return model.supportsChat || model.mediaType === 'chat';
    case 'vision':
      return model.supportsVision;
    case 'documents':
      return model.supportsDocuments || model.supportsChat;
    case 'image':
      return model.supportsImages || model.mediaType === 'image';
    case 'video_t2v':
      return (
        model.mediaType === 'video' &&
        (!model.videoCaps?.modes?.length || model.videoCaps.modes.includes('text'))
      );
    case 'video_i2v':
      return (
        model.mediaType === 'video' &&
        (model.videoCaps?.modes?.includes('image') || /i2v/i.test(model.id))
      );
    case 'tts':
      return model.mediaType === 'audio' && /tts|speech/i.test(model.id);
    default:
      return false;
  }
}

export function resolveModelChain(assignmentKey: ToolAssignmentKey, capability: ModelCapability): string[] {
  const cfg = store.db.airforceConfig;
  const assignment = cfg.toolModelAssignments[assignmentKey];
  const catalog = cfg.discoveredModels;
  const catalogMap = new Map(catalog.map((m) => [m.id, m]));

  const ordered: string[] = [];
  const pushIfValid = (modelId: string) => {
    const clean = modelId?.trim();
    if (!clean || ordered.includes(clean)) return;
    if (catalog.length > 0) {
      const meta = catalogMap.get(clean);
      if (meta && (meta.status === 'down' || meta.status === 'major_outage')) {
        return;
      }
    }
    ordered.push(clean);
  };

  if (assignment) {
    pushIfValid(assignment.primary);
    for (const fb of assignment.fallbacks) {
      pushIfValid(fb);
    }
  }

  // Automatic discovery fallback if catalog is populated and autoSelect is enabled
  if ((assignment?.autoSelect ?? true) && catalog.length > 0) {
    const operationalMatches = catalog
      .filter((m) => modelMatchesCapability(m, capability) && m.status === 'operational')
      .sort((a, b) => {
        // Prefer standard/free-tier reliable models over experimental ones
        if (a.supportsDocuments !== b.supportsDocuments && capability === 'documents') {
          return a.supportsDocuments ? -1 : 1;
        }
        return (a.pricePerMillionInput || 0) - (b.pricePerMillionInput || 0);
      });

    for (const m of operationalMatches.slice(0, 6)) {
      pushIfValid(m.id);
    }
  }

  // If catalog marked configured models down, still allow primary if no alternative exists
  if (ordered.length === 0 && assignment?.primary) {
    ordered.push(assignment.primary);
  }

  return ordered;
}

export async function discoverAirforceModels(): Promise<{
  models: DiscoveredAirforceModel[];
  summary: {
    total: number;
    operational: number;
    chat: number;
    image: number;
    video: number;
    tts: number;
    musicAvailable: boolean;
  };
}> {
  const cfg = store.db.airforceConfig;
  const apiKey = resolveAirforceApiKey();
  const adapter = getProviderAdapter(cfg.providerId);
  const start = Date.now();

  try {
    const models = await adapter.discoverModels(cfg.baseUrl, apiKey);
    cfg.discoveredModels = models;
    cfg.lastDiscoveryAt = new Date().toISOString();
    cfg.updatedAt = new Date().toISOString();
    store.save();

    const operational = models.filter((m) => m.status === 'operational');
    const summary = {
      total: models.length,
      operational: operational.length,
      chat: operational.filter((m) => modelMatchesCapability(m, 'chat')).length,
      image: operational.filter((m) => modelMatchesCapability(m, 'image')).length,
      video: operational.filter((m) => m.mediaType === 'video').length,
      tts: operational.filter((m) => modelMatchesCapability(m, 'tts')).length,
      musicAvailable: operational.some((m) => /suno|music|lyria/i.test(m.id)),
    };

    return { models, summary };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordApiError({
      endpoint: '/v1/models',
      toolId: 'discovery',
      modelName: 'catalog',
      errorMessage: msg,
      latencyMs: Date.now() - start,
    });
    throw err;
  }
}

let lastAutoDiscoveryAttemptAt = 0;

export async function ensureModelsDiscovered(maxWaitMs = 2500): Promise<void> {
  const cfg = store.db.airforceConfig;
  if (!cfg.enabled || cfg.discoveredModels.length > 0) return;
  const now = Date.now();
  if (now - lastAutoDiscoveryAttemptAt < 60_000) return;
  lastAutoDiscoveryAttemptAt = now;

  try {
    await Promise.race([
      discoverAirforceModels(),
      new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
    ]);
  } catch {
    // Non-fatal auto-discovery
  }
}

export async function testAirforceConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
  modelsCount?: number;
}> {
  const cfg = store.db.airforceConfig;
  const apiKey = resolveAirforceApiKey();
  const adapter = getProviderAdapter(cfg.providerId);
  const probeModel = cfg.toolModelAssignments.writer?.primary || 'gpt-4o-mini';

  const result = await adapter.testConnection(cfg.baseUrl, apiKey, probeModel);
  if (result.ok) {
    updateAirforceMetrics(true, result.latencyMs, null);
    try {
      await discoverAirforceModels();
    } catch {
      // Discovery already logged
    }
  } else {
    cfg.status = apiKey ? 'degraded' : 'unconfigured';
    cfg.lastError = result.message;
    cfg.lastCheckedAt = new Date().toISOString();
    store.save();
    recordApiError({
      endpoint: '/v1/chat/completions',
      toolId: 'health_check',
      modelName: probeModel,
      errorMessage: result.message,
      latencyMs: result.latencyMs,
    });
  }
  return result;
}

export interface TextGenerationRequest {
  userId: string;
  toolId: ToolId;
  prompt: string;
  systemInstruction?: string;
  isSensitiveDoc?: boolean;
  creditsCost: number;
  jsonMode?: boolean;
}

export interface TextGenerationResult {
  text: string;
  providerName: string;
  modelName: string;
  latencyMs: number;
  failoverUsed: boolean;
  attemptCount: number;
}

export async function runTextGateway(req: TextGenerationRequest): Promise<TextGenerationResult> {
  if (store.db.systemSettings.disabledTools.includes(req.toolId)) {
    throw new Error(`The ${req.toolId} tool is currently disabled by an administrator.`);
  }

  const cfg = store.db.airforceConfig;
  if (!cfg.enabled) {
    throw new Error('Api.Airforce gateway is currently disabled by an administrator.');
  }

  const apiKey = resolveAirforceApiKey();
  if (!apiKey) {
    throw new Error(
      'No Api.Airforce API key configured. Set AIRFORCE_API_KEY in server environment or save it in Admin > Api.Airforce Config.'
    );
  }

  const sub = store.db.subscriptions.find((s) => s.userId === req.userId);
  const plan = store.db.pricingPlans.find((p) => p.id === (sub?.planId || 'free'));
  if (!checkSlidingRateLimit(`user:${req.userId}`, Math.max(15, Math.min(120, plan?.dailyRequestLimit || 25)), 60_000)) {
    throw new Error('Rate limit exceeded. Please wait a moment before sending more requests.');
  }
  if (!checkProviderRateLimit(cfg.providerId, cfg.rateLimitRpm)) {
    throw new Error('Gateway RPM capacity reached. Please retry in a few seconds.');
  }

  const capability: ModelCapability = req.toolId === 'document' ? 'documents' : 'chat';
  const modelChain = resolveModelChain(req.toolId, capability);
  if (modelChain.length === 0) {
    throw new Error(`No operational Airforce models assigned or discovered for ${req.toolId}.`);
  }

  const requestId = crypto.randomUUID();
  const reserved = store.reserveCredits(
    req.userId,
    req.creditsCost,
    requestId,
    `res_${requestId}`,
    `${req.toolId} generation`
  );
  if (!reserved) {
    throw new Error('Insufficient credits. Please upgrade your plan or purchase a credit pack.');
  }

  const adapter = getProviderAdapter(cfg.providerId);
  let lastError = 'All Airforce models in fallback chain failed';

  for (let i = 0; i < modelChain.length; i++) {
    const modelName = modelChain[i];
    const start = Date.now();
    try {
      const output = await adapter.generateText(cfg.baseUrl, apiKey, {
        model: modelName,
        prompt: req.prompt,
        systemInstruction: req.systemInstruction,
        jsonMode: req.jsonMode,
        timeoutMs: cfg.timeoutMs,
        maxRetries: cfg.maxRetries,
      });

      const latencyMs = Date.now() - start;
      updateAirforceMetrics(true, latencyMs, null);

      store.finalizeCredits(
        req.userId,
        req.creditsCost,
        requestId,
        `fin_${requestId}`,
        `${req.toolId} completed via ${modelName}`
      );

      const usageEntry = {
        id: crypto.randomUUID(),
        userId: req.userId,
        toolId: req.toolId,
        providerId: cfg.providerId,
        providerName: cfg.name,
        modelName,
        attemptCount: i + 1,
        fallbackUsed: i > 0,
        tokensIn: output.tokensIn,
        tokensOut: output.tokensOut,
        creditsCharged: req.creditsCost,
        estimatedCostUsd: output.estimatedCostUsd,
        latencyMs,
        status: (i === 0 ? 'success' : 'failover_success') as 'success' | 'failover_success',
        errorMessage: null,
        createdAt: new Date().toISOString(),
      };
      store.db.aiUsageLogs.unshift(usageEntry);
      if (store.db.aiUsageLogs.length > 2000) {
        store.db.aiUsageLogs = store.db.aiUsageLogs.slice(0, 2000);
      }
      store.save();
      void syncUsageLogToSupabase(usageEntry);

      return {
        text: output.text,
        providerName: cfg.name,
        modelName,
        latencyMs,
        failoverUsed: i > 0,
        attemptCount: i + 1,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      lastError = err instanceof Error ? err.message : String(err);
      updateAirforceMetrics(false, latencyMs, lastError);
      recordApiError({
        endpoint: '/v1/chat/completions',
        toolId: req.toolId,
        modelName,
        errorMessage: lastError,
        userId: req.userId,
        latencyMs,
      });
      const failedUsageEntry = {
        id: crypto.randomUUID(),
        userId: req.userId,
        toolId: req.toolId,
        providerId: cfg.providerId,
        providerName: cfg.name,
        modelName,
        attemptCount: i + 1,
        fallbackUsed: i > 0,
        tokensIn: 0,
        tokensOut: 0,
        creditsCharged: 0,
        estimatedCostUsd: 0,
        latencyMs,
        status: 'failed' as const,
        errorMessage: lastError,
        createdAt: new Date().toISOString(),
      };
      store.db.aiUsageLogs.unshift(failedUsageEntry);
      store.save();
      void syncUsageLogToSupabase(failedUsageEntry);
    }
  }

  store.refundCredits(
    req.userId,
    req.creditsCost,
    requestId,
    `ref_${requestId}`,
    `Automatic refund: ${lastError}`
  );
  throw new Error(formatFriendlyProviderError(lastError));
}

export async function runImageGateway(params: {
  userId: string;
  prompt: string;
  aspectRatio: string;
  style: string;
  creditsCost: number;
}): Promise<{
  imageId: string;
  fileName: string;
  mimeType: string;
  providerName: string;
  modelName: string;
}> {
  if (store.db.systemSettings.disabledTools.includes('image')) {
    throw new Error('The image generator tool is currently disabled by an administrator.');
  }

  const cfg = store.db.airforceConfig;
  if (!cfg.enabled) {
    throw new Error('Api.Airforce gateway is currently disabled by an administrator.');
  }
  const apiKey = resolveAirforceApiKey();
  if (!apiKey) {
    throw new Error('No Api.Airforce API key configured for image generation.');
  }

  const modelChain = resolveModelChain('image', 'image');
  if (modelChain.length === 0) {
    throw new Error('No operational Airforce image generation models available.');
  }

  const requestId = crypto.randomUUID();
  const reserved = store.reserveCredits(
    params.userId,
    params.creditsCost,
    requestId,
    `img_res_${requestId}`,
    'AI Image generation'
  );
  if (!reserved) {
    throw new Error('Insufficient credits for image generation.');
  }

  const adapter = getProviderAdapter(cfg.providerId);
  const styledPrompt =
    params.style && params.style !== 'Natural'
      ? `${params.prompt}. Visual style: ${params.style}.`
      : params.prompt;

  let lastError = 'Image generation failed';
  for (let i = 0; i < modelChain.length; i++) {
    const modelName = modelChain[i];
    const start = Date.now();
    try {
      const result = await adapter.generateImage(cfg.baseUrl, apiKey, {
        model: modelName,
        prompt: styledPrompt,
        aspectRatio: params.aspectRatio || '1:1',
        timeoutMs: 90_000,
      });

      const ext = result.mimeType.includes('jpeg') ? 'jpg' : 'png';
      const fileName = `img_${requestId}.${ext}`;
      fs.writeFileSync(path.join(MEDIA_DIR, fileName), result.buffer);

      const latencyMs = Date.now() - start;
      updateAirforceMetrics(true, latencyMs, null);
      store.finalizeCredits(
        params.userId,
        params.creditsCost,
        requestId,
        `img_fin_${requestId}`,
        `AI Image generated (${modelName})`
      );

      const imageRecord = {
        id: requestId,
        userId: params.userId,
        prompt: params.prompt,
        aspectRatio: params.aspectRatio || '1:1',
        style: params.style || 'Natural',
        providerName: cfg.name,
        modelName,
        fileName,
        mimeType: result.mimeType,
        creditsSpent: params.creditsCost,
        createdAt: new Date().toISOString(),
      };
      store.db.generatedImages.unshift(imageRecord);
      const imageUsageEntry = {
        id: crypto.randomUUID(),
        userId: params.userId,
        toolId: 'image' as const,
        providerId: cfg.providerId,
        providerName: cfg.name,
        modelName,
        attemptCount: i + 1,
        fallbackUsed: i > 0,
        tokensIn: Math.ceil(styledPrompt.length / 4),
        tokensOut: 1000,
        creditsCharged: params.creditsCost,
        estimatedCostUsd: 0.02,
        latencyMs,
        status: (i === 0 ? 'success' : 'failover_success') as 'success' | 'failover_success',
        errorMessage: null,
        createdAt: new Date().toISOString(),
      };
      store.db.aiUsageLogs.unshift(imageUsageEntry);
      store.save();
      void syncUsageLogToSupabase(imageUsageEntry);

      return {
        imageId: imageRecord.id,
        fileName,
        mimeType: result.mimeType,
        providerName: cfg.name,
        modelName,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      lastError = err instanceof Error ? err.message : String(err);
      updateAirforceMetrics(false, latencyMs, lastError);
      recordApiError({
        endpoint: '/v1/images/generations',
        toolId: 'image',
        modelName,
        errorMessage: lastError,
        userId: params.userId,
        latencyMs,
      });
    }
  }

  store.refundCredits(
    params.userId,
    params.creditsCost,
    requestId,
    `img_ref_${requestId}`,
    `Image refund: ${lastError}`
  );
  throw new Error(formatFriendlyProviderError(lastError));
}

export function getAirforceCapabilitiesSummary() {
  const cfg = store.db.airforceConfig;
  const hasKey = Boolean(resolveAirforceApiKey());
  const catalog = cfg.discoveredModels;
  const operational = catalog.filter((m) => m.status === 'operational');

  const videoModels = operational.filter((m) => m.mediaType === 'video');
  const t2vModels = videoModels.filter((m) => modelMatchesCapability(m, 'video_t2v'));
  const i2vModels = videoModels.filter((m) => modelMatchesCapability(m, 'video_i2v'));
  const ttsModels = operational.filter((m) => modelMatchesCapability(m, 'tts'));
  const musicOperational = operational.some((m) => /suno|music|lyria/i.test(m.id));

  // If catalog hasn't been fetched yet, fall back to documented Airforce limits (5s / 10s / 15s)
  const allowedDurationsSet = new Set<number>();
  for (const vm of t2vModels) {
    if (vm.videoCaps?.allowed_durations_s?.length) {
      for (const d of vm.videoCaps.allowed_durations_s) allowedDurationsSet.add(d);
    } else if (vm.videoCaps) {
      for (const d of [5, 10, 15]) {
        if (d >= vm.videoCaps.min_duration_s && d <= vm.videoCaps.max_duration_s) {
          allowedDurationsSet.add(d);
        }
      }
    }
  }
  const supportedDurations =
    allowedDurationsSet.size > 0
      ? Array.from(allowedDurationsSet).sort((a, b) => a - b)
      : [5, 10, 15];

  return {
    providerId: cfg.providerId,
    providerName: cfg.name,
    baseUrl: cfg.baseUrl,
    enabled: cfg.enabled,
    hasKey,
    status: cfg.status,
    discoveredCount: catalog.length,
    operationalCount: operational.length,
    t2vSupported: cfg.enabled && (catalog.length === 0 || t2vModels.length > 0),
    i2vSupported: cfg.enabled && (catalog.length === 0 || i2vModels.length > 0),
    ttsSupported: cfg.enabled && (catalog.length === 0 || ttsModels.length > 0),
    musicSupported: musicOperational,
    supportedDurations,
    activeVideoModels: videoModels.map((v) => ({
      id: v.id,
      status: v.status,
      modes: v.videoCaps?.modes || ['text'],
      aspectRatios: v.videoCaps?.aspect_ratios || ['9:16', '16:9', '1:1'],
      minDuration: v.videoCaps?.min_duration_s || 2,
      maxDuration: v.videoCaps?.max_duration_s || 15,
    })),
    activeTtsModels: ttsModels.map((t) => t.id),
  };
}

export function getHealthSnapshot() {
  const cfg = store.db.airforceConfig;
  const catalog = cfg.discoveredModels;
  const logs = store.db.aiUsageLogs;
  const errors = store.db.apiErrorLogs;

  const totalRequests = logs.length;
  const failedRequests = logs.filter((l) => l.status === 'failed').length;
  const failoverSuccessCount = logs.filter((l) => l.status === 'failover_success').length;
  const successRate =
    totalRequests > 0 ? Number((((totalRequests - failedRequests) / totalRequests) * 100).toFixed(1)) : 100;

  const byModelMap = new Map<
    string,
    { model: string; requests: number; failures: number; avgLatencyMs: number; totalCostUsd: number }
  >();
  for (const log of logs) {
    const cur = byModelMap.get(log.modelName) || {
      model: log.modelName,
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalCostUsd: 0,
    };
    cur.requests += 1;
    if (log.status === 'failed') cur.failures += 1;
    cur.avgLatencyMs = cur.requests === 1 ? log.latencyMs : Math.round((cur.avgLatencyMs * (cur.requests - 1) + log.latencyMs) / cur.requests);
    cur.totalCostUsd = Number((cur.totalCostUsd + log.estimatedCostUsd).toFixed(5));
    byModelMap.set(log.modelName, cur);
  }

  return {
    providerId: cfg.providerId,
    providerName: cfg.name,
    baseUrl: cfg.baseUrl,
    status: cfg.status,
    enabled: cfg.enabled,
    hasKey: Boolean(resolveAirforceApiKey()),
    lastCheckedAt: cfg.lastCheckedAt,
    lastDiscoveryAt: cfg.lastDiscoveryAt,
    avgLatencyMs: cfg.avgLatencyMs,
    totalRequests,
    failedRequests,
    failoverSuccessCount,
    successRatePct: successRate,
    catalogSummary: {
      total: catalog.length,
      operational: catalog.filter((m) => m.status === 'operational').length,
      downOrOutage: catalog.filter((m) => m.status === 'down' || m.status === 'major_outage').length,
      chat: catalog.filter((m) => m.status === 'operational' && modelMatchesCapability(m, 'chat')).length,
      image: catalog.filter((m) => m.status === 'operational' && modelMatchesCapability(m, 'image')).length,
      video: catalog.filter((m) => m.status === 'operational' && m.mediaType === 'video').length,
      audioTts: catalog.filter((m) => m.status === 'operational' && modelMatchesCapability(m, 'tts')).length,
      musicOperational: catalog.some((m) => m.status === 'operational' && /suno|music/i.test(m.id)),
    },
    modelMetrics: Array.from(byModelMap.values()).sort((a, b) => b.requests - a.requests),
    recentErrors: errors.slice(0, 80),
  };
}

export function formatFriendlyProviderError(raw: string): string {
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401')) {
    return 'Api.Airforce authentication failed (HTTP 401). Verify your AIRFORCE_API_KEY in Admin > Api.Airforce Config.';
  }
  if (raw.includes('429') || raw.includes('rate limit') || raw.includes('Rate limit')) {
    return 'Api.Airforce rate limit reached (HTTP 429). Please retry in a moment or verify your API key tier.';
  }
  return raw;
}
