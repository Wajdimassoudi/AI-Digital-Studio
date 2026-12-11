import crypto from 'node:crypto';
import { verifyStripeWebhookSignature } from './cryptoVault.ts';
import { store } from './db.ts';
import type { PaymentTransactionRecord } from './types.ts';

export const CREDIT_PACKS = [
  { id: 'pack_250', name: '250 Credits Pack', credits: 250, amountCents: 500 },
  { id: 'pack_1000', name: '1,000 Credits Pack', credits: 1000, amountCents: 1500 },
  { id: 'pack_3500', name: '3,500 Credits Pack', credits: 3500, amountCents: 3900 },
] as const;

const PREVIEW_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

export async function createCheckoutSession(params: {
  userId: string;
  email: string;
  kind: 'subscription' | 'credit_pack';
  planId?: 'starter' | 'pro' | 'business';
  billingCycle?: 'monthly' | 'yearly';
  packId?: string;
  originUrl: string;
}): Promise<{
  mode: 'stripe_live' | 'stripe_webhook_sandbox';
  checkoutSessionId: string;
  checkoutUrl: string | null;
  transaction: PaymentTransactionRecord;
}> {
  let amountCents = 0;
  let creditsGranted = 0;
  let itemLabel = '';
  let planId: 'starter' | 'pro' | 'business' | null = null;
  const billingCycle = params.billingCycle || 'monthly';

  if (params.kind === 'subscription') {
    const plan = store.db.pricingPlans.find((p) => p.id === params.planId && p.isActive);
    if (!plan || plan.id === 'free') {
      throw new Error('Invalid subscription plan selected.');
    }
    planId = plan.id as 'starter' | 'pro' | 'business';
    amountCents = billingCycle === 'yearly' ? plan.priceYearlyCents : plan.priceMonthlyCents;
    creditsGranted = billingCycle === 'yearly' ? plan.monthlyCredits * 12 : plan.monthlyCredits;
    itemLabel = `AI Digital Studio — ${plan.name} (${billingCycle})`;
  } else {
    const pack = CREDIT_PACKS.find((p) => p.id === params.packId);
    if (!pack) throw new Error('Invalid credit pack selected.');
    amountCents = pack.amountCents;
    creditsGranted = pack.credits;
    itemLabel = pack.name;
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (stripeSecret) {
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('customer_email', params.email);
    form.set('success_url', `${params.originUrl}/dashboard?checkout=success`);
    form.set('cancel_url', `${params.originUrl}/pricing?checkout=canceled`);
    form.set('line_items[0][price_data][currency]', 'usd');
    form.set('line_items[0][price_data][product_data][name]', itemLabel);
    form.set('line_items[0][price_data][unit_amount]', String(amountCents));
    form.set('line_items[0][quantity]', '1');
    form.set('metadata[user_id]', params.userId);
    form.set('metadata[kind]', params.kind);
    if (planId) form.set('metadata[plan_id]', planId);
    form.set('metadata[billing_cycle]', billingCycle);
    form.set('metadata[credits]', String(creditsGranted));

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Stripe checkout creation failed: ${errText}`);
    }
    const session = (await res.json()) as { id: string; url: string };
    const tx: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      userId: params.userId,
      provider: 'stripe',
      checkoutSessionId: session.id,
      paymentIntentId: null,
      kind: params.kind,
      planId,
      billingCycle: params.kind === 'subscription' ? billingCycle : null,
      creditsGranted,
      amountCents,
      currency: 'usd',
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.db.paymentTransactions.unshift(tx);
    store.save();
    return {
      mode: 'stripe_live',
      checkoutSessionId: session.id,
      checkoutUrl: session.url,
      transaction: tx,
    };
  }

  // Signed webhook sandbox session when STRIPE_SECRET_KEY is not yet configured in environment
  const sessionId = `cs_sandbox_${crypto.randomBytes(12).toString('hex')}`;
  const tx: PaymentTransactionRecord = {
    id: crypto.randomUUID(),
    userId: params.userId,
    provider: 'stripe',
    checkoutSessionId: sessionId,
    paymentIntentId: null,
    kind: params.kind,
    planId,
    billingCycle: params.kind === 'subscription' ? billingCycle : null,
    creditsGranted,
    amountCents,
    currency: 'usd',
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.db.paymentTransactions.unshift(tx);
  store.save();

  return {
    mode: 'stripe_webhook_sandbox',
    checkoutSessionId: sessionId,
    checkoutUrl: null,
    transaction: tx,
  };
}

export function createSignedSandboxWebhookPayload(checkoutSessionId: string): {
  rawBody: string;
  signatureHeader: string;
} {
  const tx = store.db.paymentTransactions.find((t) => t.checkoutSessionId === checkoutSessionId);
  if (!tx) throw new Error('Checkout session not found');
  const event = {
    id: `evt_${crypto.randomBytes(12).toString('hex')}`,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: tx.checkoutSessionId,
        payment_intent: `pi_${crypto.randomBytes(10).toString('hex')}`,
        amount_total: tx.amountCents,
        metadata: {
          user_id: tx.userId,
          kind: tx.kind,
          plan_id: tx.planId || '',
          billing_cycle: tx.billingCycle || 'monthly',
          credits: String(tx.creditsGranted),
        },
      },
    },
  };
  const rawBody = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const v1 = crypto
    .createHmac('sha256', PREVIEW_WEBHOOK_SECRET)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return { rawBody, signatureHeader: `t=${timestamp},v1=${v1}` };
}

export function processVerifiedStripeWebhook(rawBody: string, signatureHeader: string): {
  received: boolean;
  duplicate?: boolean;
  eventId: string;
} {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || PREVIEW_WEBHOOK_SECRET;
  if (!verifyStripeWebhookSignature(rawBody, signatureHeader, secret)) {
    throw new Error('Invalid Stripe webhook signature');
  }

  const event = JSON.parse(rawBody) as {
    id: string;
    type: string;
    data: {
      object: {
        id: string;
        payment_intent?: string;
        metadata?: {
          user_id?: string;
          kind?: string;
          plan_id?: string;
          billing_cycle?: 'monthly' | 'yearly';
          credits?: string;
        };
      };
    };
  };

  if (store.db.paymentWebhooks.some((w) => w.eventId === event.id)) {
    return { received: true, duplicate: true, eventId: event.id };
  }

  const webhookRecord = {
    id: crypto.randomUUID(),
    provider: 'stripe',
    eventId: event.id,
    eventType: event.type,
    processed: false,
    processingError: null,
    receivedAt: new Date().toISOString(),
    processedAt: null as string | null,
  };
  store.db.paymentWebhooks.unshift(webhookRecord);

  if (event.type === 'checkout.session.completed') {
    const obj = event.data.object;
    const tx = store.db.paymentTransactions.find((t) => t.checkoutSessionId === obj.id);
    if (tx && tx.status !== 'paid') {
      tx.status = 'paid';
      tx.paymentIntentId = obj.payment_intent || null;
      tx.updatedAt = new Date().toISOString();

      if (tx.kind === 'subscription' && tx.planId) {
        const sub = store.db.subscriptions.find((s) => s.userId === tx.userId);
        const now = new Date();
        const end = new Date(now.getTime() + (tx.billingCycle === 'yearly' ? 365 : 30) * 86400_000);
        if (sub) {
          sub.planId = tx.planId;
          sub.status = 'active';
          sub.billingCycle = tx.billingCycle || 'monthly';
          sub.currentPeriodStart = now.toISOString();
          sub.currentPeriodEnd = end.toISOString();
          sub.cancelAtPeriodEnd = false;
          sub.updatedAt = now.toISOString();
        }
      }

      if (tx.creditsGranted > 0) {
        store.grantCredits(
          tx.userId,
          tx.creditsGranted,
          'purchase',
          tx.id,
          `webhook_${event.id}`,
          tx.kind === 'subscription'
            ? `Subscription activated (${tx.planId?.toUpperCase()}) + ${tx.creditsGranted} credits`
            : `Purchased ${tx.creditsGranted} credits`
        );
      }

      store.pushNotification(
        tx.userId,
        'Payment Confirmed',
        `Your payment succeeded and ${tx.creditsGranted} credits were added to your account.`,
        'success'
      );
    }
  }

  webhookRecord.processed = true;
  webhookRecord.processedAt = new Date().toISOString();
  store.save();
  return { received: true, eventId: event.id };
}
