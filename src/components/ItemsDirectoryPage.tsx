import { useMemo, useState } from 'react';
import { Search, Plus, Lock } from 'lucide-react';
import { ItemImage } from './ItemImage';
import {
  ITEM_CATEGORIES,
  type FoundItemRecord,
  type LostItemRecord,
  type PageId,
  type UserProfile,
} from '../types';

interface ItemsDirectoryPageProps {
  mode: 'lost' | 'found';
  lostItems: LostItemRecord[];
  foundItems: FoundItemRecord[];
  loading: boolean;
  user: UserProfile | null;
  onNavigate: (page: PageId) => void;
}

const STATUS_FILTERS = ['all', 'open', 'matched', 'returned'] as const;

function formatStatusLabel(status: string): { text: string; tone: string } {
  switch (status) {
    case 'matched':
      return { text: 'Match Identified', tone: 'text-blue-700' };
    case 'returned':
      return { text: 'Returned', tone: 'text-emerald-700' };
    case 'flagged':
      return { text: 'Under Review', tone: 'text-amber-700' };
    default:
      return { text: 'Open', tone: 'text-slate-600' };
  }
}

export function ItemsDirectoryPage({
  mode,
  lostItems,
  foundItems,
  loading,
  user,
  onNavigate,
}: ItemsDirectoryPageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('all');
  const [onlyMine, setOnlyMine] = useState(false);

  const filteredLost = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lostItems.filter((item) => {
      if (onlyMine && !item.is_owner) return false;
      if (category !== 'All' && item.category !== category) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.location.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [lostItems, search, category, statusFilter, onlyMine]);

  const filteredFound = useMemo(() => {
    const q = search.trim().toLowerCase();
    return foundItems.filter((item) => {
      if (onlyMine && !item.is_owner) return false;
      if (category !== 'All' && item.category !== category) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.public_description.toLowerCase().includes(q) &&
        !item.location.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [foundItems, search, category, statusFilter, onlyMine]);

  const count = mode === 'lost' ? filteredLost.length : filteredFound.length;

  return (
    <div className="space-y-6 pb-12">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {mode === 'lost' ? 'Lost Items Directory' : 'Found Items Directory'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'lost'
              ? 'Active missing-belonging reports indexed by Agent 1.'
              : 'Found submissions with private identifying details automatically redacted by Agent 2.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(mode === 'lost' ? 'report-lost' : 'report-found')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {mode === 'lost' ? 'Report Lost Item' : 'Report Found Item'}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${mode} items by name, feature, or location...`}
              className="w-full pl-10 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            <option value="All">All Categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {user && (
            <button
              type="button"
              onClick={() => setOnlyMine((v) => !v)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyMine
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              My Reports
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500 font-mono tabular-nums">
        Showing {count} {count === 1 ? 'record' : 'records'}
      </p>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-12 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : count === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900">
            No matching {mode} items found
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try clearing your search filters, or submit a new report so the matching agents can
            start monitoring for you.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate(mode === 'lost' ? 'report-lost' : 'report-found')}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              {mode === 'lost' ? 'Report Lost Item' : 'Report Found Item'}
            </button>
          </div>
        </div>
      ) : mode === 'lost' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredLost.map((item) => {
            const st = formatStatusLabel(item.status);
            return (
              <article
                key={item.id}
                className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <ItemImage src={item.image_url} alt={item.title} />
                  <div className="p-5 space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>{item.category}</span>
                        <span className={`font-semibold ${st.tone}`}>{st.text}</span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900 mt-1.5 leading-snug">
                        {item.title}
                      </h2>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {item.description}
                    </p>

                    <div className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                      <p className="truncate">
                        <span className="font-semibold text-slate-700">Location:</span>{' '}
                        {item.location}
                      </p>
                      <p className="font-mono tabular-nums">
                        <span className="font-sans font-semibold text-slate-700">Lost:</span>{' '}
                        {item.lost_date} {item.lost_time ? `· ${item.lost_time}` : ''}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Reported by:</span>{' '}
                        {item.reporter_display}
                        {item.is_owner ? ' (You)' : ''}
                      </p>
                    </div>
                  </div>
                </div>

                {item.status === 'matched' && (
                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                    <span className="text-xs text-slate-600">Candidate match ready</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('matches')}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                    >
                      Inspect Match
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredFound.map((item) => {
            const st = formatStatusLabel(item.status);
            return (
              <article
                key={item.id}
                className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <ItemImage src={item.image_url} alt={item.title} />
                  <div className="p-5 space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>{item.category}</span>
                        <span className={`font-semibold ${st.tone}`}>{st.text}</span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900 mt-1.5 leading-snug">
                        {item.title}
                      </h2>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {item.public_description}
                    </p>

                    {item.has_hidden_verification_traits && (
                      <p className="text-xs text-blue-700 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {item.is_owner
                            ? 'Private traits saved for owner Q&A'
                            : 'Private identifying details withheld for verification'}
                        </span>
                      </p>
                    )}

                    <div className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                      <p className="truncate">
                        <span className="font-semibold text-slate-700">Found at:</span>{' '}
                        {item.location}
                      </p>
                      <p className="font-mono tabular-nums">
                        <span className="font-sans font-semibold text-slate-700">Date:</span>{' '}
                        {item.found_date} {item.found_time ? `· ${item.found_time}` : ''}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Turned in by:</span>{' '}
                        {item.reporter_display}
                        {item.is_owner ? ' (You)' : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-xs text-slate-600">
                    {item.status === 'matched' ? 'Matched with a lost report' : 'Think this is yours?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.status === 'matched' ? 'matches' : 'report-lost')}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                  >
                    {item.status === 'matched' ? 'View Match' : 'File Lost Report'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
