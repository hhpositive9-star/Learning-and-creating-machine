// dsh-xcj 的纯逻辑：列文件、查词、截句。
// 刻意不 import @deepseek-ai/dsh-tools——这一层能脱离宿主单独测（test.mjs 只测这里）。

import fs from "node:fs";
import path from "node:path";

export const TEXT_EXT = new Set([".md", ".tsv", ".txt"]);
export const MAX_FILES = 4000;
export const MAX_TERMS = 5;
export const MAX_HITS_PER_TERM = 20;
export const DEFAULT_LIMIT = 8;
export const MAX_SCAN_MS = 15000;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const TOTAL_MAX_FILES = 60000;
export const TOTAL_SCAN_MS = 60000;
export const EXTRA_ROOTS_FILE = "00-总馆-根表.tsv";

export function isTextFile(name) {
  return TEXT_EXT.has(path.extname(name).toLowerCase());
}

export function skipDir(name) {
  return (
    name.startsWith(".") ||
    name.startsWith("_备份") ||
    name === "node_modules" ||
    name === "_版本"
  );
}

/** roots 只许在 kitRoot 底下；越界或不存在一律丢弃，全丢就回退到 kitRoot。 */
export function resolveRoots(kitRoot, input) {
  const want = Array.isArray(input) && input.length > 0 ? input : [""];
  const out = [];
  for (const item of want) {
    const p = path.resolve(kitRoot, String(item || ""));
    const rel = path.relative(kitRoot, p);
    if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
    if (!fs.existsSync(p)) continue;
    out.push(p);
  }
  return out.length > 0 ? out : [kitRoot];
}

/**
 * 读主馆根下的 00-总馆-根表.tsv：每行 `别名<TAB>绝对路径<TAB>说明`（或单列路径），# 开头与空行跳过。
 * 只收存在的目录；根表缺失/坏行一律跳过，不影响单根旧行为。只读，不写盘。
 */
export function readExtraRoots(kitRoot) {
  const manifest = path.join(kitRoot, EXTRA_ROOTS_FILE);
  let text;
  try {
    text = fs.readFileSync(manifest, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const cols = line.split("\t").map((s) => s.trim()).filter(Boolean);
    if (cols.length === 0) continue;
    const rawPath = cols.length >= 2 ? cols[1] : cols[0];
    if (!rawPath) continue;
    const abs = path.resolve(kitRoot, rawPath);
    if (out.includes(abs)) continue;
    try {
      if (fs.statSync(abs).isDirectory()) out.push(abs);
    } catch {
      /* 不存在的根忽略 */
    }
  }
  return out;
}

/** 多个根的最长公共祖先目录；命中路径相对它显示（如 记忆包\...、新夹\...）。 */
export function commonBase(roots) {
  const list = (Array.isArray(roots) ? roots : []).map((r) => path.resolve(String(r || ""))).filter(Boolean);
  if (list.length === 0) return "";
  if (list.length === 1) return list[0];
  const parts = list.map((p) => p.split(path.sep));
  const first = parts[0];
  let n = 0;
  while (n < first.length && parts.every((arr) => arr[n] === first[n])) n += 1;
  if (n === 0) return path.parse(list[0]).root || "";
  return first.slice(0, n).join(path.sep) || path.parse(list[0]).root || "";
}

export function listFiles(roots, { maxFiles = MAX_FILES, skip = skipDir } = {}) {
  const files = [];
  const dirs = [];
  const stack = [];
  for (const root of roots) if (fs.existsSync(root)) stack.push(root);
  let truncated = false;
  while (stack.length > 0 && files.length < maxFiles) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      dirs.push({ dir, error: error?.message ?? String(error) });
      continue;
    }
    dirs.push({ dir });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (!skip(ent.name)) stack.push(full);
      } else if (ent.isFile() && isTextFile(ent.name) && ent.name !== EXTRA_ROOTS_FILE) {
        files.push(full);
        if (files.length >= maxFiles) {
          truncated = true;
          break;
        }
      }
    }
  }
  return { files, dirs, truncated };
}

export function clip(text, n = 140) {
  const t = String(text ?? "").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}

/** 按字面串包含查（lowercase），不做语义。 */
export function searchFiles(
  files,
  relBase,
  terms,
  limit,
  { maxHits = MAX_HITS_PER_TERM, scanMs = MAX_SCAN_MS, maxFileBytes = MAX_FILE_BYTES } = {}
) {
  const t0 = Date.now();
  const safeTerms = terms.slice(0, MAX_TERMS);
  const lower = safeTerms.map((t) => t.toLowerCase());
  const results = safeTerms.map((term) => ({ term, count: 0, overLimit: false, hits: [] }));
  let truncated = false;
  for (const file of files) {
    if (Date.now() - t0 > scanMs) {
      truncated = true;
      break;
    }
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    if (stat.size > maxFileBytes) continue;
    let content;
    try {
      content = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    const rel = path.relative(relBase, file);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const low = line.toLowerCase();
      for (let k = 0; k < lower.length; k++) {
        if (!low.includes(lower[k])) continue;
        const r = results[k];
        r.count += 1;
        if (r.hits.length < limit) {
          r.hits.push({ file: rel, line: i + 1, text: clip(line) });
        } else {
          r.overLimit = true;
        }
      }
    }
  }
  return { results, truncated, ms: Date.now() - t0 };
}
