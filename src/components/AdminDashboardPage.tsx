import { useEffect, useState, type FormEvent } from 'react';
import { Shield, Flag, Trash2, CheckCircle2, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AgentLogRecord, PageId, UserProfile } from '../types';

interface AdminDashboardPageProps {
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onGlobalRefresh: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

interface AdminData {
  lostItems: Array<{
    id: number;
    title: string;
    category: string;
    location: string;
    lost_date: string;
    status: string;
    flagged: number;
    reporter_name: string;
    reporter_email: string;
  }>;
  foundItems: Array<{
    id: number;
    title: string;
    category: string;
    location: string;
    found_date: string;
    status: string;
    flagged: number;
    private_details: string;
    reporter_name: string;
    reporter_email: string;
  }>;
  matches: Array<{
    id: number;
    lost_title: string;
    found_title: string;
    overall_score: number;
    status: string;
    verification_status: string | null;
    ai_confidence: number | null;
    created_at: string;
  }>;
  users: Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    department: string;
    created_at: string;
  }>;
  agentLogs: AgentLogRecord[];
}

export function AdminDashboardPage({
  user,
  onUserUpdated,
  onGlobalRefresh,
  onNavigate,
}: AdminDashboardPageProps) {
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    viaEnv: boolean;
    isAdmin: boolean;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateBusy, setGateBusy] = useState(false);

  const [tab, setTab] = useState<'lost' | 'found' | 'matches' | 'activity'>('lost');
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadStatusAndDashboard() {
    try {
      const status = await apiRequest<{
        configured: boolean;
        viaEnv: boolean;
        isAdmin: boolean;
      }>('/api/auth/admin-status');
      setAdminStatus(status);
      if (status.isAdmin) {
        setLoading(true);
        const dash = await apiRequest<AdminData>('/api/admin/dashboard');
        setData(dash);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) {
      void loadStatusAndDashboard();
    }
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in to access Admin Dashboard</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Administrator moderation tools require an authenticated account with elevated admin
          access.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
        >
          Go to Sign In
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  async function handleAdminUnlock(e: FormEvent) {
    e.preventDefault();
    setGateError(null);
    setGateBusy(true);
    try {
      const endpoint = adminStatus?.configured ? '/api/auth/admin-elevate' : '/api/auth/admin-claim';
      const res = await apiRequest<{ user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setPasscode('');
      onUserUpdated(res.user);
      await loadStatusAndDashboard();
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Admin verification failed.');
    } finally {
      setGateBusy(false);
    }
  }

  if (user.role !== 'admin') {
    const isFirstRun = adminStatus && !adminStatus.configured;
    return (
      <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-8 space-y-5">
        <div className="flex items-start gap-3">
          <Shield className="w-6 h-6 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {isFirstRun ? 'First-Run Admin Setup' : 'Unlock Admin Dashboard'}
            </h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {isFirstRun
                ? 'No admin passcode has been claimed yet. Choose a strong passcode (8+ characters) to claim administrator privileges for this workspace.'
                : 'Enter the workspace admin passcode to elevate your signed-in account and manage reports, suspicious submissions, and returns.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleAdminUnlock} className="space-y-4">
          <div>
            <label htmlFor="admin-passcode" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {isFirstRun ? 'Create Admin Passcode (min 8 characters)' : 'Admin Passcode'}
            </label>
            <input
              id="admin-passcode"
              type="password"
              required
              minLength={8}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          {gateError && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {gateError}
            </p>
          )}

          <button
            type="submit"
            disabled={gateBusy}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {gateBusy
              ? 'Verifying...'
              : isFirstRun
                ? 'Claim Admin Access'
                : 'Unlock Admin Dashboard'}
          </button>
        </form>
      </div>
    );
  }

  async function toggleFlag(type: 'lost' | 'found', id: number, flagged: boolean) {
    await apiRequest(`/api/admin/items/${type}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ flagged, status: flagged ? 'flagged' : 'open' }),
    });
    await Promise.all([loadStatusAndDashboard(), onGlobalRefresh()]);
  }

  async function markItemReturned(type: 'lost' | 'found', id: number) {
    await apiRequest(`/api/admin/items/${type}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'returned', flagged: false }),
    });
    await Promise.all([loadStatusAndDashboard(), onGlobalRefresh()]);
  }

  async function deleteItem(type: 'lost' | 'found', id: number) {
    await apiRequest(`/api/admin/items/${type}/${id}`, { method: 'DELETE' });
    await Promise.all([loadStatusAndDashboard(), onGlobalRefresh()]);
  }

  async function updateMatchStatus(id: number, status: string) {
    await apiRequest(`/api/admin/matches/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await Promise.all([loadStatusAndDashboard(), onGlobalRefresh()]);
  }

  const flaggedCount =
    (data?.lostItems.filter((i) => i.flagged).length || 0) +
    (data?.foundItems.filter((i) => i.flagged).length || 0);
  const returnedCount = data?.foundItems.filter((i) => i.status === 'returned').length || 0;

  return (
    <div className="space-y-6 pb-12">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Moderation Dashboard</h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor all lost and found submissions, audit candidate matches, flag suspicious
            entries, and track completed returns.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'lost', label: 'Lost Reports' },
              { id: 'found', label: 'Found Reports' },
              { id: 'matches', label: 'Matches' },
              { id: 'activity', label: 'Agents & Users' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Total Reports</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {(data?.lostItems.length || 0) + (data?.foundItems.length || 0)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Candidate Matches</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {data?.matches.length || 0}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Flagged / Suspicious</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {flaggedCount}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Items Returned</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {returnedCount}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading moderation records...
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {tab === 'lost' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4">Reporter</th>
                    <th className="py-3 px-4">Location &amp; Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.lostItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                        #{item.id}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">{item.category}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-900 text-xs font-medium">{item.reporter_name}</p>
                        <p className="text-xs font-mono text-slate-500">{item.reporter_email}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{item.location}</p>
                        <p className="font-mono tabular-nums text-slate-500">{item.lost_date}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            item.flagged
                              ? 'text-red-700'
                              : item.status === 'returned'
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }
                        >
                          {item.flagged ? 'Flagged' : item.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => toggleFlag('lost', item.id, !item.flagged)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md cursor-pointer"
                          >
                            <Flag className="w-3 h-3" aria-hidden="true" />
                            {item.flagged ? 'Unflag' : 'Flag'}
                          </button>
                          {item.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => markItemReturned('lost', item.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Returned
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteItem('lost', item.id)}
                            aria-label={`Delete lost item ${item.id}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'found' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Item &amp; Private Verification Notes</th>
                    <th className="py-3 px-4">Finder</th>
                    <th className="py-3 px-4">Location &amp; Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.foundItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                        #{item.id}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                          Private: {item.private_details}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-900 text-xs font-medium">{item.reporter_name}</p>
                        <p className="text-xs font-mono text-slate-500">{item.reporter_email}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{item.location}</p>
                        <p className="font-mono tabular-nums text-slate-500">{item.found_date}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            item.flagged
                              ? 'text-red-700'
                              : item.status === 'returned'
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }
                        >
                          {item.flagged ? 'Flagged' : item.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => toggleFlag('found', item.id, !item.flagged)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md cursor-pointer"
                          >
                            <Flag className="w-3 h-3" aria-hidden="true" />
                            {item.flagged ? 'Unflag' : 'Flag'}
                          </button>
                          {item.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => markItemReturned('found', item.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Returned
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteItem('found', item.id)}
                            aria-label={`Delete found item ${item.id}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'matches' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Match</th>
                    <th className="py-3 px-4">Lost &amp; Found Pair</th>
                    <th className="py-3 px-4 text-right">Score</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.matches.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                        #{m.id}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-semibold text-slate-900">Lost: {m.lost_title}</p>
                        <p className="text-slate-600 mt-0.5">Found: {m.found_title}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-blue-700">
                        {m.overall_score}%
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 capitalize">
                        {m.verification_status ? m.verification_status.replace('_', ' ') : 'Not started'}
                        {m.ai_confidence ? ` (${m.ai_confidence}%)` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize text-slate-800">
                        {m.status}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateMatchStatus(m.id, 'returned')}
                            className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                          >
                            Mark Returned
                          </button>
                          <button
                            type="button"
                            onClick={() => updateMatchStatus(m.id, 'rejected')}
                            className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'activity' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div className="p-6 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Registered Users</h2>
                <div className="divide-y divide-slate-100 text-xs">
                  {data.users.map((u) => (
                    <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {u.name} ·{' '}
                          <span className="text-blue-700 capitalize">{u.role}</span>
                        </p>
                        <p className="font-mono text-slate-500">{u.email}</p>
                      </div>
                      <span className="text-slate-500">{u.department || 'General'}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Multi-Agent Audit Log</h2>
                <div className="divide-y divide-slate-100 text-xs">
                  {data.agentLogs.map((log) => (
                    <div key={log.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {log.agent_name} · <span className="text-blue-700">{log.action}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {log.created_at.replace('T', ' ').slice(0, 16)}
                        </span>
                      </div>
                      <p className="text-slate-600">{log.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
