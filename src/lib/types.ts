export type SourceType = "PlayStore" | "AppStore" | "Reddit" | "YouTube" | "ConsumerForum_CSV";
export type ChannelType = "Support_Complaint" | "App_Review" | "Organic_Community";
export type ValidationStatus = "Pending_Review" | "Verified_Accurate" | "Wrong_Theme" | "Hallucinated_Quote";

export interface RawDocument {
  doc_id: string;
  source: SourceType;
  channel_type: ChannelType;
  url: string;
  timestamp: string;
  rating: number | null;
  text: string;
  city_hint?: string;
  human_labels?: Record<string, string>;
  holdout?: string;
}

export interface AnalyzedRow {
  doc_id: string;
  raw_text: string;
  is_core_r90_in_scope: boolean;
  service_category: string;
  city_tier: string;
  household_type: string;
  acquisition_trigger: string;
  cohort_archetype: string;
  open_friction_codes: string[];
  post_booking_expectation: string;
  decision_trigger_and_timing: string;
  outside_app_substitute: string;
  r90_barrier_theme: string;
  why_returned_or_not_in_own_words: string;
  unmet_need: string;
  solvable_customer_side_without_pricing: boolean;
  supporting_quote: string;
  confidence: number;
  source: SourceType;
  channel_type: ChannelType;
  rating: number | null;
  url: string;
  timestamp: string;
  grounding_score: number;
  validation_status: ValidationStatus;
  audit_notes?: string;
}

export interface OpportunityRow {
  r90_barrier_theme: string;
  raw_mentions: number;
  bias_adjusted_share_pct: number;
  customer_side_solvable_pct: number;
  top_affected_category: string;
  top_outside_substitute: string;
  r90_opportunity_score: number;
  avg_grounding: number;
}
