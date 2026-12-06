import { AnalyzedRow, ChannelType, OpportunityRow, RawDocument } from "./types";

export const CHANNEL_WEIGHTS: Record<ChannelType, number> = {
  Organic_Community: 1.5,
  App_Review: 1.0,
  Support_Complaint: 0.55,
};

export const COHORT_R90_LEVERAGE: Record<string, number> = {
  Satisfied_One_And_Done: 1.4,
  Offline_Disintermediated: 1.35,
  Local_Alternative_Switcher: 1.25,
  Single_Category_Repeater: 1.2,
  Quality_Trust_Churner: 0.9,
  Multi_Category_Repeater: 0.5,
  Excluded_InstaHelp_Or_Warranty: 0.0,
};

export const THEME_90D_FIT: Record<string, number> = {
  Single_Category_Mental_Box: 1.35,
  Post_Booking_Uncertainty_No_Care: 1.3,
  Offline_Disintermediation_Trust: 1.25,
  Local_Speed_And_WhatsApp_Default: 1.15,
  Booking_Discovery_Cognitive_Load: 1.1,
  Episodic_Long_Cycle_Trigger: 1.05,
  Quality_Variance_Trust_Rupture: 0.95,
  Price_Sensitivity_Outside_Scope: 0.0,
  No_Barrier_Strong_Habit: 0.0,
};

export function stratifyDocuments(docs: RawDocument[], maxPerChannel = 20): RawDocument[] {
  const selected: RawDocument[] = [];
  const seen = new Set<string>();

  for (const src of ["PlayStore", "AppStore"] as const) {
    const sub = docs.filter((d) => d.source === src);
    const perStar = Math.max(2, Math.floor(maxPerChannel / 5));
    for (const star of [1, 2, 3, 4, 5]) {
      const bucket = sub.filter((d) => d.rating === star).slice(0, perStar);
      for (const b of bucket) {
        if (!seen.has(b.doc_id)) {
          seen.add(b.doc_id);
          selected.push(b);
        }
      }
    }
  }

  for (const ch of ["Organic_Community", "Support_Complaint"] as const) {
    const sub = docs
      .filter((d) => d.channel_type === ch && d.source !== "PlayStore" && d.source !== "AppStore")
      .slice(0, maxPerChannel);
    for (const item of sub) {
      if (!seen.has(item.doc_id)) {
        seen.add(item.doc_id);
        selected.push(item);
      }
    }
  }

  return selected;
}

export function verifyQuoteGrounded(quote: string, rawText: string): number {
  const qClean = quote.trim().toLowerCase().replace(/\s+/g, " ");
  const tClean = rawText.trim().toLowerCase().replace(/\s+/g, " ");
  if (!qClean) return 0;
  if (tClean.includes(qClean)) return 1;
  const qWords = new Set(qClean.split(" "));
  const tWords = new Set(tClean.split(" "));
  let hits = 0;
  qWords.forEach((w) => {
    if (tWords.has(w)) hits++;
  });
  return qWords.size ? Number((hits / qWords.size).toFixed(2)) : 0;
}

function mode(arr: string[]): string {
  const counts: Record<string, number> = {};
  for (const v of arr) counts[v] = (counts[v] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "Unknown";
}

export function buildOpportunityTable(rows: AnalyzedRow[]): OpportunityRow[] {
  const scoped = rows.filter((r) => r.is_core_r90_in_scope);
  if (!scoped.length) return [];

  const totalChannelWeight =
    scoped.reduce((acc, r) => acc + (CHANNEL_WEIGHTS[r.channel_type] || 1.0), 0) || 1.0;

  const grouped: Record<string, AnalyzedRow[]> = {};
  for (const r of scoped) {
    if (!grouped[r.r90_barrier_theme]) grouped[r.r90_barrier_theme] = [];
    grouped[r.r90_barrier_theme].push(r);
  }

  return Object.entries(grouped)
    .map(([theme, grp]) => {
      const cwSum = grp.reduce((s, r) => s + (CHANNEL_WEIGHTS[r.channel_type] || 1.0), 0);
      const solvablePct =
        (100 * grp.filter((r) => r.solvable_customer_side_without_pricing).length) / grp.length;
      const adjScore = grp.reduce((s, r) => {
        const cw = CHANNEL_WEIGHTS[r.channel_type] || 1.0;
        const kw = COHORT_R90_LEVERAGE[r.cohort_archetype] ?? 1.0;
        const tf = THEME_90D_FIT[r.r90_barrier_theme] ?? 1.0;
        const pass = r.solvable_customer_side_without_pricing ? 1.0 : 0.0;
        return s + cw * kw * tf * pass * Math.max(r.grounding_score, 0.5);
      }, 0);
      const avgG = grp.reduce((s, r) => s + r.grounding_score, 0) / grp.length;

      return {
        r90_barrier_theme: theme,
        raw_mentions: grp.length,
        bias_adjusted_share_pct: Number(((100 * cwSum) / totalChannelWeight).toFixed(1)),
        customer_side_solvable_pct: Number(solvablePct.toFixed(1)),
        top_affected_category: mode(grp.map((g) => g.service_category)),
        top_outside_substitute: mode(grp.map((g) => g.outside_app_substitute)),
        r90_opportunity_score: Number((adjScore * 10).toFixed(1)),
        avg_grounding: Number(avgG.toFixed(2)),
      };
    })
    .sort((a, b) => b.r90_opportunity_score - a.r90_opportunity_score);
}
