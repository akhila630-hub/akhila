import { useState, type FormEvent } from 'react';
import { LogOut, UserCheck, Shield } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { PageId, UserProfile } from '../types';

interface AuthPageProps {
  user: UserProfile | null;
  onAuthSuccess: (user: UserProfile, token: string) => void;
  onProfileUpdate: (user: UserProfile) => void;
  onLogout: () => void;
  onNavigate: (page: PageId) => void;
}

const DEMO_ACCOUNTS = [
  {
    label: 'Maya Patel (Lost Laptop Owner)',
    email: 'maya.patel@campus.edu',
    pass: 'CampusDemo2026!',
  },
  {
    label: 'Daniel Brooks (Lost Wallet Owner)',
    email: 'daniel.brooks@campus.edu',
    pass: 'CampusDemo2026!',
  },
  {
    label: 'Priya Nair (Library Desk Finder)',
    email: 'priya.nair@campus.edu',
    pass: 'CampusDemo2026!',
  },
];

export function AuthPage({
  user,
  onAuthSuccess,
  onProfileUpdate,
  onLogout,
  onNavigate,
}: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Profile edit state when signed in
  const [editName, setEditName] = useState(user?.name || '');
  const [editDept, setEditDept] = useState(user?.department || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthSuccess(res.user, res.token);
      } else {
        const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, department, phone }),
        });
        setAuthToken(res.token);
        onAuthSuccess(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          department: editDept,
          phone: editPhone,
        }),
      });
      onProfileUpdate(res.user);
      setNotice('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <div className="max-w-3xl space-y-8 pb-12">
        <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Account &amp; Profile</h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage your contact preferences used exclusively after ownership verification.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-blue-700 text-white flex items-center justify-center font-bold text-base">
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div>
                <p className="text-base font-bold text-slate-900">{user.name}</p>
                <p className="text-xs text-slate-500">
                  {user.email} · Role:{' '}
                  <span className="font-semibold text-slate-700">
                    {user.role === 'admin' ? 'Administrator' : 'Member'}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              {user.role === 'admin' ? 'Open Admin Dashboard' : 'Admin Access Setup'}
            </button>
          </div>

          <form onSubmit={handleProfileSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="profile-dept" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Department / Organization
                </label>
                <input
                  id="profile-dept"
                  type="text"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  placeholder="e.g. Computer Science"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div className="max-w-sm">
              <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone Number (Private — shared only on verified handoff)
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="555-0199"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              />
            </div>

            {error && <p className="text-sm text-red-700 font-medium">{error}</p>}
            {notice && <p className="text-sm text-emerald-700 font-medium">{notice}</p>}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                {busy ? 'Saving...' : 'Save Profile'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('matches')}
                className="px-4 py-2.5 text-sm font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Go to AI Match Results
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-12 max-w-5xl">
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-slate-900">
            {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
          </h1>
          <p className="text-sm text-slate-600">
            Accounts protect your lost and found reports, private notifications, and ownership
            verification sessions.
          </p>
        </div>

        {/* Interactive Mode Switcher */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleAuthSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@campus.edu"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password {mode === 'register' ? '(minimum 8 characters)' : ''}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="auth-dept" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Department (Optional)
                </label>
                <input
                  id="auth-dept"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Computer Science"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phone (Optional)
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="555-0123"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>
      </div>

      {/* Quick Demo Member Accounts for Testing */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 h-fit">
        <div>
          <h2 className="text-base font-bold text-slate-900">Quick Demo Member Accounts</h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Select any sample campus account to fill credentials and test lost-item ownership
            verification, finder notifications, or new report submission immediately.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {DEMO_ACCOUNTS.map((acct) => (
            <div key={acct.email} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{acct.label}</p>
                <p className="text-xs font-mono text-slate-500 truncate">{acct.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail(acct.email);
                  setPassword(acct.pass);
                  setError(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Use Account
              </button>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500 pt-2 border-t border-slate-200">
          To access the Admin Dashboard, sign in with any account and open Admin Dashboard to set
          up or enter the admin passcode.
        </p>
      </div>
    </div>
  );
}
