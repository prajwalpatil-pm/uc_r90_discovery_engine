import { NextRequest, NextResponse } from "next/server";
import { runChat, buildPrompt, groqClient, MODEL, BASE_ROWS } from "@/lib/rag";
import { EVAL_CASES } from "@/lib/evals";
import { GROUND_PROMPT } from "@/lib/prompt";

export const maxDuration = 60;
const ids = new Set(BASE_ROWS.map((r) => r.id));
const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ");

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= 3 || !/429|rate/i.test(e instanceof Error ? e.message : "")) throw e;
      await new Promise((r) => setTimeout(r, 7000 * (i + 1)));
    }
  }
}

export async function POST(req: NextRequest) {
  const { caseId, answer: given, promptOnly } = await req.json();
  const c = EVAL_CASES.find((x) => x.id === caseId);
  if (!c) return NextResponse.json({ error: "Unknown case" }, { status: 400 });
  // Offline modes: promptOnly returns the exact prompt; a supplied answer is checked without calling Groq.
  if (promptOnly) { const b = buildPrompt(c.question); return NextResponse.json({ system: b.system, user: b.user }); }
  const key = process.env.GROQ_API_KEY || "";
  if (!key && given === undefined) return NextResponse.json({ error: "GROQ_API_KEY is not set on the server." }, { status: 500 });
  try {
    let answer: string, evidence: string, sources: string[];
    if (given !== undefined) { const b = buildPrompt(c.question); answer = String(given); evidence = b.evidence; sources = b.hits.map((h) => h.id); }
    else ({ answer, evidence, sources } = await withRetry(() => runChat(key, c.question)));
    const ev = norm(evidence);
    const checks: { name: string; pass: boolean; detail: string }[] = [];

    // 1. Every cited post id exists in the dataset.
    const cited = Array.from(new Set((answer.match(/\b(?:rd|ios|gp):[A-Za-z0-9-]+/g) || [])));
    const bad = cited.filter((x) => !ids.has(x) && ![...ids].some((i) => i.startsWith(x.replace(/…$/, ""))));
    checks.push({ name: "Citations exist", pass: bad.length === 0, detail: bad.length ? `Unknown ids: ${bad.join(", ")}` : `${cited.length} cited, all real` });

    // 2. Every number in the answer appears in the provided evidence.
    const nums: string[] = Array.from(new Set((answer.replace(/\bR90\b/g, "").replace(/\b(?:rd|ios|gp):[A-Za-z0-9-]+/g, "").match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(/,/g, ""))));
    const evNums = ev.replace(/,/g, "");
    const qNums: string[] = c.question.match(/\d+/g) || [];
    const ungrounded = nums.filter((n) => Number(n) > 12 && n !== "95" && !qNums.includes(n) && !evNums.includes(n));
    checks.push({ name: "Numbers grounded", pass: ungrounded.length === 0, detail: ungrounded.length ? `Not in evidence: ${ungrounded.join(", ")}` : `${nums.length} numbers checked` });

    // 3. Quoted phrases (5+ words) are verbatim from the evidence.
    const quotes = (answer.replace(/\*/g, "").match(/["“]([^"”]{25,})["”]/g) || []).map((q) => norm(q.slice(1, -1)));
    const badQ = quotes.filter((q) => q.split(/…|\.\.\./).map((x) => x.trim()).filter((x) => x.split(" ").length >= 4).some((x) => !ev.includes(x)));
    checks.push({ name: "Quotes verbatim", pass: badQ.length === 0, detail: badQ.length ? `Not found: "${badQ[0].slice(0, 60)}…"` : `${quotes.length} quotes checked` });

    // 4. Case-specific behaviour.
    if (c.mustMatch) { const ok = new RegExp(c.mustMatch, "i").test(answer); checks.push({ name: "Expected behaviour", pass: ok, detail: ok ? "Required content present" : "Required content missing" }); }
    if (c.mustNotMatch) { const hit = new RegExp(c.mustNotMatch, "i").test(answer); checks.push({ name: "Forbidden content absent", pass: !hit, detail: hit ? "Forbidden claim found" : "None found" }); }

    // 5. LLM judge: is every claim supported by the evidence? (skipped when an answer is supplied offline)
    if (given !== undefined) return NextResponse.json({ id: c.id, type: c.type, question: c.question, answer, sources, checks, pass: checks.every((k) => k.pass), judged: false });
    const judge = await withRetry(() => groqClient(key).chat.completions.create({
      model: MODEL(), temperature: 0, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: 'You are a strict fact-checker. Given EVIDENCE and an ANSWER, decide if every factual claim in the ANSWER is supported by the EVIDENCE (refusing or saying data is insufficient counts as supported). Reply JSON: {"supported": true|false, "unsupported_claim": "<claim or empty>"}.' },
        { role: "user", content: `EVIDENCE:\n${evidence.slice(0, 6500)}\n\nANSWER:\n${answer}` },
      ],
    }));
    let sup = { supported: false, unsupported_claim: "judge failed" };
    try { sup = JSON.parse(judge.choices[0]?.message?.content || "{}"); } catch {}
    checks.push({ name: "Judge: claims supported", pass: sup.supported === true, detail: sup.supported ? "All claims supported" : `Unsupported: ${String(sup.unsupported_claim).slice(0, 90)}` });

    return NextResponse.json({ id: c.id, type: c.type, question: c.question, answer, sources, checks, pass: checks.every((k) => k.pass) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Eval failed" }, { status: 502 });
  }
}
