# AI Digital Studio

Global AI-powered digital production SaaS platform combining eight creative and business tools, a unified **Api.Airforce** server-side AI gateway (`https://api.airforce/v1`), automatic model discovery & fallback, atomic credit accounting, Stripe-compatible billing, a personal user workspace, and a Super-Admin Console with API Health Monitoring.

## 1. Architecture Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (dual Light & Dark themes, EN/FR/AR i18n with RTL support), Recharts, jsPDF.
- **Modular AI Provider Gateway (`server/providers/` + `server/aiGateway.ts`)**:
  - `server/providers/types.ts` & `server/providers/registry.ts`: Modular `ProviderAdapter` interface and adapter registry so additional providers can be registered without modifying tool logic.
  - `server/providers/airforceAdapter.ts`: Primary `Api.Airforce` integration using OpenAI-compatible endpoints (`GET /v1/models`, `POST /v1/chat/completions`, `POST /v1/images/generations`, async `POST /v1/videos` + `GET /v1/videos/{id}`, `POST /v1/audio/speech`), SSRF URL validation, and exponential backoff retries.
  - All direct integrations with OpenAI, Anthropic, Google Gemini, DeepSeek, Groq, and OpenRouter have been removed.
- **Server Security & Billing (`server.ts`, `server/cryptoVault.ts`, `server/billing.ts`)**:
  - Single encrypted `AIRFORCE_API_KEY` stored exclusively on the backend (AES-256-GCM encrypted in store or injected via `process.env.AIRFORCE_API_KEY`); never exposed to browser JavaScript.
  - Atomic `reserveCredits` -> `finalizeCredits` / automatic `refundCredits` ledger.
- **Supabase Production Deliverables (`supabase/`)**:
  - `supabase/migrations/001_initial_schema.sql`: Core users, roles, plans, subscriptions, credits, projects, media, and billing tables.
  - `supabase/migrations/002_rls_policies.sql`: Row Level Security policies.
  - `supabase/migrations/003_storage_buckets.sql`: Private storage buckets.
  - `supabase/migrations/004_airforce_migration.sql`: Adds `airforce_config`, `airforce_models_catalog`, `tool_model_assignments`, `api_error_logs`, extends `ai_usage_logs` and `video_generation_jobs`, disables legacy direct provider slots, and applies admin RLS policies.
  - `supabase/functions/`: Updated Edge Functions (`ai-gateway`, `video-worker`, `stripe-webhook`, `cleanup-expired`) using `AIRFORCE_API_KEY` and `https://api.airforce/v1`.

## 2. Environment Variables (`.env.example`)

Copy `.env.example` to `.env` (or configure in AI Studio Secrets / Vercel):

- `AIRFORCE_API_KEY`: Your Api.Airforce Bearer API key (`sk-air-...`).
- `AIRFORCE_BASE_URL`: Defaults to `https://api.airforce/v1`.
- `APP_URL`: Public deployment URL for Stripe redirects and webhooks.
- `SESSION_SECRET`: Random 32+ byte secret for HMAC-SHA256 session tokens.
- `VAULT_ENCRYPTION_KEY`: Random 32-byte key for AES-256-GCM encryption of admin-entered keys.
- `ADMIN_PASSCODE`: Optional passcode required to elevate an account to `super_admin`.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: Supabase project credentials.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VITE_STRIPE_PUBLISHABLE_KEY`: Stripe billing credentials.

## 3. Supabase Database & Migration Setup

1. Run the SQL migrations in chronological order in Supabase SQL Editor or CLI:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_storage_buckets.sql`
   - `supabase/migrations/004_airforce_migration.sql`
2. Configure Edge Function secrets and deploy:
   ```bash
   supabase secrets set AIRFORCE_API_KEY=sk-air-... AIRFORCE_BASE_URL=https://api.airforce/v1 STRIPE_WEBHOOK_SECRET=whsec_...
   supabase functions deploy ai-gateway video-worker stripe-webhook cleanup-expired
   ```

## 4. Configuring Api.Airforce in Super-Admin Console

1. Register or log in with a `super_admin` account and open **Super-Admin Console > Api.Airforce Config**.
2. Verify Base URL (`https://api.airforce/v1`), enter your Api.Airforce API Key (write-only, AES-256-GCM encrypted server-side), and click **Save Configuration**.
3. Click **Discover Models** (`GET /v1/models`) to populate the live model catalog, then click **Test Connection** to verify API authentication and chat latency.
4. Assign Primary and comma-separated Fallback models for each tool (**AI Writer**, **AI Translator**, **AI CV Maker**, **AI Document Assistant**, **AI Social Media Manager**, **AI Email Assistant**, **AI Image Generator**, **Video Text-to-Video**, **Video Image-to-Video**, **AI Voiceover TTS**).
5. Monitor live operational counts, per-model error rates, latency, and API error logs under **API Health & Errors**.

## 5. Supported Airforce Capabilities & Limitations

- **Chat & Document Tools**: OpenAI-compatible `POST /v1/chat/completions` across 350+ operational models (`gpt-4o-mini`, `claude-sonnet-4.5`, `gemini-3.6-flash`, `mistral-large-4`, `qwen3.8-27b`, `kimi-k3`, `glm-5.3-flash`).
- **Image Generation**: `POST /v1/images/generations` across operational image models (`flux-1.1-pro`, `image-1`, `nano-banana-flash`, `qwen-image-2.0`).
- **Asynchronous Video Generation**: `POST /v1/videos` + polling `GET /v1/videos/{id}` across operational Text-to-Video (`wan2.6-t2v`, `viduq3`, `wan2.2-t2v`) and Image-to-Video (`wan2.2-i2v`, `wan2.5-i2v`, `seedance-2.5`) models (up to 15–16s per clip depending on model `video_caps`).
- **Text-to-Speech (TTS)**: `POST /v1/audio/speech` using operational TTS models (`tts-1`, `gpt-4o-mini-tts`, `tts-1-hd`).
- **Background Music**: Automatically disabled in the UI/API when upstream Airforce Suno music models report `major_outage` or `down` in `GET /v1/models` rather than simulating audio.
