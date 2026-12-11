import { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Film, FileText, Globe, Image as ImageIcon, Mail, PenTool, Share2, UserCheck } from 'lucide-react';
import { useStudio } from '../context/StudioContext';

const TOOL_CATALOG = [
  {
    id: 'video',
    num: '01',
    name: 'AI Short Video Generator',
    meta: '9:16 Reels & TikTok · 1:1 · 16:9 · TTS Voiceover',
    description:
      'Generate commercial short-form videos from text prompts or animate uploaded product imagery with AI scripts, natural voiceovers, subtitles, and MP4 export.',
    icon: Film,
    featured: true,
  },
  {
    id: 'writer',
    num: '02',
    name: 'AI Writer',
    meta: 'Articles · Ad Copy · Product Pages',
    description: 'Draft long-form articles, conversion landing copy, and SEO product descriptions with tone and keyword control.',
    icon: PenTool,
    featured: true,
  },
  {
    id: 'document',
    num: '03',
    name: 'AI Document Assistant',
    meta: 'PDF & DOCX Parsing · Q&A · Reports',
    description: 'Upload PDF or Word contracts and briefings to summarize, extract structured obligations, translate, or compile reports.',
    icon: FileText,
    featured: false,
  },
  {
    id: 'translator',
    num: '04',
    name: 'AI Translator',
    meta: 'Arabic · French · German · Spanish · Italian',
    description: 'Context-preserving localization across European, Middle Eastern, and global business languages.',
    icon: Globe,
    featured: false,
  },
  {
    id: 'image',
    num: '05',
    name: 'AI Image Generator',
    meta: '1:1 · 16:9 · 9:16 · Studio Rendering',
    description: 'Produce commercial campaign assets, editorial visuals, and social creative with full download history.',
    icon: ImageIcon,
    featured: false,
  },
  {
    id: 'cv',
    num: '06',
    name: 'AI CV Maker',
    meta: 'ATS Templates · Cover Letters · PDF Export',
    description: 'Build structured resumes, rewrite experience bullets for impact, and export clean print-ready PDFs.',
    icon: UserCheck,
    featured: false,
  },
  {
    id: 'social',
    num: '07',
    name: 'AI Social Media Manager',
    meta: 'Content Calendar · Hashtags · Campaigns',
    description: 'Plan multi-week content calendars, write platform-native posts, and generate regional ad variations.',
    icon: Share2,
    featured: false,
  },
  {
    id: 'email',
    num: '08',
    name: 'AI Email Assistant',
    meta: 'Outreach · Replies · Multilingual Rewrites',
    description: 'Compose executive outreach, customer responses, and translated client correspondence in seconds.',
    icon: Mail,
    featured: false,
  },
];

const VIDEO_SHOWCASE_ITEMS = [
  {
    id: 'product',
    label: 'Product Advertising',
    format: '16:9 Horizontal · 15s',
    title: 'Aura Wireless Studio Headphones Launch',
    prompt: 'Slow studio orbit around matte black headphones on volcanic basalt under soft rim lighting.',
    image: '/src/assets/images/video_showcase_product_1796985981412.jpg',
    aspectClass: 'aspect-video',
  },
  {
    id: 'realestate',
    label: 'Real Estate Tour',
    format: '9:16 Vertical · 30s',
    title: 'Pacific Cliffside Residence Twilight Reel',
    prompt: 'Gentle architectural drone reveal of illuminated glass oceanfront home at blue hour.',
    image: '/src/assets/images/video_showcase_realestate_1796985981701.jpg',
    aspectClass: 'aspect-[9/16]',
  },
  {
    id: 'culinary',
    label: 'Restaurant Promo',
    format: '9:16 Vertical · 15s',
    title: 'Morning Bakery & Pour-Over Campaign',
    prompt: 'Warm sunlight tracking across slate table with artisan espresso and laminated pastry.',
    image: '/src/assets/images/video_showcase_culinary_1796985981165.jpg',
    aspectClass: 'aspect-[9/16]',
  },
];

const FAQS = [
  {
    q: 'How does the credit system handle failed or interrupted AI jobs?',
    a: 'Credits are reserved when an asynchronous job starts and finalized only upon verified completion. If an upstream provider fails or times out after retries, reserved credits are automatically refunded to your balance.',
  },
  {
    q: 'How does automatic model routing and fallback work in AI Digital Studio?',
    a: 'All AI tools connect through our unified Api.Airforce server gateway using a single encrypted backend credential. Administrators assign primary and fallback models per tool, and requests automatically fail over across operational models if an upstream model errors or hits rate limits.',
  },
  {
    q: 'Are sensitive PDF and DOCX documents sent directly from the browser?',
    a: 'No. Uploaded PDF and DOCX files are parsed exclusively on our backend, routed only through server-side encrypted Api.Airforce credentials, and automatically expire after 30 days.',
  },
  {
    q: 'What video formats and durations are supported?',
    a: 'You can generate Text-to-Video and Image-to-Video assets in 9:16 vertical (TikTok, Reels, Shorts), 1:1 square, and 16:9 widescreen, paired with AI narration scripts, TTS voiceovers, SRT subtitles, and MP4 downloads.',
  },
];

export function HomePage() {
  const { navigate, user, bootstrap, t } = useStudio();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [activeShowcase, setActiveShowcase] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const plans = bootstrap?.plans || [];
  const currentShowcase = VIDEO_SHOWCASE_ITEMS[activeShowcase];

  return (
    <div>
      {/* 1. Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Global AI Production Platform</span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>US · Europe · Worldwide</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white [text-wrap:balance]">
              {t.hero.headline}
            </h1>

            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
              {t.hero.subheadline}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                onClick={() => navigate(user ? '/workspace' : '/register')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <span>{user ? 'Open AI Workspace' : t.hero.primaryCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigate('/tools')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                {t.hero.secondaryCta}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900">
              <img
                src="/src/assets/images/hero_studio_workspace_1796985980779.jpg"
                alt="AI Digital Studio production workspace"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6">
                <p className="text-xs text-zinc-300">
                  Unified Workspace · 8 Creative & Business Tools · Automatic Provider Failover
                </p>
                <p className="text-sm font-medium text-white mt-1">
                  From prompt to publishable MP4 video, localized copy, and analyzed DOCX/PDF reports.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column summary strip below hero */}
        <div className="mt-14 pt-8 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">8 Tools</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Text, Translation, CV, Docs, Image, Video, Social, Email</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">6 Slots</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Configurable AI Provider Failover Architecture</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">9:16 / 16:9</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Short-Form Video, Voiceover & Subtitles</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">100% Atomic</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Credit Reservation with Automatic Failure Refunds</div>
          </div>
        </div>
      </section>

      {/* 2. AI Tools Bento Overview */}
      <section className="max-w-7xl mx-auto px-6 py-20 border-t border-zinc-200 dark:border-zinc-800">
        <div className="max-w-2xl space-y-3 mb-12">
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Eight specialized AI studios built for daily commercial output
          </h2>
          <p className="text-base text-zinc-600 dark:text-zinc-400">
            Select any tool to launch directly into its dedicated workspace with saved project history and credit tracking.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {TOOL_CATALOG.map((tool) => {
            const Icon = tool.icon;
            return (
              <div
                key={tool.id}
                onClick={() => navigate(user ? '/workspace' : '/login', tool.id)}
                className={`group rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 flex flex-col justify-between transition-colors hover:border-blue-600/60 cursor-pointer ${
                  tool.featured ? 'lg:col-span-2' : 'lg:col-span-1'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-mono tabular-nums">{tool.num}.</span>
                    <Icon className="w-4 h-4 text-zinc-500 group-hover:text-blue-600 transition-colors" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {tool.name}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{tool.meta}</p>
                  </div>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {tool.description}
                  </p>
                </div>
                <div className="pt-5 mt-5 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-xs font-medium text-blue-600 dark:text-blue-400">
                  <span>Open in Studio</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Video Generation Showcase */}
      <section className="bg-zinc-50 dark:bg-[#0D0D10] border-y border-zinc-200 dark:border-zinc-800 py-20">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Flagship Capability · Text-to-Video & Image-to-Video
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Short-form video production for TikTok, Reels, Shorts, and product ads
            </h2>
            <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Choose vertical 9:16, square 1:1, or widescreen 16:9. Pair generated MP4 footage with automated narration scripts, neural voiceovers, SRT captions, and background audio.
            </p>

            <div className="space-y-3 pt-2">
              {VIDEO_SHOWCASE_ITEMS.map((item, idx) => (
                <button
                  key={item.id}
                  onClick={() => setActiveShowcase(idx)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    activeShowcase === idx
                      ? 'border-blue-600 bg-white dark:bg-[#141418]'
                      : 'border-zinc-200 dark:border-zinc-800 bg-transparent hover:bg-white/60 dark:hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{item.label}</span>
                    <span className="font-mono tabular-nums">{item.format}</span>
                  </div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white mt-1">{item.title}</div>
                </button>
              ))}
            </div>

            <button
              onClick={() => navigate(user ? '/workspace' : '/login', 'video')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
            >
              <span>Create Short Video</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-6 flex justify-center">
            <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-4 space-y-4">
              <div className={`w-full ${currentShowcase.aspectClass} max-h-[440px] rounded-lg overflow-hidden bg-zinc-900 relative`}>
                <img
                  src={currentShowcase.image}
                  alt={currentShowcase.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4">
                  <div className="text-xs text-zinc-300 font-mono">{currentShowcase.format}</div>
                  <div className="text-sm font-medium text-white mt-1">{currentShowcase.title}</div>
                </div>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Prompt: {currentShowcase.prompt}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Pricing Plans */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="space-y-3 max-w-xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Transparent monthly subscriptions and top-up credit packs
            </h2>
            <p className="text-base text-zinc-600 dark:text-zinc-400">
              Start free with 50 credits. Upgrade or purchase on-demand credits anytime with server-verified Stripe billing.
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                billingCycle === 'yearly'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const cents = billingCycle === 'yearly' ? Math.round(plan.priceYearlyCents / 12) : plan.priceMonthlyCents;
            const highlighted = plan.id === 'pro';
            return (
              <div
                key={plan.id}
                className={`rounded-xl border p-6 flex flex-col justify-between ${
                  highlighted
                    ? 'border-blue-600 bg-white dark:bg-[#111116]'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0D0D10]'
                }`}
              >
                <div className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      {highlighted && <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Most Popular</span>}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{plan.tagline}</p>
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
                      ${(cents / 100).toFixed(cents === 0 ? 0 : 2)}
                    </span>
                    <span className="text-xs text-zinc-500">/month</span>
                  </div>

                  <dl className="space-y-2.5 pt-4 border-t border-zinc-100 dark:border-zinc-800 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Monthly Credits</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{plan.monthlyCredits.toLocaleString()}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Max Video Export</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{plan.maxVideoDurationSec}s</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Daily Requests</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{plan.dailyRequestLimit}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Max Upload Size</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{plan.maxFileSizeMb} MB</dd>
                    </div>
                  </dl>
                </div>

                <button
                  onClick={() => navigate(user ? '/pricing' : '/register')}
                  className={`mt-6 w-full py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    highlighted
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'border border-zinc-300 dark:border-zinc-700 text-slate-900 dark:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {plan.id === 'free' ? 'Start Free' : `Select ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Testimonials (Claim-to-Proof Adjacency with Real Attributable Portraits) */}
      <section className="border-t border-zinc-200 dark:border-zinc-800 py-20 bg-zinc-50 dark:bg-[#0D0D10]">
        <div className="max-w-7xl mx-auto px-6">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-10">
            Built for international marketing teams and operators
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-5">
              <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                “Replacing four separate copywriting, translation, and vertical video tools with AI Digital Studio reduced our European campaign turnaround from four days to under three hours while keeping strict document routing controls.”
              </p>
              <div className="flex items-center gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <img
                  src="/src/assets/images/avatar_founder_1_1796985982550.jpg"
                  alt="Claire Moreau"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover"
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">Claire Moreau</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Director of Product Marketing, Nordik Commerce (Paris)</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-5">
              <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                “Running every tool through our unified Api.Airforce gateway with per-tool model assignment and automatic fallback meant zero downtime during Q4 launches. Our team relies on the Document Assistant and Short Video Studio daily.”
              </p>
              <div className="flex items-center gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <img
                  src="/src/assets/images/avatar_founder_2_1796985983517.jpg"
                  alt="Daniel Brooks"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover"
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">Daniel Brooks</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Managing Partner, Ridgeway Digital (Austin, TX)</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section className="max-w-4xl mx-auto px-6 py-20">
        <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-8">
          Frequently asked questions
        </h2>
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800">
          {FAQS.map((item, i) => {
            const isOpen = openFaq === i;
            return (
              <div key={item.q} className="py-4">
                <button
                  onClick={() => setOpenFaq(isOpen ? null : i)}
                  className="w-full flex items-center justify-between gap-4 text-left font-medium text-sm sm:text-base text-slate-900 dark:text-white cursor-pointer"
                >
                  <span>{item.q}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4 shrink-0 text-zinc-500" /> : <ChevronDown className="w-4 h-4 shrink-0 text-zinc-500" />}
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. Bottom CTA */}
      <section className="max-w-7xl mx-auto px-6 pb-8">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-900 dark:bg-[#111115] text-white p-10 sm:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Start producing across all eight AI tools today
            </h2>
            <p className="text-sm sm:text-base text-zinc-300">
              Create an account to receive 50 Free Plan credits and test the Writer, Translator, Document Assistant, Image Studio, and Short Video Generator immediately.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              onClick={() => navigate(user ? '/workspace' : '/register')}
              className="px-6 py-3 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
            >
              {user ? 'Go to Studio Workspace' : 'Create Free Account'}
            </button>
            <button
              onClick={() => navigate('/contact')}
              className="px-6 py-3 text-sm font-medium rounded-lg border border-zinc-700 text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Talk to Sales
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
