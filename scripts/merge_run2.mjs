// Re-checks the two cases that failed in run 1 (E04 re-answered after the stats block gained the off-app breakdown; E10 re-checked after the R90 checker fix)
// and merges them over run 1. The other 10 cases are NOT re-run.
import fs from "node:fs";
const D = "C:/Users/prajwal.patil/claude/uc_r90_discovery_engine/claude_eval/";
const run1 = JSON.parse(fs.readFileSync("src/data/eval_results_claude_run1.json", "utf8"));
const a1 = JSON.parse(fs.readFileSync(D + "answers.json", "utf8"));
const a2 = JSON.parse(fs.readFileSync(D + "answers_E04_v2.json", "utf8"));
const redo = { E04: a2.E04, E10: a1.E10 };
const same = Object.keys(a1).filter((k) => !redo[k]).every((k) => a1[k] === run1.results.find((r) => r.id === k)?.answer);
console.log("other answers unchanged since run 1:", same);
const results = [];
for (const r of run1.results) {
  if (redo[r.id] === undefined) { results.push(r); continue; }
  const x = await fetch("http://localhost:3000/api/eval", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: r.id, answer: redo[r.id] }) });
  const j = await x.json(); results.push(j);
  console.log(r.id, j.pass ? "PASS" : "FAIL", (j.checks || []).filter((c) => !c.pass).map((c) => c.name + ": " + c.detail).join(" | "));
}
fs.writeFileSync("src/data/eval_results_claude_run2.json", JSON.stringify({ runAt: new Date().toISOString(), model: "Claude Sonnet (subagent). Run 2 = run 1 with E04 re-answered and E10 re-checked; other 10 cases not re-run. LLM-judge check not run", results }, null, 1));
console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
