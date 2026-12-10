import { Bell, CheckCheck, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { NotificationRecord, PageId, UserProfile } from '../types';

interface NotificationsPageProps {
  user: UserProfile | null;
  notifications: NotificationRecord[];
  onRefresh: () => Promise<void>;
  onOpenMatch: (matchId: number) => void;
  onNavigate: (page: PageId) => void;
}

function typeLabel(type: string): { label: string; color: string } {
  switch (type) {
    case 'verification_approved':
      return { label: 'Verification Approved', color: 'text-emerald-700' };
    case 'verification_denied':
      return { label: 'Verification Declined', color: 'text-red-700' };
    case 'item_returned':
      return { label: 'Return Completed', color: 'text-emerald-800' };
    default:
      return { label: 'Match Alert', color: 'text-blue-700' };
  }
}

export function NotificationsPage({
  user,
  notifications,
  onRefresh,
  onOpenMatch,
  onNavigate,
}: NotificationsPageProps) {
  if (!user) {
    return (
      <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in to view your notifications</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Match alerts, verification invitations, and handoff updates are private to your account.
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

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function markRead(id: number) {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await onRefresh();
  }

  async function markAllRead() {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await onRefresh();
  }

  return (
    <div className="max-w-4xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Private updates dispatched by Agent 4 when potential matches or verification events
            occur.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Bell className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-slate-900">No notifications yet</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            When Agent 3 links one of your lost or found submissions with a candidate match, your
            alert will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {notifications.map((notif) => {
            const meta = typeLabel(notif.type);
            return (
              <div
                key={notif.id}
                className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  notif.is_read ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {notif.created_at.replace('T', ' ').slice(0, 16)}
                    </span>
                    {!notif.is_read && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-semibold text-blue-700">Unread</span>
                      </>
                    )}
                  </div>

                  <h2 className="text-sm font-bold text-slate-900">{notif.title}</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{notif.message}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {notif.related_match_id && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!notif.is_read) await markRead(notif.id);
                        onOpenMatch(notif.related_match_id!);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Review Match
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {!notif.is_read && (
                    <button
                      type="button"
                      onClick={() => markRead(notif.id)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
