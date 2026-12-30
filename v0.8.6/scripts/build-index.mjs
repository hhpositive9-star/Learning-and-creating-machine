#!/usr/bin/env node
// dsh-xcj · 记忆体系步 1：重建检索索引（只读原文；索引只是本地缓存，可删可重建）
// 用法：
//   node scripts/build-index.mjs [--root <学创机根>] [--out <search.sqlite 路径>]
// root 缺省依次取环境变量 XCJ_ROOT、当前工作目录；默认写入 <root>/.xcj-index/search.sqlite。
// 退出码：0 成功；1 失败；2 用法错。

import path from "node:path";
import { buildSearchIndex, searchIndexPath } from "../lib/searchindex.js";

function parseArgs(argv) {
  const out = { root: "", out: "", help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--root") out.root = String(argv[++i] || "");
    else if (a === "--out") out.out = String(argv[++i] || "");
    else if (!out.root && !a.startsWith("-")) out.root = a;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log("用法：node scripts/build-index.mjs [--root <学创机根>] [--out <search.sqlite>]");
  console.log("索引默认写到 <root>/.xcj-index/search.sqlite；只读原文，不写卡/账。");
  process.exit(0);
}
const envRoot = process.env.XCJ_ROOT ? String(process.env.XCJ_ROOT).trim() : "";
const root = args.root ? path.resolve(args.root) : envRoot ? path.resolve(envRoot) : process.cwd();
try {
  const outPath = args.out ? path.resolve(args.out) : searchIndexPath(root);
  const res = await buildSearchIndex({ root, outPath });
  console.log(JSON.stringify(res, null, 2));
} catch (error) {
  console.error("build-index 失败：" + (error?.message || String(error)));
  process.exit(1);
}
