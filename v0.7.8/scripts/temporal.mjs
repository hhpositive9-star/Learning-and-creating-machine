#!/usr/bin/env node
// dsh-xcj · 记忆体系步 2：时序关系查询（只读；不写表、不改卡、不改边表）
// 用法：
//   node scripts/temporal.mjs --root <学创机根> <题词…>
//   node scripts/temporal.mjs --root <学创机根> --verify
//   node scripts/temporal.mjs --root <学创机根> --all
// 选项：--json 输出 JSON；--file <tsv> 指定关系表；--root 缺省取 XCJ_ROOT 或 cwd。
// 退出码：0 查询成功（含 0 命中）/校验通过；1 表格式有误；2 用法错。

import path from "node:path";
import { loadTemporal, queryTemporal, TEMPORAL_COLUMNS, TEMPORAL_FILE_NAME } from "../lib/temporal.js";

function parseArgs(argv) {
  const out = { root: "", file: "", json: false, verify: false, all: false, help: false, terms: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--json") out.json = true;
    else if (a === "--verify") out.verify = true;
    else if (a === "--all") out.all = true;
    else if (a === "--root") out.root = String(argv[++i] || "");
    else if (a === "--file") out.file = String(argv[++i] || "");
    else if (a.startsWith("-")) out.bad = a;
    else out.terms.push(a);
  }
  return out;
}

function usage() {
  console.log(`用法：node scripts/temporal.mjs [--root <学创机根>] [--file <tsv>] [--json] <题词…>`);
  console.log(`      node scripts/temporal.mjs [--root <学创机根>] --verify`);
  console.log(`      node scripts/temporal.mjs [--root <学创机根>] --all`);
  console.log(`关系表：<根>${path.sep}${TEMPORAL_FILE_NAME}（可选表；缺表=未登记，不算错）`);
  console.log(`表头：${TEMPORAL_COLUMNS.join("｜")}`);
}

function printResult(res) {
  if (!res.ok) {
    console.log("学创机·时序关系：表校验失败（不改任何东西）");
    for (const e of res.errors || []) console.log(`  - 第 ${e.line} 行：${e.message}`);
    return;
  }
  if (res.code === "NO_TABLE") {
    console.log(`学创机·时序关系：未找到 ${TEMPORAL_FILE_NAME}（0 行；缺表=未登记）`);
    return;
  }
  const s = res.stats;
  console.log("学创机·时序关系（只读）");
  console.log(`表：${res.file}（${s.totalRows} 行；扫了 ${s.totalRows} 行；命中 ${s.matched} 行；query=${JSON.stringify(s.query)}）`);
  if (s.terms.length) console.log(`题词：${s.terms.join(" ／ ")}（每个词都须命中行内）`);
  if (!s.matched) {
    console.log("当前有效：无");
    console.log("旧结论去处：无");
    console.log("（命中 0 行，不是没登记；可换词或看 --all）");
    return;
  }
  console.log("当前有效：");
  if (!res.current.length) console.log("  （无）");
  res.current.forEach((x, i) => {
    console.log(`  ${i + 1}. ${x.conclusion}`);
    console.log(`     日期=${x.date}｜谁判=${x.judge}｜证据=${x.evidence}｜关系号=${x.rowId}`);
  });
  console.log("旧结论去处：");
  if (!res.old.length) console.log("  （无）");
  res.old.forEach((x, i) => {
    console.log(`  ${i + 1}. ${x.conclusion}`);
    console.log(`     去处：${x.whereabouts}`);
    console.log(`     日期=${x.date}｜证据=${x.evidence}｜关系号=${x.rowId}`);
  });
  if (res.conflicts.length) {
    console.log("冲突待核（不替控卡位选）：");
    res.conflicts.forEach((c, i) => {
      console.log(`  ${i + 1}. ${c.a}  ≠  ${c.b}（${c.date}，${c.judge}，${c.evidence}，关系号=${c.rowId}）`);
    });
  }
  if (res.inactive.length) {
    console.log(`未生效行（已撤/待复核，不计入当前有效）：${res.inactive.map((r) => r.id).join("、")}`);
  }
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  usage();
  process.exit(0);
}
if (args.bad) {
  console.error(`未知选项：${args.bad}`);
  usage();
  process.exit(2);
}
const envRoot = process.env.XCJ_ROOT ? String(process.env.XCJ_ROOT).trim() : "";
const root = args.root ? path.resolve(args.root) : envRoot ? path.resolve(envRoot) : process.cwd();
const opts = args.file ? { file: path.resolve(args.file) } : {};

if (args.verify) {
  const loaded = loadTemporal(root, opts);
  const out = {
    ok: loaded.ok,
    exists: loaded.exists,
    file: loaded.file,
    rows: loaded.rows.length,
    errors: loaded.errors,
  };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else if (!loaded.ok) {
    console.log("学创机·时序关系表校验失败：");
    for (const e of loaded.errors || []) console.log(`  - 第 ${e.line} 行：${e.message}`);
  } else if (!loaded.exists) console.log(`OK 缺表（0 行；${TEMPORAL_FILE_NAME} 可选）→ ${loaded.file}`);
  else console.log(`OK 时序关系表：${loaded.rows.length} 行，表头与逐行校验通过 → ${loaded.file}`);
  process.exit(loaded.ok ? 0 : 1);
}

const query = args.terms.join(" ");
if (!query && !args.all) {
  console.error("缺题词：给一个题词（或用 --all / --verify）");
  usage();
  process.exit(2);
}
const res = queryTemporal(root, query, { ...opts, all: args.all });
if (!res.ok) {
  if (args.json) console.log(JSON.stringify(res, null, 2));
  else printResult(res);
  process.exit(1);
}
if (args.json) console.log(JSON.stringify(res, null, 2));
else printResult(res);
process.exit(0);
