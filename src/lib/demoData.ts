import { AnalyzedRow, RawDocument } from "./types";
import { GOLDEN_DOCUMENTS } from "./goldenData";

// Corpus = human-labeled golden records. No pre-written AI tags: run Extraction to generate them.
export const SEED_DOCUMENTS: RawDocument[] = GOLDEN_DOCUMENTS;
export const PRECOMPUTED_INSIGHTS: AnalyzedRow[] = [];
export const SYNTHESIZED_INSIGHTS: { id: string; title: string; theme: string; contrast: string; evidenceIds: string[]; customerSideDirection: string }[] = [];
