#!/usr/bin/env node
// 0.7.10 语义联想查询：node scripts/semantic.mjs --root <库> "查询词" [--limit 5] [--json]
import fs from "node:fs";
import { searchSemantic } from "../lib/semantic.js";

const argv = process.argv.slice(2);
const args = {};
const terms = [];
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i].startsWith("--")) {
    const k = argv[i].slice(2);
    if (k === "json") args.json = true;
    else {
      args[k] = argv[i + 1];
      i += 1;
    }
  } else terms.push(argv[i]);
}
const root = args.root || process.cwd();
const limit = Number(args.limit || 5);
const r = await searchSemantic({ root, terms: terms.slice(0, 5), limit });
if (args.json) {
  console.log(JSON.stringify(r, null, 2));
} else if (!r.ok) {
  console.log("语义回退：" + r.reason);
} else {
  console.log(`语义检索（${r.index.docs} 行 / ${r.index.indexedFiles} 文件 / ${r.ms} ms）`);
  for (const x of r.results) {
    console.log(`- 「${x.term}」：${x.count} 条`);
    for (const h of x.hits) console.log(`  - ${h.file}:${h.line}: ${h.text}`);
  }
}
process.exit(r.ok ? 0 : 1);
