import OpenAI from "openai";

export const ALLOWED: Record<string, string[]> = {
  relevant: ["yes", "no"],
  reviewer_type: ["first_time", "repeat", "long_term", "ex_customer", "provider", "non_customer", "unclear"],
  trigger_event: ["incident", "routine", "unclear"],
  service_category: ["cleaning", "plumbing", "electrician", "ac_appliance", "salon_beauty", "painting_carpentry", "pest_control", "multiple", "other", "unclear"],
  rebook_platform: ["yes", "no", "intends", "unclear"],
  barrier_primary: ["price", "quality", "no_show_or_delay", "trust_or_safety", "provider_changes", "app_hassle", "support_or_refund", "took_offline", "none", "unclear"],
  off_app_alternative: ["local_pro", "neighbour_or_family", "other_platform", "whatsapp_or_society_group", "diy", "none", "unclear"],
  repeat_trigger: ["recurring_need", "problem_came_back", "reminder_or_offer", "different_service", "unclear"],
};

const SYS = `You label one public post about Urban Company (UC), an Indian home-services app. Return ONLY a JSON object with keys: ${Object.keys(ALLOWED).join(", ")}, unmet_need, evidence_quote.
Allowed values:
${Object.entries(ALLOWED).map(([k, v]) => `- ${k}: ${v.join(" | ")}`).join("\n")}
- unmet_need: missing capability in at most 8 words, or "unclear".
- evidence_quote: EXACT words copied from the post, at most 25 words.
relevant=yes means a first-hand account of using, buying or trying to book UC services or products (praise, complaints, bugs, availability, support all count). relevant=no for ads, deals, generic discussion, interview advice. If relevant=no, every other field must be "unclear". Use "unclear" whenever the post does not say. Never guess.`;

export type Label = Record<string, string> & { grounded: string };

export async function labelText(client: OpenAI, text: string, context = ""): Promise<Label | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await client.chat.completions.create({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYS }, { role: "user", content: `${context ? `Context: ${context}\n` : ""}Post:\n"""${text.slice(0, 2500)}"""` }],
      });
      const j = JSON.parse(res.choices[0]?.message?.content || "{}");
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(ALLOWED)) out[k] = v.includes(String(j[k])) ? String(j[k]) : "unclear";
      out.unmet_need = String(j.unmet_need || "unclear").slice(0, 80);
      out.evidence_quote = String(j.evidence_quote || "").slice(0, 300);
      const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
      const grounded = !!out.evidence_quote && norm(text).includes(norm(out.evidence_quote));
      if (out.relevant === "no") for (const k of Object.keys(ALLOWED)) if (k !== "relevant") out[k] = "unclear";
      return { ...out, grounded: grounded ? "yes" : "no" } as Label;
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      if (/429|rate/i.test(m)) await new Promise((r) => setTimeout(r, 8000 * (attempt + 1)));
      else if (attempt === 2) return null;
    }
  }
  return null;
}

export const groq = (key: string) => new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1" });
