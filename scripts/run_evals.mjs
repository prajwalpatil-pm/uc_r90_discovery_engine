// Runs all eval cases against a running dev server and records real results.
// Usage: npm run dev, then: node scripts/run_evals.mjs
import fs from "node:fs";
const ids = Array.from({ length: 12 }, (_, i) => `E${String(i + 1).padStart(2, "0")}`);
const results = [];
for (const id of ids) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch("http://localhost:3000/api/eval", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: id }) });
    const j = await r.json();
    if (r.ok) { results.push(j); console.log(id, j.pass ? "PASS" : "FAIL", j.checks.filter((c) => !c.pass).map((c) => c.name + ": " + c.detail).join(" | ")); break; }
    console.log(id, "retry", String(j.error).slice(0, 80)); await new Promise((s) => setTimeout(s, 20000));
    if (attempt === 3) results.push({ id, error: j.error, question: "", type: "" });
  }
}
fs.writeFileSync("src/data/eval_results.json", JSON.stringify({ runAt: new Date().toISOString(), model: "openai/gpt-oss-120b via Groq", results }, null, 1));
console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
