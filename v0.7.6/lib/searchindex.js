// dsh-xcj · 记忆体系步 1：只读检索试验层（不依赖宿主，可脱离 DSH 单独测）
// 行级 SQLite FTS5（bigram 中文分词 + BM25）＋人工别名表＋字面回退。
// 索引只是本地缓存（.xcj-index/search.sqlite），可随时删、可重建；事实源永远是原文行。
// 红线：不写原文、不写账本、不改库；SQLite/FTS5 不可用或索引缺失/损坏时回退字面扫描。

import fs from "node:fs";
import path from "node:path";
import { listFiles, clip, MAX_FILES, MAX_FILE_BYTES } from "./scan.js";

export const INDEX_DIR_NAME = ".xcj-index";
export const INDEX_FILE_NAME = "search.sqlite";
export const ALIAS_FILE_NAME = "00-检索别名.tsv";
export const INDEX_VERSION = "1";
export const MAX_TOTAL_INDEX_BYTES = 128 * 1024 * 1024;
export const POOL_PER_QUERY = 1000;
// 旧副本（90-底/历史）不进检索索引；否则旧交接条/旧产出账会把现役真源挤出前几名。
export const INDEX_SKIP_RELATIVE = ["90-底/历史"];
// 评测卷是尺子，不是馆藏：它逐字写着全部 20 条查询词（含两条零命中对照），进索引会把问题本身当成答案。
export const INDEX_SKIP_EVAL_PREFIX = "00-评测-记忆检索-";

const HAN_RE = /[\u3400-\u9fff]/;

export function searchIndexPath(root) {
  return path.join(path.resolve(root), INDEX_DIR_NAME, INDEX_FILE_NAME);
}

export function aliasFilePath(root) {
  return path.join(path.resolve(root), ALIAS_FILE_NAME);
}

export function relPosix(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}

/** 索引用 token：中文 run 收单字＋二元 bigram（1 字查询用单字，≥2 字用 bigram）；英文/数字按词。 */
export function tokenizeText(text) {
  const out = [];
  const s = String(text ?? "").toLowerCase();
  let han = "";
  let word = "";
  const flushHan = () => {
    if (!han) return;
    for (const ch of han) out.push(ch);
    for (let i = 0; i < han.length - 1; i += 1) out.push(han.slice(i, i + 2));
    han = "";
  };
  const flushWord = () => {
    if (word) out.push(word);
    word = "";
  };
  for (const ch of s) {
    if (HAN_RE.test(ch)) {
      flushWord();
      han += ch;
    } else if (/[a-z0-9]/.test(ch)) {
      flushHan();
      word += ch;
    } else {
      flushHan();
      flushWord();
    }
  }
  flushHan();
  flushWord();
  return Array.from(new Set(out));
}

/** 查询 token：中文 run 长 ≥2 用 bigram（不混单字，避免「分离」被「分」泛词淹没），1 字用单字；英文/数字按词。 */
export function queryTokens(term) {
  const out = [];
  const s = String(term ?? "").toLowerCase();
  let han = "";
  let word = "";
  const flushHan = () => {
    if (!han) return;
    if (han.length === 1) out.push(han);
    else for (let i = 0; i < han.length - 1; i += 1) out.push(han.slice(i, i + 2));
    han = "";
  };
  const flushWord = () => {
    if (word) out.push(word);
    word = "";
  };
  for (const ch of s) {
    if (HAN_RE.test(ch)) {
      flushWord();
      han += ch;
    } else if (/[a-z0-9]/.test(ch)) {
      flushHan();
      word += ch;
    } else {
      flushHan();
      flushWord();
    }
  }
  flushHan();
  flushWord();
  return Array.from(new Set(out));
}

export function buildQueryString(term) {
  const tokens = queryTokens(term);
  if (tokens.length === 0) return "";
  return tokens.map((t) => '"' + t.replace(/"/g, '""') + '"').join(" AND ");
}

export function parseAliases(text) {
  const map = new Map();
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("口语词\t")) continue;
    const cols = line.split("\t");
    if (cols.length < 2) continue;
    const key = cols[0].trim().toLowerCase();
    const alts = cols[1]
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!key || alts.length === 0) continue;
    const prev = map.get(key) || [];
    for (const alt of alts) if (!prev.includes(alt)) prev.push(alt);
    map.set(key, prev);
  }
  return map;
}

export function readAliases(root) {
  try {
    const p = aliasFilePath(root);
    if (!fs.existsSync(p)) return new Map();
    return parseAliases(fs.readFileSync(p, "utf8"));
  } catch {
    return new Map();
  }
}

/** 返回 [原词, ...别名替代词]；别名只影响查询扩展，不改原文。 */
export function expandTerm(term, aliases) {
  const original = String(term ?? "").trim();
  if (!original) return [];
  const out = [original];
  if (aliases && typeof aliases.get === "function") {
    const alts = aliases.get(original.toLowerCase()) || [];
    for (const alt of alts) if (alt && !out.includes(alt)) out.push(alt);
  }
  return out;
}

/** 规范页/主目录加权：根层文档、00- 开头规范页优先；不排斥其他目录。 */
export function pathBoost(rel) {
  const norm = String(rel ?? "").replace(/\\/g, "/");
  const base = norm.split("/").pop() || "";
  let b = 0;
  if (!norm.includes("/")) b += 0.15;
  if (/^00-/.test(base)) b += 0.3;
  if (/^00-(入口|窗规|口径|计划|学习-总纲|v0\.)/.test(base)) b += 0.3;
  if (norm.startsWith("15-卡包/00-可搬/00-体检")) b += 0.3;
  return b;
}

async function openSqlite() {
  const mod = await import("node:sqlite");
  if (!mod || typeof mod.DatabaseSync !== "function") throw new Error("node:sqlite 不可用");
  return mod;
}

/** 建索引（可重复重建）：扫描学创机根 → 过滤旧历史副本 → 行级文档入 FTS5。 */
export async function buildSearchIndex({
  root,
  outPath,
  maxFiles = MAX_FILES,
  maxFileBytes = MAX_FILE_BYTES,
  maxTotalBytes = MAX_TOTAL_INDEX_BYTES,
} = {}) {
  if (!root) throw new Error("buildSearchIndex: 缺 root");
  const kitRoot = path.resolve(root);
  const { DatabaseSync } = await openSqlite();
  const t0 = Date.now();
  const target = path.resolve(outPath || searchIndexPath(kitRoot));
  const listed = listFiles([kitRoot], { maxFiles });
  const picked = [];
  let skippedHistory = 0;
  let skippedEval = 0;
  let skippedMeta = 0;
  let skippedBig = 0;
  let skippedTotal = 0;
  let totalBytes = 0;
  let truncated = Boolean(listed.truncated);
  for (const file of listed.files) {
    const rel = relPosix(kitRoot, file);
    if (INDEX_SKIP_RELATIVE.some((p) => rel === p || rel.startsWith(p + "/"))) {
      skippedHistory += 1;
      continue;
    }
    if (rel.startsWith(INDEX_SKIP_EVAL_PREFIX)) {
      skippedEval += 1;
      continue;
    }
    // 别名表本身是查询扩展字典，不是馆藏；进索引会「自己命中自己」。
    if (rel === ALIAS_FILE_NAME) {
      skippedMeta += 1;
      continue;
    }
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    if (stat.size > maxFileBytes) {
      skippedBig += 1;
      continue;
    }
    if (totalBytes + stat.size > maxTotalBytes) {
      skippedTotal += 1;
      truncated = true;
      continue;
    }
    totalBytes += stat.size;
    picked.push({ file, rel, size: stat.size });
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + ".tmp-" + process.pid + "-" + Date.now();
  try {
    fs.rmSync(tmp, { force: true });
  } catch {
    /* ignore */
  }
  let db;
  let docs = 0;
  try {
    db = new DatabaseSync(tmp);
    db.exec("PRAGMA journal_mode = OFF");
    db.exec("BEGIN");
    db.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)");
    db.exec(
      "CREATE VIRTUAL TABLE docs_fts USING fts5(" +
        "path UNINDEXED, line UNINDEXED, kind UNINDEXED, layer UNINDEXED, tokens, text UNINDEXED, " +
        "tokenize='unicode61')"
    );
    const ins = db.prepare("INSERT INTO docs_fts(path, line, kind, layer, tokens, text) VALUES (?, ?, ?, ?, ?, ?)");
    for (const item of picked) {
      let content;
      try {
        content = fs.readFileSync(item.file, "utf8");
      } catch {
        continue;
      }
      const kind = path.extname(item.file).slice(1).toLowerCase();
      const layer = item.rel.includes("/") ? item.rel.split("/")[0] : "(root)";
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (!line || !line.trim()) continue;
        const tokens = tokenizeText(line).join(" ");
        if (!tokens) continue;
        ins.run(item.rel, i + 1, kind, layer, tokens, line);
        docs += 1;
      }
    }
    db.exec("COMMIT");
    const meta = db.prepare("INSERT INTO meta(key, value) VALUES (?, ?)");
    const metaMap = {
      version: INDEX_VERSION,
      root: kitRoot,
      builtAt: new Date().toISOString(),
      files: String(listed.files.length),
      dirs: String(listed.dirs.length),
      indexedFiles: String(picked.length),
      docs: String(docs),
      truncated: truncated ? "1" : "0",
      skippedHistory: String(skippedHistory),
      skippedEval: String(skippedEval),
      skippedMeta: String(skippedMeta),
      skippedBig: String(skippedBig),
      skippedTotal: String(skippedTotal),
      bytes: String(totalBytes),
    };
    for (const [k, v] of Object.entries(metaMap)) meta.run(k, v);
    db.close();
    db = undefined;
    try {
      fs.rmSync(target, { force: true });
    } catch {
      /* ignore */
    }
    fs.renameSync(tmp, target);
  } catch (error) {
    try {
      if (db) db.close();
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* ignore */
    }
    throw error;
  }
  return {
    outPath: target,
    root: kitRoot,
    scanned: { files: listed.files.length, dirs: listed.dirs.length, truncated: Boolean(listed.truncated) },
    indexedFiles: picked.length,
    docs,
    skippedHistory,
    skippedEval,
    skippedMeta,
    skippedBig,
    skippedTotal,
    bytes: totalBytes,
    truncated,
    ms: Date.now() - t0,
  };
}

/** 索引侧查询：返回 {ok, results, ms, docs,...}；缺索引/缺 SQLite/损坏返回 ok:false 由调用方回退字面。 */
export async function searchHybrid({ root, terms, limit = 8, aliases, indexFile } = {}) {
  const t0 = Date.now();
  const kitRoot = path.resolve(root || ".");
  const idx = path.resolve(indexFile || searchIndexPath(kitRoot));
  if (!fs.existsSync(idx)) return { ok: false, reason: "索引文件不存在（先跑 scripts/build-index.mjs）", ms: Date.now() - t0 };
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await openSqlite());
  } catch (error) {
    return { ok: false, reason: "FTS5/SQLite 不可用：" + (error?.message || String(error)), ms: Date.now() - t0 };
  }
  let db;
  try {
    db = new DatabaseSync(idx, { readOnly: true });
    const metaRows = db.prepare("SELECT key, value FROM meta").all();
    const meta = Object.fromEntries(metaRows.map((r) => [String(r.key), String(r.value)]));
    if (meta.version !== INDEX_VERSION) return { ok: false, reason: "索引版本不符（可重建）", ms: Date.now() - t0 };
    const aliasMap = aliases || readAliases(kitRoot);
    const safeTerms = (Array.isArray(terms) ? terms : []).slice(0, 5);
    const results = [];
    for (const term of safeTerms) {
      const variants = expandTerm(term, aliasMap);
      const merged = new Map();
      let overPool = false;
      for (const variant of variants) {
        const q = buildQueryString(variant);
        if (!q) continue;
        let rows;
        try {
          rows = db
            .prepare("SELECT path, line, kind, layer, text, bm25(docs_fts) AS score FROM docs_fts WHERE tokens MATCH ? ORDER BY score LIMIT ?")
            .all(q, POOL_PER_QUERY);
        } catch {
          continue;
        }
        if (rows.length >= POOL_PER_QUERY) overPool = true;
        for (const r of rows) {
          const key = String(r.path) + "\u0000" + String(r.line);
          const raw = -Number(r.score) || 0;
          const prev = merged.get(key);
          if (!prev || raw > prev.raw) {
            merged.set(key, { file: String(r.path), line: Number(r.line), text: String(r.text ?? ""), raw });
          }
        }
      }
      const list = Array.from(merged.values());
      let maxRaw = 0;
      for (const it of list) if (it.raw > maxRaw) maxRaw = it.raw;
      for (const it of list) {
        const norm = maxRaw > 0 ? it.raw / maxRaw : 0;
        it.rank = norm + pathBoost(it.file);
      }
      list.sort((a, b) => b.rank - a.rank || a.file.localeCompare(b.file) || a.line - b.line);
      const hits = list.slice(0, limit).map((it) => ({ file: it.file, line: it.line, text: clip(it.text, 140) }));
      results.push({ term: String(term), count: list.length, overLimit: list.length > limit || overPool, hits });
    }
    db.close();
    return {
      ok: true,
      results,
      ms: Date.now() - t0,
      index: {
        path: idx,
        docs: Number(meta.docs) || 0,
        indexedFiles: Number(meta.indexedFiles) || 0,
        dirs: Number(meta.dirs) || 0,
        builtAt: meta.builtAt || "",
        truncated: meta.truncated === "1",
      },
    };
  } catch (error) {
    try {
      if (db) db.close();
    } catch {
      /* ignore */
    }
    return { ok: false, reason: "索引读取失败：" + (error?.message || String(error)), ms: Date.now() - t0 };
  }
}

/** 索引元信息（给 doctor/脚本用，只读；不存在返回 null）。 */
export function readIndexMeta(root) {
  try {
    const p = searchIndexPath(root);
    if (!fs.existsSync(p)) return null;
    const stat = fs.statSync(p);
    return { path: p, bytes: stat.size, mtime: stat.mtime.toISOString() };
  } catch {
    return null;
  }
}
