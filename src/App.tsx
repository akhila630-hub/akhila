import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  FilePlus2,
  PackageCheck,
  Search,
  Inbox,
  Sparkles,
  Bell,
  Shield,
  UserCircle2,
  Menu,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api';
import type {
  FoundItemRecord,
  LostItemRecord,
  MatchRecord,
  NotificationRecord,
  OverviewData,
  PageId,
  UserProfile,
} from './types';
import { HomePage } from './components/HomePage';
import { AuthPage } from './components/AuthPage';
import { ReportFormPage } from './components/ReportFormPage';
import { ItemsDirectoryPage } from './components/ItemsDirectoryPage';
import { MatchesPage } from './components/MatchesPage';
import { NotificationsPage } from './components/NotificationsPage';
import { AdminDashboardPage } from './components/AdminDashboardPage';

const PAGE_LABELS: Record<PageId, string> = {
  home: 'Home',
  'report-lost': 'Report Lost Item',
  'report-found': 'Report Found Item',
  'lost-items': 'Lost Items',
  'found-items': 'Found Items',
  matches: 'AI Match Results',
  notifications: 'Notifications',
  admin: 'Admin Dashboard',
  auth: 'Account & Sign In',
};

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: PageId; label: string; icon: typeof Home }>;
}> = [
  {
    heading: 'Overview',
    items: [{ id: 'home', label: 'Home', icon: Home }],
  },
  {
    heading: 'Submit Reports',
    items: [
      { id: 'report-lost', label: 'Report Lost Item', icon: FilePlus2 },
      { id: 'report-found', label: 'Report Found Item', icon: PackageCheck },
    ],
  },
  {
    heading: 'Directory & AI',
    items: [
      { id: 'lost-items', label: 'Lost Items', icon: Search },
      { id: 'found-items', label: 'Found Items', icon: Inbox },
      { id: 'matches', label: 'AI Match Results', icon: Sparkles },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'admin', label: 'Admin Dashboard', icon: Shield },
      { id: 'auth', label: 'Account & Sign In', icon: UserCircle2 },
    ],
  },
];

export default function App() {
  const [page, setPage] = useState<PageId>('home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [lostItems, setLostItems] = useState<LostItemRecord[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItemRecord[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [highlightedMatchId, setHighlightedMatchId] = useState<number | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const loadAllData = useCallback(async (signedInUser: UserProfile | null) => {
    setLoadingData(true);
    try {
      const [ov, lost, found, mt] = await Promise.all([
        apiRequest<OverviewData>('/api/overview'),
        apiRequest<{ items: LostItemRecord[] }>('/api/lost-items'),
        apiRequest<{ items: FoundItemRecord[] }>('/api/found-items'),
        apiRequest<{ matches: MatchRecord[] }>('/api/matches'),
      ]);
      setOverview(ov);
      setLostItems(lost.items);
      setFoundItems(found.items);
      setMatches(mt.matches);

      if (signedInUser) {
        const notifRes = await apiRequest<{ notifications: NotificationRecord[] }>(
          '/api/notifications'
        );
        setNotifications(notifRes.notifications);
      } else {
        setNotifications([]);
      }
    } catch {
      // Errors are surfaced on individual action screens
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData(user);
  }, [user, loadAllData]);

  function handleNavigate(next: PageId) {
    setPage(next);
    setMobileNavOpen(false);
    if (next !== 'matches') {
      setHighlightedMatchId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenMatch(matchId: number) {
    setHighlightedMatchId(matchId);
    setPage('matches');
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
    setPage('home');
  }

  const unreadNotifications = notifications.filter((n) => !n.is_read).length;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('home')}
          className="text-left font-bold tracking-tight text-slate-900 text-base whitespace-nowrap cursor-pointer"
        >
          Lost &amp; Found Detective
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-slate-400">{group.heading}</p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadNotifications > 0 && (
                    <span className="text-xs font-mono font-bold tabular-nums text-blue-700">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Signed-in Footer Summary */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 shrink-0">
        {user ? (
          <button
            type="button"
            onClick={() => handleNavigate('auth')}
            className="w-full text-left flex items-center gap-3 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="w-8 h-8 rounded-md bg-blue-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
              {user.name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">
                {user.role === 'admin' ? 'Administrator' : user.department || 'Campus Member'}
              </p>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleNavigate('auth')}
            className="w-full py-2 px-3 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
          >
            Sign In / Register
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract (Breadcrumb left, 1 primary CTA right) */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Lost &amp; Found Detective</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{PAGE_LABELS[page]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() =>
                  handleNavigate(page === 'report-lost' ? 'report-found' : 'report-lost')
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {page === 'report-lost' ? 'Report Found Item' : 'Report Lost Item'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigate('auth')}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-8 pt-8">
          {page === 'home' && <HomePage overview={overview} onNavigate={handleNavigate} />}

          {page === 'auth' && (
            <AuthPage
              user={user}
              onAuthSuccess={(u) => {
                setUser(u);
                handleNavigate('matches');
              }}
              onProfileUpdate={(u) => setUser(u)}
              onLogout={handleLogout}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'report-lost' && (
            <ReportFormPage
              key="lost"
              mode="lost"
              user={user}
              onSubmitted={() => void loadAllData(user)}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'report-found' && (
            <ReportFormPage
              key="found"
              mode="found"
              user={user}
              onSubmitted={() => void loadAllData(user)}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'lost-items' && (
            <ItemsDirectoryPage
              mode="lost"
              lostItems={lostItems}
              foundItems={foundItems}
              loading={loadingData}
              user={user}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'found-items' && (
            <ItemsDirectoryPage
              mode="found"
              lostItems={lostItems}
              foundItems={foundItems}
              loading={loadingData}
              user={user}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'matches' && (
            <MatchesPage
              matches={matches}
              loading={loadingData}
              user={user}
              highlightedMatchId={highlightedMatchId}
              onRefresh={() => loadAllData(user)}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'notifications' && (
            <NotificationsPage
              user={user}
              notifications={notifications}
              onRefresh={() => loadAllData(user)}
              onOpenMatch={handleOpenMatch}
              onNavigate={handleNavigate}
            />
          )}

          {page === 'admin' && (
            <AdminDashboardPage
              user={user}
              onUserUpdated={(u) => setUser(u)}
              onGlobalRefresh={() => loadAllData(user)}
              onNavigate={handleNavigate}
            />
          )}
        </main>
      </div>
    </div>
  );
}
