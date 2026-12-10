import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, CheckCircle2, ArrowRight, Lock, Loader2 } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { ITEM_CATEGORIES, type PageId, type UserProfile } from '../types';

interface ReportFormPageProps {
  mode: 'lost' | 'found';
  user: UserProfile | null;
  onSubmitted: () => void;
  onNavigate: (page: PageId) => void;
}

export function ReportFormPage({
  mode,
  user,
  onSubmitted,
  onNavigate,
}: ReportFormPageProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('12:00');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    itemTitle: string;
    summary: string;
    keywords: string[];
    hiddenCount?: number;
    matchesFound: number;
  } | null>(null);

  if (!user) {
    return (
      <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">
          Sign in to report {mode === 'lost' ? 'a lost item' : 'a found item'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Reports are linked to your verified account so Agent 4 can notify you privately when a
          match is identified and guide secure ownership verification.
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

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file);
      setImageUrl(uploaded.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'lost') {
        const res = await apiRequest<{
          item: { title: string; ai_analysis: { search_summary?: string; keywords?: string[] } };
          newMatches: unknown[];
        }>('/api/lost-items', {
          method: 'POST',
          body: JSON.stringify({
            title,
            category,
            description,
            lost_date: date,
            lost_time: time,
            location,
            image_url: imageUrl,
          }),
        });
        setResult({
          itemTitle: res.item.title,
          summary: res.item.ai_analysis?.search_summary || 'Lost item indexed by Agent 1.',
          keywords: res.item.ai_analysis?.keywords || [],
          matchesFound: res.newMatches?.length || 0,
        });
      } else {
        const res = await apiRequest<{
          item: {
            title: string;
            ai_analysis: {
              public_safe_summary?: string;
              keywords?: string[];
              hidden_identifying_traits?: string[];
            };
          };
          newMatches: unknown[];
        }>('/api/found-items', {
          method: 'POST',
          body: JSON.stringify({
            title,
            category,
            public_description: description,
            private_details: privateDetails,
            found_date: date,
            found_time: time,
            location,
            image_url: imageUrl,
          }),
        });
        setResult({
          itemTitle: res.item.title,
          summary: res.item.ai_analysis?.public_safe_summary || 'Found item indexed by Agent 2.',
          keywords: res.item.ai_analysis?.keywords || [],
          hiddenCount: res.item.ai_analysis?.hidden_identifying_traits?.length || 0,
          matchesFound: res.newMatches?.length || 0,
        });
      }
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {mode === 'lost' ? 'Lost Item Report Submitted' : 'Found Item Report Submitted'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {mode === 'lost'
                ? 'Agent 1 extracted item attributes and Agent 3 scanned open found records.'
                : 'Agent 2 redacted private identifying traits and Agent 3 scanned open lost records.'}
            </p>
          </div>
        </div>

        <div className="border-t border-b border-slate-200 py-5 space-y-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Item Title</p>
            <p className="text-base font-bold text-slate-900 mt-0.5">{result.itemTitle}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">
              {mode === 'lost' ? 'Agent 1 Structured Summary' : 'Agent 2 Public-Safe Summary'}
            </p>
            <p className="text-sm text-slate-700 mt-0.5">{result.summary}</p>
          </div>
          {typeof result.hiddenCount === 'number' && (
            <p className="text-xs font-medium text-blue-700">
              {result.hiddenCount} hidden identifying traits locked server-side for ownership
              verification.
            </p>
          )}
          {result.keywords.length > 0 && (
            <p className="text-xs text-slate-500">
              Indexed terms: {result.keywords.join(' · ')}
            </p>
          )}
          <div className="pt-2">
            <p className="text-sm font-semibold text-slate-900">
              {result.matchesFound > 0
                ? `Agent 3 discovered ${result.matchesFound} potential match${result.matchesFound > 1 ? 'es' : ''} and Agent 4 dispatched alerts.`
                : 'No immediate match found yet. You will be notified automatically as soon as a matching report arrives.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {result.matchesFound > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              View AI Match Results
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(mode === 'lost' ? 'lost-items' : 'found-items')}
            className="px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            View {mode === 'lost' ? 'Lost Items' : 'Found Items'}
          </button>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setTitle('');
              setDescription('');
              setPrivateDetails('');
              setLocation('');
              setImageUrl('');
            }}
            className="px-4 py-2.5 text-sm font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
          >
            Submit Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6 pb-12">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          {mode === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {mode === 'lost'
            ? 'Upload a reference photo if available and describe when and where you lost the item. Agent 1 and Agent 3 will automatically search found submissions.'
            : 'Provide a general public description and separate private details. Agent 2 withholds private identifiers so only the rightful owner can pass verification.'}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
      >
        {/* Image Uploader */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Item Photo (JPG, PNG, or WebP · Max 5 MB)
          </label>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            {imageUrl ? (
              <div className="w-40 aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                <img
                  src={imageUrl}
                  alt="Uploaded item preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-40 aspect-[4/3] rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                <Upload className="w-5 h-5 mb-1" aria-hidden="true" />
                <span className="text-xs">No image yet</span>
              </div>
            )}

            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {uploading ? 'Uploading...' : imageUrl ? 'Replace Photo' : 'Upload Item Photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={uploading || submitting}
                  className="sr-only"
                />
              </label>
              <p className="text-xs text-slate-500">
                {mode === 'lost'
                  ? 'Agent 1 inspects your photo for colors, brand shapes, and visual features.'
                  : 'Agent 2 extracts visual cues while keeping fine private markings out of public text.'}
              </p>
            </div>
          </div>
        </div>

        {/* Title & Category */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-7">
            <label htmlFor="report-title" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Item Name
            </label>
            <input
              id="report-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                mode === 'lost'
                  ? 'e.g. Matte Navy Wireless Headphones'
                  : 'e.g. Navy Over-Ear Headphones Found in Lecture Hall'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="report-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Date, Time, Location */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-3">
            <label htmlFor="report-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {mode === 'lost' ? 'Date Lost' : 'Date Found'}
            </label>
            <input
              id="report-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="report-time" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Approx. Time
            </label>
            <input
              id="report-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div className="sm:col-span-6">
            <label htmlFor="report-location" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {mode === 'lost' ? 'Location Lost' : 'Location Found'}
            </label>
            <input
              id="report-location"
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Engineering Center, Lecture Hall B"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        </div>

        {/* Public Description */}
        <div>
          <label htmlFor="report-desc" className="block text-xs font-semibold text-slate-700 mb-1.5">
            {mode === 'lost'
              ? 'Item Description & Distinctive Details'
              : 'General Public Description (Visible to everyone)'}
          </label>
          <textarea
            id="report-desc"
            required
            rows={4}
            minLength={10}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              mode === 'lost'
                ? 'Describe color, brand, size, scratches, stickers, or accessories so our Matching Agent can compare accurately.'
                : 'Describe only general exterior appearance (e.g. "Navy wireless headphones left near row 4"). Do NOT include secret contents here.'
            }
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
          />
        </div>

        {/* Private Details (Found Items Only) */}
        {mode === 'found' && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <label htmlFor="report-private" className="text-xs font-semibold text-slate-900">
                Private Identifying Details (Hidden from public — used only by Agent 4)
              </label>
            </div>
            <p className="text-xs text-slate-600">
              List 2–3 details only the true owner would know (e.g. cards inside a wallet,
              lockscreen wallpaper, engraving, sticker inside case, or serial prefix).
            </p>
            <textarea
              id="report-private"
              required
              rows={3}
              minLength={8}
              maxLength={1500}
              value={privateDetails}
              onChange={(e) => setPrivateDetails(e.target.value)}
              placeholder="e.g. Small silver initial 'M' sticker inside the right earcup and a frayed braided USB-C cable in the pouch."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200">
          <p className="text-xs text-slate-500">
            Submitting runs {mode === 'lost' ? 'Agent 1 → Agent 3 → Agent 4' : 'Agent 2 → Agent 3 → Agent 4'} automatically.
          </p>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {submitting
              ? 'Analyzing & Matching...'
              : mode === 'lost'
                ? 'Submit Lost Report'
                : 'Submit Found Report'}
          </button>
        </div>
      </form>
    </div>
  );
}
