export type PageId =
  | 'home'
  | 'auth'
  | 'report-lost'
  | 'report-found'
  | 'lost-items'
  | 'found-items'
  | 'matches'
  | 'notifications'
  | 'admin';

export const ITEM_CATEGORIES = [
  'Electronics',
  'Wallets & IDs',
  'Keys & Access Cards',
  'Bags & Books',
  'Personal Accessories',
  'Clothing & Eyewear',
  'Other',
] as const;

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'admin';
  department: string;
  phone: string;
  created_at: string;
}

export interface LostItemRecord {
  id: number;
  is_owner: boolean;
  title: string;
  category: string;
  description: string;
  lost_date: string;
  lost_time: string;
  location: string;
  image_url: string;
  ai_analysis: {
    normalized_category?: string;
    primary_colors?: string[];
    brand_or_model?: string;
    distinctive_features?: string[];
    keywords?: string[];
    search_summary?: string;
  };
  status: 'open' | 'matched' | 'returned' | 'flagged';
  reporter_display: string;
  created_at: string;
}

export interface FoundItemRecord {
  id: number;
  is_owner: boolean;
  title: string;
  category: string;
  public_description: string;
  private_details?: string;
  has_hidden_verification_traits: boolean;
  found_date: string;
  found_time: string;
  location: string;
  image_url: string;
  ai_analysis: {
    normalized_category?: string;
    primary_colors?: string[];
    brand_or_model?: string;
    public_safe_summary?: string;
    hidden_identifying_traits?: string[];
    keywords?: string[];
  };
  status: 'open' | 'matched' | 'returned' | 'flagged';
  reporter_display: string;
  created_at: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  hint: string;
}

export interface VerificationRecord {
  id: number;
  questions: VerificationQuestion[];
  answers: string[];
  ai_verdict: string;
  ai_confidence: number;
  ai_explanation: string;
  status: 'pending_answers' | 'approved' | 'denied' | 'handoff_confirmed';
  handoff_note?: string;
}

export interface HandoffContact {
  finder_name: string;
  finder_email: string;
  finder_phone: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  pickup_location: string;
}

export interface MatchRecord {
  id: number;
  overall_score: number;
  text_score: number;
  visual_score: number;
  location_score: number;
  date_score: number;
  category_score: number;
  ai_reasoning: string;
  status: 'pending' | 'verifying' | 'verified' | 'rejected' | 'returned';
  created_at: string;
  can_verify: boolean;
  can_confirm_return: boolean;
  is_involved: boolean;
  lost_item: {
    id: number;
    title: string;
    category: string;
    description: string;
    lost_date: string;
    lost_time: string;
    location: string;
    image_url: string;
    status: string;
    reporter_display: string;
  };
  found_item: {
    id: number;
    title: string;
    category: string;
    public_description: string;
    found_date: string;
    found_time: string;
    location: string;
    image_url: string;
    status: string;
    reporter_display: string;
  };
  verification: VerificationRecord | null;
  handoff_contact: HandoffContact | null;
}

export interface NotificationRecord {
  id: number;
  type: string;
  title: string;
  message: string;
  related_match_id: number | null;
  is_read: number;
  created_at: string;
}

export interface AgentLogRecord {
  id: number;
  agent_name: string;
  action: string;
  summary: string;
  created_at: string;
}

export interface OverviewData {
  stats: {
    lostCount: number;
    foundCount: number;
    matchCount: number;
    returnedCount: number;
  };
  recentLogs: AgentLogRecord[];
}
