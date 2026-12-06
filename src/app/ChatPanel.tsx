"use client";
import React, { useState } from "react";
import { AnalyzedRow, RawDocument } from "@/lib/types";

type Msg = { role: "user" | "assistant"; content: string; sources?: string[] };

export default function ChatPanel({ docs, rows }: { docs: RawDocument[]; rows: AnalyzedRow[] }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask() {
    const question = q.trim();
    if (!question || busy) return;
    setQ(""); setBusy(true);
    const history = msgs.map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [...m, { role: "user", content: question }]);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, docs, rows, history }) });
      const j = await r.json();
      setMsgs((m) => [...m, { role: "assistant", content: j.answer || j.error || "No answer.", sources: j.sources }]);
    } catch {
      setMsgs((m) => [...m, { role: "assistant", content: "Request failed." }]);
    }
    setBusy(false);
  }

  return (
    <section className="mt-8 border border-slate-200 rounded-xl p-4 bg-white">
      <h2 className="font-semibold text-slate-800">Ask the evidence (RAG chat, grounded in {docs.length} documents)</h2>
      <div className="mt-3 space-y-3 max-h-96 overflow-y-auto text-sm">
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-slate-900 font-medium" : "text-slate-700 whitespace-pre-wrap"}>
            {m.role === "user" ? "You: " : "AI: "}{m.content}
            {m.sources?.length ? <div className="text-xs text-slate-400">Retrieved: {m.sources.join(", ")}</div> : null}
          </div>
        ))}
        {busy && <div className="text-slate-400">Thinking…</div>}
      </div>
      <div className="mt-3 flex gap-2">
        <input className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="e.g. Why do people not rebook plumbers within 90 days?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
        <button onClick={ask} disabled={busy} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm">Ask</button>
      </div>
    </section>
  );
}
