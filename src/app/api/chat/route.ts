import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import rowsJson from "@/data/rows.json";
import { GROUND_PROMPT, statsDigest } from "@/lib/prompt";

export const maxDuration = 60;

type Row = Record<string, string>;
const base = rowsJson as Row[];
const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
const blob = (r: Row) => [r.evidence_quote, r.unmet_need, r.barrier_primary, r.service_category, r.off_app_alternative, r.trigger_event, r.rebook_platform, r.source].join(" ");

function retrieve(q: string, rows: Row[], k = 8) {
  const items = rows.map((r) => ({ r, t: tok(blob(r)) }));
  const df = new Map<string, number>();
  items.forEach((i) => new Set(i.t).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const qt = tok(q);
  return items
    .map((i) => ({ r: i.r, score: qt.reduce((s, w) => { const tf = i.t.filter((x) => x === w).length; return s + (tf ? (1 + Math.log(tf)) * Math.log(1 + items.length / (df.get(w) || 1)) : 0); }, 0) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k).map((x) => x.r);
}

export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "GROQ_API_KEY is not set on the server." }, { status: 500 });
  const { question, history = [], extra = [] } = await req.json();
  if (!question || typeof question !== "string") return NextResponse.json({ error: "No question." }, { status: 400 });

  const hits = retrieve(question, [...base, ...(Array.isArray(extra) ? (extra as Row[]) : [])]);
  const ctx = hits.map((r) => `[${r.id}] ${r.source} | barrier=${r.barrier_primary} | category=${r.service_category} | rebook=${r.rebook_platform} | trigger=${r.trigger_event} | off_app=${r.off_app_alternative}\nQUOTE: "${r.evidence_quote}"${r.unmet_need && r.unmet_need !== "unclear" ? `\nUNMET NEED: ${r.unmet_need}` : ""}`).join("\n\n");

  const client = new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1" });
  try {
    const res = await client.chat.completions.create({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      temperature: 0.2,
      messages: [
        { role: "system", content: `${GROUND_PROMPT}\n\nSTATS:\n${statsDigest()}` },
        ...history.slice(-6),
        { role: "user", content: `RETRIEVED POSTS (${hits.length}):\n${ctx || "(none matched)"}\n\nQUESTION: ${question}` },
      ],
    });
    return NextResponse.json({ answer: res.choices[0]?.message?.content || "", sources: hits.map((h) => h.id) });
  } catch (e) {
    return NextResponse.json({ error: "Groq request failed: " + (e instanceof Error ? e.message : "unknown") }, { status: 502 });
  }
}
