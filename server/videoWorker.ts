import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatFriendlyProviderError,
  getAirforceCapabilitiesSummary,
  recordApiError,
  resolveAirforceApiKey,
  resolveModelChain,
  updateAirforceMetrics,
} from './aiGateway.ts';
import { MEDIA_DIR, store } from './db.ts';
import { getProviderAdapter } from './providers/registry.ts';
import type { VideoGenerationJobRecord } from './types.ts';

function generateSrtFromScript(script: string, durationSec: number): string {
  const sentences = script
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.trim().length > 0);
  if (sentences.length === 0) return '';
  const slice = durationSec / sentences.length;
  const fmt = (sec: number) => {
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const ms = Math.floor((sec % 1) * 1000).toString().padStart(3, '0');
    return `00:${m}:${s},${ms}`;
  };
  return sentences
    .map((line, i) => `${i + 1}\n${fmt(i * slice)} --> ${fmt((i + 1) * slice)}\n${line.trim()}\n`)
    .join('\n');
}

function clampDurationToModelCaps(modelId: string, requestedSec: number): number {
  const meta = store.db.airforceConfig.discoveredModels.find((m) => m.id === modelId);
  if (!meta?.videoCaps) return Math.min(15, Math.max(3, requestedSec));
  const caps = meta.videoCaps;
  if (caps.allowed_durations_s?.length) {
    // Choose closest supported duration <= requestedSec or closest overall
    const sorted = [...caps.allowed_durations_s].sort((a, b) => a - b);
    const exact = sorted.find((d) => d === requestedSec);
    if (exact) return exact;
    const under = sorted.filter((d) => d <= requestedSec);
    return under.length > 0 ? under[under.length - 1] : sorted[0];
  }
  return Math.min(caps.max_duration_s || 15, Math.max(caps.min_duration_s || 2, requestedSec));
}

export function startVideoJob(params: {
  userId: string;
  mode: 'text_to_video' | 'image_to_video';
  category: string;
  prompt: string;
  sourceImageBuffer?: Buffer;
  sourceImageMime?: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  requestedDurationSec: number;
  includeScript: boolean;
  includeVoiceover: boolean;
  includeSubtitles: boolean;
  includeMusic: boolean;
  voiceName: string;
  language: string;
  creditsCost: number;
}): VideoGenerationJobRecord {
  if (store.db.systemSettings.disabledTools.includes('video')) {
    throw new Error('The AI Short Video Generator is currently disabled by an administrator.');
  }

  const cfg = store.db.airforceConfig;
  if (!cfg.enabled) {
    throw new Error('Api.Airforce gateway is currently disabled by an administrator.');
  }
  const apiKey = resolveAirforceApiKey();
  if (!apiKey) {
    throw new Error(
      'No Api.Airforce API key configured. Set AIRFORCE_API_KEY in Admin > Api.Airforce Config before generating video.'
    );
  }

  const caps = getAirforceCapabilitiesSummary();
  if (params.mode === 'text_to_video' && !caps.t2vSupported) {
    throw new Error('No operational Airforce Text-to-Video model is currently available.');
  }
  if (params.mode === 'image_to_video' && !caps.i2vSupported) {
    throw new Error('No operational Airforce Image-to-Video model is currently available.');
  }
  if (params.includeVoiceover && !caps.ttsSupported) {
    throw new Error(
      'Voiceover was requested, but no operational Airforce TTS model is available. Disable Voiceover or run model discovery.'
    );
  }
  if (params.includeMusic && !caps.musicSupported) {
    throw new Error(
      'Background music generation is unavailable on Api.Airforce because Suno music models currently report major outage / down. Disable Background Music to generate your video.'
    );
  }

  const videoChain = resolveModelChain(
    params.mode === 'image_to_video' ? 'video_i2v' : 'video',
    params.mode === 'image_to_video' ? 'video_i2v' : 'video_t2v'
  );
  if (videoChain.length === 0) {
    throw new Error('No Airforce video generation models are configured or operational.');
  }

  const jobId = crypto.randomUUID();
  let sourceImageFileName: string | null = null;
  if (params.mode === 'image_to_video') {
    if (!params.sourceImageBuffer || !params.sourceImageMime) {
      throw new Error('Image-to-Video mode requires an uploaded source image.');
    }
    const ext = params.sourceImageMime.includes('png') ? 'png' : 'jpg';
    sourceImageFileName = `src_${jobId}.${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, sourceImageFileName), params.sourceImageBuffer);
  }

  const reserved = store.reserveCredits(
    params.userId,
    params.creditsCost,
    jobId,
    `vid_res_${jobId}`,
    `Reserve credits for ${params.requestedDurationSec}s ${params.aspectRatio} Airforce video`
  );
  if (!reserved) {
    throw new Error('Insufficient credits to start video generation.');
  }

  const now = new Date().toISOString();
  const job: VideoGenerationJobRecord = {
    id: jobId,
    userId: params.userId,
    mode: params.mode,
    category: params.category,
    prompt: params.prompt,
    sourceImageFileName,
    aspectRatio: params.aspectRatio,
    requestedDurationSec: params.requestedDurationSec,
    includeScript: params.includeScript,
    includeVoiceover: params.includeVoiceover,
    includeSubtitles: params.includeSubtitles,
    includeMusic: false,
    voiceName: params.voiceName || 'alloy',
    language: params.language || 'English',
    status: 'queued',
    progressPct: 5,
    creditsReserved: params.creditsCost,
    providerId: cfg.providerId,
    modelName: videoChain[0],
    remoteTaskId: null,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  store.db.videoJobs.unshift(job);
  store.save();

  void processVideoJobAsync(jobId);

  return job;
}

async function processVideoJobAsync(jobId: string): Promise<void> {
  const job = store.db.videoJobs.find((j) => j.id === jobId);
  if (!job) return;

  const cfg = store.db.airforceConfig;
  const apiKey = resolveAirforceApiKey();
  if (!cfg.enabled || !apiKey) {
    failJob(job, 'Api.Airforce API credentials are missing or disabled on the server.');
    return;
  }

  const adapter = getProviderAdapter(cfg.providerId);
  const startTime = Date.now();

  try {
    // Stage 1: Script Generation via Airforce chat completions
    let scriptText = job.prompt;
    if (job.includeScript) {
      job.status = 'generating_script';
      job.progressPct = 18;
      job.updatedAt = new Date().toISOString();
      store.save();

      const scriptChain = resolveModelChain('writer', 'chat');
      for (const scriptModel of scriptChain) {
        try {
          const out = await adapter.generateText(cfg.baseUrl, apiKey, {
            model: scriptModel,
            systemInstruction: 'You write concise, natural voiceover narration scripts with only the spoken words.',
            prompt: `Write a crisp spoken narration script for a ${job.requestedDurationSec}-second ${job.category} short video in ${job.language}. Concept: ${job.prompt}`,
            timeoutMs: 30_000,
            maxRetries: 1,
          });
          if (out.text.trim()) {
            scriptText = out.text.trim();
            break;
          }
        } catch (err) {
          recordApiError({
            endpoint: '/v1/chat/completions',
            toolId: 'video',
            modelName: scriptModel,
            errorMessage: err instanceof Error ? err.message : String(err),
            userId: job.userId,
          });
        }
      }
    }

    // Stage 2: Asynchronous Video Submission + Polling via Airforce /v1/videos
    job.status = 'rendering_video';
    job.progressPct = 35;
    job.updatedAt = new Date().toISOString();
    store.save();

    const cap = job.mode === 'image_to_video' ? 'video_i2v' : 'video_t2v';
    const videoChain = resolveModelChain(job.mode === 'image_to_video' ? 'video_i2v' : 'video', cap);

    let sourceImageDataUrl: string | undefined;
    if (job.mode === 'image_to_video' && job.sourceImageFileName) {
      const imgPath = path.join(MEDIA_DIR, job.sourceImageFileName);
      const imgBytes = fs.readFileSync(imgPath).toString('base64');
      const mime = job.sourceImageFileName.endsWith('.png') ? 'image/png' : 'image/jpeg';
      sourceImageDataUrl = `data:${mime};base64,${imgBytes}`;
    }

    let finalVideoBuffer: Buffer | null = null;
    let selectedModel = videoChain[0] || 'wan2.6-t2v';
    let actualDurationSec = clampDurationToModelCaps(selectedModel, job.requestedDurationSec);
    let attempts = 0;
    let lastVideoErr = 'No operational video model succeeded';

    for (const candidateModel of videoChain) {
      attempts += 1;
      selectedModel = candidateModel;
      actualDurationSec = clampDurationToModelCaps(candidateModel, job.requestedDurationSec);
      job.modelName = candidateModel;
      job.updatedAt = new Date().toISOString();
      store.save();

      try {
        const { remoteTaskId } = await adapter.submitVideoJob(cfg.baseUrl, apiKey, {
          model: candidateModel,
          mode: job.mode,
          prompt: `${job.category} visual style (${job.aspectRatio}): ${job.prompt}`,
          aspectRatio: job.aspectRatio,
          durationSec: actualDurationSec,
          sourceImageDataUrl,
        });

        job.remoteTaskId = remoteTaskId;
        job.progressPct = 48;
        store.save();

        // Poll async video job every 4 seconds for up to 4.5 minutes
        const maxPolls = 68;
        let completedBuffer: Buffer | null = null;

        for (let pollIdx = 0; pollIdx < maxPolls; pollIdx++) {
          await new Promise((r) => setTimeout(r, 4000));
          const poll = await adapter.pollVideoJob(cfg.baseUrl, apiKey, remoteTaskId);

          if (poll.status === 'failed') {
            throw new Error(poll.error || `Remote Airforce video task ${remoteTaskId} failed`);
          }
          if (poll.status === 'completed') {
            if (poll.videoBase64) {
              completedBuffer = Buffer.from(poll.videoBase64, 'base64');
            } else if (poll.videoUrl) {
              const dlRes = await fetch(poll.videoUrl, { signal: AbortSignal.timeout(60_000) });
              if (!dlRes.ok) {
                throw new Error(`Failed to download completed video file (HTTP ${dlRes.status})`);
              }
              completedBuffer = Buffer.from(await dlRes.arrayBuffer());
            } else {
              throw new Error('Airforce reported video completed without a video URL or payload.');
            }
            break;
          }

          job.progressPct = Math.min(78, Math.max(48, poll.progressPct ?? 48 + Math.floor((pollIdx / maxPolls) * 28)));
          job.updatedAt = new Date().toISOString();
          store.save();
        }

        if (!completedBuffer || completedBuffer.byteLength === 0) {
          throw new Error(`Airforce video task timed out on model ${candidateModel}`);
        }

        finalVideoBuffer = completedBuffer;
        break;
      } catch (err) {
        lastVideoErr = err instanceof Error ? err.message : String(err);
        recordApiError({
          endpoint: '/v1/videos',
          toolId: job.mode === 'image_to_video' ? 'video_i2v' : 'video',
          modelName: candidateModel,
          errorMessage: lastVideoErr,
          userId: job.userId,
          latencyMs: Date.now() - startTime,
        });
      }
    }

    if (!finalVideoBuffer) {
      throw new Error(lastVideoErr);
    }

    const videoFileName = `vid_${job.id}.mp4`;
    fs.writeFileSync(path.join(MEDIA_DIR, videoFileName), finalVideoBuffer);

    // Stage 3: Voiceover TTS via Airforce /v1/audio/speech (when enabled & supported)
    let voiceoverFileName: string | null = null;
    if (job.includeVoiceover) {
      job.status = 'generating_voiceover';
      job.progressPct = 86;
      job.updatedAt = new Date().toISOString();
      store.save();

      const ttsChain = resolveModelChain('tts', 'tts');
      for (const ttsModel of ttsChain) {
        try {
          const speech = await adapter.generateSpeech(cfg.baseUrl, apiKey, {
            model: ttsModel,
            text: scriptText.slice(0, 2000),
            voice: job.voiceName || 'alloy',
          });
          const ext = speech.mimeType.includes('wav') ? 'wav' : 'mp3';
          voiceoverFileName = `vo_${job.id}.${ext}`;
          fs.writeFileSync(path.join(MEDIA_DIR, voiceoverFileName), speech.buffer);
          break;
        } catch (err) {
          recordApiError({
            endpoint: '/v1/audio/speech',
            toolId: 'tts',
            modelName: ttsModel,
            errorMessage: err instanceof Error ? err.message : String(err),
            userId: job.userId,
          });
        }
      }
    }

    const subtitlesSrt = job.includeSubtitles ? generateSrtFromScript(scriptText, actualDurationSec) : null;

    store.db.generatedVideos.unshift({
      id: crypto.randomUUID(),
      jobId: job.id,
      userId: job.userId,
      title: job.prompt.slice(0, 72),
      aspectRatio: job.aspectRatio,
      actualDurationSec,
      videoFileName,
      voiceoverFileName,
      musicFileName: null,
      scriptText,
      subtitlesSrt,
      providerName: cfg.name,
      modelName: selectedModel,
      createdAt: new Date().toISOString(),
    });

    const latencyMs = Date.now() - startTime;
    updateAirforceMetrics(true, latencyMs, null);

    store.finalizeCredits(
      job.userId,
      job.creditsReserved,
      job.id,
      `vid_fin_${job.id}`,
      `Short video (${job.aspectRatio}, ${actualDurationSec}s via ${selectedModel}) completed`
    );

    store.db.aiUsageLogs.unshift({
      id: crypto.randomUUID(),
      userId: job.userId,
      toolId: 'video',
      providerId: cfg.providerId,
      providerName: cfg.name,
      modelName: selectedModel,
      attemptCount: attempts,
      fallbackUsed: attempts > 1,
      tokensIn: Math.ceil(job.prompt.length / 4),
      tokensOut: actualDurationSec * 100,
      creditsCharged: job.creditsReserved,
      estimatedCostUsd: Number((actualDurationSec * 0.015).toFixed(4)),
      latencyMs,
      status: attempts > 1 ? 'failover_success' : 'success',
      errorMessage: null,
      createdAt: new Date().toISOString(),
    });

    job.status = 'completed';
    job.progressPct = 100;
    job.completedAt = new Date().toISOString();
    job.updatedAt = new Date().toISOString();

    store.pushNotification(
      job.userId,
      'Video Ready for Preview & Download',
      `Your ${job.aspectRatio} short video "${job.prompt.slice(0, 40)}..." rendered via ${selectedModel}.`,
      'success'
    );
    store.save();
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    updateAirforceMetrics(false, Date.now() - startTime, rawMsg);
    failJob(job, formatFriendlyProviderError(rawMsg));
  }
}

function failJob(job: VideoGenerationJobRecord, message: string) {
  job.status = 'failed';
  job.errorMessage = message;
  job.updatedAt = new Date().toISOString();

  store.refundCredits(
    job.userId,
    job.creditsReserved,
    job.id,
    `vid_ref_${job.id}`,
    `Automatic credit refund for failed video job: ${message}`
  );
  store.pushNotification(
    job.userId,
    'Video Generation Failed — Credits Refunded',
    `${message} Your ${job.creditsReserved} reserved credits were automatically refunded.`,
    'warning'
  );
  store.save();
}

export function recoverStaleVideoJobs(): number {
  const staleCutoff = Date.now() - 10 * 60 * 1000;
  let recovered = 0;
  for (const job of store.db.videoJobs) {
    if (
      ['queued', 'generating_script', 'rendering_video', 'generating_voiceover'].includes(job.status) &&
      new Date(job.updatedAt).getTime() < staleCutoff
    ) {
      failJob(job, 'Video job exceeded processing timeout and was automatically recovered.');
      recovered += 1;
    }
  }
  return recovered;
}
