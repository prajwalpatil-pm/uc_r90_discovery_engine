import { NextResponse } from "next/server";
import golden from "@/data/golden.json";

// Golden posts (text + human labels); the client batches them through /api/label.
export async function GET() {
  return NextResponse.json({ golden });
}
