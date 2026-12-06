// Checks answers written by Claude (claude_eval/answers.json) with the same automated checks the Groq run uses.
// The LLM-judge check is not run offline. Usage (dev server running): node scripts/check_claude_answers.mjs <answers.json>
import fs from "node:fs";
const answers = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const results = [];
for (const id of Object.keys(answers)) {
  const r = await fetch("http://localhost:3000/api/eval", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: id, answer: answers[id] }) });
  const j = await r.json();
  results.push(j);
  console.log(id, j.pass ? "PASS" : "FAIL", (j.checks || []).filter((c) => !c.pass).map((c) => c.name + ": " + c.detail).join(" | "));
}
fs.writeFileSync("src/data/eval_results_claude.json", JSON.stringify({ runAt: new Date().toISOString(), model: "Claude Sonnet (subagent), same prompts and retrieval as the app; LLM-judge check not run", results }, null, 1));
console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
