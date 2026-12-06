import OpenAI from "openai";
import rowsJson from "@/data/rows.json";
import { GROUND_PROMPT, statsDigest } from "@/lib/prompt";

export type Row = Record<string, string>;
export const BASE_ROWS = rowsJson as Row[];
const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
const blob = (r: Row) => [r.evidence_quote, r.unmet_need, r.barrier_primary, r.service_category, r.off_app_alternative, r.trigger_event, r.rebook_platform, r.source].join(" ");

export function retrieve(q: string, rows: Row[], k = 6) {
  const items = rows.map((r) => ({ r, t: tok(blob(r)) }));
  const df = new Map<string, number>();
  items.forEach((i) => new Set(i.t).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const qt = tok(q);
  return items
    .map((i) => ({ r: i.r, score: qt.reduce((s, w) => { const tf = i.t.filter((x) => x === w).length; return s + (tf ? (1 + Math.log(tf)) * Math.log(1 + items.length / (df.get(w) || 1)) : 0); }, 0) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k).map((x) => x.r);
}

export const groqClient = (key: string) => new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1" });
export const MODEL = () => process.env.GROQ_MODEL || "openai/gpt-oss-120b";

export function buildPrompt(question: string, extra: Row[] = []) {
  const hits = retrieve(question, [...BASE_ROWS, ...extra]);
  const ctx = hits.map((r) => `[${r.id}] ${r.source} | barrier=${r.barrier_primary} | category=${r.service_category} | rebook=${r.rebook_platform} | trigger=${r.trigger_event} | off_app=${r.off_app_alternative}
QUOTE: "${r.evidence_quote}"${r.unmet_need && r.unmet_need !== "unclear" ? `
UNMET NEED: ${r.unmet_need}` : ""}`).join("\n\n");
  const stats = statsDigest();
  return {
    hits,
    system: `${GROUND_PROMPT}

STATS:
${stats}`,
    user: `RETRIEVED POSTS (${hits.length}):
${ctx || "(none matched)"}

QUESTION: ${question}`,
    evidence: `${stats}
${ctx}`,
  };
}

export async function runChat(key: string, question: string, history: { role: string; content: string }[] = [], extra: Row[] = []) {
  const b = buildPrompt(question, extra);
  const res = await groqClient(key).chat.completions.create({
    model: MODEL(),
    temperature: 0.2,
    messages: [
      { role: "system", content: b.system },
      ...(history.slice(-6) as { role: "user" | "assistant"; content: string }[]),
      { role: "user", content: b.user },
    ],
  });
  return { answer: res.choices[0]?.message?.content || "", sources: b.hits.map((h) => h.id), evidence: b.evidence };
}
