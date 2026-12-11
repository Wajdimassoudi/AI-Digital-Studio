import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest } from '../lib/api';

export function FeaturesPage() {
  const { navigate, user } = useStudio();
  const pillars = [
    {
      num: '01',
      title: 'Unified Api.Airforce Gateway & Auto-Fallback',
      detail:
        'Connect one encrypted Api.Airforce credential to discover live models via GET /v1/models, assign primary and fallback models per AI tool, and recover automatically when any model experiences transient errors.',
    },
    {
      num: '02',
      title: 'Atomic Server-Side Credit Accounting',
      detail:
        'Credits are reserved prior to generation, verified strictly on the backend, finalized on delivery, and automatically refunded whenever an upstream task fails or times out.',
    },
    {
      num: '03',
      title: 'Asynchronous Video & Audio Pipeline',
      detail:
        'Generate 9:16, 1:1, and 16:9 short-form videos from prompts or uploaded images using asynchronous /v1/videos jobs with AI scripts, TTS voiceovers, and SRT captions.',
    },
    {
      num: '04',
      title: 'Encrypted Credentials & API Health Monitoring',
      detail:
        'All API credentials remain encrypted with AES-256-GCM on the server, never shipped to browser bundles, and continuously monitored with real-time error logs and latency metrics.',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-16">
      <div className="max-w-3xl space-y-4">
        <div className="text-xs font-medium text-zinc-500">Platform Architecture</div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white">
          Engineered for reliability, multi-provider control, and commercial scale
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Every workflow in AI Digital Studio is backed by server-side secret isolation, capability-aware routing, and auditable usage logs.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {pillars.map((p) => (
          <div key={p.num} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-7 space-y-3">
            <div className="font-mono text-xs text-blue-600 dark:text-blue-400">{p.num}.</div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">{p.title}</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">{p.detail}</p>
          </div>
        ))}
      </div>

      <div className="pt-4">
        <button
          onClick={() => navigate(user ? '/workspace' : '/register')}
          className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
        >
          <span>Explore the Live Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function AiToolsPage() {
  const { navigate, user } = useStudio();
  const tools = [
    { id: 'writer', name: 'AI Writer', cost: '2 credits / run', specs: 'Articles, blog posts, marketing copy, product descriptions, ad copy, social captions.' },
    { id: 'translator', name: 'AI Translator', cost: '2 credits / run', specs: 'Arabic, English, French, Italian, German, Spanish, Portuguese, Japanese, and custom targets.' },
    { id: 'cv', name: 'AI CV Maker', cost: '3 credits / run', specs: 'ATS-optimized resumes, multiple templates, tailored job application letters, resume audits, PDF export.' },
    { id: 'document', name: 'AI Document Assistant', cost: '3 credits / run', specs: 'Upload PDF/DOCX/TXT, summarize, Q&A grounded in text, entity extraction, translation, executive reports.' },
    { id: 'image', name: 'AI Image Generator', cost: '5 credits / image', specs: 'Text-to-image generation in 1:1, 16:9, 9:16, 4:3 with downloadable gallery history.' },
    { id: 'video', name: 'AI Short Video Generator', cost: '12–30 credits / video', specs: 'Text-to-Video & Image-to-Video for TikTok, Reels, YouTube Shorts, ads, real estate, and restaurants.' },
    { id: 'social', name: 'AI Social Media Manager', cost: '2 credits / run', specs: 'Multi-platform posts, 7-day content calendars, hashtag sets, and paid campaign concepts.' },
    { id: 'email', name: 'AI Email Assistant', cost: '2 credits / run', specs: 'Cold outreach, customer replies, executive rewrites, and cross-border business email translation.' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
      <div className="max-w-2xl space-y-3">
        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
          Complete AI Tools Suite
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400">
          Launch any studio tool below. All generated outputs can be saved, renamed, exported, and downloaded from your personal dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {tools.map((tool) => (
          <div key={tool.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{tool.name}</h2>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">{tool.cost}</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">{tool.specs}</p>
            </div>
            <div>
              <button
                onClick={() => navigate(user ? '/workspace' : '/login', tool.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <span>Open {tool.name}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PricingPage() {
  const { bootstrap, user, setUser, navigate } = useStudio();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [sandboxSession, setSandboxSession] = useState<{ sessionId: string; label: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const plans = bootstrap?.plans || [];
  const packs = bootstrap?.creditPacks || [];

  async function startCheckout(kind: 'subscription' | 'credit_pack', id: string) {
    if (!user) {
      navigate('/register');
      return;
    }
    setLoadingId(id);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        mode: 'stripe_live' | 'stripe_webhook_sandbox';
        checkoutSessionId: string;
        checkoutUrl: string | null;
      }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify(
          kind === 'subscription'
            ? { kind, planId: id, billingCycle }
            : { kind, packId: id }
        ),
      });

      if (res.mode === 'stripe_live' && res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      } else {
        setSandboxSession({ sessionId: res.checkoutSessionId, label: id.toUpperCase() });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Checkout error' });
    } finally {
      setLoadingId(null);
    }
  }

  async function confirmViaServerWebhook() {
    if (!sandboxSession) return;
    setLoadingId('confirm');
    try {
      const res = await apiRequest<{ user: typeof user }>('/api/billing/sandbox-webhook-confirm', {
        method: 'POST',
        body: JSON.stringify({ checkoutSessionId: sandboxSession.sessionId }),
      });
      if (res.user) setUser(res.user);
      setSandboxSession(null);
      setFeedback({ type: 'ok', text: 'Signed Stripe webhook verified server-side. Credits and plan updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Webhook verification failed' });
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Subscriptions & On-Demand Credit Packs
          </h1>
          <p className="text-base text-zinc-600 dark:text-zinc-400">
            All payments are confirmed exclusively via authenticated server-side Stripe webhooks with idempotent transaction protection.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
          <button
            onClick={() => setBillingCycle('monthly')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              billingCycle === 'monthly' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setBillingCycle('yearly')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              billingCycle === 'yearly' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
            }`}
          >
            Annual (20% Off)
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-sm flex items-center gap-3 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {sandboxSession && (
        <div className="rounded-xl border border-blue-600/50 bg-blue-600/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span>Pending Checkout Session ({sandboxSession.label})</span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              STRIPE_SECRET_KEY is not set in environment; dispatch a signed HMAC webhook event to `/api/webhooks/stripe` to complete verification.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSandboxSession(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmViaServerWebhook}
              disabled={loadingId === 'confirm'}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {loadingId === 'confirm' ? 'Verifying Webhook...' : 'Simulate Signed Stripe Webhook'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {plans.map((plan) => {
          const isCurrent = user?.plan?.id === plan.id;
          const cents = billingCycle === 'yearly' ? Math.round(plan.priceYearlyCents / 12) : plan.priceMonthlyCents;
          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-6 flex flex-col justify-between ${
                plan.id === 'pro' ? 'border-blue-600' : 'border-zinc-200 dark:border-zinc-800'
              } bg-white dark:bg-[#111114]`}
            >
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{plan.name}</h2>
                  <p className="text-xs text-zinc-500 mt-1">{plan.tagline}</p>
                </div>
                <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
                  ${(cents / 100).toFixed(cents === 0 ? 0 : 2)}
                  <span className="text-xs font-normal text-zinc-500"> /mo</span>
                </div>
                <ul className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <li>{plan.monthlyCredits.toLocaleString()} monthly credits</li>
                  <li>Up to {plan.maxVideoDurationSec}s short video export</li>
                  <li>{plan.monthlyImageLimit} image renders / month</li>
                  <li>{plan.maxFileSizeMb} MB max PDF/DOCX upload</li>
                </ul>
              </div>

              <button
                disabled={isCurrent || loadingId === plan.id || plan.id === 'free'}
                onClick={() => startCheckout('subscription', plan.id)}
                className="mt-6 w-full py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:bg-zinc-200 dark:disabled:bg-zinc-800 disabled:text-zinc-500 transition-colors cursor-pointer"
              >
                {isCurrent ? 'Current Plan' : plan.id === 'free' ? 'Included Free' : loadingId === plan.id ? 'Creating Session...' : `Subscribe to ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* One-Time Credit Packs */}
      <div className="space-y-6 pt-6 border-t border-zinc-200 dark:border-zinc-800">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">One-Time Credit Packs</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {packs.map((pack) => (
            <div key={pack.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">{pack.name}</div>
                <div className="font-mono tabular-nums text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                  ${(pack.amountCents / 100).toFixed(2)}
                </div>
              </div>
              <button
                onClick={() => startCheckout('credit_pack', pack.id)}
                disabled={loadingId === pack.id}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{loadingId === pack.id ? 'Loading...' : 'Purchase'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-8">
      <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
        About AI Digital Studio
      </h1>
      <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
        AI Digital Studio is an international software platform built to unify content creation, localization, document intelligence, visual media, and short-form video production under a resilient multi-provider architecture.
      </p>
      <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
        Serving teams across the United States, Europe, and the Middle East, our infrastructure routes every task through verified provider adapters with automatic failover, server-side secret isolation, and deterministic credit accounting.
      </p>
    </div>
  );
}

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [errMsg, setErrMsg] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('sending');
    setErrMsg('');
    try {
      await apiRequest('/api/contact', { method: 'POST', body: JSON.stringify(form) });
      setStatus('sent');
      setForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setStatus('error');
      setErrMsg(err instanceof Error ? err.message : 'Unable to submit inquiry');
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-16 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">Contact Us</h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400">
          Questions about enterprise routing, custom volume credits, or technical support? Send a message directly to our team.
        </p>
      </div>

      {status === 'sent' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
          Your inquiry has been logged in our support queue. Our team will respond via email.
        </div>
      )}
      {status === 'error' && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          {errMsg}
        </div>
      )}

      <form onSubmit={submit} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Full Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              placeholder="Alex Rivera"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Work Email</label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              placeholder="alex@company.com"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            placeholder="Enterprise plan or support request"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Message</label>
          <textarea
            required
            rows={5}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            placeholder="Tell us about your team requirements..."
          />
        </div>
        <button
          type="submit"
          disabled={status === 'sending'}
          className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
        >
          {status === 'sending' ? 'Submitting...' : 'Send Message'}
        </button>
      </form>
    </div>
  );
}

export function LegalPage({ doc }: { doc: 'privacy' | 'terms' | 'refund' }) {
  const titles = {
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    refund: 'Refund Policy',
  };
  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-6">
      <h1 className="font-display text-4xl font-bold text-slate-900 dark:text-white">{titles[doc]}</h1>
      <p className="text-xs text-zinc-500">Last updated: December 2026 · AI Digital Studio Inc.</p>
      {doc === 'privacy' && (
        <div className="space-y-4 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <p>AI Digital Studio processes account credentials, uploaded documents, and generated media solely to deliver your requested workspace outputs. API keys and third-party provider secrets are encrypted server-side and never transmitted to client browsers.</p>
          <p>Uploaded PDF and DOCX files are parsed exclusively on our backend, transmitted over TLS to our configured Api.Airforce endpoint using encrypted server credentials, and temporary document records expire automatically after 30 days.</p>
        </div>
      )}
      {doc === 'terms' && (
        <div className="space-y-4 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <p>By accessing AI Digital Studio, you retain commercial ownership of outputs generated from your prompts and uploaded materials, subject to applicable AI provider acceptable-use rules.</p>
          <p>Subscription renewals, daily rate limits, and file size caps correspond to your active tier. Automated abuse or credential sharing may result in account suspension.</p>
        </div>
      )}
      {doc === 'refund' && (
        <div className="space-y-4 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <p>Failed AI generations and timed-out asynchronous video jobs automatically refund reserved credits back to your account balance.</p>
          <p>Subscription cancellations take effect at the end of the current billing period. Unused one-time credit packs or first-time subscription charges experiencing verified billing errors may be refunded within 14 days by contacting support.</p>
        </div>
      )}
    </div>
  );
}
