import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const airforceApiKey = Deno.env.get("AIRFORCE_API_KEY");
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) return new Response(JSON.stringify({ error: "Invalid session" }), { status: 401, headers: corsHeaders });

    const body = await req.json();
    const { toolId, prompt, systemInstruction, creditsRequired = 2 } = body;
    if (!toolId || !prompt) {
      return new Response(JSON.stringify({ error: "Missing toolId or prompt" }), { status: 400, headers: corsHeaders });
    }

    if (!airforceApiKey) {
      return new Response(JSON.stringify({ error: "AIRFORCE_API_KEY secret is not configured" }), { status: 503, headers: corsHeaders });
    }

    const { data: config } = await supabase
      .from("airforce_config")
      .select("*")
      .eq("provider_id", "airforce")
      .single();

    if (config && !config.enabled) {
      return new Response(JSON.stringify({ error: "Api.Airforce gateway is disabled" }), { status: 503, headers: corsHeaders });
    }

    const baseUrl = (config?.base_url || Deno.env.get("AIRFORCE_BASE_URL") || "https://api.airforce/v1").replace(/\/$/, "");

    const { data: assignment } = await supabase
      .from("tool_model_assignments")
      .select("*")
      .eq("tool_id", toolId)
      .single();

    const modelChain: string[] = [];
    if (assignment?.primary_model) modelChain.push(assignment.primary_model);
    if (Array.isArray(assignment?.fallback_models)) {
      for (const m of assignment.fallback_models) {
        if (m && !modelChain.includes(m)) modelChain.push(m);
      }
    }
    if (modelChain.length === 0) modelChain.push("gpt-4o-mini", "gemini-3.6-flash");

    const requestId = crypto.randomUUID();
    const { data: reserved } = await supabase.rpc("reserve_credits", {
      p_user_id: user.id,
      p_amount: creditsRequired,
      p_ref_id: requestId,
      p_idempotency_key: `reserve_${requestId}`,
      p_description: `Airforce AI execution for ${toolId}`,
    });

    if (!reserved) {
      return new Response(JSON.stringify({ error: "Insufficient credits" }), { status: 402, headers: corsHeaders });
    }

    let lastErr = "All Airforce models failed";
    for (let idx = 0; idx < modelChain.length; idx++) {
      const modelName = modelChain[idx];
      const start = Date.now();
      try {
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${airforceApiKey}`,
          },
          body: JSON.stringify({
            model: modelName,
            messages: [
              ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
              { role: "user", content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(config?.timeout_ms || 45000),
        });

        if (!res.ok) {
          const errBody = await res.text();
          throw new Error(`Airforce HTTP ${res.status} (${modelName}): ${errBody.slice(0, 200)}`);
        }

        const data = await res.json();
        const outputText = data.choices?.[0]?.message?.content ?? "";
        if (!outputText) throw new Error(`Empty response from ${modelName}`);

        const latency = Date.now() - start;
        await supabase.rpc("finalize_credits", {
          p_user_id: user.id,
          p_amount: creditsRequired,
          p_ref_id: requestId,
          p_idempotency_key: `debit_${requestId}`,
          p_description: `${toolId} completed via Api.Airforce (${modelName})`,
        });

        await supabase.from("ai_usage_logs").insert({
          user_id: user.id,
          tool_id: toolId,
          provider_id: "airforce",
          provider_name: "Api.Airforce",
          model_name: modelName,
          attempt_count: idx + 1,
          fallback_used: idx > 0,
          credits_charged: creditsRequired,
          latency_ms: latency,
          status: idx === 0 ? "success" : "failover_success",
        });

        return new Response(
          JSON.stringify({ output: outputText, provider: "Api.Airforce", model: modelName, latencyMs: latency, fallbackUsed: idx > 0 }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
        const latency = Date.now() - start;
        await supabase.from("api_error_logs").insert({
          provider_id: "airforce",
          endpoint: "/v1/chat/completions",
          tool_id: toolId,
          model_name: modelName,
          error_message: lastErr,
          user_id: user.id,
          latency_ms: latency,
        });
        await supabase.from("ai_usage_logs").insert({
          user_id: user.id,
          tool_id: toolId,
          provider_id: "airforce",
          provider_name: "Api.Airforce",
          model_name: modelName,
          attempt_count: idx + 1,
          fallback_used: idx > 0,
          credits_charged: 0,
          latency_ms: latency,
          status: "failed",
          error_message: lastErr,
        });
      }
    }

    await supabase.rpc("refund_credits", {
      p_user_id: user.id,
      p_amount: creditsRequired,
      p_ref_id: requestId,
      p_idempotency_key: `refund_${requestId}`,
      p_description: `Airforce failover exhausted: ${lastErr}`,
    });

    return new Response(JSON.stringify({ error: lastErr }), { status: 502, headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
