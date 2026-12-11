import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const nowIso = new Date().toISOString();

  // 1. Delete expired temporary documents
  const { data: expiredDocs } = await supabase.from("documents").select("id, storage_path").lt("expires_at", nowIso);
  if (expiredDocs && expiredDocs.length > 0) {
    await supabase.storage.from("user-documents").remove(expiredDocs.map((d) => d.storage_path));
    await supabase.from("documents").delete().in("id", expiredDocs.map((d) => d.id));
  }

  // 2. Recover stale video jobs stuck > 15 minutes and refund reserved credits
  const staleThreshold = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: staleJobs } = await supabase
    .from("video_generation_jobs")
    .select("*")
    .in("status", ["queued", "generating_script", "rendering_video", "generating_voiceover"])
    .lt("updated_at", staleThreshold);

  for (const job of staleJobs ?? []) {
    await supabase.from("video_generation_jobs").update({ status: "failed", error_message: "Timed out in worker queue" }).eq("id", job.id);
    await supabase.rpc("refund_credits", {
      p_user_id: job.user_id,
      p_amount: job.credits_reserved,
      p_ref_id: job.id,
      p_idempotency_key: `stale_refund_${job.id}`,
      p_description: "Automatic credit refund for timed-out video job",
    });
  }

  return new Response(
    JSON.stringify({ deletedDocs: expiredDocs?.length ?? 0, recoveredJobs: staleJobs?.length ?? 0 }),
    { status: 200 }
  );
});
