import { NextRequest, NextResponse } from "next/server";
import { groq, labelText } from "@/lib/labeler";

export const maxDuration = 60;

// Labels up to 4 posts per call. Used by "Label with AI" and by golden validation.
export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "GROQ_API_KEY is not set on the server." }, { status: 500 });
  const { docs = [] } = await req.json();
  const client = groq(key);
  const out = [];
  for (const d of (docs as { id: string; text: string; source?: string; url?: string; context?: string }[]).slice(0, 4)) {
    const l = await labelText(client, d.text, d.context || "");
    out.push({ id: d.id, source: d.source || "", url: d.url || "", label: l });
  }
  return NextResponse.json({ results: out });
}
