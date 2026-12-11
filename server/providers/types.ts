import type { ToolId } from '../types.ts';

export type ModelCapability = 'chat' | 'vision' | 'documents' | 'image' | 'video_t2v' | 'video_i2v' | 'tts';

export interface VideoModelCaps {
  modes: string[];
  aspect_ratios: string[];
  qualities: string[];
  min_duration_s: number;
  max_duration_s: number;
  allowed_durations_s: number[];
}

export interface DiscoveredAirforceModel {
  id: string;
  ownedBy: string;
  status: string;
  tier: string;
  accessTiers: string[];
  maxTokens: number;
  mediaType: 'chat' | 'image' | 'video' | 'audio' | 'other';
  supportsChat: boolean;
  supportsImages: boolean;
  supportsVision: boolean;
  supportsDocuments: boolean;
  supportsReasoning: boolean;
  videoCaps: VideoModelCaps | null;
  pricePerMillionInput: number;
  pricePerMillionOutput: number;
}

export interface TextGenerationInput {
  model: string;
  prompt: string;
  systemInstruction?: string;
  jsonMode?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface TextGenerationOutput {
  text: string;
  tokensIn: number;
  tokensOut: number;
  estimatedCostUsd: number;
}

export interface ImageGenerationInput {
  model: string;
  prompt: string;
  aspectRatio: string;
  timeoutMs?: number;
}

export interface ImageGenerationOutput {
  buffer: Buffer;
  mimeType: string;
}

export interface VideoSubmitInput {
  model: string;
  mode: 'text_to_video' | 'image_to_video';
  prompt: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  durationSec: number;
  sourceImageDataUrl?: string;
}

export interface VideoPollResult {
  status: 'queued' | 'in_progress' | 'completed' | 'failed';
  progressPct?: number;
  videoUrl?: string;
  videoBase64?: string;
  error?: string;
}

export interface SpeechGenerationInput {
  model: string;
  text: string;
  voice: string;
}

export interface ProviderAdapter {
  readonly id: string;
  readonly name: string;
  discoverModels(baseUrl: string, apiKey: string | null): Promise<DiscoveredAirforceModel[]>;
  testConnection(
    baseUrl: string,
    apiKey: string | null,
    probeModel: string
  ): Promise<{ ok: boolean; latencyMs: number; message: string; modelsCount?: number }>;
  generateText(baseUrl: string, apiKey: string, input: TextGenerationInput): Promise<TextGenerationOutput>;
  generateImage(baseUrl: string, apiKey: string, input: ImageGenerationInput): Promise<ImageGenerationOutput>;
  submitVideoJob(baseUrl: string, apiKey: string, input: VideoSubmitInput): Promise<{ remoteTaskId: string }>;
  pollVideoJob(baseUrl: string, apiKey: string, remoteTaskId: string): Promise<VideoPollResult>;
  generateSpeech(baseUrl: string, apiKey: string, input: SpeechGenerationInput): Promise<{ buffer: Buffer; mimeType: string }>;
}

export const TEXT_TOOLS: ToolId[] = ['writer', 'translator', 'cv', 'document', 'social', 'email'];
