import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

async function verifyStripeSignature(payload: string, sigHeader: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.split("=")));
  const timestamp = parts["t"];
  const v1 = parts["v1"];
  if (!timestamp || !v1) return false;

  const signedPayload = `${timestamp}.${payload}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signedPayload));
  const computed = Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return computed === v1;
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const signature = req.headers.get("stripe-signature") ?? "";
  const rawBody = await req.text();

  if (!webhookSecret || !(await verifyStripeSignature(rawBody, signature, webhookSecret))) {
    return new Response(JSON.stringify({ error: "Invalid Stripe signature" }), { status: 400 });
  }

  const event = JSON.parse(rawBody);

  // Deduplicate webhook events
  const { data: existing } = await supabase
    .from("payment_webhooks")
    .select("id")
    .eq("event_id", event.id)
    .maybeSingle();

  if (existing) {
    return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });
  }

  await supabase.from("payment_webhooks").insert({
    provider: "stripe",
    event_id: event.id,
    event_type: event.type,
    payload: event,
    processed: false,
  });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const userId = session.metadata?.user_id;
    const planId = session.metadata?.plan_id;
    const credits = Number(session.metadata?.credits ?? 0);

    if (userId && credits > 0) {
      await supabase.from("payment_transactions").update({ status: "paid", payment_intent_id: session.payment_intent }).eq("checkout_session_id", session.id);

      const { data: bal } = await supabase.from("credit_balances").select("available_credits").eq("user_id", userId).single();
      const nextBal = (bal?.available_credits ?? 0) + credits;

      await supabase.from("credit_balances").update({ available_credits: nextBal, lifetime_purchased: nextBal }).eq("user_id", userId);
      await supabase.from("credit_transactions").insert({
        user_id: userId,
        type: "purchase",
        amount: credits,
        balance_after: nextBal,
        reference_id: session.id,
        idempotency_key: `stripe_${event.id}`,
        description: `Verified Stripe checkout (${planId || "credit pack"})`,
      });
    }
  }

  await supabase.from("payment_webhooks").update({ processed: true, processed_at: new Date().toISOString() }).eq("event_id", event.id);
  return new Response(JSON.stringify({ received: true }), { status: 200 });
});
