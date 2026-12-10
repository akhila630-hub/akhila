import { ArrowRight, Search, ShieldCheck, Upload, Bell } from 'lucide-react';
import type { OverviewData, PageId } from '../types';

const HERO_IMAGE = '/src/assets/images/hero_campus_desk_1796909820310.jpg';

interface HomePageProps {
  overview: OverviewData | null;
  onNavigate: (page: PageId) => void;
}

const AGENTS = [
  {
    index: '01.',
    name: 'Lost Item Agent',
    role: 'Intake & Visual Indexing',
    detail:
      'Analyzes uploaded photos and user descriptions to extract colors, brand cues, distinctive markings, and structured search keywords.',
  },
  {
    index: '02.',
    name: 'Found Item Agent',
    role: 'Privacy-First Redaction',
    detail:
      'Separates general public appearance from hidden identifying traits (contents, serials, scuffs) so private details are never exposed publicly.',
  },
  {
    index: '03.',
    name: 'Matching Agent',
    role: 'Multimodal Scoring',
    detail:
      'Compares candidate lost and found records across image similarity, text semantics, category, location proximity, and timestamp logic.',
  },
  {
    index: '04.',
    name: 'Verification & Notification Agent',
    role: 'Ownership Q&A & Handoff',
    detail:
      'Alerts users about candidate matches, asks custom questions from hidden traits without leaking answers, and coordinates safe returns.',
  },
];

export function HomePage({ overview, onNavigate }: HomePageProps) {
  const stats = overview?.stats ?? {
    lostCount: 0,
    foundCount: 0,
    matchCount: 0,
    returnedCount: 0,
  };

  return (
    <div className="space-y-12 pb-12">
      {/* Split Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8 lg:p-10">
          <div className="space-y-5">
            <p className="text-sm font-medium text-blue-700">
              AI-Powered Recovery Platform · Multi-Agent Verification
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-slate-900 leading-[1.12]">
              Reunite lost belongings with verified owners faster
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-[58ch]">
              The Lost &amp; Found Detective connects lost-item reports with found submissions using
              image recognition, semantic matching, and privacy-preserving ownership questions
              before any contact details are shared.
            </p>
          </div>

          <div className="pt-8 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('report-lost')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Report Lost Item
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report-found')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                Report Found Item
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Private details of found items remain hidden until ownership verification succeeds.
            </p>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 min-h-[280px] lg:min-h-[380px] bg-slate-100">
          <img
            src={HERO_IMAGE}
            alt="Campus lost and found service desk displaying organized personal items"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-6">
            <p className="text-sm font-semibold text-white">
              Protected intake &amp; verified handoff
            </p>
            <p className="text-xs text-slate-200 mt-1">
              Every match is scored across image, text, location, and time—then confirmed through
              owner-only questions.
            </p>
          </div>
        </div>
      </section>

      {/* Full-width 4-Column Live KPI Strip */}
      <section aria-label="Platform statistics" className="bg-white border border-slate-200 rounded-xl">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">Active Lost Reports</p>
            <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
              {stats.lostCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('lost-items')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Browse lost items
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">Found Submissions</p>
            <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
              {stats.foundCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('found-items')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Browse found items
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">AI Candidate Matches</p>
            <p className="text-3xl font-bold text-blue-700 font-mono tabular-nums mt-2">
              {stats.matchCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Review match scores
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-slate-500">Verified Returns</p>
            <p className="text-3xl font-bold text-emerald-700 font-mono tabular-nums mt-2">
              {stats.returnedCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Check alerts
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Four-Agent Architecture Workflow */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Four-Agent Recovery Architecture
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Specialized agents coordinate intake, redaction, multimodal scoring, and ownership
              verification without exposing private records.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('matches')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect live matches
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {AGENTS.map((agent) => (
            <div
              key={agent.name}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-medium text-blue-700">
                  {agent.index} {agent.role}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-2">{agent.name}</h3>
                <p className="text-sm text-slate-600 leading-relaxed mt-3">{agent.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Multi-Agent Activity + Quick Safeguards */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <h2 className="text-lg font-bold text-slate-900">Recent Agent Pipeline Activity</h2>
            <span className="text-xs text-slate-500">Live database log</span>
          </div>

          {overview && overview.recentLogs.length > 0 ? (
            <div className="divide-y divide-slate-100 mt-2">
              {overview.recentLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-3.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-4 text-xs">
                    <span className="font-semibold text-slate-900">
                      {log.agent_name} · <span className="text-blue-700">{log.action}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {log.created_at.replace('T', ' ').slice(0, 16)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">{log.summary}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-8 text-center">
              Submit a lost or found report to observe the four-agent workflow in action.
            </p>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Privacy &amp; Verification Policy</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Visual similarity alone never proves ownership. The platform enforces three strict
              safeguards on every case:
            </p>

            <div className="divide-y divide-slate-100">
              <div className="py-3 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Redacted Public Listings</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Serial numbers, interior contents, and unique scratches are locked server-side
                    by Agent 2.
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <Search className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Tailored Ownership Questions
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Agent 4 verifies the claimant against hidden traits before approving a claim.
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <Bell className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Gated Contact Disclosure
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Finder contact info is disclosed exclusively to the verified owner to arrange
                    handoff.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="w-full py-2.5 px-4 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
          >
            Sign In or Create Account
          </button>
        </div>
      </section>
    </div>
  );
}
