import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, Film, Loader2, Upload } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, getMediaUrl } from '../../lib/api';
import type { GeneratedVideoItem, StudioUser, VideoGenerationJob } from '../../types/studio';

const CATEGORIES = [
  'TikTok Video',
  'Instagram Reels',
  'YouTube Shorts',
  'Product Advertising Video',
  'Business Promotional Video',
  'Educational Video',
  'Real Estate Video',
  'Restaurant Promotional Video',
];

const AIRFORCE_TTS_VOICES = [
  { id: 'alloy', label: 'Alloy (Balanced Studio)' },
  { id: 'echo', label: 'Echo (Crisp Narrator)' },
  { id: 'fable', label: 'Fable (Storytelling)' },
  { id: 'onyx', label: 'Onyx (Deep Commercial)' },
  { id: 'nova', label: 'Nova (Warm Conversational)' },
  { id: 'shimmer', label: 'Shimmer (Bright Social)' },
];

export function VideoGeneratorTool() {
  const { user, navigate, setUser, bootstrap, refreshBootstrap } = useStudio();
  const caps = bootstrap?.airforceCapabilities;
  const durations = caps?.supportedDurations?.length ? caps.supportedDurations : [5, 10, 15];

  const [mode, setMode] = useState<'text_to_video' | 'image_to_video'>('text_to_video');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [prompt, setPrompt] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [duration, setDuration] = useState<number>(durations[0] || 5);
  const [includeScript, setIncludeScript] = useState(true);
  const [includeVoiceover, setIncludeVoiceover] = useState(false);
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [voiceName, setVoiceName] = useState('alloy');
  const [language, setLanguage] = useState('English');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState<VideoGenerationJob[]>([]);
  const [videos, setVideos] = useState<GeneratedVideoItem[]>([]);

  async function fetchJobs() {
    try {
      const res = await apiRequest<{ jobs: VideoGenerationJob[]; videos: GeneratedVideoItem[] }>('/api/video/jobs');
      setJobs(res.jobs);
      setVideos(res.videos);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void refreshBootstrap();
    void fetchJobs();
  }, [refreshBootstrap]);

  useEffect(() => {
    const hasActive = jobs.some((j) =>
      ['queued', 'generating_script', 'rendering_video', 'generating_voiceover'].includes(j.status)
    );
    if (!hasActive) return;
    const timer = setInterval(async () => {
      await fetchJobs();
      const me = await apiRequest<{ user: StudioUser }>('/api/auth/me').catch(() => null);
      if (me?.user) setUser(me.user);
    }, 4000);
    return () => clearInterval(timer);
  }, [jobs, setUser]);

  async function submitJob(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const form = new FormData();
      form.append('mode', mode);
      form.append('category', category);
      form.append('prompt', prompt);
      form.append('aspectRatio', aspectRatio);
      form.append('duration', String(duration));
      form.append('includeScript', String(includeScript));
      form.append('includeVoiceover', String(includeVoiceover));
      form.append('includeSubtitles', String(includeSubtitles));
      form.append('includeMusic', 'false');
      form.append('voiceName', voiceName);
      form.append('language', language);
      if (mode === 'image_to_video' && imageFile) {
        form.append('image', imageFile);
      }

      const res = await apiRequest<{ job: VideoGenerationJob; user: StudioUser }>('/api/video/jobs', {
        method: 'POST',
        body: form,
      });
      setUser(res.user);
      setPrompt('');
      setImageFile(null);
      await fetchJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit video job');
    } finally {
      setSubmitting(false);
    }
  }

  function downloadSrt(video: GeneratedVideoItem) {
    if (!video.subtitlesSrt) return;
    const blob = new Blob([video.subtitlesSrt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${video.id}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const creditPreview = duration >= 15 ? 24 : duration >= 10 ? 16 : 10;
  const modeSupported = mode === 'text_to_video' ? caps?.t2vSupported !== false : caps?.i2vSupported !== false;
  const missingKey = caps ? !caps.hasKey : false;
  const isAdminUser = user?.role === 'admin' || user?.role === 'super_admin';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={submitJob}
        className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            AI Short Video Generator
          </h2>
          <span className="font-mono tabular-nums text-xs text-zinc-500">{creditPreview} credits</span>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setMode('text_to_video')}
            className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'text_to_video' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
            }`}
          >
            Mode 1: Text to Video
          </button>
          <button
            type="button"
            onClick={() => setMode('image_to_video')}
            className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'image_to_video' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
            }`}
          >
            Mode 2: Image to Video
          </button>
        </div>

        {missingKey && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Add <span className="font-mono">AIRFORCE_API_KEY</span> in Vercel Environment Variables or in Admin to run live video generation.
              </span>
            </div>
            {isAdminUser && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="shrink-0 px-2.5 py-1 rounded bg-amber-600 text-white font-medium hover:bg-amber-700 cursor-pointer"
              >
                Open Admin
              </button>
            )}
          </div>
        )}

        {!missingKey && !modeSupported && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Selected video mode is currently unavailable on Api.Airforce. Check Admin &gt; Api.Airforce Config.
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Aspect Format</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="9:16">9:16 Vertical (Reels/TikTok)</option>
              <option value="1:1">1:1 Square</option>
              <option value="16:9">16:9 Horizontal</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Target Duration</label>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              {durations.map((d) => (
                <option key={d} value={d}>
                  {d} seconds
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Voiceover Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option>English</option>
              <option>Arabic</option>
              <option>French</option>
              <option>Spanish</option>
              <option>German</option>
            </select>
          </div>
        </div>

        {mode === 'image_to_video' && (
          <label className="block border border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg p-4 text-center cursor-pointer hover:border-blue-600">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <Upload className="w-4 h-4 mx-auto text-zinc-500 mb-1" />
            <div className="text-xs font-medium text-slate-900 dark:text-white">
              {imageFile ? imageFile.name : 'Upload Starting Frame Image (PNG / JPG)'}
            </div>
          </label>
        )}

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Video Direction Prompt</label>
          <textarea
            required
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe visual motion, camera angle, lighting, and product showcase..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-zinc-700 dark:text-zinc-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeScript} onChange={(e) => setIncludeScript(e.target.checked)} />
            <span>AI Script</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={caps?.ttsSupported === false}
              checked={includeVoiceover}
              onChange={(e) => setIncludeVoiceover(e.target.checked)}
            />
            <span>AI Voiceover {caps?.ttsSupported === false ? '(Unavailable)' : ''}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeSubtitles} onChange={(e) => setIncludeSubtitles(e.target.checked)} />
            <span>SRT Subtitles</span>
          </label>
          <div className="flex items-center gap-2 text-zinc-400" title="Music generation models currently report major outage upstream">
            <input type="checkbox" disabled checked={false} />
            <span>Music (Upstream Outage)</span>
          </div>
        </div>

        {includeVoiceover && (
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Airforce TTS Voice</label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              {AIRFORCE_TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <p className="text-[11px] text-zinc-500 leading-relaxed">
          Jobs submit asynchronously to Api.Airforce (<span className="font-mono">POST /v1/videos</span>) and poll status until completion. Background music is disabled while upstream Suno models are offline. Credits refund automatically on failure.
        </p>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || (!missingKey && !modeSupported)}
          className="w-full py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{submitting ? 'Queuing Video Job...' : 'Start Video Generation'}</span>
        </button>
      </form>

      <div className="lg:col-span-7 space-y-6">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Async Video Queue ({jobs.length})
          </h3>
          {jobs.length === 0 ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No video generation jobs yet. Start a Text-to-Video or Image-to-Video render on the left.
            </div>
          ) : (
            <div className="space-y-3">
              {jobs.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-4 text-xs">
                    <span className="font-medium text-slate-900 dark:text-white truncate">{job.prompt}</span>
                    <span className="font-mono shrink-0 text-zinc-500">
                      {job.modelName} · {job.status.replace('_', ' ')} · {job.progressPct}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        job.status === 'failed' ? 'bg-red-500' : job.status === 'completed' ? 'bg-emerald-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${job.progressPct}%` }}
                    />
                  </div>
                  {job.errorMessage && (
                    <div className="text-xs text-red-600 dark:text-red-400">
                      {job.errorMessage} (Reserved credits automatically refunded)
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Generated Video Library ({videos.length})
          </h3>
          {videos.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500 flex flex-col items-center gap-2">
              <Film className="w-6 h-6 text-zinc-400" />
              <span>Completed MP4 videos, voiceovers, and subtitles will appear here.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {videos.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">{v.title}</div>
                      <div className="text-xs text-zinc-500">
                        {v.aspectRatio} · {v.actualDurationSec}s · {v.providerName} ({v.modelName})
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={getMediaUrl(v.videoFileName, true)}
                        download={v.videoFileName}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>MP4</span>
                      </a>
                      {v.subtitlesSrt && (
                        <button
                          type="button"
                          onClick={() => downloadSrt(v)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer"
                        >
                          SRT
                        </button>
                      )}
                    </div>
                  </div>

                  <video
                    controls
                    src={getMediaUrl(v.videoFileName)}
                    className="w-full max-h-[380px] rounded-lg bg-black"
                  />

                  {v.voiceoverFileName && (
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-zinc-500">AI Voiceover Track</div>
                      <audio controls src={getMediaUrl(v.voiceoverFileName)} className="w-full h-9" />
                    </div>
                  )}

                  {v.scriptText && (
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 border-t border-zinc-100 dark:border-zinc-800 pt-3">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">Narration Script: </span>
                      {v.scriptText}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
