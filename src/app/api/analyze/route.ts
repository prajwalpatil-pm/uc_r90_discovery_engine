import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { AnalyzedRow, RawDocument } from "@/lib/types";
import { verifyQuoteGrounded } from "@/lib/biasAndScoring";

export const maxDuration = 120;

const SYSTEM_PROMPT = `
You are a Senior Consumer Growth Researcher at Urban Company analyzing public user conversations to uncover drivers of R90 retention.

TWO-PASS EXTRACTION PROTOCOL:
- Pass 1 (Inductive Open Coding): Extract 1-3 short bottom-up behavioral phrases in 'open_friction_codes' capturing the exact friction/behavior before categorizing.
- Pass 2 (Axial Theme Clustering): Map to the closest 'r90_barrier_theme'.

R90 Metric Definition:
- % of customers whose anchor completed booking in a CORE category leads to ANY second completed booking in ANY category within 90 days.
- EXCLUDE InstaHelp (daily househelp/maid) and pure redo/refund disputes without repeat-behavior context (set is_core_r90_in_scope=false).
- Set solvable_customer_side_without_pricing=true ONLY if fixable via customer-side product/UX/content/triggers WITHOUT coupons, discounts, memberships, pricing changes, or partner payout/ops changes.
- CRITICAL: supporting_quote MUST be an exact verbatim substring from the raw text.
`;

const JSON_SCHEMA = {
  name: "r90_extraction",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      is_core_r90_in_scope: { type: "boolean" },
      service_category: { type: "string", enum: ["Women_Salon_Spa", "Mens_Salon_Massage", "Cleaning_Pest_Control", "Appliance_Repair", "Plumber_Electrician_Carpenter", "Painting_Home_Decor", "Multi_Category", "Unknown"] },
      city_tier: { type: "string", enum: ["Tier_1_Metro", "Tier_2_Plus", "Unknown"] },
      household_type: { type: "string", enum: ["Working_Pro_Bachelor", "Nuclear_Family", "Parents_Elderly_Care", "Renter_New_Mover", "Unknown"] },
      acquisition_trigger: { type: "string", enum: ["Urgent_Breakdown", "Festival_Guest_Occasion", "Move_In_Setup", "Routine_Maintenance", "WOM_Recommendation", "Unknown"] },
      cohort_archetype: { type: "string", enum: ["Multi_Category_Repeater", "Single_Category_Repeater", "Satisfied_One_And_Done", "Offline_Disintermediated", "Local_Alternative_Switcher", "Quality_Trust_Churner", "Excluded_InstaHelp_Or_Warranty"] },
      open_friction_codes: { type: "array", items: { type: "string" } },
      post_booking_expectation: { type: "string" },
      decision_trigger_and_timing: { type: "string" },
      outside_app_substitute: { type: "string", enum: ["Local_Technician_Shop", "Society_WhatsApp_MyGate", "Took_UC_Pro_Offline", "Regular_Maid_Family", "Offline_Salon", "DIY", "None_Stayed_On_UC", "Unknown"] },
      r90_barrier_theme: { type: "string", enum: ["Single_Category_Mental_Box", "Episodic_Long_Cycle_Trigger", "Post_Booking_Uncertainty_No_Care", "Offline_Disintermediation_Trust", "Local_Speed_And_WhatsApp_Default", "Booking_Discovery_Cognitive_Load", "Quality_Variance_Trust_Rupture", "Price_Sensitivity_Outside_Scope", "No_Barrier_Strong_Habit"] },
      why_returned_or_not_in_own_words: { type: "string" },
      unmet_need: { type: "string" },
      solvable_customer_side_without_pricing: { type: "boolean" },
      supporting_quote: { type: "string" },
      confidence: { type: "number" }
    },
    required: [
      "is_core_r90_in_scope", "service_category", "city_tier", "household_type",
      "acquisition_trigger", "cohort_archetype", "open_friction_codes", "post_booking_expectation",
      "decision_trigger_and_timing", "outside_app_substitute", "r90_barrier_theme",
      "why_returned_or_not_in_own_words", "unmet_need",
      "solvable_customer_side_without_pricing", "supporting_quote", "confidence"
    ]
  }
};

export async function POST(req: NextRequest) {
  const { docs, apiKey, model = "gpt-4o-mini", baseUrl = "", macroContext = "" } = await req.json();
  const resolvedKey = apiKey || process.env.OPENAI_API_KEY;

  if (!resolvedKey) {
    return NextResponse.json(
      { error: "No OpenAI API key configured. Enter a key or set OPENAI_API_KEY in Vercel Environment Variables." },
      { status: 400 }
    );
  }

  const client = new OpenAI({
    apiKey: resolvedKey,
    ...(baseUrl ? { baseURL: baseUrl } : {}),
  });

  const batch: RawDocument[] = (docs || []).slice(0, 20);

  const settled = await Promise.all(
    batch.map(async (doc): Promise<AnalyzedRow | null> => {
      try {
        const res = await client.chat.completions.create({
          model,
          temperature: 0.1,
          response_format: { type: "json_schema", json_schema: JSON_SCHEMA },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `Source: ${doc.source} (${doc.channel_type}) | Rating: ${doc.rating} | City hint: ${doc.city_hint || "Unknown"}\nMacro Context: ${String(macroContext).slice(0, 600)}\n\nVerbatim Text:\n"""${doc.text}"""`,
            },
          ],
        });
        const content = res.choices[0]?.message?.content;
        if (!content) return null;
        const parsed = JSON.parse(content);
        const grounding_score = verifyQuoteGrounded(parsed.supporting_quote || "", doc.text);
        return {
          ...parsed,
          doc_id: doc.doc_id,
          raw_text: doc.text,
          source: doc.source,
          channel_type: doc.channel_type,
          rating: doc.rating,
          url: doc.url,
          timestamp: doc.timestamp,
          grounding_score,
          validation_status: "Pending_Review",
        };
      } catch {
        return null;
      }
    })
  );

  const rows = settled.filter((r): r is AnalyzedRow => r !== null);
  return NextResponse.json({ rows });
}
