import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, FileUp, Loader2 } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../lib/api';
import type { StudioUser } from '../../types/studio';

interface UploadedDoc {
  id: string;
  filename: string;
  fileSizeBytes: number;
  wordCount: number;
  createdAt: string;
}

export function DocumentAssistantTool() {
  const { setUser } = useStudio();
  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [rawText, setRawText] = useState('');
  const [action, setAction] = useState<'summarize' | 'qa' | 'extract' | 'translate' | 'report'>('summarize');
  const [question, setQuestion] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('French');
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');

  async function loadDocs() {
    try {
      const res = await apiRequest<{ documents: UploadedDoc[] }>('/api/documents');
      setDocs(res.documents);
      if (res.documents.length > 0 && !selectedDocId) {
        setSelectedDocId(res.documents[0].id);
      }
    } catch {
      // ignore initial
    }
  }

  useEffect(() => {
    void loadDocs();
  }, []);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiRequest<{ document: UploadedDoc }>('/api/documents/upload', {
        method: 'POST',
        body: form,
      });
      setDocs((prev) => [res.document, ...prev]);
      setSelectedDocId(res.document.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function runAnalysis(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError('');
    try {
      const res = await apiRequest<{ text: string; user: StudioUser }>('/api/tools/document', {
        method: 'POST',
        body: JSON.stringify({
          documentId: selectedDocId || undefined,
          rawText: selectedDocId ? undefined : rawText,
          action,
          question,
          targetLanguage,
        }),
      });
      setOutput(res.text);
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed');
    } finally {
      setRunning(false);
    }
  }

  function downloadPdfReport() {
    if (!output) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('AI Document Intelligence Report', 48, 52);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(output.replace(/[#*`]/g, ''), 495);
    let y = 84;
    for (const line of lines) {
      if (y > 780) {
        doc.addPage();
        y = 50;
      }
      doc.text(line, 48, y);
      y += 14;
    }
    doc.save('document-report.pdf');
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">AI Document Assistant</h2>
          <span className="font-mono text-xs text-zinc-500">3 credits / run</span>
        </div>

        <label className="block border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-5 text-center cursor-pointer hover:border-blue-600 transition-colors">
          <input type="file" accept=".pdf,.docx,.txt,.md" onChange={handleFileUpload} className="hidden" />
          <FileUp className="w-5 h-5 mx-auto text-zinc-500 mb-2" />
          <div className="text-sm font-medium text-slate-900 dark:text-white">
            {uploading ? 'Parsing PDF / DOCX...' : 'Upload PDF, DOCX, or TXT'}
          </div>
          <div className="text-xs text-zinc-500 mt-1">Routed strictly to sensitive-document compliant providers</div>
        </label>

        {docs.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Uploaded Documents</label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="">-- Paste raw text below instead --</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.wordCount.toLocaleString()} words)
                </option>
              ))}
            </select>
          </div>
        )}

        {!selectedDocId && (
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Or Paste Document Text</label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste contract, memo, or report text..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            />
          </div>
        )}

        <form onSubmit={runAnalysis} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Operation</label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as typeof action)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="summarize">Executive Summary & Action Items</option>
              <option value="qa">Ask Questions About Document</option>
              <option value="extract">Extract Key Entities, Dates & Figures</option>
              <option value="translate">Translate Document</option>
              <option value="report">Generate Formal Executive Report</option>
            </select>
          </div>

          {action === 'qa' && (
            <input
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="What is the termination notice period?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
            />
          )}

          {action === 'translate' && (
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option>French</option>
              <option>Arabic</option>
              <option>German</option>
              <option>Spanish</option>
              <option>Italian</option>
              <option>English</option>
            </select>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={running}
            className="w-full py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {running && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{running ? 'Analyzing Document...' : 'Run Document Analysis'}</span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4 min-h-[480px]">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <span className="text-xs text-zinc-500">Analysis Output</span>
          <button
            type="button"
            disabled={!output}
            onClick={downloadPdfReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF Report</span>
          </button>
        </div>
        {output ? (
          <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-zinc-200 leading-relaxed">
            {output}
          </pre>
        ) : (
          <div className="py-24 text-center text-sm text-zinc-500">
            Upload a PDF or DOCX file and choose an analysis operation.
          </div>
        )}
      </div>
    </div>
  );
}
