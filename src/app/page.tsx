"use client";

import React, { useMemo, useState } from "react";
import ChatPanel from "./ChatPanel";
import { PRECOMPUTED_INSIGHTS, SEED_DOCUMENTS, SYNTHESIZED_INSIGHTS } from "@/lib/demoData";
import { buildOpportunityTable } from "@/lib/biasAndScoring";
import { AnalyzedRow, RawDocument, ValidationStatus } from "@/lib/types";

function BarList({ title, counts, color = "bg-indigo-600" }: { title: string; counts: Record<string, number>; color?: string }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <h3 className="font-semibold text-slate-800 mb-4 text-sm">{title}</h3>
      <div className="space-y-3">
        {entries.map(([label, val]) => (
          <div key={label}>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span className="truncate pr-2 font-medium">{label.replaceAll("_", " ")}</span>
              <span className="font-semibold text-slate-800">{val}</span>
            </div>
            <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
              <div className={`${color} h-2.5 rounded-full`} style={{ width: `${(val / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function countBy(items: Record<string, unknown>[], key: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) {
    const k = String(it[key] || "Unknown");
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

export default function Home() {
  const [tab, setTab] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [rawDocs, setRawDocs] = useState<RawDocument[]>(SEED_DOCUMENTS);
  const [rows, setRows] = useState<AnalyzedRow[]>(PRECOMPUTED_INSIGHTS);
  const [isDemo, setIsDemo] = useState(true);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const [usePlay, setUsePlay] = useState(true);
  const [useAppStore, setUseAppStore] = useState(true);
  const [useReddit, setUseReddit] = useState(true);
  const [youtubeVideoIds, setYoutubeVideoIds] = useState("");
  const [youtubeApiKey, setYoutubeApiKey] = useState("");
  const [uploadedDocs, setUploadedDocs] = useState<RawDocument[]>([]);

  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-4o-mini");
  const [macroContext, setMacroContext] = useState("Repeat customers drive ~84% of Urban Company NTV; ~7.8% household penetration; off-platform disintermediation occurs in repeat trades.");

  const [loadingIngest, setLoadingIngest] = useState(false);
  const [loadingAnalyze, setLoadingAnalyze] = useState(false);
  const [statusMsg, setStatusMsg] = useState("Pre-analyzed demo run loaded. Inspect methodology, synthesis, and AI Evidence Log across Tabs 1–5.");

  const scopedRows = useMemo(() => rows.filter((r) => r.is_core_r90_in_scope), [rows]);
  const opportunities = useMemo(() => buildOpportunityTable(rows), [rows]);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 15);
    const parsed: RawDocument[] = lines.slice(1, 51).map((line, idx) => ({
      doc_id: `csv_${idx}_${Date.now()}`,
      source: "ConsumerForum_CSV",
      channel_type: "Support_Complaint",
      url: "uploaded_csv",
      timestamp: new Date().toISOString().slice(0, 10),
      rating: 2,
      text: line.replace(/^"|"$/g, "").slice(0, 1500),
    }));
    setUploadedDocs(parsed);
    setStatusMsg(`Parsed ${parsed.length} rows from CSV ready for ingestion.`);
  };

  const runLiveIngest = async () => {
    setLoadingIngest(true);
    setStatusMsg("Fetching live public reviews & community discussions...");
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usePlay, useAppStore, useReddit, youtubeVideoIds, youtubeApiKey, uploadedDocs, maxPerChannel: 20 }),
      });
      const data = await res.json();
      setRawDocs(data.docs || []);
      setStatusMsg(`Ingested ${data.rawCount} raw items -> Stratified to ${data.stratifiedCount} items (${(data.logs || []).join(" | ")}).`);
    } catch {
      setStatusMsg("Live ingestion failed; keeping current corpus.");
    } finally {
      setLoadingIngest(false);
    }
  };

  const runLiveAnalyze = async () => {
    setLoadingAnalyze(true);
    setStatusMsg("Running Two-Pass Extraction (Open Coding + Axial Clustering) & Quote Grounding...");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docs: rawDocs, apiKey, model, macroContext }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || "Extraction error.");
      } else {
        setRows(data.rows || []);
        setIsDemo(false);
        setStatusMsg(`Live AI extraction complete for ${(data.rows || []).length} stratified items!`);
      }
    } catch {
      setStatusMsg("Network error during extraction.");
    } finally {
      setLoadingAnalyze(false);
    }
  };

  const updateAudit = (docId: string, status: ValidationStatus) => {
    setRows((prev) => prev.map((r) => (r.doc_id === docId ? { ...r, validation_status: status } : r)));
  };

  const downloadCsv = () => {
    const headers = ["doc_id", "source", "url", "is_core_r90_in_scope", "open_friction_codes", "r90_barrier_theme", "cohort_archetype", "outside_app_substitute", "solvable_customer_side_without_pricing", "supporting_quote", "grounding_score", "validation_status", "audit_notes"];
    const escape = (v: unknown) => `"${String(Array.isArray(v) ? v.join("; ") : (v ?? "")).replace(/"/g, '""')}"`;
    const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => escape((r as unknown as Record<string, unknown>)[h])).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "uc_r90_ai_evidence_log.csv";
    a.click();
  };

  const avgGrounding = rows.length ? Math.round((100 * rows.reduce((s, r) => s + r.grounding_score, 0)) / rows.length) : 0;
  const audited = rows.filter((r) => r.validation_status !== "Pending_Review");
  const auditPrecision = audited.length ? Math.round((100 * audited.filter((r) => r.validation_status === "Verified_Accurate").length) / audited.length) : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="px-2 py-0.5 text-xs font-semibold rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                Urban Company Growth PM
              </span>
              <span className="px-2 py-0.5 text-xs font-medium rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {isDemo ? "Demo Run Loaded" : "Live AI Run"}
              </span>
            </div>
            <h1 className="text-2xl font-bold mt-1.5 tracking-tight">R90 AI Discovery Engine</h1>
            <p className="text-xs text-slate-300 mt-1">
              Metric: 90-Day Cross-Category Repeat Booking (Excl. InstaHelp, Redos, Warranty, Refunds) • Constraint: Customer-Side Only (No Pricing/Discounts/Partner Pay)
            </p>
          </div>
          <div className="text-xs bg-slate-800/80 border border-slate-700 rounded-lg px-3.5 py-2 max-w-md text-slate-200">
            {statusMsg}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-6">
          {[
            ["1. Gather & Stratify", `${rawDocs.length} balanced docs`],
            ["2. Two-Pass Coding", "Open codes -> Themes"],
            ["3. Bias & R90 Math", "Organic 1.5x | Excl. 1"],
            ["4. Insight Synthesis", `${SYNTHESIZED_INSIGHTS.length} causal findings`],
            ["5. Quality Audit", `${avgGrounding}% grounded`],
          ].map(([step, sub]) => (
            <div key={step} className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs">
              <div className="font-semibold text-slate-800">{step}</div>
              <div className="text-slate-500 text-[11px]">{sub}</div>
            </div>
          ))}
        </div>

        <nav className="flex flex-wrap gap-2 mb-6 border-b border-slate-200 pb-3">
          {[
            [1, "1. Workflow, Ingest & Bias Mitigation"],
            [2, "2. Theme Emergence & Cohort Patterns"],
            [3, "3. Synthesized Insights & R90 Scoring"],
            [4, "4. Silent Churn & Outside-App Map"],
            [5, "5. AI Evidence Log & Validation"],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id as 1 | 2 | 3 | 4 | 5)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                tab === id
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === 1 && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h2 className="font-semibold text-slate-900">Step A: Compliant Public Data Ingestion</h2>
                <div className="space-y-2 text-sm text-slate-700">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={usePlay} onChange={(e) => setUsePlay(e.target.checked)} /> Google Play Store (Stratified 1★–5★, com.urbanclap.urbanclap)</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={useAppStore} onChange={(e) => setUseAppStore(e.target.checked)} /> Apple App Store RSS (India, ID 1032480595)</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={useReddit} onChange={(e) => setUseReddit(e.target.checked)} /> Reddit Indian City & Household Subs</label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs" placeholder="YouTube Video IDs (optional)" value={youtubeVideoIds} onChange={(e) => setYoutubeVideoIds(e.target.value)} />
                  <input className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs" type="password" placeholder="YouTube API Key (optional)" value={youtubeApiKey} onChange={(e) => setYoutubeApiKey(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Upload Consumer Forum / Trustpilot CSV (optional)</label>
                  <input type="file" accept=".csv" onChange={handleCsvUpload} className="text-xs text-slate-600" />
                </div>
                <div className="flex gap-3 pt-1">
                  <button onClick={runLiveIngest} disabled={loadingIngest} className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                    {loadingIngest ? "Ingesting..." : "Run Live Ingestion & Stratify"}
                  </button>
                  <button onClick={() => { setRawDocs(SEED_DOCUMENTS); setRows(PRECOMPUTED_INSIGHTS); setIsDemo(true); setStatusMsg("Reset to Pre-Analyzed Demo Run."); }} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200">
                    Reset Demo Run
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h2 className="font-semibold text-slate-900">Step B: Two-Pass AI Extraction & Calibration</h2>
                <div className="grid grid-cols-2 gap-2">
                  <input className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs" type="password" placeholder="OpenAI Key (or Vercel Env)" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                  <input className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model (gpt-4o-mini)" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Shareholder Letter / Macro Context (Calibration)</label>
                  <textarea rows={3} className="w-full border border-slate-300 rounded-lg p-2.5 text-xs" value={macroContext} onChange={(e) => setMacroContext(e.target.value)} />
                </div>
                <button onClick={runLiveAnalyze} disabled={loadingAnalyze} className="w-full px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                  {loadingAnalyze ? "Running Two-Pass Extraction..." : `Run AI Extraction on ${Math.min(rawDocs.length, 20)} Stratified Items`}
                </button>
                <p className="text-[11px] text-slate-500">
                  <b>Bias Controls:</b> (1) Equal rating-star caps stop 1★ review flooding; (2) Organic community posts weighted 1.5× vs 0.55× for support tickets; (3) Positive 4–5★ reviews explicitly mined for silent-churn friction.
                </p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <BarList title={`Stratified Corpus by Source (${rawDocs.length} docs)`} counts={countBy(rawDocs as unknown as Record<string, unknown>[], "source")} />
              <BarList title="Channel Mix (Complaint vs Organic)" counts={countBy(rawDocs as unknown as Record<string, unknown>[], "channel_type")} color="bg-emerald-600" />
            </div>
          </div>
        )}

        {tab === 2 && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900 text-sm mb-1">How Themes Were Identified (Two-Pass Inductive → Axial Clustering)</h2>
              <p className="text-xs text-slate-500 mb-3">
                Pass 1 extracts bottom-up open friction phrases directly from user wording; Pass 2 clusters those recurring codes into MECE R90 barrier themes.
              </p>
              <div className="grid md:grid-cols-3 gap-3 text-xs">
                {scopedRows.slice(0, 6).map((r) => (
                  <div key={r.doc_id} className="border border-slate-100 rounded-lg p-3 bg-slate-50">
                    <div className="text-[11px] text-slate-400 font-mono">{r.doc_id} • {r.source}</div>
                    <div className="mt-1 font-medium text-slate-700">Pass 1 Open Codes:</div>
                    <div className="flex flex-wrap gap-1 my-1">
                      {(r.open_friction_codes || []).map((c) => (
                        <span key={c} className="px-1.5 py-0.5 bg-amber-50 text-amber-800 rounded border border-amber-200 text-[11px]">{c}</span>
                      ))}
                    </div>
                    <div className="text-[11px] text-indigo-700 font-semibold mt-1.5">→ Pass 2 Theme: {r.r90_barrier_theme.replaceAll("_", " ")}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <BarList title="Behavioral Cohort Archetypes" counts={countBy(scopedRows as unknown as Record<string, unknown>[], "cohort_archetype")} color="bg-violet-600" />
              <BarList title="Service Categories Represented" counts={countBy(scopedRows as unknown as Record<string, unknown>[], "service_category")} color="bg-sky-600" />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 uppercase">
                  <tr>
                    <th className="p-3">Category</th>
                    <th className="p-3">Household</th>
                    <th className="p-3">Cohort Archetype</th>
                    <th className="p-3">Post-Booking Expectation</th>
                    <th className="p-3">Why Returned or Not (Own Words)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedRows.map((r) => (
                    <tr key={r.doc_id} className="hover:bg-slate-50">
                      <td className="p-3 font-medium">{r.service_category.replaceAll("_", " ")}</td>
                      <td className="p-3">{r.household_type.replaceAll("_", " ")}</td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">{r.cohort_archetype.replaceAll("_", " ")}</span></td>
                      <td className="p-3 text-slate-600">{r.post_booking_expectation}</td>
                      <td className="p-3 text-slate-700">{r.why_returned_or_not_in_own_words}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 3 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="font-semibold text-slate-900">Synthesized R90 Insights (Contrastive Evidence → Product Direction)</h2>
              <div className="grid md:grid-cols-3 gap-4">
                {SYNTHESIZED_INSIGHTS.map((ins) => (
                  <div key={ins.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-indigo-700 font-semibold mb-1">
                        <span>{ins.id}</span>
                        <span>Evidence: {ins.evidenceIds.join(", ")}</span>
                      </div>
                      <h3 className="font-semibold text-sm text-slate-900 mb-2">{ins.title}</h3>
                      <p className="text-xs text-slate-600 mb-2"><b>Contrast:</b> {ins.contrast}</p>
                    </div>
                    <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-emerald-900">
                      <b>Customer-Side Direction:</b> {ins.customerSideDirection}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900 mb-1">Bias-Adjusted R90 Opportunity Comparator</h2>
              <p className="text-xs text-slate-500 mb-4">
                Formula: <code>Score = Σ (Channel Weight × Silent-Churn Leverage × 90-Day Fit × Solvability_Constraint_Pass × Grounding) × 10</code>
              </p>
              <div className="space-y-3">
                {opportunities.map((o) => {
                  const maxScore = Math.max(1, opportunities[0]?.r90_opportunity_score || 1);
                  return (
                    <div key={o.r90_barrier_theme} className="border border-slate-100 rounded-lg p-3 bg-slate-50/60">
                      <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
                        <span className="font-semibold text-sm text-slate-800">{o.r90_barrier_theme.replaceAll("_", " ")}</span>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-slate-500">Mentions: <b>{o.raw_mentions}</b></span>
                          <span className="text-slate-500">Adj. Share: <b>{o.bias_adjusted_share_pct}%</b></span>
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                            R90 Score: {o.r90_opportunity_score}
                          </span>
                        </div>
                      </div>
                      <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                        <div className="bg-indigo-600 h-2.5 rounded-full" style={{ width: `${(o.r90_opportunity_score / maxScore) * 100}%` }} />
                      </div>
                      <div className="flex gap-4 mt-2 text-[11px] text-slate-500">
                        <span>Top Category: <b>{o.top_affected_category.replaceAll("_", " ")}</b></span>
                        <span>Top Substitute: <b>{o.top_outside_substitute.replaceAll("_", " ")}</b></span>
                        <span>Constraint Pass: <b>{o.customer_side_solvable_pct}%</b></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 4 && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <BarList title="Where Do Customers Turn Outside Urban Company?" counts={countBy(scopedRows as unknown as Record<string, unknown>[], "outside_app_substitute")} color="bg-amber-600" />
              <BarList title="Initial Acquisition Triggers" counts={countBy(scopedRows as unknown as Record<string, unknown>[], "acquisition_trigger")} color="bg-teal-600" />
            </div>
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 uppercase">
                  <tr>
                    <th className="p-3">Cohort</th>
                    <th className="p-3">Decision Trigger & Timing</th>
                    <th className="p-3">Outside Substitute</th>
                    <th className="p-3">Customer-Side Unmet Need</th>
                    <th className="p-3">Verbatim Quote</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedRows.map((r) => (
                    <tr key={r.doc_id} className="hover:bg-slate-50">
                      <td className="p-3 font-medium">{r.cohort_archetype.replaceAll("_", " ")}</td>
                      <td className="p-3 text-slate-600">{r.decision_trigger_and_timing}</td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium">{r.outside_app_substitute.replaceAll("_", " ")}</span></td>
                      <td className="p-3 text-slate-800">{r.unmet_need}</td>
                      <td className="p-3 italic text-slate-600">&ldquo;{r.supporting_quote}&rdquo;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 5 && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Evidence Rows</div><div className="text-2xl font-bold mt-1">{rows.length}</div></div>
              <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Avg Quote Grounding</div><div className="text-2xl font-bold mt-1 text-emerald-700">{avgGrounding}%</div></div>
              <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Flagged (&lt;85% Match)</div><div className="text-2xl font-bold mt-1 text-amber-600">{rows.filter((r) => r.grounding_score < 0.85).length}</div></div>
              <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Human-Audited Precision</div><div className="text-2xl font-bold mt-1 text-indigo-700">{auditPrecision !== null ? `${auditPrecision}%` : "N/A"}</div></div>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-xs text-indigo-950 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <b>Validation Loop:</b> (1) automated check that each quote is a verbatim substring of the source; (2) agreement of the AI&apos;s in-scope call against the human-labeled golden records (below). Audit statuses start as Pending_Review and are set by a human. Click any row&apos;s <i>Inspect Raw Text</i> button to verify AI output against source text.
              </div>
              <button onClick={downloadCsv} className="shrink-0 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800">
                Export AI Evidence Log (CSV)
              </button>
            </div>


            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm text-xs">
              <h3 className="font-semibold text-slate-900 text-sm mb-1">Golden records (human-labeled) vs AI</h3>
              {(() => {
                const m = rows.filter((r) => rawDocs.find((d) => d.doc_id === r.doc_id)?.human_labels?.relevant);
                const ok = m.filter((r) => (rawDocs.find((d) => d.doc_id === r.doc_id)?.human_labels?.relevant === "yes") === r.is_core_r90_in_scope).length;
                return <p className="text-slate-600 mb-2">{m.length ? `AI in-scope call agrees with human "relevant" label on ${ok}/${m.length} golden records (${Math.round((100 * ok) / m.length)}%).` : "Run AI Extraction to compare against the golden labels."}</p>;
              })()}
              <div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-slate-100 uppercase"><tr><th className="p-2">ID</th><th className="p-2">Human: relevant</th><th className="p-2">Human: barrier</th><th className="p-2">Human: rebook on platform</th><th className="p-2">AI: in scope</th><th className="p-2">AI: theme</th></tr></thead><tbody className="divide-y divide-slate-100">
                {rawDocs.filter((d) => d.human_labels).map((d) => { const a = rows.find((r) => r.doc_id === d.doc_id); return (<tr key={d.doc_id}><td className="p-2 font-mono">{d.doc_id.slice(0, 14)}</td><td className="p-2">{d.human_labels?.relevant}</td><td className="p-2">{d.human_labels?.barrier_primary}</td><td className="p-2">{d.human_labels?.rebook_platform}</td><td className="p-2">{a ? (a.is_core_r90_in_scope ? "yes" : "no") : "-"}</td><td className="p-2">{a ? a.r90_barrier_theme.replaceAll("_", " ") : "-"}</td></tr>); })}
              </tbody></table></div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 uppercase">
                  <tr>
                    <th className="p-3">ID / Source</th>
                    <th className="p-3">Scope</th>
                    <th className="p-3">Theme & Open Codes</th>
                    <th className="p-3">Verbatim Quote & Raw Check</th>
                    <th className="p-3">Grounding</th>
                    <th className="p-3">Human Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <React.Fragment key={r.doc_id}>
                      <tr className="hover:bg-slate-50">
                        <td className="p-3">
                          <div className="font-semibold">{r.doc_id}</div>
                          <a href={r.url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">{r.source}</a>
                        </td>
                        <td className="p-3">{r.is_core_r90_in_scope ? "Core R90" : "Excluded"}</td>
                        <td className="p-3">
                          <div className="font-medium">{r.r90_barrier_theme.replaceAll("_", " ")}</div>
                          <div className="text-[11px] text-slate-500">{(r.open_friction_codes || []).join(" • ")}</div>
                          {r.audit_notes && <div className="text-[11px] text-amber-700 mt-0.5">{r.audit_notes}</div>}
                        </td>
                        <td className="p-3 max-w-xs">
                          <div className="italic text-slate-700">&ldquo;{r.supporting_quote}&rdquo;</div>
                          <button
                            onClick={() => setExpandedRow(expandedRow === r.doc_id ? null : r.doc_id)}
                            className="text-[11px] text-indigo-600 underline mt-1"
                          >
                            {expandedRow === r.doc_id ? "Hide Raw Text" : "Inspect Raw Text"}
                          </button>
                        </td>
                        <td className="p-3 font-semibold">{Math.round(r.grounding_score * 100)}%</td>
                        <td className="p-3">
                          <select
                            value={r.validation_status}
                            onChange={(e) => updateAudit(r.doc_id, e.target.value as ValidationStatus)}
                            className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                          >
                            <option value="Pending_Review">Pending_Review</option>
                            <option value="Verified_Accurate">Verified_Accurate</option>
                            <option value="Wrong_Theme">Wrong_Theme</option>
                            <option value="Hallucinated_Quote">Hallucinated_Quote</option>
                          </select>
                        </td>
                      </tr>
                      {expandedRow === r.doc_id && (
                        <tr className="bg-slate-50">
                          <td colSpan={6} className="p-3 text-xs text-slate-700 border-t border-slate-200">
                            <b>Full Raw Source Text:</b> {r.raw_text}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <ChatPanel docs={rawDocs} rows={rows} />
      </main>
    </div>
  );
}
