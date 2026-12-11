import React, { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, getMediaUrl } from '../../lib/api';
import type { GeneratedImageItem, StudioUser } from '../../types/studio';

export function ImageGeneratorTool() {
  const { setUser } = useStudio();
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [style, setStyle] = useState('Natural');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [images, setImages] = useState<GeneratedImageItem[]>([]);

  async function loadHistory() {
    try {
      const res = await apiRequest<{ images: GeneratedImageItem[] }>('/api/images');
      setImages(res.images);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ user: StudioUser }>('/api/tools/image', {
        method: 'POST',
        body: JSON.stringify({ prompt, aspectRatio, style }),
      });
      setUser(res.user);
      setPrompt('');
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={generate}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">AI Image Generator</h2>
          <span className="font-mono text-xs text-zinc-500">5 credits / image</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6 space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Image Prompt</label>
            <input
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Minimalist architectural glass bottle on travertine stone, natural window light..."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Aspect Ratio</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="1:1">1:1 Square</option>
              <option value="16:9">16:9 Widescreen</option>
              <option value="9:16">9:16 Vertical</option>
              <option value="4:3">4:3 Editorial</option>
              <option value="3:4">3:4 Portrait</option>
            </select>
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Visual Style</label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option>Natural</option>
              <option>Commercial Studio Photo</option>
              <option>Architectural Editorial</option>
              <option>Minimalist Product Render</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{loading ? 'Rendering Image...' : 'Generate Image'}</span>
        </button>
      </form>

      {/* Gallery */}
      <div className="space-y-4">
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Generated Image History ({images.length})
        </h3>
        {images.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-12 text-center text-sm text-zinc-500">
            Generated studio images will appear here with download links.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {images.map((img) => (
              <div
                key={img.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden flex flex-col justify-between"
              >
                <div className="aspect-square bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                  <img
                    src={getMediaUrl(img.fileName)}
                    alt={img.prompt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-2">
                  <p className="text-xs text-slate-800 dark:text-zinc-200 line-clamp-2">{img.prompt}</p>
                  <div className="flex items-center justify-between text-xs text-zinc-500 pt-1">
                    <span>{img.aspectRatio} · {img.providerName}</span>
                    <a
                      href={getMediaUrl(img.fileName, true)}
                      download={img.fileName}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
