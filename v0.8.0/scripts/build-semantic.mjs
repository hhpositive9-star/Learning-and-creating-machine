#!/usr/bin/env node
// 建 0.7.10 本地语义索引缓存：node scripts/build-semantic.mjs [--root <库>] [--out <文件>]
import { buildSemanticIndex } from "../lib/semantic.js";

const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i].startsWith("--")) {
    args[argv[i].slice(2)] = argv[i + 1];
    i += 1;
  }
}
const root = args.root || process.cwd();
const r = await buildSemanticIndex({ root, outPath: args.out });
console.log(JSON.stringify(r, null, 2));
