import { useState } from 'react';
import { Check, Copy, Download, Loader2, Save } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../lib/api';
import type { StudioUser, ToolId } from '../../types/studio';

interface Props {
  toolId: 'writer' | 'translator' | 'social' | 'email';
}

export function TextToolsSuite({ toolId }: Props) {
  const { setUser } = useStudio();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [output, setOutput] = useState('');
  const [meta, setMeta] = useState<{ providerName: string; modelName: string; latencyMs: number; failoverUsed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  // Writer state
  const [contentType, setContentType] = useState('Article');
  const [topic, setTopic] = useState('');
  const [tone, setTone] = useState('Authoritative & Clear');
  const [language, setLanguage] = useState('English');
  const [length, setLength] = useState('Medium (~600 words)');
  const [keywords, setKeywords] = useState('');

  // Translator state
  const [sourceLang, setSourceLang] = useState('Auto-detect');
  const [targetLang, setTargetLang] = useState('Arabic');
  const [sourceText, setSourceText] = useState('');

  // Social state
  const [socialMode, setSocialMode] = useState('Post Creation & Hashtags');
  const [platform, setPlatform] = useState('LinkedIn & Instagram');
  const [audience, setAudience] = useState('B2B SaaS Founders & Marketers');
  const [goal, setGoal] = useState('Product Awareness & Signups');

  // Email state
  const [emailMode, setEmailMode] = useState('Write New Email');
  const [recipientContext, setRecipientContext] = useState('Enterprise Decision Maker');
  const [emailSubject, setEmailSubject] = useState('');
  const [originalEmail, setOriginalEmail] = useState('');

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSavedNotice('');
    try {
      let endpoint = '/api/tools/writer';
      let payload: Record<string, unknown> = {};

      if (toolId === 'writer') {
        endpoint = '/api/tools/writer';
        payload = { contentType, topic, tone, language, length, keywords };
      } else if (toolId === 'translator') {
        endpoint = '/api/tools/translator';
        payload = { text: sourceText, sourceLang, targetLang, tone };
      } else if (toolId === 'social') {
        endpoint = '/api/tools/social';
        payload = { mode: socialMode, platform, brandTopic: topic, audience, language, goal };
      } else if (toolId === 'email') {
        endpoint = '/api/tools/email';
        payload = {
          mode: emailMode,
          recipientContext,
          subject: emailSubject,
          originalEmail,
          goal: topic,
          language,
          tone,
        };
      }

      const res = await apiRequest<{
        text: string;
        providerName: string;
        modelName: string;
        latencyMs: number;
        failoverUsed: boolean;
        user: StudioUser;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setOutput(res.text);
      setMeta({
        providerName: res.providerName,
        modelName: res.modelName,
        latencyMs: res.latencyMs,
        failoverUsed: res.failoverUsed,
      });
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveProject() {
    if (!output) return;
    try {
      const title =
        toolId === 'translator'
          ? `Translation (${targetLang})`
          : topic.slice(0, 60) || emailSubject || `${toolId.toUpperCase()} Output`;
      await apiRequest('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          toolId: toolId as ToolId,
          title,
          language: toolId === 'translator' ? targetLang : language,
          outputContent: output,
          creditsSpent: 2,
        }),
      });
      setSavedNotice('Saved to Project History');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project');
    }
  }

  function downloadTxt() {
    if (!output) return;
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${toolId}-output.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const titles = {
    writer: 'AI Writer',
    translator: 'AI Translator',
    social: 'AI Social Media Manager',
    email: 'AI Email Assistant',
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{titles[toolId]}</h2>
          <span className="font-mono text-xs text-zinc-500">2 credits / run</span>
        </div>

        {toolId === 'writer' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Format</label>
                <select
                  value={contentType}
                  onChange={(e) => setContentType(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Article</option>
                  <option>Blog Post</option>
                  <option>Marketing Content</option>
                  <option>Product Description</option>
                  <option>Business Email</option>
                  <option>Advertising Copy</option>
                  <option>Social Media Captions</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>English</option>
                  <option>Arabic</option>
                  <option>French</option>
                  <option>German</option>
                  <option>Spanish</option>
                  <option>Italian</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Topic or Brief</label>
              <textarea
                required
                rows={4}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Describe the product, audience, or article topic..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Tone</label>
                <input
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Length</label>
                <select
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Short (~250 words)</option>
                  <option>Medium (~600 words)</option>
                  <option>Long-Form (~1200 words)</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">SEO Keywords (Optional)</label>
              <input
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="e.g. cloud workflow, B2B SaaS, automation"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
          </>
        )}

        {toolId === 'translator' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Source Language</label>
                <select
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Auto-detect</option>
                  <option>English</option>
                  <option>Arabic</option>
                  <option>French</option>
                  <option>Italian</option>
                  <option>German</option>
                  <option>Spanish</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Target Language</label>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Arabic</option>
                  <option>English</option>
                  <option>French</option>
                  <option>Italian</option>
                  <option>German</option>
                  <option>Spanish</option>
                  <option>Portuguese</option>
                  <option>Japanese</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Source Text</label>
              <textarea
                required
                rows={7}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste text to translate..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
          </>
        )}

        {toolId === 'social' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Workflow</label>
                <select
                  value={socialMode}
                  onChange={(e) => setSocialMode(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Post Creation & Hashtags</option>
                  <option>7-Day Content Calendar</option>
                  <option>Marketing Ideas & Hooks</option>
                  <option>Advertising Campaign</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Platform</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>LinkedIn & Instagram</option>
                  <option>TikTok & Reels</option>
                  <option>X / Threads</option>
                  <option>YouTube Shorts</option>
                  <option>Meta Paid Ads</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Campaign Topic</label>
              <textarea
                required
                rows={4}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Describe your product launch, offer, or content pillar..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Target Audience</label>
                <input
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Language</label>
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
          </>
        )}

        {toolId === 'email' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Action</label>
                <select
                  value={emailMode}
                  onChange={(e) => setEmailMode(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>Write New Email</option>
                  <option>Draft Reply</option>
                  <option>Professional Rewrite</option>
                  <option>Translate Business Email</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  <option>English</option>
                  <option>French</option>
                  <option>Arabic</option>
                  <option>German</option>
                  <option>Spanish</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Recipient & Subject</label>
              <input
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="e.g. Q2 Enterprise Renewal Proposal"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Goal / Key Points</label>
              <textarea
                required
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="What should this email communicate?"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Original Email / Draft (Optional)</label>
              <textarea
                rows={3}
                value={originalEmail}
                onChange={(e) => setOriginalEmail(e.target.value)}
                placeholder="Paste incoming thread or rough draft..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
          </>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{loading ? 'Generating...' : 'Generate Output'}</span>
        </button>
      </form>

      {/* Output Pane */}
      <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 flex flex-col justify-between min-h-[460px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {meta
                ? `${meta.providerName} · ${meta.modelName} · ${meta.latencyMs}ms${meta.failoverUsed ? ' (Failover)' : ''}`
                : 'Generated Output'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!output}
                onClick={() => {
                  navigator.clipboard.writeText(output);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={!output}
                onClick={handleSaveProject}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Project</span>
              </button>
              <button
                type="button"
                disabled={!output}
                onClick={downloadTxt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

          {savedNotice && <div className="text-xs text-emerald-600 dark:text-emerald-400">{savedNotice}</div>}

          {output ? (
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-zinc-200 leading-relaxed">
              {output}
            </pre>
          ) : (
            <div className="py-20 text-center text-sm text-zinc-500">
              Complete the inputs on the left and click Generate Output.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
