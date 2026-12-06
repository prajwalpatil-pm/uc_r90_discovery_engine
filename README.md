# UC R90 Discovery Engine

Three tabs: **Ask** (grounded RAG chat), **Analysis** (executive read-out), **Collect at scale** (collect public posts, label with Groq, validate against golden records).

Data: 1,082 first-hand, labelled public posts (App Store, Play Store, Reddit) in `src/data/rows.json`; stats in `stats.json`; 20 golden records in `golden.json`. Evidence quotes only, no full post text for the labelled set.

## Run
    npm install
    cp .env.example .env.local   # set GROQ_API_KEY
    npm run dev

Vercel: add `GROQ_API_KEY` under Environment Variables (optional `GROQ_MODEL`, default `openai/gpt-oss-120b`). Never commit keys.

Limits: the data has no booking dates, so 90-day repeat cannot be measured. Golden labels were AI-drafted then reviewed, so agreement is indicative.
