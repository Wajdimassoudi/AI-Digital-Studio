import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { jobId } = await req.json();

  const { data: job } = await supabase.from("video_generation_jobs").select("*").eq("id", jobId).single();
  if (!job) return new Response(JSON.stringify({ error: "Job not found" }), { status: 404 });

  const airforceKey = Deno.env.get("AIRFORCE_API_KEY");
  const baseUrl = (Deno.env.get("AIRFORCE_BASE_URL") || "https://api.airforce/v1").replace(/\/$/, "");

  try {
    if (!airforceKey) throw new Error("AIRFORCE_API_KEY is not configured in Supabase Edge Secrets");

    await supabase.from("video_generation_jobs").update({ status: "generating_script", progress_pct: 20 }).eq("id", jobId);

    // Step 1: Script via Api.Airforce chat completions
    const scriptRes = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${airforceKey}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "user",
            content: `Write a crisp ${job.requested_duration_sec}s short-form video narration script for: ${job.prompt}. Language: ${job.language}`,
          },
        ],
      }),
    });
    const scriptJson = await scriptRes.json();
    const scriptText = scriptJson.choices?.[0]?.message?.content ?? job.prompt;

    await supabase.from("video_generation_jobs").update({ status: "rendering_video", progress_pct: 40 }).eq("id", jobId);

    // Step 2: Submit asynchronous video task to Api.Airforce /v1/videos
    const assignmentTool = job.mode === "image_to_video" ? "video_i2v" : "video";
    const { data: assignment } = await supabase
      .from("tool_model_assignments")
      .select("*")
      .eq("tool_id", assignmentTool)
      .single();

    const modelName = assignment?.primary_model || (job.mode === "image_to_video" ? "wan2.2-i2v" : "wan2.6-t2v");
    const durationSec = Math.min(15, Math.max(2, job.requested_duration_sec));

    const createRes = await fetch(`${baseUrl}/videos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${airforceKey}` },
      body: JSON.stringify({
        model: modelName,
        prompt: job.prompt,
        aspect_ratio: job.aspect_ratio,
        duration: durationSec,
        seconds: String(durationSec),
      }),
    });

    if (!createRes.ok) {
      const errBody = await createRes.text();
      throw new Error(`Airforce Video submit error (${createRes.status}): ${errBody}`);
    }

    const created = await createRes.json();
    const remoteTaskId = created.id || created.task_id;
    if (!remoteTaskId) throw new Error("Airforce did not return a video task ID");

    await supabase
      .from("video_generation_jobs")
      .update({ remote_task_id: remoteTaskId, model_name: modelName, progress_pct: 55 })
      .eq("id", jobId);

    // Step 3: Poll async task until completion
    let videoUrl: string | undefined;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const pollRes = await fetch(`${baseUrl}/videos/${encodeURIComponent(remoteTaskId)}`, {
        headers: { Authorization: `Bearer ${airforceKey}` },
      });
      if (!pollRes.ok) continue;
      const poll = await pollRes.json();
      const status = (poll.status || "").toLowerCase();
      if (status === "failed" || status === "error") {
        throw new Error(poll.error?.message || poll.error || "Airforce video task failed");
      }
      if (status === "completed" || status === "succeeded" || status === "done") {
        videoUrl = poll.video_url || poll.url || poll.output?.video_url || poll.output?.url;
        break;
      }
    }

    if (!videoUrl) throw new Error("Airforce video task timed out or returned no video URL");

    const dlRes = await fetch(videoUrl);
    if (!dlRes.ok) throw new Error("Failed to download generated video artifact");
    const bytes = new Uint8Array(await dlRes.arrayBuffer());

    const storagePath = `${job.user_id}/${job.id}.mp4`;
    await supabase.storage.from("generated-videos").upload(storagePath, bytes, { contentType: "video/mp4", upsert: true });

    await supabase.from("generated_videos").insert({
      job_id: job.id,
      user_id: job.user_id,
      title: job.prompt.slice(0, 80),
      aspect_ratio: job.aspect_ratio,
      actual_duration_sec: durationSec,
      video_storage_path: storagePath,
      script_text: scriptText,
      provider_name: "Api.Airforce",
      model_name: modelName,
    });

    await supabase.rpc("finalize_credits", {
      p_user_id: job.user_id,
      p_amount: job.credits_reserved,
      p_ref_id: job.id,
      p_idempotency_key: `video_debit_${job.id}`,
      p_description: `Short video generation completed via ${modelName}`,
    });

    await supabase
      .from("video_generation_jobs")
      .update({ status: "completed", progress_pct: 100, completed_at: new Date().toISOString() })
      .eq("id", jobId);

    return new Response(JSON.stringify({ status: "completed", storagePath }), { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Video job failed";
    await supabase.from("api_error_logs").insert({
      provider_id: "airforce",
      endpoint: "/v1/videos",
      tool_id: job.mode === "image_to_video" ? "video_i2v" : "video",
      model_name: job.model_name || "wan2.6-t2v",
      error_message: message,
      user_id: job.user_id,
    });
    await supabase.from("video_generation_jobs").update({ status: "failed", error_message: message }).eq("id", jobId);
    await supabase.rpc("refund_credits", {
      p_user_id: job.user_id,
      p_amount: job.credits_reserved,
      p_ref_id: job.id,
      p_idempotency_key: `video_refund_${job.id}`,
      p_description: `Video job failed: ${message}`,
    });
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
});
