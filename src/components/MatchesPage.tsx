import { useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Loader2,
  Lock,
  Mail,
  Phone,
  MapPin,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ItemImage } from './ItemImage';
import type { MatchRecord, PageId, UserProfile, VerificationRecord } from '../types';

interface MatchesPageProps {
  matches: MatchRecord[];
  loading: boolean;
  user: UserProfile | null;
  highlightedMatchId: number | null;
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

function matchStatusMeta(status: MatchRecord['status']) {
  switch (status) {
    case 'verified':
      return { label: 'Ownership Verified', color: 'text-emerald-700' };
    case 'returned':
      return { label: 'Item Returned', color: 'text-emerald-800' };
    case 'verifying':
      return { label: 'Verification In Progress', color: 'text-blue-700' };
    case 'rejected':
      return { label: 'Verification Not Confirmed', color: 'text-red-700' };
    default:
      return { label: 'Pending Ownership Verification', color: 'text-amber-700' };
  }
}

export function MatchesPage({
  matches,
  loading,
  user,
  highlightedMatchId,
  onRefresh,
  onNavigate,
}: MatchesPageProps) {
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [activeMatchId, setActiveMatchId] = useState<number | null>(highlightedMatchId);
  const [startingVerifId, setStartingVerifId] = useState<number | null>(null);
  const [submittingVerifId, setSubmittingVerifId] = useState<number | null>(null);
  const [confirmingReturnId, setConfirmingReturnId] = useState<number | null>(null);
  const [localVerifMap, setLocalVerifMap] = useState<Record<number, VerificationRecord>>({});
  const [answersMap, setAnswersMap] = useState<Record<number, string[]>>({});
  const [handoffNotes, setHandoffNotes] = useState<Record<number, string>>({});
  const [actionError, setActionError] = useState<Record<number, string>>({});

  async function handleRunScan() {
    if (!user) {
      onNavigate('auth');
      return;
    }
    setScanning(true);
    setScanError(null);
    setScanMessage(null);
    try {
      const res = await apiRequest<{ evaluated: number; created: number }>('/api/matches/run', {
        method: 'POST',
      });
      await onRefresh();
      setScanMessage(
        res.evaluated === 0
          ? 'All open lost and found pairs have already been evaluated by Agent 3.'
          : `Agent 3 evaluated ${res.evaluated} pair${res.evaluated > 1 ? 's' : ''} and identified ${res.created} new candidate match${res.created === 1 ? '' : 'es'}.`
      );
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Matching scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleStartVerification(matchId: number) {
    setActionError((prev) => ({ ...prev, [matchId]: '' }));
    setStartingVerifId(matchId);
    setActiveMatchId(matchId);
    try {
      const res = await apiRequest<{ verification: VerificationRecord }>(
        `/api/matches/${matchId}/verify/start`,
        { method: 'POST' }
      );
      setLocalVerifMap((prev) => ({ ...prev, [matchId]: res.verification }));
      setAnswersMap((prev) => ({
        ...prev,
        [matchId]:
          res.verification.answers.length > 0
            ? res.verification.answers
            : res.verification.questions.map(() => ''),
      }));
      await onRefresh();
    } catch (err) {
      setActionError((prev) => ({
        ...prev,
        [matchId]: err instanceof Error ? err.message : 'Could not start verification.',
      }));
    } finally {
      setStartingVerifId(null);
    }
  }

  async function handleSubmitAnswers(matchId: number) {
    const answers = answersMap[matchId] || [];
    if (answers.some((a) => a.trim().length < 2)) {
      setActionError((prev) => ({
        ...prev,
        [matchId]: 'Please provide a specific answer to every verification question.',
      }));
      return;
    }
    setActionError((prev) => ({ ...prev, [matchId]: '' }));
    setSubmittingVerifId(matchId);
    try {
      const res = await apiRequest<{ verification: VerificationRecord }>(
        `/api/matches/${matchId}/verify/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setLocalVerifMap((prev) => ({ ...prev, [matchId]: res.verification }));
      await onRefresh();
    } catch (err) {
      setActionError((prev) => ({
        ...prev,
        [matchId]: err instanceof Error ? err.message : 'Could not evaluate answers.',
      }));
    } finally {
      setSubmittingVerifId(null);
    }
  }

  async function handleConfirmReturn(matchId: number) {
    setActionError((prev) => ({ ...prev, [matchId]: '' }));
    setConfirmingReturnId(matchId);
    try {
      await apiRequest(`/api/matches/${matchId}/confirm-return`, {
        method: 'POST',
        body: JSON.stringify({
          handoff_note:
            handoffNotes[matchId]?.trim() || 'Item returned and verified at campus service desk.',
        }),
      });
      await onRefresh();
    } catch (err) {
      setActionError((prev) => ({
        ...prev,
        [matchId]: err instanceof Error ? err.message : 'Could not record return.',
      }));
    } finally {
      setConfirmingReturnId(null);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Match Results &amp; Verification</h1>
          <p className="text-sm text-slate-600 mt-1">
            Candidate pairings scored by Agent 3 across image, text, location, category, and date.
            Ownership is confirmed exclusively through Agent 4 verification questions.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunScan}
          disabled={scanning}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} aria-hidden="true" />
          {scanning ? 'Scanning Open Pairs...' : 'Run AI Matching Scan'}
        </button>
      </div>

      {scanMessage && (
        <p className="text-sm font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
          {scanMessage}
        </p>
      )}
      {scanError && (
        <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {scanError}
        </p>
      )}

      {loading ? (
        <div className="space-y-6">
          {[1, 2].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-xl p-6 animate-pulse h-64" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900">No candidate matches yet</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Submit a lost or found report, or run an AI Matching Scan to compare open submissions.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {matches.map((match) => {
            const st = matchStatusMeta(match.status);
            const verif = localVerifMap[match.id] || match.verification;
            const isExpanded =
              activeMatchId === match.id ||
              highlightedMatchId === match.id ||
              Boolean(verif) ||
              Boolean(match.handoff_contact);

            return (
              <section
                key={match.id}
                className={`bg-white border rounded-xl overflow-hidden ${
                  highlightedMatchId === match.id
                    ? 'border-blue-500 ring-1 ring-blue-500/20'
                    : 'border-slate-200'
                }`}
              >
                {/* Top Match Bar */}
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      Match #{match.id}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className={`font-semibold ${st.color}`}>{st.label}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 font-mono tabular-nums">
                      {match.created_at.replace('T', ' ').slice(0, 16)}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-xs text-slate-500">Match Confidence</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-blue-700">
                      {match.overall_score}%
                    </span>
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {/* Side-by-side Lost vs Found Comparison */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Lost Item Side */}
                    <div className="flex flex-col sm:flex-row gap-4">
                      <div className="w-full sm:w-36 shrink-0 rounded-lg overflow-hidden border border-slate-200">
                        <ItemImage
                          src={match.lost_item.image_url}
                          alt={match.lost_item.title}
                          aspectClass="aspect-[4/3]"
                        />
                      </div>
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-xs font-semibold text-slate-500">
                          Lost Report #{match.lost_item.id} · {match.lost_item.category}
                        </p>
                        <h2 className="text-base font-bold text-slate-900 leading-snug">
                          {match.lost_item.title}
                        </h2>
                        <p className="text-sm text-slate-600 line-clamp-3">
                          {match.lost_item.description}
                        </p>
                        <p className="text-xs text-slate-500 pt-1">
                          {match.lost_item.location} ·{' '}
                          <span className="font-mono tabular-nums">{match.lost_item.lost_date}</span>{' '}
                          · Reporter: {match.lost_item.reporter_display}
                        </p>
                      </div>
                    </div>

                    {/* Found Item Side */}
                    <div className="flex flex-col sm:flex-row gap-4 lg:border-l lg:border-slate-200 lg:pl-6">
                      <div className="w-full sm:w-36 shrink-0 rounded-lg overflow-hidden border border-slate-200">
                        <ItemImage
                          src={match.found_item.image_url}
                          alt={match.found_item.title}
                          aspectClass="aspect-[4/3]"
                        />
                      </div>
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-xs font-semibold text-blue-700">
                          Found Submission #{match.found_item.id} · {match.found_item.category}
                        </p>
                        <h2 className="text-base font-bold text-slate-900 leading-snug">
                          {match.found_item.title}
                        </h2>
                        <p className="text-sm text-slate-600 line-clamp-3">
                          {match.found_item.public_description}
                        </p>
                        <p className="text-xs text-slate-500 pt-1">
                          {match.found_item.location} ·{' '}
                          <span className="font-mono tabular-nums">{match.found_item.found_date}</span>{' '}
                          · Finder: {match.found_item.reporter_display}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Agent 3 Scoring Breakdown */}
                  <div className="border-t border-slate-200 pt-5 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                      {[
                        { label: 'Visual Similarity', val: match.visual_score },
                        { label: 'Text Semantics', val: match.text_score },
                        { label: 'Location Proximity', val: match.location_score },
                        { label: 'Date Alignment', val: match.date_score },
                        { label: 'Category Match', val: match.category_score },
                      ].map((metric) => (
                        <div key={metric.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-600">{metric.label}</span>
                            <span className="font-mono font-semibold tabular-nums text-slate-900">
                              {metric.val}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-700 rounded-full"
                              style={{ width: `${metric.val}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">Agent 3 Analysis: </span>
                      {match.ai_reasoning}
                    </p>
                  </div>

                  {/* Agent 4 Ownership Verification & Return Coordination */}
                  <div className="border-t border-slate-200 pt-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        <h3 className="text-sm font-bold text-slate-900">
                          Agent 4 Ownership Verification &amp; Return Coordination
                        </h3>
                      </div>

                      {match.can_verify && !verif && (
                        <button
                          type="button"
                          onClick={() => handleStartVerification(match.id)}
                          disabled={startingVerifId === match.id}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {startingVerifId === match.id && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          )}
                          {startingVerifId === match.id
                            ? 'Generating Questions...'
                            : 'Start Ownership Verification'}
                        </button>
                      )}

                      {!match.can_verify && match.status === 'pending' && (
                        <span className="text-xs text-slate-500 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          {user
                            ? 'Only the lost-item reporter can answer ownership questions'
                            : 'Sign in as the lost-item reporter to verify ownership'}
                        </span>
                      )}
                    </div>

                    {actionError[match.id] && (
                      <p role="alert" className="text-sm font-medium text-red-700">
                        {actionError[match.id]}
                      </p>
                    )}

                    {/* Verification Question Form */}
                    {isExpanded &&
                      verif &&
                      verif.status === 'pending_answers' &&
                      match.can_verify && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-4">
                          <p className="text-xs text-slate-600">
                            Answer these 3 tailored questions based on non-public details of the
                            found item. Agent 4 evaluates your responses without revealing private
                            records publicly.
                          </p>

                          <div className="space-y-4">
                            {verif.questions.map((q, idx) => (
                              <div key={q.id || idx} className="space-y-1.5">
                                <label
                                  htmlFor={`match-${match.id}-q-${idx}`}
                                  className="block text-sm font-semibold text-slate-900"
                                >
                                  {idx + 1}. {q.question}
                                </label>
                                {q.hint && (
                                  <p className="text-xs text-slate-500">Guidance: {q.hint}</p>
                                )}
                                <input
                                  id={`match-${match.id}-q-${idx}`}
                                  type="text"
                                  value={(answersMap[match.id] || [])[idx] || ''}
                                  onChange={(e) => {
                                    const next = [
                                      ...(answersMap[match.id] ||
                                        verif.questions.map(() => '')),
                                    ];
                                    next[idx] = e.target.value;
                                    setAnswersMap((prev) => ({ ...prev, [match.id]: next }));
                                  }}
                                  placeholder="Enter your answer..."
                                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                                />
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-end pt-2">
                            <button
                              type="button"
                              onClick={() => handleSubmitAnswers(match.id)}
                              disabled={submittingVerifId === match.id}
                              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                            >
                              {submittingVerifId === match.id && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              )}
                              {submittingVerifId === match.id
                                ? 'Evaluating Answers...'
                                : 'Submit Verification Answers'}
                            </button>
                          </div>
                        </div>
                      )}

                    {/* Verification Result Summary */}
                    {verif && verif.status !== 'pending_answers' && (
                      <div
                        className={`rounded-lg p-4 border space-y-2 ${
                          verif.ai_verdict === 'approved'
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-red-50/70 border-red-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            {verif.ai_verdict === 'approved' ? (
                              <CheckCircle2
                                className="w-4 h-4 text-emerald-700"
                                aria-hidden="true"
                              />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-700" aria-hidden="true" />
                            )}
                            <span
                              className={`text-sm font-bold ${
                                verif.ai_verdict === 'approved'
                                  ? 'text-emerald-900'
                                  : 'text-red-900'
                              }`}
                            >
                              {verif.ai_verdict === 'approved'
                                ? 'Ownership Confirmed by Agent 4'
                                : 'Ownership Could Not Be Verified'}
                            </span>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">
                            Verification confidence: {verif.ai_confidence}%
                          </span>
                        </div>
                        <p className="text-sm text-slate-700">{verif.ai_explanation}</p>
                        {verif.handoff_note && (
                          <p className="text-xs font-medium text-emerald-800 pt-1">
                            Handoff note: {verif.handoff_note}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Unlocked Return Coordination (Only visible after verification passes!) */}
                    {match.handoff_contact && (
                      <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-5 space-y-4">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            Return Coordination Unlocked
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Contact details are shared solely between the verified owner and finder
                            to complete a safe handoff.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                          <div className="space-y-1">
                            <p className="font-semibold text-slate-900">
                              Finder / Desk Holder: {match.handoff_contact.finder_name}
                            </p>
                            <p className="text-slate-700 flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                              {match.handoff_contact.finder_email}
                            </p>
                            <p className="text-slate-700 flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                              {match.handoff_contact.finder_phone}
                            </p>
                          </div>

                          <div className="space-y-1">
                            <p className="font-semibold text-slate-900">
                              Verified Owner: {match.handoff_contact.owner_name}
                            </p>
                            <p className="text-slate-700 flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                              {match.handoff_contact.owner_email}
                            </p>
                            <p className="text-slate-700 flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                              Pickup Reference: {match.handoff_contact.pickup_location}
                            </p>
                          </div>
                        </div>

                        {match.can_confirm_return && match.status === 'verified' && (
                          <div className="pt-3 border-t border-blue-200/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                            <input
                              type="text"
                              value={handoffNotes[match.id] || ''}
                              onChange={(e) =>
                                setHandoffNotes((prev) => ({
                                  ...prev,
                                  [match.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional handoff note (e.g. Picked up at Library Front Desk)"
                              className="flex-1 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleConfirmReturn(match.id)}
                              disabled={confirmingReturnId === match.id}
                              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {confirmingReturnId === match.id
                                ? 'Recording Return...'
                                : 'Confirm Item Returned'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
