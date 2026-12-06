import { NextRequest, NextResponse } from "next/server";
import { runChat, Row } from "@/lib/rag";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "GROQ_API_KEY is not set on the server." }, { status: 500 });
  const { question, history = [], extra = [] } = await req.json();
  if (!question || typeof question !== "string") return NextResponse.json({ error: "No question." }, { status: 400 });
  try {
    const { answer, sources } = await runChat(key, question, history, Array.isArray(extra) ? (extra as Row[]) : []);
    return NextResponse.json({ answer, sources });
  } catch (e) {
    return NextResponse.json({ error: "Groq request failed: " + (e instanceof Error ? e.message : "unknown") }, { status: 502 });
  }
}
