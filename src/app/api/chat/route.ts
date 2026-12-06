import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { AnalyzedRow, RawDocument } from "@/lib/types";

export const maxDuration = 60;

const tok = (s: string) => (s.toLowerCase().match(/[a-z0-9]{3,}/g) || []);

// Lightweight lexical retrieval (TF-IDF-ish) over the live corpus: raw text + AI tags.
function retrieve(q: string, docs: RawDocument[], rows: AnalyzedRow[], k = 8) {
  const byId = new Map(rows.map((r) => [r.doc_id, r]));
  const items = docs.map((d) => {
    const r = byId.get(d.doc_id);
    const blob = `${d.text} ${Object.values(d.human_labels || {}).join(" ")} ${r ? [r.r90_barrier_theme, r.service_category, r.outside_app_substitute, r.cohort_archetype, r.unmet_need, r.why_returned_or_not_in_own_words].join(" ") : ""}`;
    return { d, r, t: tok(blob) };
  });
  const df = new Map<string, number>();
  items.forEach((i) => new Set(i.t).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const qt = tok(q);
  return items
    .map((i) => {
      const score = qt.reduce((s, w) => {
        const tf = i.t.filter((x) => x === w).length;
        return s + (tf ? (1 + Math.log(tf)) * Math.log(1 + items.length / (df.get(w) || 1)) : 0);
      }, 0);
      return { ...i, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "GROQ_API_KEY not set on the server." }, { status: 500 });
  const { question, docs = [], rows = [], history = [] } = await req.json();
  if (!question || typeof question !== "string") return NextResponse.json({ error: "No question." }, { status: 400 });

  const hits = retrieve(question, docs, rows);
  const context = hits
    .map(({ d, r }) => `[${d.doc_id}] ${d.source} rating=${d.rating ?? "n/a"}\nTEXT: "${d.text}"` +
      (d.human_labels ? `
HUMAN LABELS: ${JSON.stringify(d.human_labels)}` : "") +
      (r ? `\nAI TAGS: barrier=${r.r90_barrier_theme}; category=${r.service_category}; substitute=${r.outside_app_substitute}; archetype=${r.cohort_archetype}; unmet_need=${r.unmet_need}; solvable_without_pricing=${r.solvable_customer_side_without_pricing}` : ""))
    .join("\n\n");

  const client = new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1" });
  try {
    const res = await client.chat.completions.create({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are the R90 Discovery assistant for Urban Company (R90 = share of customers who book a second service within 90 days). Answer ONLY from the evidence snippets provided. Cite every claim with its [doc_id] and quote short verbatim phrases. If the evidence does not answer the question, say so plainly; never invent data. Do not suggest discounts or pricing changes. Be concise.",
        },
        ...history.slice(-6),
        { role: "user", content: `EVIDENCE (${hits.length} of ${docs.length} documents retrieved):\n${context}\n\nQUESTION: ${question}` },
      ],
    });
    return NextResponse.json({ answer: res.choices[0]?.message?.content || "", sources: hits.map((h) => h.d.doc_id) });
  } catch (e) {
    return NextResponse.json({ error: "Groq request failed: " + (e instanceof Error ? e.message : "unknown") }, { status: 502 });
  }
}
