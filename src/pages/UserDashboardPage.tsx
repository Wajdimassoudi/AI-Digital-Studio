import React, { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bell, Download, Pencil, Shield, Trash2 } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest, getMediaUrl } from '../lib/api';
import type { AiProject, GeneratedImageItem, GeneratedVideoItem, StudioUser } from '../types/studio';

interface DashboardPayload {
  projects: AiProject[];
  transactions: Array<{ id: string; type: string; amount: number; balanceAfter: number; description: string; createdAt: string }>;
  payments: Array<{ id: string; kind: string; amountCents: number; status: string; creditsGranted: number; createdAt: string }>;
  usageLogs: Array<{ id: string; toolId: string; providerName: string; creditsCharged: number; status: string; createdAt: string }>;
  notifications: Array<{ id: string; title: string; message: string; kind: string; isRead: boolean; createdAt: string }>;
}

export function UserDashboardPage() {
  const { user, setUser, navigate, bootstrap, refreshBootstrap } = useStudio();
  const [tab, setTab] = useState<'overview' | 'projects' | 'media' | 'billing' | 'settings'>('overview');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [images, setImages] = useState<GeneratedImageItem[]>([]);
  const [videos, setVideos] = useState<GeneratedVideoItem[]>([]);

  // Rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  // Profile / password forms
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [company, setCompany] = useState(user?.company || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [notice, setNotice] = useState('');
  const [errNotice, setErrNotice] = useState('');

  async function loadAll() {
    try {
      const [projRes, imgRes, vidRes] = await Promise.all([
        apiRequest<DashboardPayload>('/api/projects'),
        apiRequest<{ images: GeneratedImageItem[] }>('/api/images'),
        apiRequest<{ videos: GeneratedVideoItem[] }>('/api/video/jobs'),
      ]);
      setData(projRes);
      setImages(imgRes.images);
      setVideos(vidRes.videos);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const usageByTool = Object.entries(
    (data?.usageLogs || []).reduce<Record<string, number>>((acc, log) => {
      acc[log.toolId] = (acc[log.toolId] || 0) + 1;
      return acc;
    }, {})
  ).map(([tool, runs]) => ({ tool, runs }));

  async function renameProject(id: string) {
    if (!editTitle.trim()) return;
    await apiRequest(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: editTitle.trim() }),
    });
    setEditingId(null);
    await loadAll();
  }

  async function deleteProject(id: string) {
    await apiRequest(`/api/projects/${id}`, { method: 'DELETE' });
    await loadAll();
  }

  function downloadProject(p: AiProject) {
    const blob = new Blob([p.outputContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setErrNotice('');
    try {
      const res = await apiRequest<{ user: StudioUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, company }),
      });
      setUser(res.user);
      setNotice('Profile updated successfully.');
    } catch (err) {
      setErrNotice(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setErrNotice('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password changed successfully.');
    } catch (err) {
      setErrNotice(err instanceof Error ? err.message : 'Password change failed');
    }
  }

  async function claimAdmin() {
    setNotice('');
    setErrNotice('');
    try {
      const res = await apiRequest<{ user: StudioUser }>('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      setUser(res.user);
      await refreshBootstrap();
      navigate('/admin');
    } catch (err) {
      setErrNotice(err instanceof Error ? err.message : 'Unable to claim admin access');
    }
  }

  async function cancelSubscription() {
    setNotice('');
    try {
      const res = await apiRequest<{ user: StudioUser }>('/api/billing/cancel-subscription', { method: 'POST' });
      setUser(res.user);
      setNotice('Subscription will cancel at the end of the current billing period.');
    } catch (err) {
      setErrNotice(err instanceof Error ? err.message : 'Unable to cancel');
    }
  }

  return (
    <div className="space-y-8">
      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-fit">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'projects', label: 'Saved Projects' },
          { id: 'media', label: 'Images & Videos' },
          { id: 'billing', label: 'Credits & Billing' },
          { id: 'settings', label: 'Profile & Security' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === item.id
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {errNotice && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {errNotice}
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6">
          {/* 4-Column KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Available Credits</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1 text-slate-900 dark:text-white">
                {user?.credits.availableCredits.toLocaleString()}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {user?.credits.reservedCredits || 0} reserved in active jobs
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Active Plan</div>
              <div className="font-display text-2xl font-bold mt-1 text-slate-900 dark:text-white">
                {user?.plan?.name || 'Free Plan'}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {user?.subscription?.cancelAtPeriodEnd ? 'Cancels at period end' : 'Active billing cycle'}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Lifetime Credits Used</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1 text-slate-900 dark:text-white">
                {user?.credits.lifetimeUsed.toLocaleString()}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">{data?.usageLogs.length || 0} total AI requests</div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5">
              <div className="text-xs text-zinc-500">Saved Assets</div>
              <div className="font-mono tabular-nums text-2xl font-bold mt-1 text-slate-900 dark:text-white">
                {(data?.projects.length || 0) + images.length + videos.length}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {images.length} images · {videos.length} videos
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
              <h3 className="font-display text-base font-semibold">AI Usage by Tool</h3>
              {usageByTool.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500">
                  Run any AI tool in the Workspace to view usage metrics.
                </div>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={usageByTool}>
                      <XAxis dataKey="tool" stroke="#71717a" fontSize={12} />
                      <YAxis stroke="#71717a" fontSize={12} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="runs" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-zinc-500" />
                  <span>Notifications</span>
                </h3>
                <button
                  onClick={async () => {
                    await apiRequest('/api/notifications/read-all', { method: 'POST' });
                    await loadAll();
                  }}
                  className="text-xs text-blue-600 hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {(data?.notifications || []).length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">No notifications yet.</p>
                ) : (
                  data?.notifications.map((n) => (
                    <div key={n.id} className="p-3 rounded-lg border border-zinc-100 dark:border-zinc-800 text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                      <div className="text-zinc-600 dark:text-zinc-400">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'projects' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden">
          <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold">Saved AI Projects</h3>
            <button
              onClick={() => navigate('/workspace', 'writer')}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer"
            >
              New Project
            </button>
          </div>
          {!data?.projects.length ? (
            <div className="p-12 text-center text-sm text-zinc-500">No saved text projects yet.</div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.projects.map((p) => (
                <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    {editingId === p.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="px-2.5 py-1 text-sm rounded border border-zinc-300 dark:border-zinc-700 bg-transparent"
                        />
                        <button
                          onClick={() => renameProject(p.id)}
                          className="px-2.5 py-1 text-xs rounded bg-blue-600 text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="font-medium text-sm text-slate-900 dark:text-white truncate">{p.title}</div>
                    )}
                    <div className="text-xs text-zinc-500">
                      {p.toolId.toUpperCase()} · {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditingId(p.id);
                        setEditTitle(p.title);
                      }}
                      className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      title="Rename"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => downloadProject(p)}
                      className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      title="Download"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteProject(p.id)}
                      className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:text-red-600 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'media' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold">Generated Videos ({videos.length})</h3>
            {videos.length === 0 ? (
              <p className="text-sm text-zinc-500">No generated videos yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {videos.map((v) => (
                  <div key={v.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{v.title}</span>
                      <a href={getMediaUrl(v.videoFileName, true)} className="text-blue-600 hover:underline">
                        Download MP4
                      </a>
                    </div>
                    <video controls src={getMediaUrl(v.videoFileName)} className="w-full max-h-56 rounded bg-black" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold">Generated Images ({images.length})</h3>
            {images.length === 0 ? (
              <p className="text-sm text-zinc-500">No generated images yet.</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {images.map((img) => (
                  <div key={img.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                    <img src={getMediaUrl(img.fileName)} alt={img.prompt} className="aspect-square w-full object-cover" />
                    <div className="p-2 flex justify-between items-center text-[11px]">
                      <span className="truncate">{img.aspectRatio}</span>
                      <a href={getMediaUrl(img.fileName, true)} className="text-blue-600 hover:underline">
                        Save
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold">Current Subscription: {user?.plan?.name}</div>
              <div className="text-xs text-zinc-500 mt-1">
                Monthly Allowance: {user?.plan?.monthlyCredits.toLocaleString()} credits · Max Video: {user?.plan?.maxVideoDurationSec}s
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate('/pricing')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white cursor-pointer"
              >
                Upgrade / Buy Credits
              </button>
              {user?.plan?.id !== 'free' && !user?.subscription?.cancelAtPeriodEnd && (
                <button
                  onClick={cancelSubscription}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer"
                >
                  Cancel Renewal
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-x-auto">
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 font-display text-base font-semibold">
              Credit Ledger
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <tr>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Delta</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {(data?.transactions || []).map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 font-mono">{tx.type}</td>
                    <td className="py-2.5 px-4">{tx.description}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{tx.balanceAfter}</td>
                    <td className="py-2.5 px-4 text-right text-zinc-500">
                      {new Date(tx.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={saveProfile}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold">Profile Details</h3>
            <div className="space-y-1">
              <label className="text-xs text-zinc-500">Full Name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-500">Company</label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
            </div>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white cursor-pointer">
              Save Profile
            </button>
          </form>

          <div className="space-y-6">
            <form
              onSubmit={changePassword}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4"
            >
              <h3 className="font-display text-base font-semibold">Change Password</h3>
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ chars)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
              />
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer">
                Update Password
              </button>
            </form>

            {user?.role !== 'super_admin' && (!bootstrap?.adminClaimed || true) && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Shield className="w-4 h-4 text-blue-600" />
                  <span>Workspace Super-Admin Setup</span>
                </div>
                <p className="text-xs text-zinc-500">
                  {bootstrap?.adminClaimed
                    ? 'Enter your configured ADMIN_PASSCODE secret to elevate this session to Super-Admin.'
                    : 'No Super-Admin has been claimed yet. Claim first-run Super-Admin ownership for this workspace.'}
                </p>
                <div className="flex gap-2">
                  {bootstrap?.adminClaimed && (
                    <input
                      type="password"
                      value={adminPasscode}
                      onChange={(e) => setAdminPasscode(e.target.value)}
                      placeholder="ADMIN_PASSCODE"
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
                    />
                  )}
                  <button
                    type="button"
                    onClick={claimAdmin}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white cursor-pointer"
                  >
                    Claim Super-Admin
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
