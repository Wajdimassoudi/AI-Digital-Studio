import { useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, Loader2, Save } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../lib/api';
import type { StudioUser } from '../../types/studio';

export function CvMakerTool() {
  const { user, setUser } = useStudio();
  const [mode, setMode] = useState<'resume' | 'cover_letter' | 'improve'>('resume');
  const [template, setTemplate] = useState<'Executive' | 'Modern' | 'Minimal'>('Executive');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [targetRole, setTargetRole] = useState('');
  const [summary, setSummary] = useState('');
  const [experience, setExperience] = useState('');
  const [skills, setSkills] = useState('');
  const [education, setEducation] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  async function generateCv(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSavedMsg('');
    try {
      const res = await apiRequest<{ text: string; user: StudioUser }>('/api/tools/cv', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          fullName,
          targetRole,
          summary,
          experience,
          skills,
          education,
          jobDescription,
        }),
      });
      setOutput(res.text);
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setLoading(false);
    }
  }

  function exportPdf() {
    if (!output) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(fullName || 'Curriculum Vitae', 48, 56);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`${targetRole} · ${template} Template`, 48, 76);
    doc.setLineWidth(0.5);
    doc.line(48, 88, 547, 88);

    const lines = doc.splitTextToSize(output.replace(/[#*`]/g, ''), 495);
    let y = 112;
    doc.setFontSize(10);
    for (const line of lines) {
      if (y > 780) {
        doc.addPage();
        y = 54;
      }
      doc.text(line, 48, y);
      y += 15;
    }
    doc.save(`${(fullName || 'resume').toLowerCase().replace(/\s+/g, '-')}.pdf`);
  }

  async function saveToProjects() {
    if (!output) return;
    await apiRequest('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        toolId: 'cv',
        title: `${fullName} — ${targetRole}`,
        language: 'en',
        outputContent: output,
        creditsSpent: 3,
      }),
    });
    setSavedMsg('Saved to Project History');
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={generateCv}
        className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">AI CV Maker</h2>
          <span className="font-mono text-xs text-zinc-500">3 credits / run</span>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900">
          {[
            { id: 'resume', label: 'Build CV' },
            { id: 'cover_letter', label: 'Cover Letter' },
            { id: 'improve', label: 'Improve CV' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id as typeof mode)}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                mode === m.id ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white' : 'text-zinc-500'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Candidate Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">PDF Template</label>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as typeof template)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option>Executive</option>
              <option>Modern</option>
              <option>Minimal</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Target Role</label>
          <input
            required
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="Senior Product Manager"
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {mode === 'improve' ? 'Paste Existing Resume' : 'Work Experience & Metrics'}
          </label>
          <textarea
            rows={4}
            value={experience}
            onChange={(e) => setExperience(e.target.value)}
            placeholder="Companies, roles, and measurable outcomes..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
          />
        </div>

        {mode === 'cover_letter' ? (
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Target Job Description</label>
            <textarea
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste role responsibilities..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Core Skills</label>
              <input
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="TypeScript, SQL, GTM"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Education</label>
              <input
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                placeholder="B.S. Computer Science"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
          </div>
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
          <span>{loading ? 'Generating...' : 'Generate Document'}</span>
        </button>
      </form>

      <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4 min-h-[500px]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="text-xs text-zinc-500">{template} Layout Preview</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!output}
              onClick={saveToProjects}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              disabled={!output}
              onClick={exportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
        {savedMsg && <div className="text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</div>}
        {output ? (
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-6">
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-900 dark:text-zinc-100 leading-relaxed">
              {output}
            </pre>
          </div>
        ) : (
          <div className="py-24 text-center text-sm text-zinc-500">
            Generate your ATS resume or cover letter to preview and export as PDF.
          </div>
        )}
      </div>
    </div>
  );
}
