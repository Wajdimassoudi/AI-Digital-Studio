-- AI DIGITAL STUDIO — Complete PostgreSQL Schema Migration
-- Includes 19 core tables, constraints, indexes, triggers, and atomic credit functions.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Utility trigger for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  company TEXT,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ar', 'fr')),
  theme_preference TEXT NOT NULL DEFAULT 'dark' CHECK (theme_preference IN ('light', 'dark')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

-- 2. user_roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin', 'super_admin')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, role)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);

-- 3. pricing_plans
CREATE TABLE IF NOT EXISTS public.pricing_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  price_monthly_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_monthly_cents >= 0),
  price_yearly_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_yearly_cents >= 0),
  monthly_credits INTEGER NOT NULL DEFAULT 50 CHECK (monthly_credits >= 0),
  daily_request_limit INTEGER NOT NULL DEFAULT 25 CHECK (daily_request_limit >= 0),
  max_video_duration_sec INTEGER NOT NULL DEFAULT 15 CHECK (max_video_duration_sec >= 0),
  monthly_image_limit INTEGER NOT NULL DEFAULT 10 CHECK (monthly_image_limit >= 0),
  monthly_document_limit INTEGER NOT NULL DEFAULT 5 CHECK (monthly_document_limit >= 0),
  max_file_size_mb INTEGER NOT NULL DEFAULT 10 CHECK (max_file_size_mb > 0),
  allowed_tools JSONB NOT NULL DEFAULT '["writer","translator","cv","document","image","video","social","email"]'::jsonb,
  stripe_price_id_monthly TEXT,
  stripe_price_id_yearly TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES public.pricing_plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
  provider TEXT NOT NULL DEFAULT 'stripe' CHECK (provider IN ('stripe', 'paddle', 'manual')),
  provider_customer_id TEXT,
  provider_subscription_id TEXT UNIQUE,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);

-- 5. credit_balances
CREATE TABLE IF NOT EXISTS public.credit_balances (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  available_credits INTEGER NOT NULL DEFAULT 50 CHECK (available_credits >= 0),
  reserved_credits INTEGER NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  lifetime_purchased INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_purchased >= 0),
  lifetime_used INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_used >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. credit_transactions
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('grant', 'purchase', 'reserve', 'debit', 'refund', 'admin_adjustment', 'expiry')),
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reference_id TEXT,
  idempotency_key TEXT UNIQUE,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON public.credit_transactions(user_id, created_at DESC);

-- 7. ai_providers (6 configurable slots)
CREATE TABLE IF NOT EXISTS public.ai_providers (
  slot INTEGER PRIMARY KEY CHECK (slot BETWEEN 1 AND 6),
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('gemini', 'openai', 'anthropic', 'deepseek', 'groq', 'openrouter', 'custom_openai')),
  base_url TEXT NOT NULL,
  encrypted_api_key TEXT,
  env_key_name TEXT,
  model_name TEXT NOT NULL,
  capabilities JSONB NOT NULL DEFAULT '{"text":true,"vision":false,"image":false,"video":false,"audio_tts":false,"document":true}'::jsonb,
  allow_sensitive_docs BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 1 CHECK (priority >= 1),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('healthy', 'degraded', 'offline', 'unconfigured')),
  timeout_ms INTEGER NOT NULL DEFAULT 45000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  rate_limit_rpm INTEGER NOT NULL DEFAULT 60,
  cost_per_1k_tokens_usd NUMERIC(10, 6) NOT NULL DEFAULT 0.0005,
  total_requests INTEGER NOT NULL DEFAULT 0,
  failed_requests INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_checked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. ai_usage_logs
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL,
  provider_slot INTEGER REFERENCES public.ai_providers(slot),
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'failover_success')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON public.ai_usage_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_tool ON public.ai_usage_logs(tool_id, created_at DESC);

-- 9. ai_projects
CREATE TABLE IF NOT EXISTS public.ai_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL,
  title TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_content TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_projects_user ON public.ai_projects(user_id, created_at DESC);

-- 10. generated_images
CREATE TABLE IF NOT EXISTS public.generated_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL DEFAULT '1:1',
  style TEXT,
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  credits_spent INTEGER NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gen_images_user ON public.generated_images(user_id, created_at DESC);

-- 11. video_generation_jobs
CREATE TABLE IF NOT EXISTS public.video_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('text_to_video', 'image_to_video')),
  category TEXT NOT NULL,
  prompt TEXT NOT NULL,
  source_image_path TEXT,
  aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('9:16', '1:1', '16:9')),
  requested_duration_sec INTEGER NOT NULL CHECK (requested_duration_sec IN (15, 30, 60)),
  include_script BOOLEAN NOT NULL DEFAULT TRUE,
  include_voiceover BOOLEAN NOT NULL DEFAULT TRUE,
  include_subtitles BOOLEAN NOT NULL DEFAULT TRUE,
  include_music BOOLEAN NOT NULL DEFAULT FALSE,
  voice_name TEXT NOT NULL DEFAULT 'Kore',
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'generating_script', 'rendering_video', 'generating_voiceover', 'completed', 'failed')),
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  credits_reserved INTEGER NOT NULL DEFAULT 0,
  provider_slot INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_video_jobs_user ON public.video_generation_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_jobs_status ON public.video_generation_jobs(status);

-- 12. generated_videos
CREATE TABLE IF NOT EXISTS public.generated_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES public.video_generation_jobs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL,
  actual_duration_sec INTEGER NOT NULL,
  video_storage_path TEXT NOT NULL,
  voiceover_storage_path TEXT,
  music_storage_path TEXT,
  script_text TEXT,
  subtitles_srt TEXT,
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gen_videos_user ON public.generated_videos(user_id, created_at DESC);

-- 13. documents
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  extracted_text_preview TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  last_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);
CREATE INDEX IF NOT EXISTS idx_documents_user ON public.documents(user_id, created_at DESC);

-- 14. payment_transactions
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'stripe',
  checkout_session_id TEXT UNIQUE,
  payment_intent_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('subscription', 'credit_pack')),
  plan_id TEXT REFERENCES public.pricing_plans(id),
  credits_granted INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_tx_user ON public.payment_transactions(user_id, created_at DESC);

-- 15. payment_webhooks
CREATE TABLE IF NOT EXISTS public.payment_webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  processing_error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_webhooks_event ON public.payment_webhooks(event_id);

-- 16. system_settings
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. admin_logs
CREATE TABLE IF NOT EXISTS public.admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON public.admin_logs(created_at DESC);

-- 18. support_tickets
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.support_tickets(status, created_at DESC);

-- 19. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info' CHECK (kind IN ('info', 'success', 'warning', 'error')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

-- Atomic Credit Reservation / Finalization / Refund Functions
CREATE OR REPLACE FUNCTION public.reserve_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_ref_id TEXT,
  p_idempotency_key TEXT,
  p_description TEXT
) RETURNS BOOLEAN AS $$
DECLARE
  v_avail INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE idempotency_key = p_idempotency_key) THEN
    RETURN TRUE;
  END IF;

  SELECT available_credits INTO v_avail
  FROM public.credit_balances
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_avail IS NULL OR v_avail < p_amount THEN
    RETURN FALSE;
  END IF;

  UPDATE public.credit_balances
  SET available_credits = available_credits - p_amount,
      reserved_credits = reserved_credits + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (user_id, type, amount, balance_after, reference_id, idempotency_key, description)
  VALUES (p_user_id, 'reserve', -p_amount, v_avail - p_amount, p_ref_id, p_idempotency_key, p_description);

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.finalize_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_ref_id TEXT,
  p_idempotency_key TEXT,
  p_description TEXT
) RETURNS VOID AS $$
DECLARE
  v_avail INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE idempotency_key = p_idempotency_key) THEN
    RETURN;
  END IF;

  UPDATE public.credit_balances
  SET reserved_credits = GREATEST(0, reserved_credits - p_amount),
      lifetime_used = lifetime_used + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING available_credits INTO v_avail;

  INSERT INTO public.credit_transactions (user_id, type, amount, balance_after, reference_id, idempotency_key, description)
  VALUES (p_user_id, 'debit', 0, COALESCE(v_avail, 0), p_ref_id, p_idempotency_key, p_description);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.refund_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_ref_id TEXT,
  p_idempotency_key TEXT,
  p_description TEXT
) RETURNS VOID AS $$
DECLARE
  v_avail INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE idempotency_key = p_idempotency_key) THEN
    RETURN;
  END IF;

  UPDATE public.credit_balances
  SET available_credits = available_credits + p_amount,
      reserved_credits = GREATEST(0, reserved_credits - p_amount),
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING available_credits INTO v_avail;

  INSERT INTO public.credit_transactions (user_id, type, amount, balance_after, reference_id, idempotency_key, description)
  VALUES (p_user_id, 'refund', p_amount, COALESCE(v_avail, 0), p_ref_id, p_idempotency_key, p_description);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users signup to provision profile, role, free plan subscription, and 50 credits
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)));

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user');

  INSERT INTO public.credit_balances (user_id, available_credits)
  VALUES (NEW.id, 50);

  INSERT INTO public.subscriptions (user_id, plan_id, status)
  VALUES (NEW.id, 'free', 'active');

  INSERT INTO public.credit_transactions (user_id, type, amount, balance_after, description)
  VALUES (NEW.id, 'grant', 50, 50, 'Welcome Free Plan credit grant');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Seed default pricing plans
INSERT INTO public.pricing_plans (id, name, tagline, price_monthly_cents, price_yearly_cents, monthly_credits, daily_request_limit, max_video_duration_sec, monthly_image_limit, monthly_document_limit, max_file_size_mb, sort_order)
VALUES
  ('free', 'Free Plan', 'For evaluating tools and test projects', 0, 0, 50, 20, 15, 10, 5, 10, 1),
  ('starter', 'Starter', 'For solo creators and freelancers', 999, 9590, 500, 100, 15, 100, 50, 25, 2),
  ('pro', 'Pro', 'For marketing teams and active studios', 1999, 19190, 1500, 400, 30, 400, 200, 50, 3),
  ('business', 'Business', 'For high-volume agencies and enterprises', 4999, 47990, 5000, 2000, 60, 1500, 1000, 100, 4)
ON CONFLICT (id) DO NOTHING;

-- Seed 6 AI provider slots
INSERT INTO public.ai_providers (slot, name, provider_type, base_url, env_key_name, model_name, capabilities, allow_sensitive_docs, priority, enabled, status)
VALUES
  (1, 'Google Gemini', 'gemini', 'https://generativelanguage.googleapis.com', 'GEMINI_API_KEY', 'gemini-4-hydrogen', '{"text":true,"vision":true,"image":true,"video":true,"audio_tts":true,"document":true}'::jsonb, TRUE, 1, TRUE, 'healthy'),
  (2, 'OpenAI', 'openai', 'https://api.openai.com/v1', 'OPENAI_API_KEY', 'gpt-4o-mini', '{"text":true,"vision":true,"image":true,"video":false,"audio_tts":true,"document":true}'::jsonb, TRUE, 2, FALSE, 'unconfigured'),
  (3, 'Anthropic Claude', 'anthropic', 'https://api.anthropic.com/v1', 'ANTHROPIC_API_KEY', 'claude-3-5-sonnet-latest', '{"text":true,"vision":true,"image":false,"video":false,"audio_tts":false,"document":true}'::jsonb, TRUE, 3, FALSE, 'unconfigured'),
  (4, 'DeepSeek', 'deepseek', 'https://api.deepseek.com/v1', 'DEEPSEEK_API_KEY', 'deepseek-chat', '{"text":true,"vision":false,"image":false,"video":false,"audio_tts":false,"document":false}'::jsonb, FALSE, 4, FALSE, 'unconfigured'),
  (5, 'Groq', 'groq', 'https://api.groq.com/openai/v1', 'GROQ_API_KEY', 'llama-3.3-70b-versatile', '{"text":true,"vision":false,"image":false,"video":false,"audio_tts":false,"document":false}'::jsonb, FALSE, 5, FALSE, 'unconfigured'),
  (6, 'OpenRouter', 'openrouter', 'https://openrouter.ai/api/v1', 'OPENROUTER_API_KEY', 'openai/gpt-4o-mini', '{"text":true,"vision":true,"image":false,"video":false,"audio_tts":false,"document":false}'::jsonb, FALSE, 6, FALSE, 'unconfigured')
ON CONFLICT (slot) DO NOTHING;
