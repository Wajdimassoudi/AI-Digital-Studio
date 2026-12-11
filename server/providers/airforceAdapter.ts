import type {
  DiscoveredAirforceModel,
  ImageGenerationInput,
  ImageGenerationOutput,
  ProviderAdapter,
  SpeechGenerationInput,
  TextGenerationInput,
  TextGenerationOutput,
  VideoModelCaps,
  VideoPollResult,
  VideoSubmitInput,
} from './types.ts';

interface RawAirforceModel {
  id: string;
  owned_by?: string;
  status?: string;
  tier?: string;
  access_tiers?: string[];
  max_tokens?: number;
  media_type?: string;
  supports_chat?: boolean;
  supports_images?: boolean;
  supports_vision?: boolean;
  supports_documents?: boolean;
  supports_reasoning?: boolean;
  video_caps?: VideoModelCaps;
  pricepermilliontokens?: number;
  output_pricepermilliontokens?: number;
}

export function validateAirforceBaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Provider base URL must use http or https.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('Blocked unsafe internal/private provider host.');
  }
  return parsed.toString().replace(/\/$/, '');
}

function normalizeModel(raw: RawAirforceModel): DiscoveredAirforceModel {
  let mediaType: DiscoveredAirforceModel['mediaType'] = 'other';
  if (raw.media_type === 'video' || /t2v|i2v|r2v|vidu|veo|sora|kling|seedance/i.test(raw.id)) {
    mediaType = 'video';
  } else if (raw.media_type === 'audio' || /tts|speech|whisper|transcribe|audio/i.test(raw.id)) {
    mediaType = 'audio';
  } else if (raw.media_type === 'image' || raw.supports_images) {
    mediaType = 'image';
  } else if (raw.media_type === 'chat' || raw.supports_chat) {
    mediaType = 'chat';
  }

  return {
    id: raw.id,
    ownedBy: raw.owned_by || 'airforce',
    status: raw.status || 'unknown',
    tier: raw.tier || 'standard',
    accessTiers: Array.isArray(raw.access_tiers) ? raw.access_tiers : [],
    maxTokens: raw.max_tokens || 4096,
    mediaType,
    supportsChat: Boolean(raw.supports_chat),
    supportsImages: Boolean(raw.supports_images || mediaType === 'image'),
    supportsVision: Boolean(raw.supports_vision),
    supportsDocuments: Boolean(raw.supports_documents),
    supportsReasoning: Boolean(raw.supports_reasoning),
    videoCaps: raw.video_caps || null,
    pricePerMillionInput: Number(raw.pricepermilliontokens || 0),
    pricePerMillionOutput: Number(raw.output_pricepermilliontokens || 0),
  };
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt <= maxRetries) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) {
        const body = await res.text();
        if (attempt === maxRetries) {
          throw new Error(`Airforce HTTP ${res.status}: ${body.slice(0, 260)}`);
        }
        const delayMs = Math.min(8000, 600 * 2 ** attempt + Math.floor(Math.random() * 250));
        await new Promise((r) => setTimeout(r, delayMs));
        attempt += 1;
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === maxRetries) throw err;
      const delayMs = Math.min(8000, 600 * 2 ** attempt);
      await new Promise((r) => setTimeout(r, delayMs));
      attempt += 1;
    }
  }
  throw lastErr;
}

export class AirforceAdapter implements ProviderAdapter {
  readonly id = 'airforce';
  readonly name = 'Api.Airforce';

  async discoverModels(baseUrl: string, apiKey: string | null): Promise<DiscoveredAirforceModel[]> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(`${cleanBase}/models`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Model discovery failed (${res.status}): ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as { data?: RawAirforceModel[] };
    const list = Array.isArray(json.data) ? json.data : [];
    return list.map(normalizeModel);
  }

  async testConnection(
    baseUrl: string,
    apiKey: string | null,
    probeModel: string
  ): Promise<{ ok: boolean; latencyMs: number; message: string; modelsCount?: number }> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    if (!apiKey) {
      return {
        ok: false,
        latencyMs: 0,
        message: 'No Api.Airforce API key configured. Add AIRFORCE_API_KEY or save an encrypted key in Admin.',
      };
    }

    const start = Date.now();
    try {
      const models = await this.discoverModels(cleanBase, apiKey);
      const chatRes = await fetch(`${cleanBase}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: probeModel || 'gpt-4o-mini',
          messages: [{ role: 'user', content: 'Reply with OK' }],
          max_tokens: 8,
        }),
        signal: AbortSignal.timeout(25_000),
      });

      const latencyMs = Date.now() - start;
      if (!chatRes.ok) {
        const errBody = await chatRes.text();
        return {
          ok: false,
          latencyMs,
          modelsCount: models.length,
          message: `Discovered ${models.length} models, but chat test failed (HTTP ${chatRes.status}): ${errBody.slice(0, 180)}`,
        };
      }

      return {
        ok: true,
        latencyMs,
        modelsCount: models.length,
        message: `Connected to Api.Airforce (${models.length} models discovered, chat verified with ${probeModel} in ${latencyMs}ms).`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async generateText(
    baseUrl: string,
    apiKey: string,
    input: TextGenerationInput
  ): Promise<TextGenerationOutput> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    const messages = [
      ...(input.systemInstruction ? [{ role: 'system', content: input.systemInstruction }] : []),
      { role: 'user', content: input.prompt },
    ];

    const res = await fetchWithRetry(
      `${cleanBase}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: input.model,
          messages,
          ...(input.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(input.timeoutMs || 45_000),
      },
      input.maxRetries ?? 2
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airforce Chat HTTP ${res.status} (${input.model}): ${errText.slice(0, 260)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      error?: { message?: string };
    };
    if (data.error?.message) {
      throw new Error(`Airforce API error (${input.model}): ${data.error.message}`);
    }
    const text = data.choices?.[0]?.message?.content ?? '';
    if (!text.trim()) {
      throw new Error(`Airforce model ${input.model} returned empty output.`);
    }

    const tokensIn = data.usage?.prompt_tokens ?? Math.ceil(input.prompt.length / 4);
    const tokensOut = data.usage?.completion_tokens ?? Math.ceil(text.length / 4);
    const estimatedCostUsd = Number(((tokensIn + tokensOut) * 0.000001).toFixed(6));

    return { text, tokensIn, tokensOut, estimatedCostUsd };
  }

  async generateImage(
    baseUrl: string,
    apiKey: string,
    input: ImageGenerationInput
  ): Promise<ImageGenerationOutput> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    const sizeMap: Record<string, string> = {
      '1:1': '1024x1024',
      '16:9': '1792x1024',
      '9:16': '1024x1792',
      '4:3': '1024x768',
      '3:4': '768x1024',
    };

    const res = await fetchWithRetry(
      `${cleanBase}/images/generations`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: input.model,
          prompt: input.prompt,
          n: 1,
          size: sizeMap[input.aspectRatio] || '1024x1024',
          response_format: 'b64_json',
        }),
        signal: AbortSignal.timeout(input.timeoutMs || 90_000),
      },
      1
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airforce Image HTTP ${res.status} (${input.model}): ${errText.slice(0, 260)}`);
    }

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
      error?: { message?: string };
    };
    if (json.error?.message) {
      throw new Error(`Airforce Image error: ${json.error.message}`);
    }
    const item = json.data?.[0];
    if (item?.b64_json) {
      return {
        buffer: Buffer.from(item.b64_json, 'base64'),
        mimeType: 'image/png',
      };
    }
    if (item?.url) {
      const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(30_000) });
      if (!imgRes.ok) throw new Error(`Failed to fetch generated image URL (${imgRes.status})`);
      const mimeType = imgRes.headers.get('content-type') || 'image/png';
      const arr = await imgRes.arrayBuffer();
      return { buffer: Buffer.from(arr), mimeType };
    }
    throw new Error(`Airforce model ${input.model} returned no image payload.`);
  }

  async submitVideoJob(
    baseUrl: string,
    apiKey: string,
    input: VideoSubmitInput
  ): Promise<{ remoteTaskId: string }> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);

    const payload: Record<string, unknown> = {
      model: input.model,
      prompt: input.prompt,
      aspect_ratio: input.aspectRatio,
      duration: input.durationSec,
      seconds: String(input.durationSec),
    };
    if (input.mode === 'image_to_video' && input.sourceImageDataUrl) {
      payload.image = input.sourceImageDataUrl;
      payload.image_url = input.sourceImageDataUrl;
    }

    const res = await fetchWithRetry(
      `${cleanBase}/videos`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45_000),
      },
      1
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airforce Video HTTP ${res.status} (${input.model}): ${errText.slice(0, 260)}`);
    }

    const json = (await res.json()) as {
      id?: string;
      task_id?: string;
      error?: { message?: string };
    };
    if (json.error?.message) {
      throw new Error(`Airforce Video error: ${json.error.message}`);
    }
    const remoteTaskId = json.id || json.task_id;
    if (!remoteTaskId) {
      throw new Error('Airforce video endpoint did not return an async task ID.');
    }
    return { remoteTaskId };
  }

  async pollVideoJob(
    baseUrl: string,
    apiKey: string,
    remoteTaskId: string
  ): Promise<VideoPollResult> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    const res = await fetch(`${cleanBase}/videos/${encodeURIComponent(remoteTaskId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airforce Video Poll HTTP ${res.status}: ${errText.slice(0, 220)}`);
    }

    const json = (await res.json()) as {
      status?: string;
      progress?: number;
      video_url?: string;
      url?: string;
      b64_json?: string;
      output?: { video_url?: string; url?: string };
      error?: { message?: string } | string;
    };

    const rawStatus = (json.status || '').toLowerCase();
    if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'canceled') {
      const msg = typeof json.error === 'string' ? json.error : json.error?.message || 'Video generation failed upstream';
      return { status: 'failed', error: msg };
    }
    if (rawStatus === 'completed' || rawStatus === 'succeeded' || rawStatus === 'done') {
      const videoUrl = json.video_url || json.url || json.output?.video_url || json.output?.url;
      return {
        status: 'completed',
        progressPct: 100,
        videoUrl,
        videoBase64: json.b64_json,
      };
    }
    return {
      status: rawStatus === 'queued' ? 'queued' : 'in_progress',
      progressPct: typeof json.progress === 'number' ? json.progress : undefined,
    };
  }

  async generateSpeech(
    baseUrl: string,
    apiKey: string,
    input: SpeechGenerationInput
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const cleanBase = validateAirforceBaseUrl(baseUrl);
    const res = await fetchWithRetry(
      `${cleanBase}/audio/speech`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: input.model,
          input: input.text,
          voice: input.voice.toLowerCase(),
          response_format: 'mp3',
        }),
        signal: AbortSignal.timeout(45_000),
      },
      1
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Airforce TTS HTTP ${res.status} (${input.model}): ${errText.slice(0, 220)}`);
    }

    const contentType = res.headers.get('content-type') || 'audio/mpeg';
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0) {
      throw new Error('Airforce TTS returned an empty audio buffer.');
    }
    return { buffer: Buffer.from(arr), mimeType: contentType };
  }
}
