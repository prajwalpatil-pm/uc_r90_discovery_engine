"use client";

import React, { useEffect, useRef, useState } from "react";
import stats from "@/data/stats.json";
import EvidenceLog from "./EvidenceLog";

type Msg = { role: "user" | "assistant"; content: string; sources?: string[] };
type Row = Record<string, string>;
const S = stats as unknown as {
  n_relevant: number;
  opportunities: { barrier: string; share_of_relevant_pct: string; ci_low: string; ci_high: string; share_of_no_rebook_pct: string }[];
  rebook: { measure: string; n_hit: string; n_base: string; share_pct: string; ci_low: string; ci_high: string }[];
  barriers_by_trigger: { group: string; barrier: string; share_pct: string; n_base: string }[];
  by_category: Record<string, { n_stated: number; top: [string, number, number][] }>;
  unmet_clusters: [string, number][]; n_unmet_stated: number;
  off_app: [string, number][];
  examples: Record<string, { id: string; source: string; quote: string }[]>;
};
const nice = (s: string) => s.replaceAll("_", " ");

/* ---------- shared bits ---------- */
function Bar({ label, value, max, note, tone = "accent" }: { label: string; value: number; max: number; note?: string; tone?: "accent" | "mute" }) {
  return (
    <div className="grid grid-cols-[170px_1fr_auto] items-center gap-3 text-sm py-1">
      <span className="truncate capitalize">{nice(label)}</span>
      <div className="h-2 rounded-full bg-[var(--line)]"><div className="h-2 rounded-full" style={{ width: `${Math.max(2, (value / max) * 100)}%`, background: tone === "accent" ? "var(--accent)" : "#b9b3a6" }} /></div>
      <span className="tabular-nums text-[var(--mute)] text-xs w-28 text-right">{note ?? value}</span>
    </div>
  );
}
const Card = ({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
    <h3 className="font-semibold">{title}</h3>
    {sub && <p className="text-xs text-[var(--mute)] mt-1 mb-3">{sub}</p>}
    <div className={sub ? "" : "mt-3"}>{children}</div>
  </section>
);

/* ---------- chat ---------- */
function useChat(extra: Row[]) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs.map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [...m, { role: "user", content: question }]);
    setBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history, extra }) });
      const j = await r.json();
      setMsgs((m) => [...m, { role: "assistant", content: j.answer || j.error || "No answer.", sources: j.sources }]);
    } catch { setMsgs((m) => [...m, { role: "assistant", content: "Request failed. Try again." }]); }
    setBusy(false);
  }
  return { msgs, busy, ask };
}

function Thread({ msgs, busy }: { msgs: Msg[]; busy: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);
  return (
    <div className="space-y-5">
      {msgs.map((m, i) => m.role === "user" ? (
        <div key={i} className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--ink)] text-white px-4 py-2.5 text-sm">{m.content}</div></div>
      ) : (
        <div key={i} className="max-w-[92%]">
          <div className="text-sm leading-relaxed whitespace-pre-wrap">{m.content}</div>
          {m.sources && m.sources.length > 0 && <div className="mt-2 text-[11px] text-[var(--mute)]">Evidence: {m.sources.slice(0, 6).join(" · ")}</div>}
        </div>
      ))}
      {busy && <div className="text-sm text-[var(--mute)]">Reading the evidence…</div>}
      <div ref={end} />
    </div>
  );
}

function Composer({ onSend, busy, big }: { onSend: (q: string) => void; busy: boolean; big?: boolean }) {
  const [q, setQ] = useState("");
  const go = () => { onSend(q); setQ(""); };
  return (
    <div className={`flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-white ${big ? "p-2.5 shadow-sm" : "p-1.5"}`}>
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="Ask anything about why customers do or don't rebook…" className="flex-1 bg-transparent px-3 py-2 text-sm outline-none" />
      <button onClick={go} disabled={busy || !q.trim()} className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-40">Ask</button>
    </div>
  );
}

const SUGGESTED = [
  "What is the main reason customers don't rebook?",
  "How were the themes identified?",
  "How did you validate the quality of the insights?",
  "Is no-show worse for cleaning than for AC?",
  "Where do customers go outside the app?",
  "What % of customers churn within 90 days?",
];

function ChatHome({ chat }: { chat: ReturnType<typeof useChat> }) {
  const empty = chat.msgs.length === 0;
  return (
    <div className="mx-auto flex min-h-[calc(100vh-130px)] max-w-2xl flex-col px-5">
      {empty ? (
        <div className="flex flex-1 flex-col justify-center pb-16">
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--accent)]">Urban Company · R90 discovery</p>
          <h1 className="display mt-3 text-4xl leading-tight">Ask the evidence why customers don&apos;t come back.</h1>
          <p className="mt-3 text-[var(--mute)]">{S.n_relevant.toLocaleString()} first-hand public posts, labelled and fact-checked. Every answer cites its sources, and says so when the data can&apos;t answer.</p>
          <div className="mt-7"><Composer onSend={chat.ask} busy={chat.busy} big /></div>
          <div className="mt-5 flex flex-wrap gap-2">
            {SUGGESTED.map((s) => <button key={s} onClick={() => chat.ask(s)} className="rounded-full border border-[var(--line)] bg-white px-3.5 py-1.5 text-xs text-[var(--ink)] hover:border-[var(--accent)]">{s}</button>)}
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 py-8"><Thread msgs={chat.msgs} busy={chat.busy} /></div>
          <div className="sticky bottom-0 bg-[var(--bg)] pb-6 pt-2"><Composer onSend={chat.ask} busy={chat.busy} big /></div>
        </>
      )}
    </div>
  );
}

function ChatBubble({ chat }: { chat: ReturnType<typeof useChat> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed bottom-5 right-5 z-20">
      {open && (
        <div className="mb-3 flex h-[480px] w-[360px] flex-col rounded-2xl border border-[var(--line)] bg-[var(--bg)] shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3 text-sm font-semibold">Evidence chat<button onClick={() => setOpen(false)} className="text-[var(--mute)]">✕</button></div>
          <div className="flex-1 overflow-y-auto p-4">{chat.msgs.length ? <Thread msgs={chat.msgs} busy={chat.busy} /> : <p className="text-sm text-[var(--mute)]">Ask a follow-up about anything on this page.</p>}</div>
          <div className="p-3"><Composer onSend={chat.ask} busy={chat.busy} /></div>
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-label="Open chat" className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-lg">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
      </button>
    </div>
  );
}

/* ---------- tab 2: analysis ---------- */
function Analysis() {
  const opp = S.opportunities;
  const rb = (m: string) => S.rebook.find((r) => r.measure.startsWith(m));
  const no = rb("rebook_platform=no"), yes = rb("rebook_platform=yes"), off = rb("among rebook=no");
  const cats: [string, string][] = [["cleaning", "Cleaning"], ["ac_appliance", "AC & appliance"], ["salon_beauty", "Salon & beauty"]];
  const inc = S.barriers_by_trigger.filter((r) => r.group === "incident").slice(0, 5);
  const maxU = Math.max(...S.unmet_clusters.map((u) => u[1]));
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 py-10">
      <header>
        <p className="text-xs uppercase tracking-[0.18em] text-[var(--accent)]">Executive read-out</p>
        <h1 className="display mt-2 text-3xl leading-tight">Customers leave over reliability, quality and unreachable support, and a third of those who leave go elsewhere.</h1>
      </header>

      <Card title="What is really happening" sub={`Based on ${S.n_relevant.toLocaleString()} first-hand posts from App Store, Play Store and Reddit.`}>
        <ol className="space-y-3 text-sm leading-relaxed list-decimal pl-5">
          <li><b>No single villain.</b> Main stated barriers are spread: no-show or delay {opp[0].share_of_relevant_pct}%, quality {opp[1].share_of_relevant_pct}%, price {opp[2].share_of_relevant_pct}%, support or refund {opp[3].share_of_relevant_pct}%. Price is not the top reason.</li>
          <li><b>Those who said they did not rebook</b> ({no?.n_hit} posts) name quality ({opp[1].share_of_no_rebook_pct}%) and no-show ({opp[0].share_of_no_rebook_pct}%) first, then support ({opp[3].share_of_no_rebook_pct}%).</li>
          <li><b>Leakage is real.</b> {off?.share_pct}% (range {off?.ci_low}–{off?.ci_high}) of non-rebookers name an off-app alternative, mostly local professionals and other platforms. This is a floor: customers who left silently are invisible.</li>
          <li><b>Trouble drives the posting.</b> 54% of posts follow a specific incident, so the data over-represents bad moments. Only {yes?.share_pct}% explicitly say they rebooked.</li>
          <li><b>What people ask for</b> is mostly a reachable human when something goes wrong, then slot availability, quality, and clear pricing.</li>
        </ol>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Main barrier, all relevant posts" sub="Share of posts · 95% range">
          {opp.map((o) => <Bar key={o.barrier} label={o.barrier} value={Number(o.share_of_relevant_pct)} max={16} note={`${o.share_of_relevant_pct}% (${o.ci_low}–${o.ci_high})`} />)}
        </Card>
        <Card title="When something went wrong" sub={`Incident-triggered posts only (n=${inc[0]?.n_base})`}>
          {inc.map((o) => <Bar key={o.barrier} label={o.barrier} value={Number(o.share_pct)} max={25} note={`${o.share_pct}%`} />)}
        </Card>
      </div>

      <Card title="It differs by service" sub="Top stated barriers per category. Salon and pest control have small samples; read them as hints.">
        <div className="grid gap-4 md:grid-cols-3">
          {cats.map(([k, name]) => { const c = S.by_category[k]; return (
            <div key={k}><div className="text-sm font-semibold">{name} <span className="font-normal text-xs text-[var(--mute)]">n={c.n_stated}</span></div>
              {c.top.slice(0, 3).map(([b, , pct]) => <Bar key={b} label={b} value={pct} max={40} note={`${pct}%`} />)}</div>); })}
        </div>
        <p className="mt-3 text-xs text-[var(--mute)]">Cleaning is mostly a no-show problem; AC and appliance is about quality, support and trust.</p>
      </Card>

      <Card title="What customers say is missing" sub={`Unmet needs written by the labeller (${S.n_unmet_stated} posts state one). Keyword groups can overlap.`}>
        {S.unmet_clusters.slice(0, 5).map(([n, v]) => <Bar key={n} label={n} value={v} max={maxU} note={`${v} posts`} />)}
      </Card>

      <Card title="Where they go instead" sub="Off-app alternative, when stated (a floor)">
        {S.off_app.slice(0, 4).map(([n, v]) => <Bar key={n} label={n} value={v} max={S.off_app[0][1]} note={`${v} posts`} tone="mute" />)}
      </Card>

      <Card title="Directions worth testing (customer-side, no pricing)">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>A fast path to a human when a booking goes wrong, with a visible response time.</li>
          <li>Clear arrival status and rescheduling notice, to cut no-show and cancellation frustration.</li>
          <li>Post-service follow-up for quality problems before they become churn.</li>
        </ul>
        <p className="mt-3 text-xs text-[var(--mute)]">These are hypotheses from complaints, not proven fixes.</p>
      </Card>

      <section className="rounded-2xl border border-[#e8d3a8] bg-[#fbf3e1] p-6 text-sm leading-relaxed">
        <h3 className="font-semibold text-[var(--warn)]">What this data cannot tell you</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          <li><b>The 90-day repeat rate.</b> Posts carry no booking dates, so churn timing cannot be measured.</li>
          <li><b>Bias toward unhappy customers.</b> In the Play Store sample, 1-star reviews are 37.6% against 2.8% published, about 13 times too many. After matching the star mix, each barrier falls to 1–2% of reviews and price moves to the top, though counts are small.</li>
          <li><b>Label quality is indicative.</b> Rebooking labels are the weakest (agreement kappa 0.34–0.42), and the golden-set labels were AI-drafted then reviewed, so agreement is not independent accuracy.</li>
        </ul>
      </section>

      <Card title="How themes and insights were made" sub="The method, in short.">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li><b>Themes:</b> each post is labelled against a fixed 15-field codebook. Barrier themes come from that codebook, drafted after reading a sample. They are not discovered by clustering.</li>
          <li><b>Insights:</b> code computes counts, shares and 95% ranges, then compares groups (incident vs routine, by category, did not rebook vs all). Each claim has verbatim quotes.</li>
          <li><b>Quality:</b> every quote must be an exact substring of its post (5 of 1,810 failed and are counted). A 20-post golden set tuned the prompt; two models disagree on about a third of rebooking labels, so those carry wider uncertainty.</li>
        </ul>
      </Card>
    </div>
  );
}

/* ---------- tab 3: collect at scale ---------- */
type Doc = { doc_id: string; text: string; source: string; url: string };
type Labelled = { id: string; source: string; url: string; text: string; label: Record<string, string> | null };
type G = Record<string, string>;
const FIELDS = ["relevant", "reviewer_type", "trigger_event", "service_category", "rebook_platform", "barrier_primary", "off_app_alternative"];

async function labelBatches(docs: { id: string; text: string; source?: string; url?: string; context?: string }[], onProgress: (n: number) => void) {
  const out: { id: string; label: Record<string, string> | null }[] = [];
  for (let i = 0; i < docs.length; i += 3) {
    const r = await fetch("/api/label", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docs: docs.slice(i, i + 3) }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "Labelling failed");
    out.push(...j.results);
    onProgress(Math.min(docs.length, i + 3));
  }
  return out;
}

function Collect({ onLabelled }: { onLabelled: (rows: Row[]) => void }) {
  const [play, setPlay] = useState(true), [app, setApp] = useState(true), [reddit, setReddit] = useState(true);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [labelled, setLabelled] = useState<Labelled[]>([]);
  const [msg, setMsg] = useState("");
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [val, setVal] = useState<{ field: string; agree: number; n: number }[] | null>(null);
  const [busy, setBusy] = useState("");

  async function collect() {
    setBusy("collect"); setMsg("Collecting public posts…");
    try {
      const r = await fetch("/api/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usePlay: play, useAppStore: app, useReddit: reddit, maxPerChannel: 20 }) });
      const j = await r.json();
      setDocs(j.docs || []); setLabelled([]); setVal(null);
      setMsg(`Collected ${j.rawCount ?? 0} posts, kept ${(j.docs || []).length} after balancing. ${(j.logs || []).join(" · ")}`);
    } catch { setMsg("Collection failed. Sources may block automated requests; try fewer sources."); }
    setBusy("");
  }

  async function label() {
    setBusy("label"); setProg({ done: 0, total: docs.length });
    try {
      const res = await labelBatches(docs.map((d) => ({ id: d.doc_id, text: d.text, source: d.source, url: d.url })), (n) => setProg({ done: n, total: docs.length }));
      const merged: Labelled[] = res.map((r) => { const d = docs.find((x) => x.doc_id === r.id)!; return { id: r.id, source: d.source, url: d.url, text: d.text, label: r.label }; });
      setLabelled(merged);
      const ok = merged.filter((m) => m.label && m.label.relevant === "yes" && m.label.grounded === "yes");
      onLabelled(ok.map((m) => ({ id: m.id, source: m.source.toLowerCase(), url: m.url, date: "", rating: "", doc_type: "", context: "", relevant: "yes", rebook_same_pro_offline: "unclear", rebook_evidence: "none", ...(m.label as Record<string, string>) })));
      setMsg(`Labelled ${merged.length} posts. ${ok.length} are first-hand with a verified quote and are now searchable in the chat.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Labelling failed."); }
    setProg(null); setBusy("");
  }

  async function validate() {
    setBusy("validate"); setVal(null); setMsg("Labelling the 20 golden posts and comparing with human labels…");
    try {
      const { golden } = (await (await fetch("/api/golden")).json()) as { golden: G[] };
      setProg({ done: 0, total: golden.length });
      const res = await labelBatches(golden.map((g) => ({ id: g.id, text: g.text, source: g.source, context: g.source === "reddit" ? "reddit" : "" })), (n) => setProg({ done: n, total: golden.length }));
      const rows = FIELDS.map((f) => {
        const pairs = res.filter((r) => r.label).map((r) => [r.label![f], golden.find((g) => g.id === r.id)![f]]);
        return { field: f, agree: pairs.filter(([a, b]) => a === b).length, n: pairs.length };
      });
      setVal(rows); setMsg("Done. Compared per field against the golden records.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Validation failed."); }
    setProg(null); setBusy("");
  }

  const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-6">
      <div className="flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-soft)] text-sm font-semibold text-[var(--accent)]">{n}</span><h3 className="font-semibold">{title}</h3></div>
      <div className="mt-4">{children}</div>
    </section>
  );
  const btn = "rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40";

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-5 py-10">
      <header>
        <p className="text-xs uppercase tracking-[0.18em] text-[var(--accent)]">Collect at scale</p>
        <h1 className="display mt-2 text-3xl leading-tight">Gather fresh posts, label them with AI, and check the AI against the golden records.</h1>
      </header>

      <Step n={1} title="Collect public posts">
        <div className="flex flex-wrap gap-5 text-sm">
          {([["Play Store", play, setPlay], ["App Store", app, setApp], ["Reddit", reddit, setReddit]] as const).map(([l, v, set]) => (
            <label key={l} className="flex items-center gap-2"><input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} />{l}</label>))}
        </div>
        <button onClick={collect} disabled={!!busy} className={`${btn} mt-4`}>{busy === "collect" ? "Collecting…" : "Collect posts"}</button>
        <p className="mt-2 text-xs text-[var(--mute)]">Public data only. No Urban Company login pages or app scraping.</p>
      </Step>

      <Step n={2} title="Label with AI">
        <p className="text-sm text-[var(--mute)]">Groq reads each post against the 15-field codebook and must quote the exact words it relied on.</p>
        <button onClick={label} disabled={!!busy || !docs.length} className={`${btn} mt-4`}>{busy === "label" ? "Labelling…" : `Label ${docs.length || ""} posts`}</button>
        {labelled.length > 0 && (
          <div className="mt-4 max-h-64 overflow-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-[var(--bg)]"><tr><th className="p-2">Post</th><th className="p-2">Relevant</th><th className="p-2">Barrier</th><th className="p-2">Rebook</th><th className="p-2">Quote check</th></tr></thead>
              <tbody className="divide-y divide-[var(--line)]">{labelled.map((l) => (
                <tr key={l.id}><td className="p-2 font-mono">{l.id.slice(0, 14)}</td><td className="p-2">{l.label?.relevant ?? "failed"}</td><td className="p-2">{nice(l.label?.barrier_primary ?? "-")}</td><td className="p-2">{l.label?.rebook_platform ?? "-"}</td><td className="p-2">{l.label ? (l.label.grounded === "yes" ? "verified" : "not found") : "-"}</td></tr>))}</tbody></table>
          </div>)}
      </Step>

      <Step n={3} title="Validate against the golden records">
        <p className="text-sm text-[var(--mute)]">Runs the same AI on the 20 golden posts and shows how often it matches the human-reviewed labels, field by field.</p>
        <button onClick={validate} disabled={!!busy} className={`${btn} mt-4`}>{busy === "validate" ? "Validating…" : "Validate with golden records"}</button>
        {val && (
          <div className="mt-4">
            {val.map((v) => <Bar key={v.field} label={v.field} value={v.agree} max={Math.max(1, v.n)} note={`${v.agree}/${v.n} · ${v.n ? Math.round((100 * v.agree) / v.n) : 0}%`} />)}
            <p className="mt-3 text-xs text-[var(--mute)]">Small sample (20), so each post moves a score by 5 points. The golden labels were AI-drafted then reviewed, so this shows consistency more than independent accuracy. Rebooking is the weakest field.</p>
          </div>)}
      </Step>

      {prog && <div><div className="h-2 rounded-full bg-[var(--line)]"><div className="h-2 rounded-full bg-[var(--accent)] transition-all" style={{ width: `${(100 * prog.done) / Math.max(1, prog.total)}%` }} /></div><p className="mt-1 text-xs text-[var(--mute)]">{prog.done} of {prog.total}</p></div>}
      {msg && <p className="text-sm text-[var(--mute)]">{msg}</p>}
    </div>
  );
}

/* ---------- shell ---------- */
export default function Home() {
  const [tab, setTab] = useState<1 | 2 | 3 | 4>(1);
  const [extra, setExtra] = useState<Row[]>([]);
  const chat = useChat(extra);
  const tabs: [1 | 2 | 3 | 4, string][] = [[1, "Ask"], [2, "Analysis"], [3, "Collect at scale"], [4, "Evidence Log"]];
  return (
    <div className="min-h-screen">
      <nav className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-3">
          <span className="display text-lg">R90 Discovery Engine</span>
          <div className="flex gap-1 rounded-full border border-[var(--line)] bg-white p-1">
            {tabs.map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)} className={`rounded-full px-4 py-1.5 text-sm transition ${tab === id ? "bg-[var(--ink)] text-white" : "text-[var(--mute)] hover:text-[var(--ink)]"}`}>{label}</button>))}
          </div>
        </div>
      </nav>
      {tab === 1 && <ChatHome chat={chat} />}
      {tab === 2 && <Analysis />}
      {tab === 4 && <EvidenceLog />}
      {tab === 3 && <Collect onLabelled={(r) => setExtra((e) => [...e, ...r])} />}
      {tab !== 1 && <ChatBubble chat={chat} />}
    </div>
  );
}
