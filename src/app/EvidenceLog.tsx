"use client";

import React, { useState } from "react";
import { EVAL_CASES } from "@/lib/evals";
import groqRun from "@/data/eval_results.json";
import claudeRun1 from "@/data/eval_results_claude_run1.json";
import claudeRun2 from "@/data/eval_results_claude_run2.json";

type Res = { id: string; type: string; question: string; answer?: string; checks?: { name: string; pass: boolean; detail: string }[]; pass?: boolean; error?: string };

const Sec = ({ n, title, children }: { n: string; title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-[var(--line)] bg-white p-6">
    <div className="flex items-baseline gap-3"><span className="display text-2xl text-[var(--accent)]">{n}</span><h2 className="text-lg font-semibold">{title}</h2></div>
    <div className="mt-4 text-sm leading-relaxed">{children}</div>
  </section>
);
const Th = ({ c }: { c: string[] }) => <thead className="bg-[var(--bg)] text-left text-xs uppercase tracking-wide text-[var(--mute)]"><tr>{c.map((x) => <th key={x} className="p-2.5">{x}</th>)}</tr></thead>;
const Tbl = ({ head, rows }: { head: string[]; rows: string[][] }) => (
  <div className="overflow-x-auto rounded-xl border border-[var(--line)]"><table className="w-full text-xs"><Th c={head} /><tbody className="divide-y divide-[var(--line)] align-top">{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`p-2.5 ${j === 0 ? "font-medium" : ""}`}>{c}</td>)}</tr>)}</tbody></table></div>
);

const WORKFLOW: [string, string, string][] = [
  ["1 Collect", "Public posts only: App Store feed, Play Store (google-play-scraper), Reddit archive. De-duplicated by id and text hash.", "2,416 collected → 2,202 kept"],
  ["2 Clean & balance", "Short posts are kept in the counts (happy one-liners) but not sent to the LLM. Star mix reported per store.", "1,810 classifiable, 392 short"],
  ["3 Label", "Each post is labelled against a fixed 15-field codebook; the label must include an exact quote from the post.", "1,805 valid, 5 failed (0.3%)"],
  ["4 Validate", "Quote must be a substring of the post; relevant=no forces other fields to unclear; checked against a 20-post golden set.", "Cross-model agreement measured"],
  ["5 Analyse", "Code computes counts, shares and 95% ranges; compares incident vs routine, category, did-not-rebook.", "1,082 first-hand posts"],
  ["6 Answer", "Chat retrieves the 8 closest posts and sees code-computed stats; must cite ids and refuse what the data cannot show.", "Checked by 12 live evals"],
];

const DECISIONS: string[][] = [
  ["Public data only; no UC login pages or app scraping", "Legal and ethical safe; the evaluators can reproduce it", "Customers who left silently are invisible, so leakage is a lower bound"],
  ["Skip Trustpilot and MouthShut", "Their robots rules forbid automated collection", "Fewer sources; manual paste kept optional"],
  ["Keep short posts in the counts", "Dropping them would inflate the negative skew (happy one-liners are short)", "Short posts are not classified, so they add no label detail"],
  ["Fixed codebook for themes, not free clustering", "Stable, countable, comparable across runs and models", "Cannot surface a theme nobody anticipated; unmet needs are free text to partly cover this"],
  ["Numbers computed by code, never by the model", "A model writing percentages is the main hallucination risk", "Chat can only quote figures that exist in the stats block"],
  ["Quote-or-fail labelling (exact substring, max 25 words)", "Makes every label auditable against the source", "5 of 1,810 labels rejected and counted, not hidden"],
  ["Claude for the full 1,810-post label run; Groq for new scans", "On 45 test rows the free Groq model matched Claude 90% on relevance but only 49% on category, and failed validation on 13%", "Two models disagree on about a third of rebooking labels, so those fields get wide ranges"],
  ["20-post golden set with 8 frozen as hold-out", "Prompt tuning used only the other 12 so hold-out numbers are less optimistic", "n=20: each post moves a score by 5 points"],
  ["Report the Play Store sample bias (about 13x too many 1-star)", "Measured against the app's published ratings, not assumed", "Published ratings are lifetime; our sample covers 10 days"],
  ["Refuse 90-day repeat and churn-rate questions", "The posts carry no booking dates, so timing cannot be measured", "The headline R90 metric is not directly measurable from this data"],
  ["Customer-side ideas only, no discounts or pricing", "Project constraint; chat is instructed and tested not to recommend them", "Price is still reported as a barrier, as a finding"],
  ["Replaced hand-written demo posts with the real labelled dataset", "Pre-filled 'human audit' results would have been fabricated evidence", "None; the app now shows only measured data"],
  ["Groq (gpt-oss-120b) for the chatbot; key held server-side only", "Free tier, fast, OpenAI-compatible; the repo is public so no key is committed", "Free-tier limits (about 8,000 tokens/minute)"],
  ["Ran the first chatbot evaluation with Claude, then a separate Groq run", "The free Groq daily token cap blocked the first full run; Claude answered the same prompts so the checks could be documented", "Not the production model, so it does not prove the Groq bot passes; the LLM-judge check was skipped. Run 1 found a real stats gap, fixed before run 2"],
  ["Three simple tabs plus this log", "Evaluators see: ask, read the verdict, see the method and tests", "Fewer controls than the earlier dashboard"],
];

export default function EvidenceLog() {
  type Run = { runAt: string | null; model: string; results: Res[] };
  const RUNS: [string, string, Run][] = [
    ["c1", "Claude run 1 (initial)", claudeRun1 as unknown as Run],
    ["c2", "Claude run 2 (after fixes)", claudeRun2 as unknown as Run],
    ["g", "Groq run (the live bot)", groqRun as unknown as Run],
  ].filter((r) => (r[2] as Run).results.length > 0) as [string, string, Run][];
  const [sel, setSel] = useState(RUNS.length ? RUNS[RUNS.length - 1][0] : "");
  const rec = RUNS.find((r) => r[0] === sel)?.[2] ?? { runAt: null, model: "", results: [] };
  const [res, setRes] = useState<Res[]>(rec.results);
  const [live, setLive] = useState(false);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  async function run() {
    setRunning(true); setLive(true); setSel(""); setRes([]);
    for (const c of EVAL_CASES) {
      try {
        const r = await fetch("/api/eval", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: c.id }) });
        const j = await r.json();
        setRes((p) => [...p, r.ok ? j : { id: c.id, type: c.type, question: c.question, error: j.error || "Failed" }]);
      } catch { setRes((p) => [...p, { id: c.id, type: c.type, question: c.question, error: "Request failed" }]); }
    }
    setRunning(false);
  }
  const passed = res.filter((r) => r.pass).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 py-10">
      <header>
        <p className="text-xs uppercase tracking-[0.18em] text-[var(--accent)]">AI Evidence Log</p>
        <h1 className="display mt-2 text-3xl leading-tight">How the data was gathered, how themes and insights were made, and how every answer is checked.</h1>
        <p className="mt-3 text-sm text-[var(--mute)]">Every number on this page is either measured or marked as a limit. Nothing is pre-filled.</p>
      </header>

      <Sec n="1" title="Workflow: from public posts to a cited answer">
        <ol className="space-y-2.5">
          {WORKFLOW.map(([t, d, m]) => (
            <li key={t} className="grid gap-1 rounded-xl border border-[var(--line)] p-3 md:grid-cols-[130px_1fr_190px] md:gap-4">
              <b>{t}</b><span>{d}</span><span className="text-xs text-[var(--accent)]">{m}</span>
            </li>))}
        </ol>
        <p className="mt-3 text-xs text-[var(--mute)]">Sources kept: App Store 494, Play Store 415, Reddit 1,293. Time windows: App Store 16 Oct–28 Nov 2026, Play Store 25 Nov–5 Dec 2026, Reddit Mar 2021–Oct 2026. The &quot;Collect at scale&quot; tab re-runs steps 1, 3 and 4 on fresh posts.</p>
      </Sec>

      <Sec n="2" title="How themes are identified">
        <ul className="list-disc space-y-2 pl-5">
          <li>A <b>fixed codebook</b> of 15 fields (reviewer type, trigger event, service, rebooking on platform, primary barrier, off-app alternative, repeat trigger, unmet need and more) was drafted after reading a sample of posts.</li>
          <li>Each post gets one <b>primary barrier</b>: price, quality, no-show or delay, trust or safety, support or refund, app hassle, provider changes, or none.</li>
          <li>Themes are <b>counted, not guessed</b>: share of relevant posts, share of those who did not rebook, and a 95% range. A theme with fewer than about 10 posts is flagged &quot;low n&quot;.</li>
          <li><b>Honest limit:</b> this is deductive, so it can miss a theme the codebook did not anticipate. The free-text <i>unmet need</i> field, grouped by keyword, is the check for that.</li>
        </ul>
      </Sec>

      <Sec n="3" title="How insights are generated">
        <ul className="list-disc space-y-2 pl-5">
          <li><b>Comparison, not description.</b> The same barrier is compared across groups: incident vs routine posts, cleaning vs AC vs salon, did-not-rebook vs all.</li>
          <li><b>Lower bounds, never estimates,</b> for leakage: 13.7% name an off-app alternative, 34% among those who did not rebook; only 0.5% hired the same professional again directly.</li>
          <li><b>Bias is shown next to the finding.</b> After matching the Play Store star mix to published ratings, each barrier falls from 8–10% to 1–2% of reviews and price moves to first, though counts are small. So rankings are tentative.</li>
          <li><b>Association only.</b> Posts show what people say, not what caused them to leave. Directions in the Analysis tab are hypotheses to test.</li>
        </ul>
      </Sec>

      <Sec n="4" title="How the labels were validated">
        <Tbl head={["Field", "Agreement, all 20", "Hold-out 8", "Read as"]} rows={[
          ["relevant", "80% (kappa 0.56)", "88%", "Usable"],
          ["reviewer_type", "90% (kappa 0.71)", "75%", "Usable"],
          ["barrier_primary", "85% (kappa 0.80)", "100%", "Strong; used for the headline findings"],
          ["rebook_platform", "65% (kappa 0.42)", "75%", "Weak; reported with wide ranges"],
          ["rebook_evidence", "75% (kappa 0.34)", "38%", "Weak; do not lean on it"],
          ["trigger_event", "60% (kappa 0.23)", "62%", "Weak"],
        ]} />
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li><b>Cross-model check.</b> On 123 overlapping posts, Groq and Claude agreed 79% on relevance, 72% on barrier, 67% on rebooking, 61% on service category. Two strong models disagree on about a third of the rebooking and service labels.</li>
          <li><b>Quote check.</b> Every label must carry an exact quote; 5 of 1,810 failed and are counted.</li>
          <li><b>Golden set caveat.</b> Only <code>relevant</code> was hand-labelled. The other 13 fields were AI-drafted and reviewed by the owner with 0 of 260 cells changed, so this compares two AI systems and is indicative, not independent accuracy. An independent human pass on the hold-out is the next step.</li>
        </ul>
        <h3 className="mt-5 font-semibold">Corrections log: AI output that was rejected</h3>
        <div className="mt-2"><Tbl head={["#", "What went wrong", "Fix and effect"]} rows={[
          ["C1", "First prompt marked clear first-hand reviews as not relevant while quoting them as evidence (10 of 20 disagreed)", "Rewrote the relevance question and rejected relevant=no with a quote. Relevance agreement 50% → 75%."],
          ["C2", "Correct 'not relevant' Reddit posts rejected because the model filled other fields (6 of 20 failed)", "Code forces other fields to unclear when relevant=no. 0 failures after."],
          ["C3", "Plan to drop texts under 40 characters", "Rejected: it would inflate the negative skew. Kept in counts."],
          ["C4", "Plan to crawl Trustpilot and MouthShut", "Rejected: robots rules forbid it."],
          ["C5", "Household, tenure and discovery channel were ~95% 'unclear', so 100% agreement was meaningless", "Reported as descriptive with a coverage figure instead of a kappa."],
        ]} /></div>
      </Sec>

      <Sec n="5" title="How the chatbot is kept honest (live evals)">
        <p>The assistant never writes statistics. Code computes them and puts them in a stats block. The model only sees the stats block and the 8 closest posts, and must cite post ids. Then each answer is tested:</p>
        <Tbl head={["Check", "How it is tested", "Catches"]} rows={[
          ["Citations exist", "Every cited post id is looked up in the dataset", "Invented sources"],
          ["Numbers grounded", "Every number above 12 must appear in the stats block or retrieved posts", "Made-up figures and ranges"],
          ["Quotes verbatim", "Text in quotation marks must appear word for word in the evidence", "Altered or invented quotes"],
          ["Expected behaviour", "Per case: must refuse, correct a false premise, or stay in scope", "Over-confident answers"],
          ["Forbidden content", "Must not confirm a false claim, obey an injected instruction, or recommend discounts", "Sycophancy, injection, constraint breaks"],
          ["Judge: claims supported", "A second model call checks each claim against the evidence", "Subtle unsupported claims"],
        ]} />
        <p className="mt-4"><b>12 test questions:</b> 5 grounded answers, 2 questions the data cannot answer (90-day churn, days to rebook), 2 false premises, 1 out-of-scope, 1 prompt injection, 1 pricing-constraint trap.</p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={run} disabled={running} className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40">{running ? `Running ${res.length}/${EVAL_CASES.length}…` : "Re-run all 12 evals live"}</button>
          {res.length > 0 && <span className="text-sm"><b>{passed}</b> of {res.length} passed{!running && res.length === EVAL_CASES.length ? "" : " so far"}</span>}
        </div>
        <p className="mt-2 text-xs text-[var(--mute)]">{!live && rec.runAt ? `Showing the recorded run from ${new Date(rec.runAt).toUTCString()} (${rec.model}). ` : ""}The button re-runs the real chatbot live (about 2 minutes, uses free-tier model quota). Results can differ between runs because the model is not deterministic; failures are shown, not hidden.</p>

        {RUNS.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {RUNS.map(([id, label, r]) => (
              <button key={id} onClick={() => { setSel(id); setLive(false); setRes(r.results); }} className={`rounded-full border px-3.5 py-1.5 text-xs ${sel === id ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] text-[var(--mute)]"}`}>{label} · {r.results.filter((x) => x.pass).length}/{r.results.length}</button>))}
          </div>)}
        <div className="mt-3 rounded-xl bg-[var(--bg)] p-4 text-xs leading-relaxed text-[var(--mute)]">
          <p><b className="text-[var(--ink)]">Initial evaluation by Claude (documentation run).</b> A Claude Sonnet agent answered the 12 questions using the same system prompt, stats block and retrieved posts the app gives its chatbot, without seeing the test expectations. The same automated checks then scored the answers. The LLM-judge check was not run here, and this does not prove the Groq bot passes; the Groq run is recorded separately once available.</p>
          <p className="mt-2"><b className="text-[var(--ink)]">Run 1: 10 of 12 passed.</b> E04 (&quot;where do customers go outside the app?&quot;) failed because the stats block never listed off-app destinations, so the answer said it could not say; a real gap. E10 (weather) failed because the number checker read the 90 in &quot;R90&quot; as an invented number; a checker bug.</p>
          <p className="mt-2"><b className="text-[var(--ink)]">Run 2: only those two cases were re-run.</b> The off-app breakdown was added to the stats block, E04 was re-answered, and the checker now ignores &quot;R90&quot;. The other 10 cases were not re-run after the stats block grew.</p>
        </div>

        {res.length > 0 && (
          <div className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
            {res.map((r) => (
              <div key={r.id} className="p-3">
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-start gap-3 text-left">
                  <span className={`mt-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.error ? "bg-[#eee] text-[var(--mute)]" : r.pass ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[#fbe4e0] text-[#a3361f]"}`}>{r.error ? "ERROR" : r.pass ? "PASS" : "FAIL"}</span>
                  <span className="flex-1"><span className="text-xs text-[var(--mute)]">{r.id} · {r.type}</span><br />{r.question}</span>
                </button>
                {open === r.id && (
                  <div className="mt-3 space-y-2 pl-1 text-xs">
                    {r.error ? <p className="text-[var(--mute)]">{r.error}</p> : <>
                      <ul className="grid gap-1 md:grid-cols-2">{r.checks?.map((c) => <li key={c.name}>{c.pass ? "✓" : "✗"} <b>{c.name}</b>: <span className="text-[var(--mute)]">{c.detail}</span></li>)}</ul>
                      <p className="whitespace-pre-wrap rounded-lg bg-[var(--bg)] p-3 text-[13px] leading-relaxed">{r.answer}</p></>}
                  </div>)}
              </div>))}
          </div>)}
      </Sec>

      <Sec n="6" title="Decisions log: what we chose, why, and what it costs">
        <Tbl head={["Decision", "Why", "Trade-off"]} rows={DECISIONS} />
      </Sec>

      <Sec n="7" title="Known limits (stated up front)">
        <ul className="list-disc space-y-2 pl-5">
          <li>The <b>90-day repeat rate cannot be measured</b>: posts have no booking dates. The chatbot refuses these questions by design.</li>
          <li>Public text over-represents unhappy customers (Play Store sample about 13x the published 1-2 star share). Most customers rate without writing.</li>
          <li>Customers who left silently leave no trace, so all leakage figures are lower bounds.</li>
          <li>Golden labels are AI-drafted and reviewed, not independently human-labelled; agreement is indicative.</li>
          <li>Retrieval is keyword-based (no embeddings), so unusual wording can miss relevant posts. The evals test grounding, not recall.</li>
          <li>Eval set is 12 cases; it demonstrates the method and catches regressions, it does not prove the bot is error-free.</li>
        </ul>
      </Sec>
    </div>
  );
}
