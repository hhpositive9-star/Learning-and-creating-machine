#!/usr/bin/env node
// 0.7.9 自动沉淀提案 CLI：node scripts/deposit.mjs --root <库> --window <窗名> --cost <元> --candidates <json文件|-> [--date YYYY-MM-DD]
// 只写 15-卡包/00-待验区/沉淀-*.md 与 00-沉淀试跑账.tsv；不写正式卡包、不连边。
import fs from "node:fs";
import { DEPOSIT_LIMITS, evaluateDepositTrial, runDeposit } from "../lib/deposit.js";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    if (key === "eval") {
      out.eval = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const root = args.root || process.cwd();
if (args.eval) {
  console.log(JSON.stringify(evaluateDepositTrial(root), null, 2));
  process.exit(0);
}
let candidates;
try {
  const raw = args.candidates === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(String(args.candidates || ""), "utf8");
  candidates = JSON.parse(raw);
} catch (err) {
  console.error(JSON.stringify({ ok: false, code: "BAD_JSON", message: err?.message || String(err) }));
  process.exit(2);
}
const result = runDeposit({
  root,
  window: args.window,
  candidates,
  costCny: Number(args.cost || 0),
  date: args.date || undefined,
});
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
