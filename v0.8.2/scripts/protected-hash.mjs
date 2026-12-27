#!/usr/bin/env node
// dsh-xcj 0.7.7.3 · 受保护文件哈希对账（B 方案兜底；独立于工具调用闸）
//
// 用法：
//   node scripts/protected-hash.mjs --init   [--list <tsv>] [--baseline <tsv>] [--plugin-root <dir>] [--force]
//   node scripts/protected-hash.mjs --check  [--list <tsv>] [--baseline <tsv>] [--plugin-root <dir>] [--expected-baseline-hash <sha256>]
// 默认清单：<库根>/00-RSI-受保护文件清单.tsv（库根可用 --root 或 XCJ_ROOT 指）
// 默认基线：清单同目录的 00-RSI-受保护文件基线.tsv
// 默认插件根：本脚本上一级（插件安装目录）；内置保护 10 个文件由 lib/selfguard.js 的同一份名单提供。
// 基线文件若列进受保护清单，脚本会跳过它的自身对账（基线不能哈希自己）；
// 基线完整性用 --expected-baseline-hash 的外层锚或仓库历史校验。
// 口径：普通文件全量 sha256；schedule.json 只哈希任务配置（record 去掉运行态 scheduledAt + target），
//       不算宿主运行态（record.scheduledAt / lastDelivery / deliveryHistory / involvedSessionIds / updatedAt / status），
//       所以定时窗跑完排期推进不会误红，改 prompt / rrule / title / target 仍会红。
// 退出码：--check 一致 0；有 changed/missing/new/stale 或基线锚不符 1；基线不存在/清单不存在 2。
// 不判断「改得对不对」，只报「和上次登记比，谁变了」。

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { builtinProtectedPaths, parseProtectedTsv } from "../lib/selfguard.js";

function parseArgs(argv) {
  const out = { init: false, check: false, force: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--init") out.init = true;
    else if (a === "--check") out.check = true;
    else if (a === "--force") out.force = true;
    else if (a === "--json") out.json = true;
    else if (a === "--list" || a === "--baseline" || a === "--root" || a === "--plugin-root" || a === "--expected-baseline-hash") {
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

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = canonical(value[k]);
    return out;
  }
  return value;
}

function isScheduleFile(p) {
  return path.win32.basename(String(p || "").trim()).toLowerCase() === "schedule.json";
}

// schedule.json 的稳定投影：只留任务配置（record 去掉运行态 scheduledAt + target）；解析失败退回原文（让损坏也红）。
function stableScheduleBuffer(buf) {
  try {
    const j = JSON.parse(buf.toString("utf8"));
    const tasks = j && j.tables && j.tables.tasks;
    if (tasks && typeof tasks === "object" && !Array.isArray(tasks)) {
      const stable = {};
      for (const id of Object.keys(tasks).sort()) {
        const t = tasks[id] || {};
        let record = t.record === undefined ? null : t.record;
        if (record && typeof record === "object" && !Array.isArray(record)) {
          record = Object.fromEntries(Object.entries(record).filter(([k]) => k !== "scheduledAt"));
        }
        stable[id] = {
          record: canonical(record),
          target: canonical(t.target === undefined ? null : t.target),
        };
      }
      return Buffer.from("schedule-stable-v2\n" + JSON.stringify(canonical(stable)), "utf8");
    }
  } catch {
    /* 解析失败按原文哈希 */
  }
  return buf;
}

function digestOf(p, buf) {
  if (isScheduleFile(p)) return { sha256: sha256(stableScheduleBuffer(buf)), mode: "stable:record,target" };
  return { sha256: sha256(buf), mode: "full" };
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
  console.log("node scripts/protected-hash.mjs --init|--check [--list tsv] [--baseline tsv] [--plugin-root dir] [--root 库根] [--force] [--expected-baseline-hash sha256]");
  process.exit(0);
}
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = process.env.XCJ_ROOT || path.resolve(scriptDir, "..", "..", "..", "新夹", "作品", "学习与创造机");
const root = opts.root ? path.resolve(opts.root) : defaultRoot;
const listPath = opts.list ? path.resolve(opts.list) : path.join(root, "00-RSI-受保护文件清单.tsv");
const baselinePath = opts.baseline ? path.resolve(opts.baseline) : path.join(path.dirname(listPath), "00-RSI-受保护文件基线.tsv");
const pluginRoot = opts.pluginRoot ? path.resolve(opts.pluginRoot) : path.resolve(scriptDir, "..");

function fail(code, msg, payload) {
  if (opts.json) console.log(JSON.stringify(payload || { ok: false, code, message: msg }));
  else console.error(msg);
  process.exit(code);
}

if (!fs.existsSync(listPath)) fail(2, `受保护清单不存在：${listPath}`, { ok: false, code: "LIST_MISSING", listPath });
const listEntries = parseProtectedTsv(fs.readFileSync(listPath, "utf8"));
const builtinEntries = builtinProtectedPaths(pluginRoot);
const baselineKey = keyOf(path.resolve(baselinePath));
const seen = new Set();
const entries = [];
for (const p of [...builtinEntries, ...listEntries]) {
  const k = keyOf(p);
  if (!k || seen.has(k) || k === baselineKey) continue;
  seen.add(k);
  entries.push(p);
}

if (opts.init) {
  if (fs.existsSync(baselinePath) && !opts.force) {
    fail(2, `基线已存在（要重登先备份并用 --force）：${baselinePath}`, { ok: false, code: "BASELINE_EXISTS", baselinePath });
  }
  const now = new Date().toISOString();
  const lines = ["路径\tsha256\t字节\t登记时间\t口径"];
  const missing = [];
  for (const p of entries) {
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { missing.push(p); continue; }
    const buf = fs.readFileSync(p);
    const h = digestOf(p, buf);
    lines.push(`${p}\t${h.sha256}\t${buf.length}\t${now}\t${h.mode}`);
  }
  if (missing.length) {
    fail(1, `有 ${missing.length} 个受保护文件不存在，未写基线：\n${missing.join("\n")}`, { ok: false, code: "FILES_MISSING", missing });
  }
  if (fs.existsSync(baselinePath)) {
    const bak = `${baselinePath}.bak-${now.replace(/[:.]/g, "-")}`;
    fs.copyFileSync(baselinePath, bak);
  }
  fs.writeFileSync(baselinePath, lines.join("\n") + "\n", "utf8");
  const out = { ok: true, action: "init", baselinePath, count: entries.length, builtinCount: builtinEntries.length, baselineSha256: sha256(fs.readFileSync(baselinePath)) };
  if (opts.json) console.log(JSON.stringify(out));
  else console.log(`OK 基线已写：${entries.length} 个受保护文件（内置 ${builtinEntries.length} + 清单 ${listEntries.length}，去重并剔除基线自身后）→ ${baselinePath}（基线 sha256 ${out.baselineSha256}）`);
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
const stableCount = entries.filter(isScheduleFile).length;
for (const p of entries) {
  const rec = base.get(keyOf(p));
  if (!rec) { added.push({ path: p, status: "new" }); continue; }
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) { missing.push({ path: p, status: "missing", expected: rec.sha256 }); continue; }
  const buf = fs.readFileSync(p);
  const actual = digestOf(p, buf).sha256;
  if (actual !== rec.sha256) changed.push({ path: p, status: "changed", expected: rec.sha256, actual, mode: digestOf(p, buf).mode });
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
  ok: !bad, action: "check", listPath, baselinePath, pluginRoot,
  total: entries.length, builtinCount: builtinEntries.length, stableCount,
  okCount: okList.length, changed, missing, added, stale,
  baselineSha256: actualAnchor, anchorBad,
};
if (opts.json) {
  console.log(JSON.stringify(payload));
} else {
  console.log(`受保护文件哈希对账：清单 ${entries.length} 个（内置 ${builtinEntries.length} + 库清单 ${listEntries.length}，去重并剔除基线自身后；其中稳定字段口径 ${stableCount} 个），一致 ${okList.length}，changed ${changed.length}，missing ${missing.length}，new ${added.length}，stale ${stale.length}`);
  for (const x of changed) console.log(`  CHANGED ${x.path}\n    expected ${x.expected}\n    actual   ${x.actual}${x.mode && x.mode !== "full" ? `\n    口径     ${x.mode}（schedule.json 只算 record/target）` : ""}`);
  for (const x of missing) console.log(`  MISSING ${x.path}`);
  for (const x of added) console.log(`  NEW     ${x.path}（清单有、基线没有）`);
  for (const x of stale) console.log(`  STALE   ${x}（基线有、清单已无）`);
  if (anchorBad) console.log(`  ANCHOR  基线哈希与预期不符：expected ${expectedAnchor}\n    actual ${actualAnchor}`);
  console.log(bad ? "FAIL 有差异；如有正当改动，走 00-自改提案/ 并重登基线" : "OK 受保护文件哈希一致");
}
process.exit(bad ? 1 : 0);
