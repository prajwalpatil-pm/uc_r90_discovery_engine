# UC R90 Discovery Engine

Next.js app that ingests public user conversations about Urban Company, tags each with an LLM (R90 barrier theme, substitute, solvability without pricing), verifies quotes are verbatim, and scores opportunities. Includes a RAG chat grounded in the loaded corpus.

## Run
    npm install
    cp .env.example .env.local   # add GROQ_API_KEY (chat) ; OPENAI_API_KEY optional (analyze)
    npm run dev

On Vercel set `GROQ_API_KEY` in Environment Variables. Keys are never committed.
