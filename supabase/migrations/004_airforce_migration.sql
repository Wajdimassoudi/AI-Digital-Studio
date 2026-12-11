-- AI DIGITAL STUDIO — Migration 004: Api.Airforce Unified AI Infrastructure
-- Migrates primary AI gateway to Api.Airforce (https://api.airforce/v1),
-- adds modular tool model assignments, discovered model catalog, and API error logging,
-- and retires legacy direct provider slots while preserving all billing, credits, and auth tables.

-- 1. Modular provider registry + single primary Api.Airforce configuration
CREATE TABLE IF NOT EXISTS public.airforce_config (
  provider_id TEXT PRIMARY KEY DEFAULT 'airforce',
  name TEXT NOT NULL DEFAULT 'Api.Airforce',
  base_url TEXT NOT NULL DEFAULT 'https://api.airforce/v1',
  encrypted_api_key TEXT,
  key_hint TEXT,
  env_key_name TEXT NOT NULL DEFAULT 'AIRFORCE_API_KEY',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('healthy', 'degraded', 'offline', 'unconfigured')),
  timeout_ms INTEGER NOT NULL DEFAULT 60000 CHECK (timeout_ms >= 5000),
  max_retries INTEGER NOT NULL DEFAULT 2 CHECK (max_retries BETWEEN 0 AND 5),
  rate_limit_rpm INTEGER NOT NULL DEFAULT 120 CHECK (rate_limit_rpm >= 1),
  cost_per_1k_tokens_usd NUMERIC(10, 6) NOT NULL DEFAULT 0.0004,
  total_requests INTEGER NOT NULL DEFAULT 0,
  failed_requests INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_checked_at TIMESTAMPTZ,
  last_discovery_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.airforce_config (provider_id, name, base_url, env_key_name, enabled, status)
VALUES ('airforce', 'Api.Airforce', 'https://api.airforce/v1', 'AIRFORCE_API_KEY', TRUE, 'unconfigured')
ON CONFLICT (provider_id) DO NOTHING;

-- 2. Discovered Airforce models catalog (populated from GET https://api.airforce/v1/models)
CREATE TABLE IF NOT EXISTS public.airforce_models_catalog (
  id TEXT PRIMARY KEY,
  owned_by TEXT NOT NULL DEFAULT 'airforce',
  status TEXT NOT NULL DEFAULT 'operational',
  tier TEXT NOT NULL DEFAULT 'standard',
  access_tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_tokens INTEGER NOT NULL DEFAULT 4096,
  media_type TEXT NOT NULL DEFAULT 'chat' CHECK (media_type IN ('chat', 'image', 'video', 'audio', 'other')),
  supports_chat BOOLEAN NOT NULL DEFAULT FALSE,
  supports_images BOOLEAN NOT NULL DEFAULT FALSE,
  supports_vision BOOLEAN NOT NULL DEFAULT FALSE,
  supports_documents BOOLEAN NOT NULL DEFAULT FALSE,
  supports_reasoning BOOLEAN NOT NULL DEFAULT FALSE,
  video_caps JSONB,
  price_per_million_input NUMERIC(12, 6) NOT NULL DEFAULT 0,
  price_per_million_output NUMERIC(12, 6) NOT NULL DEFAULT 0,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_airforce_models_media_status ON public.airforce_models_catalog(media_type, status);

-- 3. Per-tool Airforce model & fallback assignments
CREATE TABLE IF NOT EXISTS public.tool_model_assignments (
  tool_id TEXT PRIMARY KEY CHECK (
    tool_id IN ('writer', 'translator', 'cv', 'document', 'social', 'email', 'image', 'video', 'video_i2v', 'tts')
  ),
  provider_id TEXT NOT NULL DEFAULT 'airforce' REFERENCES public.airforce_config(provider_id) ON DELETE CASCADE,
  primary_model TEXT NOT NULL,
  fallback_models JSONB NOT NULL DEFAULT '[]'::jsonb,
  auto_select BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.tool_model_assignments (tool_id, primary_model, fallback_models, auto_select)
VALUES
  ('writer', 'gpt-4o-mini', '["claude-sonnet-4.5","gemini-3.6-flash","mistral-large-4"]'::jsonb, TRUE),
  ('translator', 'gemini-3.6-flash', '["gpt-4o-mini","qwen3.8-27b","claude-sonnet-4.5"]'::jsonb, TRUE),
  ('cv', 'claude-sonnet-4.5', '["gpt-4o-mini","gemini-3.6-flash"]'::jsonb, TRUE),
  ('document', 'gemini-3.6-flash', '["gpt-4o-mini","claude-sonnet-4.5"]'::jsonb, TRUE),
  ('social', 'gpt-4o-mini', '["glm-5.3-flash","gemini-3.5-flash-lite"]'::jsonb, TRUE),
  ('email', 'gpt-4o-mini', '["kimi-k3","claude-sonnet-4.5"]'::jsonb, TRUE),
  ('image', 'flux-1.1-pro', '["image-1","nano-banana-flash","qwen-image-2.0"]'::jsonb, TRUE),
  ('video', 'wan2.6-t2v', '["viduq3","wan2.2-t2v","wanx2.1-t2v"]'::jsonb, TRUE),
  ('video_i2v', 'wan2.2-i2v', '["wan2.5-i2v","seedance-2.5"]'::jsonb, TRUE),
  ('tts', 'tts-1', '["gpt-4o-mini-tts","tts-1-hd"]'::jsonb, TRUE)
ON CONFLICT (tool_id) DO NOTHING;

-- 4. API Error Logs for health monitoring & diagnostics
CREATE TABLE IF NOT EXISTS public.api_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id TEXT NOT NULL DEFAULT 'airforce',
  endpoint TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  model_name TEXT NOT NULL,
  status_code INTEGER,
  error_message TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_api_error_logs_created ON public.api_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_error_logs_model ON public.api_error_logs(model_name, created_at DESC);

-- 5. Extend ai_usage_logs & video_generation_jobs for modular provider tracking and fallback visibility
ALTER TABLE public.ai_usage_logs
  ADD COLUMN IF NOT EXISTS provider_id TEXT NOT NULL DEFAULT 'airforce',
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS fallback_used BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.video_generation_jobs
  ADD COLUMN IF NOT EXISTS provider_id TEXT NOT NULL DEFAULT 'airforce',
  ADD COLUMN IF NOT EXISTS model_name TEXT NOT NULL DEFAULT 'wan2.6-t2v',
  ADD COLUMN IF NOT EXISTS remote_task_id TEXT;

ALTER TABLE public.video_generation_jobs
  DROP CONSTRAINT IF EXISTS video_generation_jobs_requested_duration_sec_check;
ALTER TABLE public.video_generation_jobs
  ADD CONSTRAINT video_generation_jobs_requested_duration_sec_check CHECK (requested_duration_sec BETWEEN 1 AND 60);

-- Align pricing plan max_video_duration_sec with Airforce native clip durations (up to 16s)
UPDATE public.pricing_plans SET max_video_duration_sec = 5 WHERE id = 'free';
UPDATE public.pricing_plans SET max_video_duration_sec = 10 WHERE id = 'starter';
UPDATE public.pricing_plans SET max_video_duration_sec = 15 WHERE id = 'pro';
UPDATE public.pricing_plans SET max_video_duration_sec = 16 WHERE id = 'business';

-- Disable legacy direct provider slots (OpenAI, Anthropic, Google, DeepSeek, Groq, OpenRouter)
UPDATE public.ai_providers SET enabled = FALSE, status = 'unconfigured', encrypted_api_key = NULL;

-- 6. Strict RLS policies for new tables (admin-only configuration and error logs)
ALTER TABLE public.airforce_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.airforce_models_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_model_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "airforce_config_admin_only" ON public.airforce_config;
CREATE POLICY "airforce_config_admin_only" ON public.airforce_config
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "airforce_models_authenticated_read" ON public.airforce_models_catalog;
CREATE POLICY "airforce_models_authenticated_read" ON public.airforce_models_catalog
  FOR SELECT USING (auth.role() = 'authenticated' OR public.is_admin());

DROP POLICY IF EXISTS "airforce_models_admin_write" ON public.airforce_models_catalog;
CREATE POLICY "airforce_models_admin_write" ON public.airforce_models_catalog
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "tool_assignments_admin_only" ON public.tool_model_assignments;
CREATE POLICY "tool_assignments_admin_only" ON public.tool_model_assignments
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "api_error_logs_admin_only" ON public.api_error_logs;
CREATE POLICY "api_error_logs_admin_only" ON public.api_error_logs
  FOR ALL USING (public.is_admin());
