import React, { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest } from '../lib/api';
import type {
  AirforceConfigClient,
  ApiErrorLogClient,
  ApiHealthSnapshot,
  DiscoveredAirforceModelClient,
  PricingPlan,
  StudioUser,
  ToolAssignmentKey,
  ToolId,
  VideoGenerationJob,
} from '../types/studio';

interface AdminOverview {
  metrics: {
    totalUsers: number;
    activeSubscribers: number;
    totalRevenueCents: number;
    dailyRevenueCents: number;
    monthlyRevenueCents: number;
    totalApiRequests: number;
    failedRequests: number;
    estimatedAiCostUsd: number;
  };
  users: StudioUser[];
  airforce: AirforceConfigClient;
  health: ApiHealthSnapshot;
  plans: PricingPlan[];
  settings: {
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
  };
  videoJobs: VideoGenerationJob[];
  usageLogs: Array<{
    id: string;
    toolId: string;
    providerId: string;
    providerName: string;
    modelName: string;
    attemptCount: number;
    fallbackUsed: boolean;
    creditsCharged: number;
    estimatedCostUsd: number;
    latencyMs: number;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
  errorLogs: ApiErrorLogClient[];
  adminLogs: Array<{ id: string; adminEmail: string; action: string; targetType: string; createdAt: string }>;
  tickets: Array<{ id: string; name: string; email: string; subject: string; status: string; createdAt: string }>;
}

const TOOL_IDS: ToolId[] = ['writer', 'translator', 'cv', 'document', 'image', 'video', 'social', 'email'];

const ASSIGNMENT_ROWS: Array<{
  key: ToolAssignmentKey;
  label: string;
  filterMedia: Array<DiscoveredAirforceModelClient['mediaType']>;
}> = [
  { key: 'writer', label: 'AI Writer', filterMedia: ['chat'] },
  { key: 'translator', label: 'AI Translator', filterMedia: ['chat'] },
  { key: 'cv', label: 'AI CV Maker', filterMedia: ['chat'] },
  { key: 'document', label: 'AI Document Assistant', filterMedia: ['chat'] },
  { key: 'social', label: 'AI Social Media Manager', filterMedia: ['chat'] },
  { key: 'email', label: 'AI Email Assistant', filterMedia: ['chat'] },
  { key: 'image', label: 'AI Image Generator', filterMedia: ['image'] },
  { key: 'video', label: 'AI Video (Text-to-Video)', filterMedia: ['video'] },
  { key: 'video_i2v', label: 'AI Video (Image-to-Video)', filterMedia: ['video'] },
  { key: 'tts', label: 'AI Voiceover (TTS)', filterMedia: ['audio'] },
];

export function AdminDashboardPage() {
  const { refreshBootstrap } = useStudio();
  const [tab, setTab] = useState<'overview' | 'airforce' | 'models' | 'health' | 'users' | 'plans'>('overview');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingModels, setSavingModels] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [modelSearch, setModelSearch] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'chat' | 'image' | 'video' | 'audio'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'operational'>('operational');

  async function loadOverview() {
    try {
      const res = await apiRequest<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load admin overview' });
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  if (!data) {
    return (
      <div className="py-20 text-center text-sm text-zinc-500 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Super-Admin Console...</span>
      </div>
    );
  }

  const af = data.airforce;
  const health = data.health;

  async function saveAirforceConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ airforce: AirforceConfigClient; health: ApiHealthSnapshot }>(
        '/api/admin/airforce/config',
        {
          method: 'PUT',
          body: JSON.stringify({
            baseUrl: af.baseUrl,
            enabled: af.enabled,
            timeoutMs: af.timeoutMs,
            maxRetries: af.maxRetries,
            rateLimitRpm: af.rateLimitRpm,
            costPer1kTokensUsd: af.costPer1kTokensUsd,
            ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
          }),
        }
      );
      setData((prev) => (prev ? { ...prev, airforce: res.airforce, health: res.health } : prev));
      setApiKeyInput('');
      void refreshBootstrap();
      setBanner({ type: 'ok', text: 'Api.Airforce configuration encrypted and saved on the backend.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save Api.Airforce config' });
    } finally {
      setSavingConfig(false);
    }
  }

  async function clearSavedKey() {
    setSavingConfig(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ airforce: AirforceConfigClient; health: ApiHealthSnapshot }>(
        '/api/admin/airforce/config',
        {
          method: 'PUT',
          body: JSON.stringify({ clearApiKey: true }),
        }
      );
      setData((prev) => (prev ? { ...prev, airforce: res.airforce, health: res.health } : prev));
      void refreshBootstrap();
      setBanner({ type: 'ok', text: 'Stored database API key cleared.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to clear API key' });
    } finally {
      setSavingConfig(false);
    }
  }

  async function runConnectionTest() {
    setTestingConn(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        airforce: AirforceConfigClient;
        health: ApiHealthSnapshot;
      }>('/api/admin/airforce/test', { method: 'POST' });
      setData((prev) => (prev ? { ...prev, airforce: res.airforce, health: res.health } : prev));
      void refreshBootstrap();
      setBanner({ type: res.ok ? 'ok' : 'err', text: res.message });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Connection test failed' });
    } finally {
      setTestingConn(false);
    }
  }

  async function runModelDiscovery() {
    setDiscovering(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        summary: { total: number; operational: number; chat: number; image: number; video: number; tts: number };
        airforce: AirforceConfigClient;
        health: ApiHealthSnapshot;
      }>('/api/admin/airforce/discover', { method: 'POST' });
      setData((prev) => (prev ? { ...prev, airforce: res.airforce, health: res.health } : prev));
      void refreshBootstrap();
      setBanner({
        type: 'ok',
        text: `Discovered ${res.summary.total} models from ${af.baseUrl}/models (${res.summary.operational} operational: ${res.summary.chat} chat, ${res.summary.image} image, ${res.summary.video} video, ${res.summary.tts} TTS).`,
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Model discovery failed' });
    } finally {
      setDiscovering(false);
    }
  }

  async function saveModelAssignments() {
    setSavingModels(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ airforce: AirforceConfigClient }>('/api/admin/airforce/models', {
        method: 'PUT',
        body: JSON.stringify({ assignments: af.toolModelAssignments }),
      });
      setData((prev) => (prev ? { ...prev, airforce: res.airforce } : prev));
      setBanner({ type: 'ok', text: 'Per-tool Api.Airforce primary and fallback models saved.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save model assignments' });
    } finally {
      setSavingModels(false);
    }
  }

  async function saveSettings(updatedSettings: AdminOverview['settings']) {
    const res = await apiRequest<{ settings: AdminOverview['settings'] }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(updatedSettings),
    });
    setData((prev) => (prev ? { ...prev, settings: res.settings } : prev));
    setBanner({ type: 'ok', text: 'Platform tool toggles and settings updated.' });
  }

  async function updateUserRow(userId: string, patch: Record<string, unknown>) {
    await apiRequest(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await loadOverview();
  }

  async function savePlan(plan: PricingPlan) {
    await apiRequest(`/api/admin/plans/${plan.id}`, {
      method: 'PUT',
      body: JSON.stringify(plan),
    });
    setBanner({ type: 'ok', text: `Updated ${plan.name} limits and credits.` });
    await loadOverview();
  }

  const modelChartData = (health.modelMetrics || []).slice(0, 8).map((m) => ({
    name: m.model.length > 14 ? `${m.model.slice(0, 12)}..` : m.model,
    requests: m.requests,
    failures: m.failures,
  }));

  const filteredUsers = data.users.filter(
    (u) =>
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.fullName.toLowerCase().includes(userSearch.toLowerCase())
  );

  const filteredCatalog = af.discoveredModels.filter((m) => {
    if (mediaFilter !== 'all' && m.mediaType !== mediaFilter) return false;
    if (statusFilter === 'operational' && m.status !== 'operational') return false;
    if (modelSearch.trim() && !m.id.toLowerCase().includes(modelSearch.toLowerCase())) return false;
    return true;
  });

  function updateAssignment(
    key: ToolAssignmentKey,
    patch: Partial<AirforceConfigClient['toolModelAssignments'][ToolAssignmentKey]>
  ) {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        airforce: {
          ...prev.airforce,
          toolModelAssignments: {
            ...prev.airforce.toolModelAssignments,
            [key]: {
              ...prev.airforce.toolModelAssignments[key],
              ...patch,
            },
          },
        },
      };
    });
  }

  function getModelSuggestionsForRow(mediaTypes: Array<DiscoveredAirforceModelClient['mediaType']>) {
    return af.discoveredModels.filter((m) => mediaTypes.includes(m.mediaType) && m.status === 'operational');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'overview', label: 'Analytics & Tools' },
            { id: 'airforce', label: 'Api.Airforce Config' },
            { id: 'models', label: `Model Catalog (${af.discoveredModels.length})` },
            { id: 'health', label: 'API Health & Errors' },
            { id: 'users', label: 'Users & Credits' },
            { id: 'plans', label: 'Plans & Tickets' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === t.id ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          onClick={loadOverview}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border p-3.5 text-xs flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Total Users</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1">{data.metrics.totalUsers}</div>
              <div className="text-[11px] text-zinc-500 mt-1">{data.metrics.activeSubscribers} paid subscribers</div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Total Revenue</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1">
                ${(data.metrics.totalRevenueCents / 100).toFixed(2)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Today ${(data.metrics.dailyRevenueCents / 100).toFixed(2)} · 30d ${(data.metrics.monthlyRevenueCents / 100).toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Airforce Requests</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1">{data.metrics.totalApiRequests}</div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {data.metrics.failedRequests} failed · {health.failoverSuccessCount} auto-failovers
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Api.Airforce Status</div>
              <div className="font-mono text-2xl font-bold mt-1 uppercase">{af.status}</div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Avg {af.avgLatencyMs}ms · Est. ${data.metrics.estimatedAiCostUsd.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
              <h3 className="font-display text-base font-semibold">Requests by Airforce Model</h3>
              <div className="h-60">
                {modelChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                    No AI requests logged yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={modelChartData}>
                      <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
                      <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="requests" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="failures" fill="#dc2626" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold">Tool Availability & Active Models</h3>
                <button
                  onClick={() => setTab('airforce')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Configure Models
                </button>
              </div>
              <div className="space-y-2.5">
                {TOOL_IDS.map((toolId) => {
                  const disabled = data.settings.disabledTools.includes(toolId);
                  const assigned = af.toolModelAssignments[toolId];
                  return (
                    <div key={toolId} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium capitalize w-24">{toolId}</span>
                      <span className="flex-1 font-mono text-zinc-500 truncate">
                        {assigned?.primary}
                        {assigned?.fallbacks?.length ? ` -> ${assigned.fallbacks[0]}` : ''}
                      </span>
                      <button
                        onClick={() => {
                          const nextDisabled = disabled
                            ? data.settings.disabledTools.filter((t) => t !== toolId)
                            : [...data.settings.disabledTools, toolId];
                          void saveSettings({ ...data.settings, disabledTools: nextDisabled });
                        }}
                        className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                          disabled
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {disabled ? 'Disabled' : 'Enabled'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'airforce' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Primary Api.Airforce Gateway Credentials & Settings */}
          <form
            onSubmit={saveAirforceConfig}
            className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <Server className="w-3.5 h-3.5" />
                  <span>PRIMARY AI GATEWAY</span>
                </div>
                <h3 className="font-display text-lg font-semibold mt-0.5">Api.Airforce Configuration</h3>
                <p className="text-xs text-zinc-500 mt-1">
                  AES-256-GCM encrypted on backend. Never exposed to frontend JavaScript.
                </p>
              </div>
              <span
                className={`text-xs font-mono font-semibold uppercase ${
                  af.status === 'healthy'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : af.status === 'degraded'
                      ? 'text-amber-600'
                      : 'text-zinc-500'
                }`}
              >
                {af.enabled ? af.status : 'disabled'}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-500">Base URL (OpenAI-Compatible)</label>
              <input
                value={af.baseUrl}
                onChange={(e) => setData({ ...data, airforce: { ...af, baseUrl: e.target.value } })}
                placeholder="https://api.airforce/v1"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Write-Only API Key {af.keyHint ? `(Active: ${af.keyHint})` : '(Not configured)'}</span>
                {af.keyHint && !af.keyHint.startsWith('Server Env') && (
                  <button
                    type="button"
                    onClick={clearSavedKey}
                    className="text-red-500 hover:underline cursor-pointer"
                  >
                    Clear stored key
                  </button>
                )}
              </div>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Enter Airforce API key (leave blank to keep existing)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-zinc-500">Timeout (ms)</label>
                <input
                  type="number"
                  min={5000}
                  value={af.timeoutMs}
                  onChange={(e) => setData({ ...data, airforce: { ...af, timeoutMs: Number(e.target.value) } })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-500">Max Retries</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={af.maxRetries}
                  onChange={(e) => setData({ ...data, airforce: { ...af, maxRetries: Number(e.target.value) } })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-500">Rate Limit RPM</label>
                <input
                  type="number"
                  min={1}
                  value={af.rateLimitRpm}
                  onChange={(e) => setData({ ...data, airforce: { ...af, rateLimitRpm: Number(e.target.value) } })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={af.enabled}
                onChange={(e) => setData({ ...data, airforce: { ...af, enabled: e.target.checked } })}
              />
              <span className="font-medium">Enable Api.Airforce Gateway</span>
            </label>

            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between text-zinc-500">
                <span>Total Requests / Failed</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {af.totalRequests} / {af.failedRequests}
                </span>
              </div>
              <div className="flex justify-between text-zinc-500">
                <span>Average Latency</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">{af.avgLatencyMs} ms</span>
              </div>
              <div className="flex justify-between text-zinc-500">
                <span>Registered Adapters</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {af.registeredAdapters.map((a) => a.name).join(', ')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={savingConfig}
                className="flex-1 py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
              >
                {savingConfig ? 'Encrypting & Saving...' : 'Save Configuration'}
              </button>
              <button
                type="button"
                disabled={testingConn}
                onClick={runConnectionTest}
                className="py-2.5 px-4 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {testingConn ? 'Testing...' : 'Test Connection'}
              </button>
              <button
                type="button"
                disabled={discovering}
                onClick={runModelDiscovery}
                className="py-2.5 px-4 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {discovering ? 'Discovering...' : 'Discover Models'}
              </button>
            </div>
          </form>

          {/* Per-Tool Model Assignments & Fallback Chains */}
          <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold">Per-Tool Airforce Model Routing</h3>
                <p className="text-xs text-zinc-500">
                  Assign primary and comma-separated fallback Airforce models per tool. Auto-select promotes operational models if a primary goes offline.
                </p>
              </div>
              <button
                type="button"
                disabled={savingModels}
                onClick={saveModelAssignments}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
              >
                {savingModels ? 'Saving...' : 'Save Model Assignments'}
              </button>
            </div>

            <div className="space-y-3">
              {ASSIGNMENT_ROWS.map((row) => {
                const cur = af.toolModelAssignments[row.key];
                const suggestions = getModelSuggestionsForRow(row.filterMedia);
                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                  >
                    <div className="md:col-span-3">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{row.label}</div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 mt-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cur?.autoSelect ?? true}
                          onChange={(e) => updateAssignment(row.key, { autoSelect: e.target.checked })}
                        />
                        <span>Auto-fallback</span>
                      </label>
                    </div>

                    <div className="md:col-span-4 space-y-1">
                      <div className="text-[11px] text-zinc-500">Primary Model</div>
                      {suggestions.length > 0 ? (
                        <select
                          value={cur?.primary || ''}
                          onChange={(e) => updateAssignment(row.key, { primary: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono"
                        >
                          {!suggestions.some((s) => s.id === cur?.primary) && cur?.primary && (
                            <option value={cur.primary}>{cur.primary}</option>
                          )}
                          {suggestions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id} ({m.ownedBy})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={cur?.primary || ''}
                          onChange={(e) => updateAssignment(row.key, { primary: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                        />
                      )}
                    </div>

                    <div className="md:col-span-5 space-y-1">
                      <div className="text-[11px] text-zinc-500">Fallback Models (comma-separated)</div>
                      <input
                        value={(cur?.fallbacks || []).join(', ')}
                        onChange={(e) =>
                          updateAssignment(row.key, {
                            fallbacks: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="model-2, model-3"
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'models' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden">
          <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold">
                Api.Airforce Model Discovery Catalog ({af.discoveredModels.length})
              </h3>
              <p className="text-xs text-zinc-500">
                Live capabilities fetched from <span className="font-mono">GET {af.baseUrl}/models</span>
                {af.lastDiscoveryAt ? ` · Last synced ${new Date(af.lastDiscoveryAt).toLocaleString()}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                <input
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Filter model ID..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent w-48"
                />
              </div>
              <select
                value={mediaFilter}
                onChange={(e) => setMediaFilter(e.target.value as typeof mediaFilter)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
              >
                <option value="all">All Types</option>
                <option value="chat">Chat / Text</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="audio">Audio / TTS</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
              >
                <option value="operational">Operational Only</option>
                <option value="all">Include Outages</option>
              </select>
              <button
                onClick={runModelDiscovery}
                disabled={discovering}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
              >
                {discovering ? 'Syncing...' : 'Sync /v1/models'}
              </button>
            </div>
          </div>

          {af.discoveredModels.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              No models cached yet. Click <strong>Sync /v1/models</strong> to discover live Airforce models.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 sticky top-0 bg-white dark:bg-[#111114]">
                  <tr>
                    <th className="py-3 px-4">Model ID</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Capabilities</th>
                    <th className="py-3 px-4 text-right">Max Tokens / Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredCatalog.slice(0, 120).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-white">{m.id}</td>
                      <td className="py-2.5 px-4 text-zinc-500">{m.ownedBy}</td>
                      <td className="py-2.5 px-4 font-mono uppercase">{m.mediaType}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`font-mono text-[11px] ${
                            m.status === 'operational'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-500'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-zinc-500 font-mono text-[11px]">
                        {[
                          m.supportsChat && 'chat',
                          m.supportsVision && 'vision',
                          m.supportsDocuments && 'docs',
                          m.supportsImages && 'image',
                          m.videoCaps?.modes?.join('/'),
                        ]
                          .filter(Boolean)
                          .join(' · ') || m.mediaType}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-500">
                        {m.videoCaps
                          ? `${m.videoCaps.min_duration_s}–${m.videoCaps.max_duration_s}s`
                          : m.maxTokens.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'health' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <Activity className="w-3.5 h-3.5" />
                <span>Gateway Health</span>
              </div>
              <div className="font-mono text-xl font-bold mt-1 uppercase">{health.status}</div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Key {health.hasKey ? 'configured' : 'missing'}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Success Rate</div>
              <div className="font-mono tabular-nums text-xl font-bold mt-1">{health.successRatePct}%</div>
              <div className="text-[11px] text-zinc-500 mt-1">{health.totalRequests} total calls</div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Avg Latency</div>
              <div className="font-mono tabular-nums text-xl font-bold mt-1">{health.avgLatencyMs}ms</div>
              <div className="text-[11px] text-zinc-500 mt-1">{health.failoverSuccessCount} auto-recoveries</div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Operational Models</div>
              <div className="font-mono tabular-nums text-xl font-bold mt-1">
                {health.catalogSummary.operational} / {health.catalogSummary.total}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {health.catalogSummary.downOrOutage} upstream outages
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Capability Spread</div>
              <div className="font-mono tabular-nums text-xs font-semibold mt-2 space-y-0.5">
                <div>
                  Chat: {health.catalogSummary.chat} · Img: {health.catalogSummary.image}
                </div>
                <div>
                  Video: {health.catalogSummary.video} · TTS: {health.catalogSummary.audioTts}
                </div>
              </div>
            </div>
          </div>

          {!health.catalogSummary.musicOperational && health.catalogSummary.total > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Upstream capability check: Suno music generation models on Api.Airforce currently report <span className="font-mono">major_outage / down</span>. Music generation is automatically disabled in the Video Generator until an operational music model appears in <span className="font-mono">/v1/models</span>.
              </span>
            </div>
          )}

          {/* Per-Model Telemetry */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-x-auto">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 font-display text-sm font-semibold">
              Per-Model Usage & Reliability Statistics
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4 text-right">Requests</th>
                  <th className="py-2.5 px-4 text-right">Failures</th>
                  <th className="py-2.5 px-4 text-right">Avg Latency</th>
                  <th className="py-2.5 px-4 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {health.modelMetrics.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-zinc-500">
                      No model requests recorded yet.
                    </td>
                  </tr>
                ) : (
                  health.modelMetrics.map((m) => (
                    <tr key={m.model}>
                      <td className="py-2.5 px-4 font-mono">{m.model}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.requests}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-500">{m.failures}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.avgLatencyMs}ms</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">${m.totalCostUsd.toFixed(4)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* API Error Logs */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-x-auto">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 font-display text-sm font-semibold">
              API Error Logs ({data.errorLogs.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Endpoint</th>
                  <th className="py-2.5 px-4">Tool</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">HTTP</th>
                  <th className="py-2.5 px-4">Error Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.errorLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-500">
                      Zero API errors logged.
                    </td>
                  </tr>
                ) : (
                  data.errorLogs.slice(0, 40).map((err) => (
                    <tr key={err.id}>
                      <td className="py-2 px-4 font-mono text-zinc-500">
                        {new Date(err.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 px-4 font-mono">{err.endpoint}</td>
                      <td className="py-2 px-4 font-mono">{err.toolId}</td>
                      <td className="py-2 px-4 font-mono">{err.modelName}</td>
                      <td className="py-2 px-4 font-mono">{err.statusCode ?? '—'}</td>
                      <td className="py-2 px-4 text-red-500 max-w-md truncate">{err.errorMessage}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* AI Usage Logs */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-x-auto">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 font-display text-sm font-semibold">
              Recent AI Gateway Calls ({data.usageLogs.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-2.5 px-4">Tool</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Attempts</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                  <th className="py-2.5 px-4 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.usageLogs.slice(0, 30).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-4 font-mono">{l.toolId}</td>
                    <td className="py-2 px-4 font-mono">{l.modelName}</td>
                    <td className="py-2 px-4 font-mono">{l.status}</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">{l.attemptCount}</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">{l.latencyMs}ms</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">${l.estimatedCostUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-x-auto">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
            <h3 className="font-display text-base font-semibold">User & Subscription Directory</h3>
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search email or name..."
              className="px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent w-64"
            />
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
              <tr>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4 text-right">Credits</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-white">{u.fullName}</div>
                    <div className="text-zinc-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4 font-mono">{u.role}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.plan?.id || 'free'}
                      onChange={(e) => updateUserRow(u.id, { planId: e.target.value })}
                      className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    >
                      <option value="free">Free</option>
                      <option value="starter">Starter</option>
                      <option value="pro">Pro</option>
                      <option value="business">Business</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{u.credits.availableCredits}</td>
                  <td className="py-3 px-4 font-mono">{u.status}</td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      onClick={() => updateUserRow(u.id, { creditDelta: 100 })}
                      className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      +100 cr
                    </button>
                    <button
                      onClick={() =>
                        updateUserRow(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })
                      }
                      className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 hover:text-red-600 cursor-pointer"
                    >
                      {u.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {data.plans.map((plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="font-display text-base font-semibold">{plan.name}</div>
                  <span className="font-mono text-xs text-zinc-500">${(plan.priceMonthlyCents / 100).toFixed(2)}/mo</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-zinc-500">Monthly Credits</span>
                    <input
                      type="number"
                      value={plan.monthlyCredits}
                      onChange={(e) =>
                        setData({
                          ...data,
                          plans: data.plans.map((pl) =>
                            pl.id === plan.id ? { ...pl, monthlyCredits: Number(e.target.value) } : pl
                          ),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-500">Daily Requests</span>
                    <input
                      type="number"
                      value={plan.dailyRequestLimit}
                      onChange={(e) =>
                        setData({
                          ...data,
                          plans: data.plans.map((pl) =>
                            pl.id === plan.id ? { ...pl, dailyRequestLimit: Number(e.target.value) } : pl
                          ),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-500">Max Video (sec)</span>
                    <input
                      type="number"
                      value={plan.maxVideoDurationSec}
                      onChange={(e) =>
                        setData({
                          ...data,
                          plans: data.plans.map((pl) =>
                            pl.id === plan.id ? { ...pl, maxVideoDurationSec: Number(e.target.value) } : pl
                          ),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-500">Max Upload (MB)</span>
                    <input
                      type="number"
                      value={plan.maxFileSizeMb}
                      onChange={(e) =>
                        setData({
                          ...data,
                          plans: data.plans.map((pl) =>
                            pl.id === plan.id ? { ...pl, maxFileSizeMb: Number(e.target.value) } : pl
                          ),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent font-mono"
                    />
                  </label>
                </div>
                <button
                  onClick={() => savePlan(plan)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white cursor-pointer"
                >
                  Save {plan.name}
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 space-y-3">
            <h4 className="font-display text-sm font-semibold">Support Inquiries ({data.tickets.length})</h4>
            {data.tickets.length === 0 ? (
              <p className="text-xs text-zinc-500">No support inquiries submitted.</p>
            ) : (
              data.tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-lg border border-zinc-100 dark:border-zinc-800 text-xs flex justify-between">
                  <div>
                    <div className="font-semibold">{t.subject}</div>
                    <div className="text-zinc-500">{t.name} ({t.email})</div>
                  </div>
                  <span className="font-mono text-zinc-500">{t.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
