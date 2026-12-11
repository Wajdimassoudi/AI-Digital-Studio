import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import mammoth from 'mammoth';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  discoverAirforceModels,
  ensureModelsDiscovered,
  getAirforceCapabilitiesSummary,
  getHealthSnapshot,
  runImageGateway,
  runTextGateway,
  testAirforceConnection,
  validateExternalProviderUrl,
} from './server/aiGateway';
import {
  CREDIT_PACKS,
  createCheckoutSession,
  createSignedSandboxWebhookPayload,
  processVerifiedStripeWebhook,
} from './server/billing';
import {
  encryptSecret,
  hashPassword,
  maskSecretHint,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/cryptoVault';
import { MEDIA_DIR, store } from './server/db';
import { listProviderAdapters } from './server/providers/registry';
import {
  deleteProjectFromSupabase,
  ensureSupabaseBootstrapped,
  hydrateUserFromSupabase,
  isSupabaseEnabled,
  loadAllAdminRecordsFromSupabase,
  loadUserDashboardFromSupabase,
  supabaseLoginUser,
  supabaseRegisterUser,
  syncAirforceConfigToSupabase,
  syncCreditsToSupabase,
  syncProfileToSupabase,
  syncProjectToSupabase,
  syncSubscriptionToSupabase,
  syncSupportTicketToSupabase,
  syncSystemSettingsToSupabase,
  syncToolAssignmentsToSupabase,
} from './server/supabaseSync';
import type { PricingPlanRecord, ProfileRecord, ToolAssignmentKey, ToolId } from './server/types';
import { recoverStaleVideoJobs, startVideoJob } from './server/videoWorker';

const PORT = 3000;
export const app = express();
app.set('trust proxy', true);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// Stripe raw body parser BEFORE express.json for webhook signature verification
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
    const sig = String(req.headers['stripe-signature'] || '');
    const result = processVerifiedStripeWebhook(rawBody, sig);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook verification failed' });
  }
});

app.use(express.json({ limit: '15mb' }));

app.use('/api', async (_req, _res, next) => {
  await ensureSupabaseBootstrapped();
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    supabaseConnected: isSupabaseEnabled(),
    runtime: process.env.VERCEL ? 'vercel' : 'node',
    timestamp: new Date().toISOString(),
  });
});

interface AuthedRequest extends Request {
  user?: ProfileRecord;
}

function sanitizeUser(profile: ProfileRecord) {
  const bal = store.db.creditBalances.find((b) => b.userId === profile.id);
  const sub = store.db.subscriptions.find((s) => s.userId === profile.id);
  const plan = store.db.pricingPlans.find((p) => p.id === (sub?.planId || 'free'));
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    company: profile.company,
    avatarUrl: profile.avatarUrl,
    locale: profile.locale,
    themePreference: profile.themePreference,
    status: profile.status,
    role: profile.role,
    createdAt: profile.createdAt,
    credits: bal || { availableCredits: 0, reservedCredits: 0, lifetimePurchased: 0, lifetimeUsed: 0 },
    subscription: sub || null,
    plan: plan || null,
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }
    let profile = store.db.profiles.find((p) => p.id === payload.userId);
    if (!profile && isSupabaseEnabled()) {
      profile = (await hydrateUserFromSupabase(payload.userId)) || undefined;
    }
    if (!profile || profile.status === 'suspended' || profile.status === 'deleted') {
      res.status(403).json({ error: 'Account is suspended or unavailable' });
      return;
    }
    profile.lastActiveAt = new Date().toISOString();
    req.user = profile;
    next();
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Authentication check failed' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'super_admin')) {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}

function sanitizeAirforceForClient() {
  const cfg = store.db.airforceConfig;
  const hasKey = Boolean(cfg.encryptedApiKey || process.env[cfg.envKeyName] || process.env.AIRFORCE_API_KEY);
  return {
    providerId: cfg.providerId,
    name: cfg.name,
    baseUrl: cfg.baseUrl,
    hasKey,
    keyHint: cfg.encryptedApiKey
      ? cfg.keyHint
      : process.env[cfg.envKeyName] || process.env.AIRFORCE_API_KEY
        ? `Server Env (${cfg.envKeyName})`
        : null,
    envKeyName: cfg.envKeyName,
    enabled: cfg.enabled,
    status: cfg.status,
    timeoutMs: cfg.timeoutMs,
    maxRetries: cfg.maxRetries,
    rateLimitRpm: cfg.rateLimitRpm,
    costPer1kTokensUsd: cfg.costPer1kTokensUsd,
    totalRequests: cfg.totalRequests,
    failedRequests: cfg.failedRequests,
    avgLatencyMs: cfg.avgLatencyMs,
    lastError: cfg.lastError,
    lastCheckedAt: cfg.lastCheckedAt,
    lastDiscoveryAt: cfg.lastDiscoveryAt,
    discoveredModels: cfg.discoveredModels,
    toolModelAssignments: cfg.toolModelAssignments,
    registeredAdapters: listProviderAdapters(),
  };
}

// ---------- PUBLIC CONFIG & PRICING ----------
app.get('/api/public/bootstrap', async (_req, res) => {
  await ensureModelsDiscovered(2500);
  res.json({
    siteName: store.db.systemSettings.siteName,
    supportEmail: store.db.systemSettings.supportEmail,
    maintenanceMode: store.db.systemSettings.maintenanceMode,
    allowNewRegistrations: store.db.systemSettings.allowNewRegistrations,
    disabledTools: store.db.systemSettings.disabledTools,
    adminClaimed: store.db.systemSettings.adminClaimed || Boolean(process.env.ADMIN_PASSCODE),
    plans: store.db.pricingPlans.filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    creditPacks: CREDIT_PACKS,
    airforceCapabilities: getAirforceCapabilitiesSummary(),
  });
});

app.post('/api/contact', (req, res) => {
  const { name, email, subject, message } = req.body || {};
  if (!name || !email || !subject || !message) {
    res.status(400).json({ error: 'All fields are required' });
    return;
  }
  const ticket = {
    id: crypto.randomUUID(),
    userId: null,
    name: String(name).slice(0, 120),
    email: String(email).slice(0, 160),
    subject: String(subject).slice(0, 200),
    message: String(message).slice(0, 4000),
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  store.db.supportTickets.unshift(ticket);
  store.save();
  void syncSupportTicketToSupabase(ticket);
  res.json({ ok: true, message: 'Support inquiry submitted successfully.' });
});

// ---------- AUTHENTICATION ----------
app.post('/api/auth/register', async (req, res) => {
  try {
    if (!store.db.systemSettings.allowNewRegistrations) {
      res.status(403).json({ error: 'New registrations are currently paused by the administrator.' });
      return;
    }
    const { email, password, fullName, company } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || String(password).length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const cleanFullName = String(fullName || normalizedEmail.split('@')[0]).slice(0, 120);
    const cleanCompany = String(company || '').slice(0, 120);

    if (isSupabaseEnabled()) {
      const sbRes = await supabaseRegisterUser({
        email: normalizedEmail,
        password: String(password),
        fullName: cleanFullName,
        company: cleanCompany,
      });
      if ('error' in sbRes) {
        res.status(sbRes.status).json({ error: sbRes.error });
        return;
      }
      store.save();
      const token = signSessionToken(sbRes.profile.id, sbRes.profile.email);
      res.status(201).json({ token, user: sanitizeUser(sbRes.profile) });
      return;
    }

    if (store.db.profiles.some((p) => p.email === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const isFirstUser = store.db.profiles.length === 0;
    const profile: ProfileRecord = {
      id: userId,
      email: normalizedEmail,
      fullName: cleanFullName,
      passwordHash: hashPassword(String(password)),
      company: cleanCompany,
      avatarUrl: null,
      locale: 'en',
      themePreference: 'dark',
      status: 'active',
      role: isFirstUser && !store.db.systemSettings.adminClaimed && !process.env.ADMIN_PASSCODE ? 'super_admin' : 'user',
      resetToken: null,
      resetTokenExpiresAt: null,
      lastActiveAt: now,
      createdAt: now,
      updatedAt: now,
    };

    if (profile.role === 'super_admin') {
      store.db.systemSettings.adminClaimed = true;
    }

    store.db.profiles.push(profile);
    store.db.creditBalances.push({
      userId,
      availableCredits: 50,
      reservedCredits: 0,
      lifetimePurchased: 0,
      lifetimeUsed: 0,
      updatedAt: now,
    });
    store.db.subscriptions.push({
      id: crypto.randomUUID(),
      userId,
      planId: 'free',
      status: 'active',
      billingCycle: 'monthly',
      provider: 'stripe',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 30 * 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      updatedAt: now,
    });
    store.db.creditTransactions.unshift({
      id: crypto.randomUUID(),
      userId,
      type: 'grant',
      amount: 50,
      balanceAfter: 50,
      referenceId: null,
      idempotencyKey: `welcome_${userId}`,
      description: 'Welcome Free Plan credit grant',
      createdAt: now,
    });
    store.pushNotification(
      userId,
      'Welcome to AI Digital Studio',
      'Your account includes 50 Free Plan credits to test our AI tools.',
      'info'
    );
    store.save();

    const token = signSessionToken(profile.id, profile.email);
    res.status(201).json({ token, user: sanitizeUser(profile) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed on server' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (isSupabaseEnabled()) {
      const sbLogin = await supabaseLoginUser({
        email: normalizedEmail,
        password: String(password || ''),
      });
      if (!sbLogin.profile) {
        res.status(sbLogin.status || 401).json({ error: sbLogin.error || 'Invalid email or password.' });
        return;
      }
      if (sbLogin.profile.status === 'suspended') {
        res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
        return;
      }
      store.save();
      const token = signSessionToken(sbLogin.profile.id, sbLogin.profile.email);
      res.json({ token, user: sanitizeUser(sbLogin.profile) });
      return;
    }

    const profile = store.db.profiles.find((p) => p.email === normalizedEmail);
    if (!profile || !verifyPassword(String(password || ''), profile.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (profile.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
      return;
    }
    profile.lastActiveAt = new Date().toISOString();
    store.save();
    const token = signSessionToken(profile.id, profile.email);
    res.json({ token, user: sanitizeUser(profile) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed on server' });
  }
});

app.post('/api/auth/forgot-password', (req, res) => {
  const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
  const profile = store.db.profiles.find((p) => p.email === normalizedEmail);
  if (profile) {
    profile.resetToken = crypto.randomBytes(16).toString('hex');
    profile.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    store.save();
  }
  res.json({
    ok: true,
    message: 'If an account matches that email, password reset instructions have been issued.',
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: sanitizeUser(req.user!) });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const { fullName, company, locale, themePreference } = req.body || {};
  if (typeof fullName === 'string' && fullName.trim()) user.fullName = fullName.trim().slice(0, 120);
  if (typeof company === 'string') user.company = company.trim().slice(0, 120);
  if (locale === 'en' || locale === 'ar' || locale === 'fr') user.locale = locale;
  if (themePreference === 'light' || themePreference === 'dark') user.themePreference = themePreference;
  user.updatedAt = new Date().toISOString();
  store.save();
  void syncProfileToSupabase(user);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(currentPassword || ''), user.passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (!newPassword || String(newPassword).length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  user.passwordHash = hashPassword(String(newPassword));
  user.updatedAt = new Date().toISOString();
  store.save();
  res.json({ ok: true });
});

// First-run Super Admin claim / passcode verification (securecoder-persona pattern)
app.post('/api/admin/claim', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const passcode = String(req.body?.passcode || '');
  const envPasscode = process.env.ADMIN_PASSCODE;

  if (envPasscode) {
    if (passcode !== envPasscode) {
      res.status(403).json({ error: 'Invalid administrator passcode.' });
      return;
    }
    user.role = 'super_admin';
    store.db.systemSettings.adminClaimed = true;
    store.logAdminAction(user.id, user.email, 'claim_admin_env_passcode', 'user', user.id);
    store.save();
    void syncProfileToSupabase(user);
    void syncSystemSettingsToSupabase(store.db.systemSettings);
    res.json({ user: sanitizeUser(user) });
    return;
  }

  if (store.db.systemSettings.adminClaimed && user.role !== 'super_admin') {
    res.status(403).json({ error: 'Super-admin access has already been claimed on this workspace.' });
    return;
  }

  user.role = 'super_admin';
  store.db.systemSettings.adminClaimed = true;
  store.logAdminAction(user.id, user.email, 'claim_first_run_admin', 'user', user.id);
  store.save();
  void syncProfileToSupabase(user);
  void syncSystemSettingsToSupabase(store.db.systemSettings);
  res.json({ user: sanitizeUser(user) });
});

// ---------- AI TOOLS ROUTES ----------
app.post('/api/tools/writer', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { contentType, topic, tone, language, length, keywords } = req.body || {};
    if (!topic) {
      res.status(400).json({ error: 'Topic or brief is required.' });
      return;
    }
    const prompt = `Create a high-performing ${contentType || 'Article'} in ${language || 'English'}.
Topic / Brief: ${topic}
Tone: ${tone || 'Professional & Clear'}
Target Length: ${length || 'Medium (~600 words)'}
${keywords ? `Include keywords: ${keywords}` : ''}
Format cleanly with clear headings and actionable prose.`;

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'writer',
      prompt,
      systemInstruction: 'You are an expert commercial copywriter and editorial strategist.',
      creditsCost: 2,
    });
    res.json({ ...result, creditsSpent: 2, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Generation failed' });
  }
});

app.post('/api/tools/translator', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { text, sourceLang, targetLang, tone } = req.body || {};
    if (!text || !targetLang) {
      res.status(400).json({ error: 'Source text and target language are required.' });
      return;
    }
    const prompt = `Translate the following text from ${sourceLang || 'Auto-detect'} into ${targetLang}.
Preserve formatting, idioms, and a ${tone || 'natural professional'} register. Output ONLY the translated text.

Text:
${text}`;

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'translator',
      prompt,
      systemInstruction: 'You are a certified international localization translator.',
      creditsCost: 2,
    });
    res.json({ ...result, creditsSpent: 2, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Translation failed' });
  }
});

app.post('/api/tools/cv', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { mode, fullName, targetRole, experience, skills, education, summary, jobDescription } = req.body || {};
    if (!fullName || !targetRole) {
      res.status(400).json({ error: 'Candidate name and target role are required.' });
      return;
    }

    let prompt = '';
    if (mode === 'cover_letter') {
      prompt = `Write a tailored, executive job application cover letter for ${fullName} applying for ${targetRole}.
Experience highlights: ${experience || ''}
Skills: ${skills || ''}
Target Job Description: ${jobDescription || 'Not provided'}`;
    } else if (mode === 'improve') {
      prompt = `Audit and rewrite this resume to maximize ATS compatibility and measurable impact bullets for ${targetRole}:
Current Resume / Experience:
${experience || summary || ''}`;
    } else {
      prompt = `Create a structured, ATS-ready professional resume in clean Markdown for:
Name: ${fullName}
Target Role: ${targetRole}
Summary: ${summary || ''}
Experience: ${experience || ''}
Skills: ${skills || ''}
Education: ${education || ''}`;
    }

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'cv',
      prompt,
      systemInstruction: 'You are an executive career strategist and ATS resume specialist.',
      creditsCost: 3,
    });
    res.json({ ...result, creditsSpent: 3, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'CV generation failed' });
  }
});

app.post('/api/tools/social', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { mode, platform, brandTopic, audience, language, goal } = req.body || {};
    if (!brandTopic) {
      res.status(400).json({ error: 'Topic or campaign description is required.' });
      return;
    }
    const prompt = `Task mode: ${mode || 'Post & Hashtags'}
Platform: ${platform || 'LinkedIn & Instagram'}
Language: ${language || 'English'}
Target Audience: ${audience || 'Global B2B & Creators'}
Campaign Goal: ${goal || 'Engagement & Conversions'}
Topic: ${brandTopic}

Provide structured, ready-to-publish deliverables including hooks, copy, hashtags, and posting schedule recommendations.`;

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'social',
      prompt,
      systemInstruction: 'You are a senior social media strategist and paid acquisition copywriter.',
      creditsCost: 2,
    });
    res.json({ ...result, creditsSpent: 2, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Social generation failed' });
  }
});

app.post('/api/tools/email', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { mode, recipientContext, subject, originalEmail, goal, language, tone } = req.body || {};
    const prompt = `Email Assistant Mode: ${mode || 'Write New Email'}
Language: ${language || 'English'}
Tone: ${tone || 'Executive & Concise'}
Recipient Context: ${recipientContext || 'Client / Partner'}
Subject / Context: ${subject || ''}
Goal: ${goal || ''}
${originalEmail ? `Original Email / Draft:\n${originalEmail}` : ''}

Produce Subject Line + clean, ready-to-send email body.`;

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'email',
      prompt,
      systemInstruction: 'You are an executive communications specialist.',
      creditsCost: 2,
    });
    res.json({ ...result, creditsSpent: 2, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Email generation failed' });
  }
});

// ---------- DOCUMENT ASSISTANT ----------
app.post('/api/documents/upload', requireAuth, upload.single('file'), async (req: AuthedRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const { originalname, mimetype, buffer, size } = req.file;
    const sub = store.db.subscriptions.find((s) => s.userId === req.user!.id);
    const plan = store.db.pricingPlans.find((p) => p.id === (sub?.planId || 'free'));
    if (plan && size > plan.maxFileSizeMb * 1024 * 1024) {
      res.status(400).json({ error: `File exceeds your plan limit of ${plan.maxFileSizeMb} MB.` });
      return;
    }

    let extractedText = '';
    const lower = originalname.toLowerCase();
    if (lower.endsWith('.pdf') || mimetype === 'application/pdf') {
      const pdfMod = (await import('pdf-parse')) as {
        PDFParse?: new (opts: { data: Buffer }) => { getText: () => Promise<{ text: string }> };
        default?: {
          PDFParse?: new (opts: { data: Buffer }) => { getText: () => Promise<{ text: string }> };
        };
      };
      const PDFParseCtor = pdfMod.PDFParse || pdfMod.default?.PDFParse;
      if (!PDFParseCtor) {
        throw new Error('PDF parser is unavailable in this runtime environment.');
      }
      const parser = new PDFParseCtor({ data: buffer });
      const parsed = await parser.getText();
      extractedText = parsed.text || '';
    } else if (lower.endsWith('.docx') || mimetype.includes('wordprocessingml')) {
      const parsed = await mammoth.extractRawText({ buffer });
      extractedText = parsed.value || '';
    } else if (lower.endsWith('.txt') || lower.endsWith('.md') || mimetype.startsWith('text/')) {
      extractedText = buffer.toString('utf8');
    } else {
      res.status(400).json({ error: 'Unsupported file type. Upload PDF, DOCX, or TXT.' });
      return;
    }

    extractedText = extractedText.trim();
    if (!extractedText) {
      res.status(400).json({ error: 'Could not extract readable text from this document.' });
      return;
    }

    const doc = {
      id: crypto.randomUUID(),
      userId: req.user!.id,
      filename: originalname,
      mimeType: mimetype,
      fileSizeBytes: size,
      extractedText: extractedText.slice(0, 120_000),
      wordCount: extractedText.split(/\s+/).filter(Boolean).length,
      lastSummary: null,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
    };
    store.db.documents.unshift(doc);
    store.save();

    res.status(201).json({
      document: {
        id: doc.id,
        filename: doc.filename,
        fileSizeBytes: doc.fileSizeBytes,
        wordCount: doc.wordCount,
        preview: doc.extractedText.slice(0, 600),
        createdAt: doc.createdAt,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Document parsing failed' });
  }
});

app.get('/api/documents', requireAuth, (req: AuthedRequest, res) => {
  const docs = store.db.documents
    .filter((d) => d.userId === req.user!.id)
    .map((d) => ({
      id: d.id,
      filename: d.filename,
      fileSizeBytes: d.fileSizeBytes,
      wordCount: d.wordCount,
      lastSummary: d.lastSummary,
      createdAt: d.createdAt,
    }));
  res.json({ documents: docs });
});

app.post('/api/tools/document', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { documentId, rawText, action, question, targetLanguage } = req.body || {};
    let sourceContent = String(rawText || '');
    let docRecord = null;
    if (documentId) {
      docRecord = store.db.documents.find((d) => d.id === documentId && d.userId === req.user!.id);
      if (!docRecord) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      sourceContent = docRecord.extractedText;
    }
    if (!sourceContent.trim()) {
      res.status(400).json({ error: 'Upload a document or paste text first.' });
      return;
    }

    const clipped = sourceContent.slice(0, 35_000);
    let instruction = 'Summarize this document into executive takeaways, key figures, and action items.';
    if (action === 'qa') instruction = `Answer this specific question using ONLY facts from the document: ${question}`;
    else if (action === 'extract') instruction = 'Extract all key entities, dates, financial figures, obligations, and deadlines into a structured table.';
    else if (action === 'translate') instruction = `Translate this document accurately into ${targetLanguage || 'Spanish'}, preserving structure.`;
    else if (action === 'report') instruction = 'Generate a formal executive analysis report with Executive Summary, Findings, Risks, and Recommendations.';

    const result = await runTextGateway({
      userId: req.user!.id,
      toolId: 'document',
      prompt: `${instruction}\n\nDocument Content:\n${clipped}`,
      systemInstruction: 'You are a meticulous enterprise document analyst.',
      isSensitiveDoc: true,
      creditsCost: 3,
    });

    if (docRecord && action === 'summarize') {
      docRecord.lastSummary = result.text;
      store.save();
    }

    res.json({ ...result, creditsSpent: 3, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Document processing failed' });
  }
});

// ---------- AI IMAGE GENERATOR ----------
app.post('/api/tools/image', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { prompt, aspectRatio, style } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }
    const out = await runImageGateway({
      userId: req.user!.id,
      prompt: String(prompt).trim(),
      aspectRatio: String(aspectRatio || '1:1'),
      style: String(style || 'Natural'),
      creditsCost: 5,
    });
    res.json({ ...out, creditsSpent: 5, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image generation failed' });
  }
});

app.get('/api/images', requireAuth, (req: AuthedRequest, res) => {
  const images = store.db.generatedImages.filter((img) => img.userId === req.user!.id);
  res.json({ images });
});

// ---------- AI SHORT VIDEO GENERATOR ----------
app.post('/api/video/jobs', requireAuth, upload.single('image'), (req: AuthedRequest, res) => {
  try {
    const body = req.body || {};
    const duration = Math.max(3, Math.min(16, Number(body.duration || 5)));
    const sub = store.db.subscriptions.find((s) => s.userId === req.user!.id);
    const plan = store.db.pricingPlans.find((p) => p.id === (sub?.planId || 'free'));
    if (plan && duration > plan.maxVideoDurationSec && req.user!.role === 'user') {
      res.status(403).json({
        error: `Your ${plan.name} supports up to ${plan.maxVideoDurationSec}s videos. Upgrade your plan for longer exports.`,
      });
      return;
    }

    const creditCost = duration >= 15 ? 24 : duration >= 10 ? 16 : 10;
    const job = startVideoJob({
      userId: req.user!.id,
      mode: body.mode === 'image_to_video' ? 'image_to_video' : 'text_to_video',
      category: String(body.category || 'Product Advertising'),
      prompt: String(body.prompt || '').trim(),
      sourceImageBuffer: req.file?.buffer,
      sourceImageMime: req.file?.mimetype,
      aspectRatio: (['9:16', '1:1', '16:9'].includes(body.aspectRatio) ? body.aspectRatio : '9:16') as '9:16' | '1:1' | '16:9',
      requestedDurationSec: duration,
      includeScript: body.includeScript !== 'false',
      includeVoiceover: body.includeVoiceover === 'true',
      includeSubtitles: body.includeSubtitles !== 'false',
      includeMusic: body.includeMusic === 'true',
      voiceName: String(body.voiceName || 'alloy'),
      language: String(body.language || 'English'),
      creditsCost: creditCost,
    });

    res.status(202).json({ job, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start video job' });
  }
});

app.get('/api/video/jobs', requireAuth, (req: AuthedRequest, res) => {
  const jobs = store.db.videoJobs.filter((j) => j.userId === req.user!.id);
  const videos = store.db.generatedVideos.filter((v) => v.userId === req.user!.id);
  res.json({ jobs, videos });
});

app.get('/api/video/jobs/:id', requireAuth, (req: AuthedRequest, res) => {
  const job = store.db.videoJobs.find((j) => j.id === req.params.id && j.userId === req.user!.id);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  const video = store.db.generatedVideos.find((v) => v.jobId === job.id) || null;
  res.json({ job, video, user: sanitizeUser(req.user!) });
});

// ---------- SIGNED / AUTHENTICATED MEDIA SERVING ----------
app.get('/api/media/:fileName', requireAuth, (req: AuthedRequest, res) => {
  const fileName = path.basename(String(req.params.fileName));
  const userId = req.user!.id;
  const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';

  const ownsImage = store.db.generatedImages.some((i) => i.fileName === fileName && i.userId === userId);
  const ownsVideo = store.db.generatedVideos.some(
    (v) =>
      v.userId === userId &&
      (v.videoFileName === fileName || v.voiceoverFileName === fileName || v.musicFileName === fileName)
  );
  if (!isAdmin && !ownsImage && !ownsVideo) {
    res.status(403).json({ error: 'Access denied to media asset' });
    return;
  }

  const resolved = path.resolve(MEDIA_DIR, fileName);
  if (!resolved.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Media file not found' });
    return;
  }

  if (req.query.download === '1') {
    res.download(resolved, fileName);
    return;
  }
  res.sendFile(resolved);
});

// ---------- PROJECTS & DASHBOARD HISTORY ----------
app.get('/api/projects', requireAuth, async (req: AuthedRequest, res) => {
  if (isSupabaseEnabled()) {
    await loadUserDashboardFromSupabase(req.user!.id);
  }
  const projects = store.db.aiProjects.filter((p) => p.userId === req.user!.id);
  const transactions = store.db.creditTransactions.filter((t) => t.userId === req.user!.id).slice(0, 50);
  const payments = store.db.paymentTransactions.filter((p) => p.userId === req.user!.id);
  const usageLogs = store.db.aiUsageLogs.filter((u) => u.userId === req.user!.id).slice(0, 50);
  const notifications = store.db.notifications.filter((n) => n.userId === req.user!.id).slice(0, 30);
  res.json({ projects, transactions, payments, usageLogs, notifications });
});

app.post('/api/projects', requireAuth, (req: AuthedRequest, res) => {
  const { toolId, title, language, inputPayload, outputContent, creditsSpent } = req.body || {};
  if (!toolId || !title || !outputContent) {
    res.status(400).json({ error: 'Missing project fields' });
    return;
  }
  const now = new Date().toISOString();
  const project = {
    id: crypto.randomUUID(),
    userId: req.user!.id,
    toolId: toolId as ToolId,
    title: String(title).slice(0, 140),
    language: String(language || 'en'),
    inputPayload: inputPayload || {},
    outputContent: String(outputContent),
    metadata: {},
    creditsSpent: Number(creditsSpent || 0),
    createdAt: now,
    updatedAt: now,
  };
  store.db.aiProjects.unshift(project);
  store.save();
  void syncProjectToSupabase(project);
  res.status(201).json({ project });
});

app.patch('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
  const project = store.db.aiProjects.find((p) => p.id === req.params.id && p.userId === req.user!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    project.title = req.body.title.trim().slice(0, 140);
  }
  if (typeof req.body?.outputContent === 'string') {
    project.outputContent = req.body.outputContent;
  }
  project.updatedAt = new Date().toISOString();
  store.save();
  void syncProjectToSupabase(project);
  res.json({ project });
});

app.delete('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
  const idx = store.db.aiProjects.findIndex((p) => p.id === req.params.id && p.userId === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  const [removed] = store.db.aiProjects.splice(idx, 1);
  store.save();
  if (removed) {
    void deleteProjectFromSupabase(removed.id, req.user!.id);
  }
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  for (const n of store.db.notifications) {
    if (n.userId === req.user!.id) n.isRead = true;
  }
  store.save();
  res.json({ ok: true });
});

// ---------- BILLING & CHECKOUT ----------
app.post('/api/billing/checkout', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { kind, planId, billingCycle, packId } = req.body || {};
    const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const session = await createCheckoutSession({
      userId: req.user!.id,
      email: req.user!.email,
      kind,
      planId,
      billingCycle,
      packId,
      originUrl: origin,
    });
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed' });
  }
});

// Server-side signed sandbox webhook dispatch (never marks paid from client status)
app.post('/api/billing/sandbox-webhook-confirm', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { checkoutSessionId } = req.body || {};
    const tx = store.db.paymentTransactions.find(
      (t) => t.checkoutSessionId === checkoutSessionId && t.userId === req.user!.id
    );
    if (!tx) {
      res.status(404).json({ error: 'Pending checkout session not found.' });
      return;
    }
    if (process.env.STRIPE_SECRET_KEY) {
      res.status(400).json({ error: 'Sandbox confirmation is disabled when live Stripe is active.' });
      return;
    }
    const { rawBody, signatureHeader } = createSignedSandboxWebhookPayload(checkoutSessionId);
    const result = processVerifiedStripeWebhook(rawBody, signatureHeader);
    res.json({ ...result, user: sanitizeUser(req.user!) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook processing failed' });
  }
});

app.post('/api/billing/cancel-subscription', requireAuth, (req: AuthedRequest, res) => {
  const sub = store.db.subscriptions.find((s) => s.userId === req.user!.id);
  if (!sub || sub.planId === 'free') {
    res.status(400).json({ error: 'No active paid subscription to cancel.' });
    return;
  }
  sub.cancelAtPeriodEnd = true;
  sub.updatedAt = new Date().toISOString();
  store.save();
  res.json({ user: sanitizeUser(req.user!) });
});

// ---------- SUPER-ADMIN API ----------
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
  if (isSupabaseEnabled()) {
    await loadAllAdminRecordsFromSupabase();
  }
  const now = Date.now();
  const dayAgo = now - 86400_000;
  const monthAgo = now - 30 * 86400_000;

  const paidTx = store.db.paymentTransactions.filter((t) => t.status === 'paid');
  const totalRevenueCents = paidTx.reduce((s, t) => s + t.amountCents, 0);
  const dailyRevenueCents = paidTx
    .filter((t) => new Date(t.createdAt).getTime() >= dayAgo)
    .reduce((s, t) => s + t.amountCents, 0);
  const monthlyRevenueCents = paidTx
    .filter((t) => new Date(t.createdAt).getTime() >= monthAgo)
    .reduce((s, t) => s + t.amountCents, 0);

  const totalAiCostUsd = store.db.aiUsageLogs.reduce((s, l) => s + l.estimatedCostUsd, 0);

  res.json({
    metrics: {
      totalUsers: store.db.profiles.length,
      activeSubscribers: store.db.subscriptions.filter((s) => s.planId !== 'free' && s.status === 'active').length,
      totalRevenueCents,
      dailyRevenueCents,
      monthlyRevenueCents,
      totalApiRequests: store.db.aiUsageLogs.length,
      failedRequests: store.db.aiUsageLogs.filter((l) => l.status === 'failed').length,
      estimatedAiCostUsd: Number(totalAiCostUsd.toFixed(4)),
    },
    users: store.db.profiles.map(sanitizeUser),
    airforce: sanitizeAirforceForClient(),
    health: getHealthSnapshot(),
    plans: store.db.pricingPlans.sort((a, b) => a.sortOrder - b.sortOrder),
    settings: {
      siteName: store.db.systemSettings.siteName,
      supportEmail: store.db.systemSettings.supportEmail,
      defaultLanguage: store.db.systemSettings.defaultLanguage,
      maintenanceMode: store.db.systemSettings.maintenanceMode,
      allowNewRegistrations: store.db.systemSettings.allowNewRegistrations,
      disabledTools: store.db.systemSettings.disabledTools,
      paymentProviderConfig: store.db.systemSettings.paymentProviderConfig,
    },
    videoJobs: store.db.videoJobs.slice(0, 100),
    usageLogs: store.db.aiUsageLogs.slice(0, 150),
    errorLogs: store.db.apiErrorLogs.slice(0, 100),
    adminLogs: store.db.adminLogs.slice(0, 100),
    tickets: store.db.supportTickets.slice(0, 100),
  });
});

app.put('/api/admin/airforce/config', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const cfg = store.db.airforceConfig;
  const {
    baseUrl,
    apiKey,
    clearApiKey,
    enabled,
    timeoutMs,
    maxRetries,
    rateLimitRpm,
    costPer1kTokensUsd,
  } = req.body || {};

  if (typeof baseUrl === 'string' && baseUrl.trim()) {
    if (!validateExternalProviderUrl(baseUrl.trim())) {
      res.status(400).json({ error: 'Invalid or unsafe Api.Airforce Base URL.' });
      return;
    }
    cfg.baseUrl = baseUrl.trim().replace(/\/$/, '');
  }
  if (typeof enabled === 'boolean') cfg.enabled = enabled;
  if (typeof timeoutMs === 'number' && timeoutMs >= 5000) cfg.timeoutMs = timeoutMs;
  if (typeof maxRetries === 'number' && maxRetries >= 0 && maxRetries <= 5) cfg.maxRetries = maxRetries;
  if (typeof rateLimitRpm === 'number' && rateLimitRpm >= 1) cfg.rateLimitRpm = rateLimitRpm;
  if (typeof costPer1kTokensUsd === 'number' && costPer1kTokensUsd >= 0) {
    cfg.costPer1kTokensUsd = costPer1kTokensUsd;
  }

  if (clearApiKey === true) {
    cfg.encryptedApiKey = null;
    cfg.keyHint = null;
    cfg.status = process.env.AIRFORCE_API_KEY ? 'healthy' : 'unconfigured';
  } else if (typeof apiKey === 'string' && apiKey.trim()) {
    cfg.encryptedApiKey = encryptSecret(apiKey.trim());
    cfg.keyHint = maskSecretHint(apiKey.trim());
    cfg.status = 'healthy';
  }

  cfg.updatedAt = new Date().toISOString();
  store.logAdminAction(req.user!.id, req.user!.email, 'update_airforce_config', 'ai_provider', 'airforce', {
    baseUrl: cfg.baseUrl,
    enabled: cfg.enabled,
    keyUpdated: Boolean(apiKey || clearApiKey),
  });
  store.save();
  await ensureModelsDiscovered(2500);
  void syncAirforceConfigToSupabase(cfg);
  res.json({ airforce: sanitizeAirforceForClient(), health: getHealthSnapshot() });
});

app.put('/api/admin/airforce/models', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const { assignments } = req.body || {};
  if (!assignments || typeof assignments !== 'object') {
    res.status(400).json({ error: 'Invalid toolModelAssignments payload.' });
    return;
  }

  const validKeys: ToolAssignmentKey[] = [
    'writer',
    'translator',
    'cv',
    'document',
    'social',
    'email',
    'image',
    'video',
    'video_i2v',
    'tts',
  ];

  const cfg = store.db.airforceConfig;
  for (const key of validKeys) {
    const incoming = (assignments as Record<string, { primary?: string; fallbacks?: string[]; autoSelect?: boolean }>)[
      key
    ];
    if (incoming && typeof incoming === 'object') {
      const primary = typeof incoming.primary === 'string' && incoming.primary.trim()
        ? incoming.primary.trim()
        : cfg.toolModelAssignments[key].primary;
      const fallbacks = Array.isArray(incoming.fallbacks)
        ? incoming.fallbacks.map((s) => String(s).trim()).filter(Boolean)
        : cfg.toolModelAssignments[key].fallbacks;
      const autoSelect = typeof incoming.autoSelect === 'boolean'
        ? incoming.autoSelect
        : cfg.toolModelAssignments[key].autoSelect;

      cfg.toolModelAssignments[key] = { primary, fallbacks, autoSelect };
    }
  }

  cfg.updatedAt = new Date().toISOString();
  store.logAdminAction(req.user!.id, req.user!.email, 'update_airforce_models', 'ai_provider', 'airforce');
  store.save();
  void syncToolAssignmentsToSupabase(cfg.toolModelAssignments);
  res.json({ airforce: sanitizeAirforceForClient() });
});

app.post('/api/admin/airforce/discover', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const result = await discoverAirforceModels();
    store.logAdminAction(req.user!.id, req.user!.email, 'discover_airforce_models', 'ai_provider', 'airforce', result.summary);
    res.json({ ...result, airforce: sanitizeAirforceForClient(), health: getHealthSnapshot() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Model discovery failed',
      airforce: sanitizeAirforceForClient(),
      health: getHealthSnapshot(),
    });
  }
});

app.post('/api/admin/airforce/test', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const result = await testAirforceConnection();
  store.logAdminAction(req.user!.id, req.user!.email, 'test_airforce_connection', 'ai_provider', 'airforce', result);
  res.json({ ...result, airforce: sanitizeAirforceForClient(), health: getHealthSnapshot() });
});

app.get('/api/admin/health', requireAuth, requireAdmin, (_req, res) => {
  res.json({ health: getHealthSnapshot(), airforce: sanitizeAirforceForClient() });
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const target = store.db.profiles.find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const { status, role, creditDelta, planId } = req.body || {};
  if (status === 'active' || status === 'suspended') {
    target.status = status;
  }
  if (role === 'user' || role === 'moderator' || role === 'admin' || role === 'super_admin') {
    target.role = role;
  }
  if (typeof creditDelta === 'number' && creditDelta !== 0) {
    store.grantCredits(
      target.id,
      Math.trunc(creditDelta),
      'admin_adjustment',
      req.user!.id,
      null,
      `Admin credit adjustment (${creditDelta > 0 ? '+' : ''}${Math.trunc(creditDelta)})`
    );
  }
  if (planId && ['free', 'starter', 'pro', 'business'].includes(planId)) {
    const sub = store.db.subscriptions.find((s) => s.userId === target.id);
    if (sub) {
      sub.planId = planId;
      sub.status = 'active';
      sub.updatedAt = new Date().toISOString();
    }
  }
  target.updatedAt = new Date().toISOString();
  store.logAdminAction(req.user!.id, req.user!.email, 'update_user', 'user', target.id, {
    status,
    role,
    creditDelta,
    planId,
  });
  store.save();
  void syncProfileToSupabase(target);
  const targetBal = store.db.creditBalances.find((b) => b.userId === target.id);
  if (targetBal) {
    void syncCreditsToSupabase(target.id, targetBal, store.db.creditTransactions[0]);
  }
  const targetSub = store.db.subscriptions.find((s) => s.userId === target.id);
  if (targetSub) {
    void syncSubscriptionToSupabase(targetSub);
  }
  res.json({ user: sanitizeUser(target) });
});

app.put('/api/admin/plans/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const plan = store.db.pricingPlans.find((p) => p.id === req.params.id);
  if (!plan) {
    res.status(404).json({ error: 'Plan not found' });
    return;
  }
  const fields: Array<keyof PricingPlanRecord> = [
    'name',
    'tagline',
    'priceMonthlyCents',
    'priceYearlyCents',
    'monthlyCredits',
    'dailyRequestLimit',
    'maxVideoDurationSec',
    'monthlyImageLimit',
    'monthlyDocumentLimit',
    'maxFileSizeMb',
    'allowedTools',
    'isActive',
  ];
  for (const key of fields) {
    if (req.body?.[key] !== undefined) {
      (plan as unknown as Record<string, unknown>)[key] = req.body[key];
    }
  }
  store.logAdminAction(req.user!.id, req.user!.email, 'update_pricing_plan', 'pricing_plan', plan.id);
  store.save();
  res.json({ plan });
});

app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const s = store.db.systemSettings;
  const {
    siteName,
    supportEmail,
    defaultLanguage,
    maintenanceMode,
    allowNewRegistrations,
    disabledTools,
    paymentProviderConfig,
  } = req.body || {};
  if (typeof siteName === 'string' && siteName.trim()) s.siteName = siteName.trim();
  if (typeof supportEmail === 'string' && supportEmail.trim()) s.supportEmail = supportEmail.trim();
  if (defaultLanguage === 'en' || defaultLanguage === 'ar' || defaultLanguage === 'fr') {
    s.defaultLanguage = defaultLanguage;
  }
  if (typeof maintenanceMode === 'boolean') s.maintenanceMode = maintenanceMode;
  if (typeof allowNewRegistrations === 'boolean') s.allowNewRegistrations = allowNewRegistrations;
  if (Array.isArray(disabledTools)) {
    s.disabledTools = disabledTools;
  }
  if (paymentProviderConfig && typeof paymentProviderConfig === 'object') {
    s.paymentProviderConfig = { ...s.paymentProviderConfig, ...paymentProviderConfig };
  }
  store.logAdminAction(req.user!.id, req.user!.email, 'update_system_settings', 'system_settings', 'global');
  store.save();
  void syncSystemSettingsToSupabase(s);
  res.json({ settings: s });
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error' });
});

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production' && !IS_SERVERLESS) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = (await import(vitePkg)) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Digital Studio server running on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_SERVERLESS) {
  // Scheduled cleanup & stale video job recovery (runs every 5 minutes in long-lived server process)
  setInterval(() => {
    recoverStaleVideoJobs();
    const now = Date.now();
    const prevCount = store.db.documents.length;
    store.db.documents = store.db.documents.filter((d) => new Date(d.expiresAt).getTime() > now);
    if (store.db.documents.length !== prevCount) {
      store.save();
    }
  }, 5 * 60 * 1000);

  void startServer();
}

export default app;
