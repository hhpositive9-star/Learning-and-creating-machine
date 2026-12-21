#!/usr/bin/env node
// dsh-xcj 0.7.7 · 受保护文件哈希对账（B 方案兜底；独立于工具调用闸）
//
// 用法：
//   node scripts/protected-hash.mjs --init   [--list <tsv>] [--baseline <tsv>] [--force]
//   node scripts/protected-hash.mjs --check  [--list <tsv>] [--baseline <tsv>] [--expected-baseline-hash <sha256>]
// 默认清单：<库根>/00-RSI-受保护文件清单.tsv（库根可用 --root 或 XCJ_ROOT 指）
// 默认基线：清单同目录的 00-RSI-受保护文件基线.tsv
// 退出码：--check 一致 0；有 changed/missing/new 或基线锚不符 1；基线不存在/清单不存在 2。
// 不判断「改得对不对」，只报「和上次登记比，谁变了」。

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function parseArgs(argv) {
  const out = { init: false, check: false, force: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--init") out.init = true;
    else if (a === "--check") out.check = true;
    else if (a === "--force") out.force = true;
    else if (a === "--json") out.json = true;
    else if (a === "--list" || a === "--baseline" || a === "--root" || a === "--expected-baseline-hash") {
      out[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(argv[++i] || "");
    } else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function keyOf(p) {
  return String(p || "").trim().replace(/\//g, "\\").toLowerCase();
}

function parseProtectedTsv(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const cols = line.split("\t");
    if (cols.length < 2 || cols[0].trim() === "类别") continue;
    const p = cols[1].trim();
    if (!p) continue;
    const k = keyOf(p);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

function parseBaseline(text) {
  const map = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const cols = line.split("\t");
    if (cols.length < 2 || cols[0].trim() === "路径") continue;
    map.set(keyOf(cols[0]), { path: cols[0].trim(), sha256: (cols[1] || "").trim() });
  }
  return map;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log("node scripts/protected-hash.mjs --init|--check [--list tsv] [--baseline tsv] [--root 库根] [--force] [--expected-baseline-hash sha256]");
  process.exit(0);
}
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = process.env.XCJ_ROOT || path.resolve(scriptDir, "..", "..", "..", "新夹", "作品", "学习与创造机");
const root = opts.root ? path.resolve(opts.root) : defaultRoot;
const listPath = opts.list ? path.resolve(opts.list) : path.join(root, "00-RSI-受保护文件清单.tsv");
const baselinePath = opts.baseline ? path.resolve(opts.baseline) : path.join(path.dirname(listPath), "00-RSI-受保护文件基线.tsv");

function fail(code, msg, payload) {
  if (opts.json) console.log(JSON.stringify(payload || { ok: false, code, message: msg }));
  else console.error(msg);
  process.exit(code);
}

if (!fs.existsSync(listPath)) fail(2, `受保护清单不存在：${listPath}`, { ok: false, code: "LIST_MISSING", listPath });
const entries = parseProtectedTsv(fs.readFileSync(listPath, "utf8"));

if (opts.init) {
  if (fs.existsSync(baselinePath) && !opts.force) {
    fail(2, `基线已存在（要重登先备份并用 --force）：${baselinePath}`, { ok: false, code: "BASELINE_EXISTS", baselinePath });
  }
  const now = new Date().toISOString();
  const lines = ["路径\tsha256\t字节\t登记时间"];
  const missing = [];
  for (const p of entries) {
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { missing.push(p); continue; }
    const buf = fs.readFileSync(p);
    lines.push(`${p}\t${sha256(buf)}\t${buf.length}\t${now}`);
  }
  if (missing.length) {
    fail(1, `有 ${missing.length} 个受保护文件不存在，未写基线：\n${missing.join("\n")}`, { ok: false, code: "FILES_MISSING", missing });
  }
  if (fs.existsSync(baselinePath)) {
    const bak = `${baselinePath}.bak-${now.replace(/[:.]/g, "-")}`;
    fs.copyFileSync(baselinePath, bak);
  }
  fs.writeFileSync(baselinePath, lines.join("\n") + "\n", "utf8");
  const out = { ok: true, action: "init", baselinePath, count: entries.length, baselineSha256: sha256(fs.readFileSync(baselinePath)) };
  if (opts.json) console.log(JSON.stringify(out));
  else console.log(`OK 基线已写：${entries.length} 个受保护文件 → ${baselinePath}（基线 sha256 ${out.baselineSha256}）`);
  process.exit(0);
}

if (!fs.existsSync(baselinePath)) {
  fail(2, `基线不存在，先跑 --init：${baselinePath}`, { ok: false, code: "BASELINE_MISSING", baselinePath });
}
const baselineBuf = fs.readFileSync(baselinePath);
const base = parseBaseline(baselineBuf.toString("utf8"));
const changed = [];
const missing = [];
const added = [];
const okList = [];
for (const p of entries) {
  const rec = base.get(keyOf(p));
  if (!rec) { added.push({ path: p, status: "new" }); continue; }
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { missing.push({ path: p, status: "missing", expected: rec.sha256 }); continue; }
  const actual = sha256(fs.readFileSync(p));
  if (actual !== rec.sha256) changed.push({ path: p, status: "changed", expected: rec.sha256, actual });
  else okList.push(p);
}
const stale = [];
const currentKeys = new Set(entries.map(keyOf));
for (const [k, rec] of base) if (!currentKeys.has(k)) stale.push(rec.path);
const expectedAnchor = opts.expectedBaselineHash ? opts.expectedBaselineHash.trim().toLowerCase() : "";
const actualAnchor = sha256(baselineBuf);
const anchorBad = Boolean(expectedAnchor && expectedAnchor !== actualAnchor);
const bad = changed.length + missing.length + added.length > 0 || anchorBad;
const payload = {
  ok: !bad, action: "check", listPath, baselinePath,
  total: entries.length, okCount: okList.length, changed, missing, added, stale,
  baselineSha256: actualAnchor, anchorBad,
};
if (opts.json) {
  console.log(JSON.stringify(payload));
} else {
  console.log(`受保护文件哈希对账：清单 ${entries.length} 个，一致 ${okList.length}，changed ${changed.length}，missing ${missing.length}，new ${added.length}，stale ${stale.length}`);
  for (const x of changed) console.log(`  CHANGED ${x.path}\n    expected ${x.expected}\n    actual   ${x.actual}`);
  for (const x of missing) console.log(`  MISSING ${x.path}`);
  for (const x of added) console.log(`  NEW     ${x.path}（清单有、基线没有）`);
  for (const x of stale) console.log(`  STALE   ${x}（基线有、清单已无）`);
  if (anchorBad) console.log(`  ANCHOR  基线哈希与预期不符：expected ${expectedAnchor}\n    actual ${actualAnchor}`);
  console.log(bad ? "FAIL 有差异；如有正当改动，走 00-自改提案/ 并重登基线" : "OK 受保护文件哈希一致");
}
process.exit(bad ? 1 : 0);
