import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sanitizeProviderBaseUrl, store } from './db';
import type {
  AiProjectRecord,
  AiUsageLogRecord,
  AirforceConfigRecord,
  ApiErrorLogRecord,
  CreditBalanceRecord,
  CreditTransactionRecord,
  NotificationRecord,
  ProfileRecord,
  SubscriptionRecord,
  SupportTicketRecord,
  SystemSettingsRecord,
  ToolAssignmentKey,
  ToolId,
  ToolModelAssignment,
  UserRole,
} from './types';

function getSupabaseCreds() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

export function isSupabaseEnabled(): boolean {
  const { url, key } = getSupabaseCreds();
  return Boolean(url && key);
}

let cachedClient: SupabaseClient | null = null;
let cachedCredSig = '';

function getAdminClient(): SupabaseClient | null {
  const { url, key } = getSupabaseCreds();
  if (!url || !key) return null;
  const sig = `${url}|${key.slice(0, 12)}`;
  if (!cachedClient || cachedCredSig !== sig) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedCredSig = sig;
  }
  return cachedClient;
}

function createEphemeralAuthClient(): SupabaseClient | null {
  const { url, key } = getSupabaseCreds();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function pickHighestRole(roles: Array<{ role?: string }> | null | undefined): UserRole {
  const list = (roles || []).map((r) => r.role);
  if (list.includes('super_admin')) return 'super_admin';
  if (list.includes('admin')) return 'admin';
  if (list.includes('moderator')) return 'moderator';
  return 'user';
}

function upsertStoreUser(params: {
  profile: ProfileRecord;
  credits?: CreditBalanceRecord | null;
  subscription?: SubscriptionRecord | null;
}) {
  const idx = store.db.profiles.findIndex((p) => p.id === params.profile.id);
  if (idx >= 0) {
    store.db.profiles[idx] = { ...store.db.profiles[idx], ...params.profile };
  } else {
    store.db.profiles.push(params.profile);
  }

  if (params.credits) {
    const bIdx = store.db.creditBalances.findIndex((b) => b.userId === params.profile.id);
    if (bIdx >= 0) {
      store.db.creditBalances[bIdx] = params.credits;
    } else {
      store.db.creditBalances.push(params.credits);
    }
  }

  if (params.subscription) {
    const sIdx = store.db.subscriptions.findIndex((s) => s.userId === params.profile.id);
    if (sIdx >= 0) {
      store.db.subscriptions[sIdx] = params.subscription;
    } else {
      store.db.subscriptions.push(params.subscription);
    }
  }
}

export async function hydrateUserFromSupabase(userId: string): Promise<ProfileRecord | null> {
  const sb = getAdminClient();
  if (!sb) return null;

  try {
    const [profRes, rolesRes, balRes, subRes] = await Promise.all([
      sb.from('profiles').select('*').eq('id', userId).maybeSingle(),
      sb.from('user_roles').select('role').eq('user_id', userId),
      sb.from('credit_balances').select('*').eq('user_id', userId).maybeSingle(),
      sb.from('subscriptions').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    if (profRes.error || !profRes.data) return null;
    const p = profRes.data;
    const role = pickHighestRole(rolesRes.data);
    const now = new Date().toISOString();

    const profile: ProfileRecord = {
      id: p.id,
      email: String(p.email || '').toLowerCase(),
      fullName: p.full_name || '',
      passwordHash: 'supabase_managed',
      company: p.company || '',
      avatarUrl: p.avatar_url || null,
      locale: p.locale === 'ar' || p.locale === 'fr' ? p.locale : 'en',
      themePreference: p.theme_preference === 'light' ? 'light' : 'dark',
      status: p.status === 'suspended' || p.status === 'deleted' ? p.status : 'active',
      role,
      resetToken: null,
      resetTokenExpiresAt: null,
      lastActiveAt: p.last_active_at || now,
      createdAt: p.created_at || now,
      updatedAt: p.updated_at || now,
    };

    const credits: CreditBalanceRecord = balRes.data
      ? {
          userId: p.id,
          availableCredits: Number(balRes.data.available_credits ?? 50),
          reservedCredits: Number(balRes.data.reserved_credits ?? 0),
          lifetimePurchased: Number(balRes.data.lifetime_purchased ?? 0),
          lifetimeUsed: Number(balRes.data.lifetime_used ?? 0),
          updatedAt: balRes.data.updated_at || now,
        }
      : {
          userId: p.id,
          availableCredits: 50,
          reservedCredits: 0,
          lifetimePurchased: 0,
          lifetimeUsed: 0,
          updatedAt: now,
        };

    const subscription: SubscriptionRecord | null = subRes.data
      ? {
          id: subRes.data.id,
          userId: p.id,
          planId: (subRes.data.plan_id || 'free') as SubscriptionRecord['planId'],
          status: (subRes.data.status || 'active') as SubscriptionRecord['status'],
          billingCycle: subRes.data.billing_cycle === 'yearly' ? 'yearly' : 'monthly',
          provider: (subRes.data.provider || 'stripe') as SubscriptionRecord['provider'],
          currentPeriodStart: subRes.data.current_period_start || now,
          currentPeriodEnd: subRes.data.current_period_end || new Date(Date.now() + 30 * 86400_000).toISOString(),
          cancelAtPeriodEnd: Boolean(subRes.data.cancel_at_period_end),
          updatedAt: subRes.data.updated_at || now,
        }
      : null;

    upsertStoreUser({ profile, credits, subscription });
    if (role === 'super_admin') {
      store.db.systemSettings.adminClaimed = true;
    }
    return profile;
  } catch {
    return null;
  }
}

export async function supabaseRegisterUser(params: {
  email: string;
  password: string;
  fullName: string;
  company: string;
}): Promise<{ profile: ProfileRecord } | { error: string; status: number }> {
  const sb = getAdminClient();
  if (!sb) {
    return { error: 'Supabase is not configured.', status: 500 };
  }

  const normalizedEmail = params.email.trim().toLowerCase();

  const { data: existingProfile } = await sb
    .from('profiles')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (existingProfile) {
    return { error: 'An account with this email already exists.', status: 409 };
  }

  const { count: existingCount } = await sb
    .from('profiles')
    .select('id', { count: 'exact', head: true });

  const isFirstUser = (existingCount ?? 0) === 0;

  const { data: created, error: createErr } = await sb.auth.admin.createUser({
    email: normalizedEmail,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      full_name: params.fullName,
      company: params.company,
    },
  });

  if (createErr || !created?.user) {
    const msg = createErr?.message || 'Unable to create account.';
    const lower = msg.toLowerCase();
    if (lower.includes('already') || lower.includes('registered') || lower.includes('exists')) {
      return { error: 'An account with this email already exists.', status: 409 };
    }
    return { error: msg, status: 400 };
  }

  const userId = created.user.id;
  const now = new Date().toISOString();

  // Ensure profile + defaults exist even if trigger was delayed or skipped
  const { data: profCheck } = await sb.from('profiles').select('id').eq('id', userId).maybeSingle();
  if (!profCheck) {
    await sb.from('profiles').upsert({
      id: userId,
      email: normalizedEmail,
      full_name: params.fullName,
      company: params.company,
      locale: 'en',
      theme_preference: 'dark',
      status: 'active',
      last_active_at: now,
    });
    await sb.from('credit_balances').upsert({ user_id: userId, available_credits: 50 });
    await sb.from('subscriptions').upsert({ user_id: userId, plan_id: 'free', status: 'active' });
    await sb.from('user_roles').upsert({ user_id: userId, role: 'user' }, { onConflict: 'user_id,role' });
    await sb.from('credit_transactions').insert({
      user_id: userId,
      type: 'grant',
      amount: 50,
      balance_after: 50,
      description: 'Welcome Free Plan credit grant',
    });
  } else if (params.company) {
    await sb
      .from('profiles')
      .update({ company: params.company, full_name: params.fullName, last_active_at: now })
      .eq('id', userId);
  }

  if (isFirstUser && !store.db.systemSettings.adminClaimed && !process.env.ADMIN_PASSCODE) {
    await sb.from('user_roles').delete().eq('user_id', userId);
    await sb.from('user_roles').insert({ user_id: userId, role: 'super_admin' });
    store.db.systemSettings.adminClaimed = true;
    await syncSystemSettingsToSupabase(store.db.systemSettings);
  }

  await sb.from('notifications').insert({
    user_id: userId,
    title: 'Welcome to AI Digital Studio',
    message: 'Your account includes 50 Free Plan credits to test our AI tools.',
    kind: 'info',
  });

  const hydrated = await hydrateUserFromSupabase(userId);
  if (!hydrated) {
    return { error: 'Account was created but profile loading failed. Please try signing in.', status: 500 };
  }
  return { profile: hydrated };
}

export async function supabaseLoginUser(params: {
  email: string;
  password: string;
}): Promise<{ profile: ProfileRecord | null; error?: string; status?: number }> {
  const authClient = createEphemeralAuthClient();
  const adminClient = getAdminClient();
  if (!authClient || !adminClient) {
    return { profile: null, error: 'Supabase is not configured.', status: 500 };
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  const { data, error } = await authClient.auth.signInWithPassword({
    email: normalizedEmail,
    password: params.password,
  });

  if (error || !data?.user) {
    const msg = (error?.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      return {
        profile: null,
        error: 'Email address is not confirmed in Supabase Auth.',
        status: 403,
      };
    }
    return { profile: null, error: 'Invalid email or password.', status: 401 };
  }

  const now = new Date().toISOString();
  await adminClient.from('profiles').update({ last_active_at: now }).eq('id', data.user.id);

  let hydrated = await hydrateUserFromSupabase(data.user.id);
  if (!hydrated) {
    // Backfill profile if user existed in auth.users before schema migration
    await adminClient.from('profiles').upsert({
      id: data.user.id,
      email: normalizedEmail,
      full_name: String(data.user.user_metadata?.full_name || normalizedEmail.split('@')[0]),
      last_active_at: now,
    });
    await adminClient.from('credit_balances').upsert({ user_id: data.user.id, available_credits: 50 });
    await adminClient.from('subscriptions').upsert({ user_id: data.user.id, plan_id: 'free', status: 'active' });
    await adminClient.from('user_roles').upsert({ user_id: data.user.id, role: 'user' }, { onConflict: 'user_id,role' });
    hydrated = await hydrateUserFromSupabase(data.user.id);
  }

  return { profile: hydrated };
}

let bootstrapPromise: Promise<void> | null = null;
let lastBootstrappedAt = 0;

export async function ensureSupabaseBootstrapped(): Promise<void> {
  if (!isSupabaseEnabled()) return;
  const now = Date.now();
  if (now - lastBootstrappedAt < 60_000 && bootstrapPromise) {
    return bootstrapPromise;
  }
  bootstrapPromise = (async () => {
    const sb = getAdminClient();
    if (!sb) return;
    try {
      const [plansRes, cfgRes, assignRes, settingsRes] = await Promise.all([
        sb.from('pricing_plans').select('*').order('sort_order', { ascending: true }),
        sb.from('airforce_config').select('*').eq('provider_id', 'airforce').maybeSingle(),
        sb.from('tool_model_assignments').select('*'),
        sb.from('system_settings').select('*').eq('key', 'global').maybeSingle(),
      ]);

      if (plansRes.data && plansRes.data.length > 0) {
        store.db.pricingPlans = plansRes.data.map((p) => ({
          id: p.id,
          name: p.name,
          tagline: p.tagline,
          priceMonthlyCents: Number(p.price_monthly_cents ?? 0),
          priceYearlyCents: Number(p.price_yearly_cents ?? 0),
          monthlyCredits: Number(p.monthly_credits ?? 0),
          dailyRequestLimit: Number(p.daily_request_limit ?? 25),
          maxVideoDurationSec: Number(p.max_video_duration_sec ?? 5),
          monthlyImageLimit: Number(p.monthly_image_limit ?? 10),
          monthlyDocumentLimit: Number(p.monthly_document_limit ?? 5),
          maxFileSizeMb: Number(p.max_file_size_mb ?? 10),
          allowedTools: Array.isArray(p.allowed_tools)
            ? p.allowed_tools
            : ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'],
          isActive: Boolean(p.is_active),
          sortOrder: Number(p.sort_order ?? 0),
        }));
      }

      if (cfgRes.data) {
        const c = cfgRes.data;
        const hasEnvKey = Boolean(process.env.AIRFORCE_API_KEY);
        const resolvedHasKey = Boolean(c.encrypted_api_key || hasEnvKey);
        store.db.airforceConfig = {
          ...store.db.airforceConfig,
          baseUrl: sanitizeProviderBaseUrl(c.base_url || store.db.airforceConfig.baseUrl),
          encryptedApiKey: c.encrypted_api_key ?? store.db.airforceConfig.encryptedApiKey,
          keyHint:
            c.key_hint ??
            (hasEnvKey ? 'Server Env (AIRFORCE_API_KEY)' : store.db.airforceConfig.keyHint),
          enabled: typeof c.enabled === 'boolean' ? c.enabled : store.db.airforceConfig.enabled,
          status:
            resolvedHasKey && c.status === 'unconfigured'
              ? 'healthy'
              : c.status || store.db.airforceConfig.status,
          timeoutMs: Number(c.timeout_ms ?? store.db.airforceConfig.timeoutMs),
          maxRetries: Number(c.max_retries ?? store.db.airforceConfig.maxRetries),
          rateLimitRpm: Number(c.rate_limit_rpm ?? store.db.airforceConfig.rateLimitRpm),
          costPer1kTokensUsd: Number(c.cost_per_1k_tokens_usd ?? store.db.airforceConfig.costPer1kTokensUsd),
          totalRequests: Number(c.total_requests ?? 0),
          failedRequests: Number(c.failed_requests ?? 0),
          avgLatencyMs: Number(c.avg_latency_ms ?? 0),
          lastError: c.last_error ?? null,
          lastCheckedAt: c.last_checked_at ?? null,
          lastDiscoveryAt: c.last_discovery_at ?? null,
        };
      }

      if (assignRes.data && assignRes.data.length > 0) {
        for (const row of assignRes.data) {
          const key = row.tool_id as ToolAssignmentKey;
          if (key in store.db.airforceConfig.toolModelAssignments) {
            store.db.airforceConfig.toolModelAssignments[key] = {
              primary: row.primary_model,
              fallbacks: Array.isArray(row.fallback_models) ? row.fallback_models : [],
              autoSelect: Boolean(row.auto_select),
            };
          }
        }
      }

      if (settingsRes.data?.value && typeof settingsRes.data.value === 'object') {
        store.db.systemSettings = {
          ...store.db.systemSettings,
          ...(settingsRes.data.value as Partial<SystemSettingsRecord>),
        };
      }

      lastBootstrappedAt = Date.now();
    } catch {
      // Never break app startup if Supabase transient error happens
    }
  })();
  return bootstrapPromise;
}

export async function syncProfileToSupabase(profile: ProfileRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb
      .from('profiles')
      .update({
        full_name: profile.fullName,
        company: profile.company,
        locale: profile.locale,
        theme_preference: profile.themePreference,
        status: profile.status,
        last_active_at: profile.lastActiveAt,
        updated_at: profile.updatedAt,
      })
      .eq('id', profile.id);

    await sb.from('user_roles').delete().eq('user_id', profile.id);
    await sb.from('user_roles').insert({ user_id: profile.id, role: profile.role });
  } catch {
    // non-fatal background sync
  }
}

export async function syncCreditsToSupabase(
  userId: string,
  bal: CreditBalanceRecord,
  tx?: CreditTransactionRecord
): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('credit_balances').upsert({
      user_id: userId,
      available_credits: bal.availableCredits,
      reserved_credits: bal.reservedCredits,
      lifetime_purchased: bal.lifetimePurchased,
      lifetime_used: bal.lifetimeUsed,
      updated_at: bal.updatedAt,
    });
    if (tx) {
      await sb.from('credit_transactions').upsert(
        {
          id: tx.id,
          user_id: tx.userId,
          type: tx.type,
          amount: tx.amount,
          balance_after: tx.balanceAfter,
          reference_id: tx.referenceId,
          idempotency_key: tx.idempotencyKey,
          description: tx.description,
          created_at: tx.createdAt,
        },
        { onConflict: 'id' }
      );
    }
  } catch {
    // non-fatal
  }
}

export async function syncSubscriptionToSupabase(sub: SubscriptionRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('subscriptions').upsert(
      {
        id: sub.id,
        user_id: sub.userId,
        plan_id: sub.planId,
        status: sub.status,
        billing_cycle: sub.billingCycle,
        provider: sub.provider,
        current_period_start: sub.currentPeriodStart,
        current_period_end: sub.currentPeriodEnd,
        cancel_at_period_end: sub.cancelAtPeriodEnd,
        updated_at: sub.updatedAt,
      },
      { onConflict: 'user_id' }
    );
  } catch {
    // non-fatal
  }
}

export async function syncProjectToSupabase(project: AiProjectRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('ai_projects').upsert({
      id: project.id,
      user_id: project.userId,
      tool_id: project.toolId,
      title: project.title,
      language: project.language,
      input_payload: project.inputPayload,
      output_content: project.outputContent,
      metadata: project.metadata,
      credits_spent: project.creditsSpent,
      created_at: project.createdAt,
      updated_at: project.updatedAt,
    });
  } catch {
    // non-fatal
  }
}

export async function deleteProjectFromSupabase(projectId: string, userId: string): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('ai_projects').delete().eq('id', projectId).eq('user_id', userId);
  } catch {
    // non-fatal
  }
}

export async function loadUserDashboardFromSupabase(userId: string): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    const [projRes, txRes, usageRes, notifRes] = await Promise.all([
      sb.from('ai_projects').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
      sb.from('credit_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
      sb.from('ai_usage_logs').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
      sb.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
    ]);

    if (projRes.data && projRes.data.length > 0) {
      const others = store.db.aiProjects.filter((p) => p.userId !== userId);
      const loaded: AiProjectRecord[] = projRes.data.map((r) => ({
        id: r.id,
        userId: r.user_id,
        toolId: r.tool_id as ToolId,
        title: r.title,
        language: r.language || 'en',
        inputPayload: r.input_payload || {},
        outputContent: r.output_content || '',
        metadata: r.metadata || {},
        creditsSpent: Number(r.credits_spent ?? 0),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      store.db.aiProjects = [...loaded, ...others];
    }

    if (txRes.data && txRes.data.length > 0) {
      const others = store.db.creditTransactions.filter((t) => t.userId !== userId);
      const loaded: CreditTransactionRecord[] = txRes.data.map((t) => ({
        id: t.id,
        userId: t.user_id,
        type: t.type,
        amount: Number(t.amount ?? 0),
        balanceAfter: Number(t.balance_after ?? 0),
        referenceId: t.reference_id ?? null,
        idempotencyKey: t.idempotency_key ?? null,
        description: t.description || '',
        createdAt: t.created_at,
      }));
      store.db.creditTransactions = [...loaded, ...others];
    }

    if (usageRes.data && usageRes.data.length > 0) {
      const others = store.db.aiUsageLogs.filter((u) => u.userId !== userId);
      const loaded: AiUsageLogRecord[] = usageRes.data.map((u) => ({
        id: u.id,
        userId: u.user_id,
        toolId: u.tool_id as ToolId,
        providerId: u.provider_id || 'airforce',
        providerName: u.provider_name || 'Api.Airforce',
        modelName: u.model_name || '',
        attemptCount: Number(u.attempt_count ?? 1),
        fallbackUsed: Boolean(u.fallback_used),
        tokensIn: Number(u.tokens_in ?? 0),
        tokensOut: Number(u.tokens_out ?? 0),
        creditsCharged: Number(u.credits_charged ?? 0),
        estimatedCostUsd: Number(u.estimated_cost_usd ?? 0),
        latencyMs: Number(u.latency_ms ?? 0),
        status: u.status,
        errorMessage: u.error_message ?? null,
        createdAt: u.created_at,
      }));
      store.db.aiUsageLogs = [...loaded, ...others];
    }

    if (notifRes.data && notifRes.data.length > 0) {
      const others = store.db.notifications.filter((n) => n.userId !== userId);
      const loaded: NotificationRecord[] = notifRes.data.map((n) => ({
        id: n.id,
        userId: n.user_id,
        title: n.title,
        message: n.message,
        kind: n.kind || 'info',
        isRead: Boolean(n.is_read),
        createdAt: n.created_at,
      }));
      store.db.notifications = [...loaded, ...others];
    }
  } catch {
    // non-fatal
  }
}

export async function syncAirforceConfigToSupabase(cfg: AirforceConfigRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('airforce_config').upsert({
      provider_id: cfg.providerId,
      name: cfg.name,
      base_url: cfg.baseUrl,
      encrypted_api_key: cfg.encryptedApiKey,
      key_hint: cfg.keyHint,
      env_key_name: cfg.envKeyName,
      enabled: cfg.enabled,
      status: cfg.status,
      timeout_ms: cfg.timeoutMs,
      max_retries: cfg.maxRetries,
      rate_limit_rpm: cfg.rateLimitRpm,
      cost_per_1k_tokens_usd: cfg.costPer1kTokensUsd,
      total_requests: cfg.totalRequests,
      failed_requests: cfg.failedRequests,
      avg_latency_ms: cfg.avgLatencyMs,
      last_error: cfg.lastError,
      last_checked_at: cfg.lastCheckedAt,
      last_discovery_at: cfg.lastDiscoveryAt,
      updated_at: cfg.updatedAt,
    });
  } catch {
    // non-fatal
  }
}

export async function syncToolAssignmentsToSupabase(
  assignments: Record<ToolAssignmentKey, ToolModelAssignment>
): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    const rows = Object.entries(assignments).map(([toolId, cfg]) => ({
      tool_id: toolId,
      provider_id: 'airforce',
      primary_model: cfg.primary,
      fallback_models: cfg.fallbacks,
      auto_select: cfg.autoSelect,
      updated_at: new Date().toISOString(),
    }));
    await sb.from('tool_model_assignments').upsert(rows);
  } catch {
    // non-fatal
  }
}

export async function syncUsageLogToSupabase(log: AiUsageLogRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('ai_usage_logs').insert({
      id: log.id,
      user_id: log.userId,
      tool_id: log.toolId,
      provider_id: log.providerId,
      provider_name: log.providerName,
      model_name: log.modelName,
      attempt_count: log.attemptCount,
      fallback_used: log.fallbackUsed,
      tokens_in: log.tokensIn,
      tokens_out: log.tokensOut,
      credits_charged: log.creditsCharged,
      estimated_cost_usd: log.estimatedCostUsd,
      latency_ms: log.latencyMs,
      status: log.status,
      error_message: log.errorMessage,
      created_at: log.createdAt,
    });
  } catch {
    // non-fatal
  }
}

export async function syncApiErrorToSupabase(errLog: ApiErrorLogRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('api_error_logs').insert({
      id: errLog.id,
      provider_id: errLog.providerId,
      endpoint: errLog.endpoint,
      tool_id: errLog.toolId,
      model_name: errLog.modelName,
      status_code: errLog.statusCode,
      error_message: errLog.errorMessage,
      user_id: errLog.userId,
      latency_ms: errLog.latencyMs,
      created_at: errLog.createdAt,
    });
  } catch {
    // non-fatal
  }
}

export async function syncNotificationToSupabase(n: NotificationRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('notifications').insert({
      id: n.id,
      user_id: n.userId,
      title: n.title,
      message: n.message,
      kind: n.kind,
      is_read: n.isRead,
      created_at: n.createdAt,
    });
  } catch {
    // non-fatal
  }
}

export async function syncSupportTicketToSupabase(ticket: SupportTicketRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('support_tickets').insert({
      id: ticket.id,
      user_id: ticket.userId,
      name: ticket.name,
      email: ticket.email,
      subject: ticket.subject,
      message: ticket.message,
      status: ticket.status,
      created_at: ticket.createdAt,
    });
  } catch {
    // non-fatal
  }
}

export async function syncSystemSettingsToSupabase(settings: SystemSettingsRecord): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    await sb.from('system_settings').upsert({
      key: 'global',
      value: {
        siteName: settings.siteName,
        supportEmail: settings.supportEmail,
        defaultLanguage: settings.defaultLanguage,
        maintenanceMode: settings.maintenanceMode,
        allowNewRegistrations: settings.allowNewRegistrations,
        disabledTools: settings.disabledTools,
        paymentProviderConfig: settings.paymentProviderConfig,
        adminClaimed: settings.adminClaimed,
      },
      updated_at: new Date().toISOString(),
    });
  } catch {
    // non-fatal
  }
}

export async function loadAllAdminRecordsFromSupabase(): Promise<void> {
  const sb = getAdminClient();
  if (!sb) return;
  try {
    const [profRes, rolesRes, balRes, subRes, usageRes, errRes, ticketsRes] = await Promise.all([
      sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('user_roles').select('user_id, role'),
      sb.from('credit_balances').select('*'),
      sb.from('subscriptions').select('*'),
      sb.from('ai_usage_logs').select('*').order('created_at', { ascending: false }).limit(150),
      sb.from('api_error_logs').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    if (profRes.data) {
      const rolesByUser = new Map<string, Array<{ role?: string }>>();
      for (const r of rolesRes.data || []) {
        const list = rolesByUser.get(r.user_id) || [];
        list.push(r);
        rolesByUser.set(r.user_id, list);
      }
      const now = new Date().toISOString();
      store.db.profiles = profRes.data.map((p) => ({
        id: p.id,
        email: String(p.email || '').toLowerCase(),
        fullName: p.full_name || '',
        passwordHash: 'supabase_managed',
        company: p.company || '',
        avatarUrl: p.avatar_url || null,
        locale: p.locale === 'ar' || p.locale === 'fr' ? p.locale : 'en',
        themePreference: p.theme_preference === 'light' ? 'light' : 'dark',
        status: p.status === 'suspended' || p.status === 'deleted' ? p.status : 'active',
        role: pickHighestRole(rolesByUser.get(p.id)),
        resetToken: null,
        resetTokenExpiresAt: null,
        lastActiveAt: p.last_active_at || now,
        createdAt: p.created_at || now,
        updatedAt: p.updated_at || now,
      }));
    }

    if (balRes.data) {
      const now = new Date().toISOString();
      store.db.creditBalances = balRes.data.map((b) => ({
        userId: b.user_id,
        availableCredits: Number(b.available_credits ?? 0),
        reservedCredits: Number(b.reserved_credits ?? 0),
        lifetimePurchased: Number(b.lifetime_purchased ?? 0),
        lifetimeUsed: Number(b.lifetime_used ?? 0),
        updatedAt: b.updated_at || now,
      }));
    }

    if (subRes.data) {
      const now = new Date().toISOString();
      store.db.subscriptions = subRes.data.map((s) => ({
        id: s.id,
        userId: s.user_id,
        planId: s.plan_id || 'free',
        status: s.status || 'active',
        billingCycle: s.billing_cycle === 'yearly' ? 'yearly' : 'monthly',
        provider: s.provider || 'stripe',
        currentPeriodStart: s.current_period_start || now,
        currentPeriodEnd: s.current_period_end || now,
        cancelAtPeriodEnd: Boolean(s.cancel_at_period_end),
        updatedAt: s.updated_at || now,
      }));
    }

    if (usageRes.data) {
      store.db.aiUsageLogs = usageRes.data.map((u) => ({
        id: u.id,
        userId: u.user_id,
        toolId: u.tool_id as ToolId,
        providerId: u.provider_id || 'airforce',
        providerName: u.provider_name || 'Api.Airforce',
        modelName: u.model_name || '',
        attemptCount: Number(u.attempt_count ?? 1),
        fallbackUsed: Boolean(u.fallback_used),
        tokensIn: Number(u.tokens_in ?? 0),
        tokensOut: Number(u.tokens_out ?? 0),
        creditsCharged: Number(u.credits_charged ?? 0),
        estimatedCostUsd: Number(u.estimated_cost_usd ?? 0),
        latencyMs: Number(u.latency_ms ?? 0),
        status: u.status,
        errorMessage: u.error_message ?? null,
        createdAt: u.created_at,
      }));
    }

    if (errRes.data) {
      store.db.apiErrorLogs = errRes.data.map((e) => ({
        id: e.id,
        providerId: e.provider_id || 'airforce',
        endpoint: e.endpoint || '',
        toolId: e.tool_id || 'health_check',
        modelName: e.model_name || '',
        statusCode: e.status_code ?? null,
        errorMessage: e.error_message || '',
        userId: e.user_id ?? null,
        latencyMs: Number(e.latency_ms ?? 0),
        createdAt: e.created_at,
      }));
    }

    if (ticketsRes.data) {
      store.db.supportTickets = ticketsRes.data.map((t) => ({
        id: t.id,
        userId: t.user_id ?? null,
        name: t.name,
        email: t.email,
        subject: t.subject,
        message: t.message,
        status: t.status || 'open',
        createdAt: t.created_at,
      }));
    }
  } catch {
    // non-fatal
  }
}

store.onCreditChange = (userId, balance, tx) => {
  void syncCreditsToSupabase(userId, balance, tx);
};

store.onNotification = (notification) => {
  void syncNotificationToSupabase(notification);
};

